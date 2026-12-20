/**
 * The models one chat keeps for itself, held once per account.
 *
 * A chat (an adventure session, a character or group chat) can run on a text
 * model and a scene-image model of its own. The server stores both and hands
 * them over with the chat's messages; this store keeps them for every control
 * of that chat, and none of them fetches. A pick is shown at once and
 * confirmed by the server, whose answer says what the chat keeps now. A chat
 * that keeps none follows the activity's model (text) or the account's image
 * default.
 *
 * A draft chat has no server id yet: what is picked for it is held here under
 * the draft's own key and written as soon as the chat exists (`adopt`).
 *
 * It describes; it never authorises. The server resolves the model again for
 * every turn.
 */
import { useSyncExternalStore } from 'react'
import { ApiError, apiService, type ChatImageBasePath } from '@/infrastructure/api'
import { authSession } from '@/infrastructure/api/authSession'
import type { ChatModelChoices } from '@/shared/types/llm.types'
import { PickNotSavedError, RETRY_DELAYS_MS, isRefusal } from './modelContext'

/** `llm`: the model that writes the replies. `image`: the model that draws the scene images. */
export type ChatModelKind = 'llm' | 'image'

/** One chat, as this store names it. */
export interface ChatRef {
    basePath: ChatImageBasePath
    /** The chat's server id. Null while it is a draft that the server has not created yet. */
    sessionId: number | null
    /** A draft's own key, unique per composer. Read only while `sessionId` is null. */
    draftKey?: string
    /** The chat's workspace: its writes carry it. */
    workspaceId?: string | null
}

export interface ChatModels {
    /**
     * `known`: the server said what this chat keeps (a draft keeps what was picked here). `loading`: its messages
     * are being read and nothing is known yet. `unknown`: the server did not say; the chat reads as keeping none.
     */
    status: 'known' | 'loading' | 'unknown'
    /** The text model this chat keeps; null when it follows the activity's model. With a pick on its way, it already reads as it will. */
    llmProfileId: string | null
    /** The last answer, while a replacement for this chat is pending. */
    appliedLlmProfileId?: string | null
    /** The image model this chat keeps; null when it follows the account's image default. */
    imageProfileId: string | null
    /** A pick of that kind is on its way to the server. */
    savingLlm: boolean
    savingImage: boolean
}

export interface ChatModelsApi {
    /** Store one model for a chat the server knows, or give it up (`null`). Answers with what the chat keeps now. */
    setChatModel(chat: ChatRef & { sessionId: number }, kind: ChatModelKind, profileId: string | null): Promise<ChatModelChoices>
}

interface Session {
    getSnapshot(): { accountKey: string; authEpoch: number; sessionPhase: string }
    subscribe(listener: () => void): () => void
}

export interface ChatModelsDeps {
    api: ChatModelsApi
    session: Session
    wait: (ms: number) => Promise<void>
}

const UNKNOWN: ChatModels = { status: 'unknown', llmProfileId: null, imageProfileId: null, savingLlm: false, savingImage: false }
/** A draft nobody picked anything for. */
const DRAFT: ChatModels = { ...UNKNOWN, status: 'known' }

/** A chat stores just an intent. Resolve its resource in the corresponding
 * authorized catalog, and inherit a pending account write only when following. */
export function chatSelection(chat: ChatModels, kind: ChatModelKind, accountSaving = false) {
    const profileId = kind === 'llm' ? chat.llmProfileId : chat.imageProfileId
    return {
        profileId, loading: chat.status === 'loading',
        saving: (kind === 'llm' ? chat.savingLlm : chat.savingImage) || (!profileId && accountSaving),
    }
}

interface Pending { profileId: string | null; ticket: number }

interface Entry {
    chat: ChatRef
    /** What the server (or, for a draft, the user) said last. Null until it is known. */
    confirmed: ChatModelChoices | null
    pending: Partial<Record<ChatModelKind, Pending>>
    /** Reads of the chat's messages under way. */
    reads: number
    /** A read came back, with or without the chat's models: from then on "not known" is no longer "being read". */
    answered: boolean
    /** Bumped by every confirmed write: a read that started before one must not put older state back. */
    writes: number
    writing: number
    /** Writes for one chat go out one after another, so each answer is never older than the one before. */
    queue: Promise<unknown>
    view: ChatModels
}

/** The key a chat is held under. A draft and the chat it becomes have different keys. */
export function chatModelKey(chat: ChatRef): string {
    return JSON.stringify([chat.workspaceId ?? null, chat.basePath, chat.sessionId, chat.sessionId === null ? chat.draftKey : null])
}

/**
 * The server answered and asking again changes nothing: a refusal with its reason, or a plain 4xx (the chat is
 * not the caller's). Anything else reached no decision and is asked again.
 */
function answeredNo(error: unknown): boolean {
    return isRefusal(error) || (error instanceof ApiError && error.status >= 400 && error.status < 500
        && error.status !== 408 && error.status !== 429)
}

export function createChatModelsStore(deps: ChatModelsDeps) {
    const listeners = new Set<() => void>()
    const entries = new Map<string, Entry>()
    let { accountKey, authEpoch, sessionPhase } = deps.session.getSnapshot()
    /** Bumped when the account changes: every answer that started before it is dropped. */
    let epoch = 0
    let ticket = 0
    let stopListening: (() => void) | null = null

    function viewOf(entry: Entry): ChatModels {
        const { confirmed, pending } = entry
        return {
            status: confirmed ? 'known' : entry.reads > 0 && !entry.answered ? 'loading' : 'unknown',
            ...(pending.llm ? { appliedLlmProfileId: confirmed?.llm_profile_id ?? null } : {}),
            llmProfileId: pending.llm ? pending.llm.profileId : confirmed?.llm_profile_id ?? null,
            imageProfileId: pending.image ? pending.image.profileId : confirmed?.image_profile_id ?? null,
            savingLlm: !!pending.llm, savingImage: !!pending.image,
        }
    }

    /** Rebuilds what controls of this chat read, and tells them. A chat that reads the same keeps its object. */
    function emit(entry: Entry) {
        const next = viewOf(entry)
        const held = entry.view
        if (next.status === held.status && next.llmProfileId === held.llmProfileId && next.imageProfileId === held.imageProfileId
            && next.appliedLlmProfileId === held.appliedLlmProfileId
            && next.savingLlm === held.savingLlm && next.savingImage === held.savingImage) return
        entry.view = next
        listeners.forEach(listener => listener())
    }

    function entryFor(chat: ChatRef): Entry {
        const key = chatModelKey(chat)
        let entry = entries.get(key)
        if (!entry) {
            entry = { chat, confirmed: null, pending: {}, reads: 0, answered: false, writes: 0, writing: 0, queue: Promise.resolve(), view: UNKNOWN }
            entries.set(key, entry)
        }
        return entry
    }

    /** Drops everything held. An answer still on its way is for what was dropped, and changes nothing. */
    function clear() {
        epoch += 1
        entries.clear()
        listeners.forEach(listener => listener())
    }

    /** Another account: nothing of the previous one may be shown or sent. */
    function syncAccount() {
        const next = deps.session.getSnapshot()
        if (next.accountKey === accountKey && next.authEpoch === authEpoch && next.sessionPhase === sessionPhase) return
        accountKey = next.accountKey
        authEpoch = next.authEpoch
        sessionPhase = next.sessionPhase
        clear()
    }

    function isCurrent(started: number): boolean {
        syncAccount()
        return epoch === started && sessionPhase === 'authenticated'
    }

    /** Runs `request`, repeating it after each wait while the server does not answer. */
    async function answered<T>(request: () => Promise<T>, started: number): Promise<T> {
        for (let attempt = 0; ; attempt += 1) {
            if (!isCurrent(started)) throw new DOMException('Authentication changed', 'AbortError')
            try {
                return await request()
            } catch (error) {
                if (answeredNo(error) || attempt >= RETRY_DELAYS_MS.length || !isCurrent(started)) throw error
                await deps.wait(RETRY_DELAYS_MS[attempt])
            }
        }
    }

    function write(entry: Entry, kind: ChatModelKind, profileId: string | null): Promise<void> {
        const chat = entry.chat as ChatRef & { sessionId: number }
        const started = epoch
        const mine = ticket += 1
        entry.pending[kind] = { profileId, ticket: mine }
        entry.writing += 1
        emit(entry)
        const run = entry.queue.then(() => answered(() => deps.api.setChatModel(chat, kind, profileId), started)).then(choices => {
            if (!isCurrent(started)) return
            entry.confirmed = choices
            entry.writes += 1
        }, error => {
            if (!isCurrent(started)) return
            // The server's own answer is the reason; anything else means it was not reached.
            throw answeredNo(error) ? error : new PickNotSavedError()
        }).finally(() => {
            if (!isCurrent(started)) return
            entry.writing -= 1
            // A later pick of the same kind owns the pending state; this one only stops being shown if it is still the last.
            if (entry.pending[kind]?.ticket === mine) delete entry.pending[kind]
            emit(entry)
        })
        // The queue never rejects: the caller of the pick gets the reason.
        entry.queue = run.catch(() => undefined)
        return run
    }

    function pick(chat: ChatRef, kind: ChatModelKind, profileId: string | null): Promise<void> {
        syncAccount()
        const entry = entryFor(chat)
        if (chat.sessionId === null) {
            // A draft: there is no chat to store it on yet. It is held here and written when the chat exists.
            const held = entry.confirmed ?? { llm_profile_id: null, image_profile_id: null }
            entry.confirmed = kind === 'llm' ? { ...held, llm_profile_id: profileId } : { ...held, image_profile_id: profileId }
            emit(entry)
            return Promise.resolve()
        }
        return write(entry, kind, profileId)
    }

    return {
        subscribe(listener: () => void) {
            listeners.add(listener)
            if (listeners.size === 1) stopListening = deps.session.subscribe(syncAccount)
            return () => {
                listeners.delete(listener)
                if (listeners.size === 0) { stopListening?.(); stopListening = null }
            }
        },

        /** What one chat keeps. The same object until that chat changes. Pure: it is read while rendering. */
        read(chat: ChatRef | null): ChatModels {
            if (!chat) return UNKNOWN
            // What is held belongs to another account until the next call that changes something drops it.
            const owner = deps.session.getSnapshot()
            const mine = owner.accountKey === accountKey && owner.authEpoch === authEpoch && owner.sessionPhase === 'authenticated'
            return (mine ? entries.get(chatModelKey(chat))?.view : undefined) ?? (chat.sessionId === null ? DRAFT : UNKNOWN)
        },

        /**
         * Call before reading a chat's messages, and hand the answer's `model_choices` to the function returned
         * (nothing when the read failed or the server sent no block). A block that is older than a pick made
         * meanwhile is dropped, and "nothing" leaves what is held as it is.
         */
        reading(chat: ChatRef): (choices?: ChatModelChoices) => void {
            syncAccount()
            if (chat.sessionId === null) return () => {}
            const entry = entryFor(chat)
            const started = epoch
            const writesBefore = entry.writes
            entry.reads += 1
            if (!entry.confirmed) emit(entry)
            let done = false
            return choices => {
                if (done || !isCurrent(started)) return
                done = true
                entry.reads -= 1
                entry.answered = true
                // A pick was confirmed, or is being saved, since this read began: its answer is the newer state.
                if (choices && entry.writes === writesBefore && entry.writing === 0) entry.confirmed = choices
                emit(entry)
            }
        },

        /**
         * Store a model for the chat, or give it up (`null`). Shown at once. Rejects with the server's refusal, or
         * with `PickNotSavedError` when it was not reached; either way the view goes back. A draft's pick is only
         * held here and never rejects.
         */
        pick,

        /**
         * A draft became a chat: what was picked for the draft is that chat's now, and is written to the server.
         * A draft nothing was picked for leaves nothing to do. Rejects like `pick`, after every write was answered.
         */
        async adopt(draft: ChatRef, chat: ChatRef & { sessionId: number }): Promise<void> {
            syncAccount()
            const key = chatModelKey(draft)
            const held = entries.get(key)?.confirmed
            entries.delete(key)
            if (!held) return
            const entry = entryFor(chat)
            // A chat created a moment ago keeps nothing of its own yet.
            entry.confirmed ??= { llm_profile_id: null, image_profile_id: null }
            const writes: Promise<void>[] = []
            if (held.llm_profile_id) writes.push(write(entry, 'llm', held.llm_profile_id))
            if (held.image_profile_id) writes.push(write(entry, 'image', held.image_profile_id))
            if (writes.length === 0) emit(entry)
            const results = await Promise.allSettled(writes)
            const failed = results.find((result): result is PromiseRejectedResult => result.status === 'rejected')
            if (failed) throw failed.reason
        },

        /** Forget every chat: each one is read again from its messages. */
        clear,

        /** The draft is gone without becoming a chat: what was picked for it is dropped. */
        forget(draft: ChatRef) {
            if (draft.sessionId !== null) return
            if (entries.delete(chatModelKey(draft))) listeners.forEach(listener => listener())
        },
    }
}

export type ChatModelsStore = ReturnType<typeof createChatModelsStore>

/** The app's one store. */
export const chatModels = createChatModelsStore({
    api: {
        setChatModel: (chat, kind, profileId) => {
            const api = chat.workspaceId ? apiService.withWorkspace(chat.workspaceId) : apiService
            return kind === 'llm' ? api.setChatLlmSelection(chat.basePath, chat.sessionId, profileId)
                : api.setChatImageSelection(chat.basePath, chat.sessionId, profileId)
        },
    },
    session: authSession,
    wait: ms => new Promise(resolve => { setTimeout(resolve, ms) }),
})

/** What one chat keeps for itself, for a control of that chat. `null`: there is no chat. */
export function useChatModels(chat: ChatRef | null, store: ChatModelsStore = chatModels): ChatModels {
    const read = () => store.read(chat)
    return useSyncExternalStore(store.subscribe, read, read)
}
