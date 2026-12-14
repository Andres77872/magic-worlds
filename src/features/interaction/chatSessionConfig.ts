/**
 * ChatSessionConfig — the small set of differences between an adventure (multi-card,
 * game-master) chat and a 1:1 character chat. The InteractionCenterPanel chat engine
 * is otherwise identical for both: same socket transport, streaming, TTS/image job
 * polling, edit/regenerate/delete. Everything mode-specific is captured here so the
 * ~700-line engine stays single-sourced.
 */

import type { TFunction } from 'i18next'
import { i18n } from '@/app/i18n'
import type {
    StoredConversationMessage,
    ChatResponseSegment,
    ChatTtsSegmentClip,
    ForwardOption,
    TurnEntry,
} from '../../shared'
import { segmentsToPlainText } from '@/utils/chatSegments'
import type { ApiService } from '../../infrastructure/api'
import { chatModels, type ChatRef } from '@/shared/ai/chatModels'
import type { ChatModelChoices } from '@/shared/types/llm.types'
import { parseGenerations } from './utils/chatImageStore'

export type SessionKind = 'adventure' | 'character'

export interface ChatSessionCopy {
    /** Empty-state heading + body + hint chip shown before the first turn. */
    emptyTitle: string
    emptyBody: string
    emptyHint: string
    /** "Waiting for a response" affordance (when the last turn is the user's). */
    waitingTitle: string
    waitingHint: string
    /** Composer input placeholder. */
    placeholder: string
    /** Streaming hint shown under the composer. */
    loadingHint: string
    /** Confirmation copy for the Reset button. */
    resetConfirm: string
}

/**
 * Workspace R1: the session's own workspace and a client scoped to it (see
 * `useSessionWorkspace`). History, edits, media polls and recovery reads of a
 * running session always use it, never a workspace selected later.
 */
export interface ChatSessionScope {
    workspaceId: string
    api: ApiService
}

export interface ChatSessionConfig extends ChatSessionScope {
    kind: SessionKind
    /** WS path segment — must match the backend route ('adventure-sessions' | 'character-chats'). */
    basePath: string
    /** Load + normalize the conversation turns for a session id. */
    loadTurns: (sessionId: number) => Promise<TurnEntry[]>
    /** Update one stored message, then return the authoritative history. */
    updateMessage: (sessionId: number, messageId: number, content: string) => Promise<TurnEntry[]>
    /** Delete one stored message, then return the authoritative history. */
    deleteMessage: (sessionId: number, messageId: number) => Promise<TurnEntry[]>
    /** Make one stored version of the latest reply the active one, then return the authoritative history. */
    selectReply: (sessionId: number, messageId: number) => Promise<TurnEntry[]>
    /** Clear all stored messages, then return the authoritative history. */
    clearMessages: (sessionId: number) => Promise<TurnEntry[]>
    /** Label shown on AI turns ("Game Master" or the character's name). */
    aiLabel: string
    /** Render the suggested-replies (forwardOptions) UI. */
    showForwardOptions: boolean
    /** Render per-turn generated images. */
    showImages: boolean
    /** localStorage prefix for the auto-narrate toggle (namespaced per kind to avoid id collisions). */
    autoNarrateKeyPrefix: string
    copy: ChatSessionCopy
}

function record(value: unknown): Record<string, unknown> {
    return value && typeof value === 'object' && !Array.isArray(value)
        ? value as Record<string, unknown>
        : {}
}

const SEGMENT_KINDS: ReadonlySet<unknown> = new Set(['narrator', 'speech', 'thought'])

/** The stored response segments the chat can show; entries it cannot read are left out. */
function readSegments(value: unknown): ChatResponseSegment[] | undefined {
    if (!Array.isArray(value)) return undefined
    return value.filter((segment): segment is ChatResponseSegment => {
        const entry = record(segment)
        return SEGMENT_KINDS.has(entry.kind) && typeof entry.content === 'string'
    })
}

/**
 * Project durable conversation rows into the view model consumed by the chat UI.
 *
 * A failed or stopped reply never reaches the model (`metadata.interrupted`).
 * When the server kept the text the reader saw of it (`metadata.partial`), its
 * segments come back like a completed reply's, for the transcript to show it
 * marked incomplete.
 */
export function storedMessagesToTurns(messages: StoredConversationMessage[]): TurnEntry[] {
    return [...messages]
        .sort((left, right) => left.sequence_no - right.sequence_no)
        .map((message) => {
            const metadata = record(message.metadata)
            const turnMetadata = record(metadata.turn_metadata)
            const voiceMeta = record(metadata.voice)
            const callSessionId = typeof message.call?.voice_session_id === 'string' && message.call.voice_session_id.trim()
                ? message.call.voice_session_id.trim()
                : typeof voiceMeta.voice_session_id === 'string' && voiceMeta.voice_session_id.trim()
                    ? voiceMeta.voice_session_id.trim()
                    : undefined
            const ttsSegmentsValue = record(metadata.tts_segments)
            const ttsSegments = Object.values(ttsSegmentsValue)
                .filter((value): value is ChatTtsSegmentClip => Boolean(value && typeof value === 'object'))
                .map((clip) => {
                    const url = clip.url ?? (typeof clip.audio_url === 'string' && clip.audio_url ? clip.audio_url : undefined)
                    return url && !clip.url ? { ...clip, url } : clip
                })
                .sort((left, right) => left.segment_index - right.segment_index)
            const segments = readSegments(metadata.response_segments)
            const displayText = typeof metadata.response_display_text === 'string'
                ? metadata.response_display_text.trim()
                : ''
            const forwardOptions = Array.isArray(turnMetadata.forwardOptions)
                ? turnMetadata.forwardOptions as ForwardOption[]
                : undefined
            const imagePrompt = typeof turnMetadata.imagePrompt === 'string'
                ? turnMetadata.imagePrompt
                : undefined

            // Every image job of the reply, from the image_job table. Null means the server could not read
            // them (not "none"): the chat keeps what it shows and reads the message's own list again.
            const imageGenerations = message.role === 'assistant' ? parseGenerations(message.image_generations, message.message_id) : null
            const imageGenerationsUnavailable = message.role === 'assistant' && message.image_generations === null

            const interrupted = message.role === 'assistant' && (message.status === 'interrupted' || message.status === 'failed')
            return {
                id: String(message.message_id),
                type: message.role === 'assistant' ? 'ai' : message.role,
                content: metadata.response_format === 'mw_json_segments_v1' ? segmentsToPlainText(segments) : displayText || message.content,
                timestamp: message.completed_at ?? message.updated_at ?? message.created_at,
                metadata: interrupted ? { ...metadata, interrupted: true } : metadata,
                isStreaming: message.status === 'pending' || message.status === 'streaming',
                turnId: message.turn_id,
                ...(message.role === 'assistant' ? { assistantMessageId: message.message_id } : {}),
                ...(segments?.length ? { segments } : {}),
                ...(forwardOptions?.length ? { forwardOptions } : {}),
                ...(imagePrompt ? { imagePrompt } : {}),
                ...(imageGenerations?.length ? { imageGenerations } : {}),
                ...(imageGenerationsUnavailable ? { imageGenerationsUnavailable } : {}),
                ...(ttsSegments.length ? { ttsSegments } : {}),
                ...(callSessionId ? { call: { voiceSessionId: callSessionId } } : {}),
            } satisfies TurnEntry & { forwardOptions?: ForwardOption[] }
        })
}

/**
 * Reads a chat's messages and hands the models the chat keeps for itself (`model_choices`) to the shared store,
 * which every model control of that chat reads. A read that fails, or an answer without the block, leaves what
 * the store holds as it is.
 */
async function readHistory<T extends { model_choices?: ChatModelChoices }>(chat: ChatRef, read: () => Promise<T>): Promise<T> {
    const done = chatModels.reading(chat)
    try {
        const history = await read()
        done(history.model_choices)
        return history
    } catch (error) {
        done()
        throw error
    }
}

export function adventureChatConfig({ workspaceId, api }: ChatSessionScope): ChatSessionConfig {
    return {
        workspaceId,
        api,
        kind: 'adventure',
        basePath: 'adventure-sessions',
        loadTurns: async (sessionId) => {
            const history = await readHistory({ basePath: 'adventure-sessions', sessionId, workspaceId }, () => api.getAdventureSessionMessages(sessionId))
            return storedMessagesToTurns(history.messages)
        },
        updateMessage: async (sessionId, messageId, content) => {
            await api.updateAdventureSessionMessage(sessionId, messageId, content)
            const history = await readHistory({ basePath: 'adventure-sessions', sessionId, workspaceId }, () => api.getAdventureSessionMessages(sessionId))
            return storedMessagesToTurns(history.messages)
        },
        deleteMessage: async (sessionId, messageId) => {
            await api.deleteAdventureSessionMessage(sessionId, messageId)
            const history = await readHistory({ basePath: 'adventure-sessions', sessionId, workspaceId }, () => api.getAdventureSessionMessages(sessionId))
            return storedMessagesToTurns(history.messages)
        },
        selectReply: async (sessionId, messageId) => {
            await api.activateAdventureSessionMessage(sessionId, messageId)
            const history = await readHistory({ basePath: 'adventure-sessions', sessionId, workspaceId }, () => api.getAdventureSessionMessages(sessionId))
            return storedMessagesToTurns(history.messages)
        },
        clearMessages: async (sessionId) => {
            await api.clearAdventureSessionMessages(sessionId)
            const history = await readHistory({ basePath: 'adventure-sessions', sessionId, workspaceId }, () => api.getAdventureSessionMessages(sessionId))
            return storedMessagesToTurns(history.messages)
        },
        aiLabel: 'Game Master',
        showForwardOptions: true,
        showImages: true,
        autoNarrateKeyPrefix: 'mw:autonarrate:adv:',
        copy: {
            emptyTitle: 'Welcome to your adventure',
            emptyBody: 'Your Game Master narrates the world; describe what your persona does. What will your first action be?',
            emptyHint: 'Be descriptive in your actions to create a more immersive experience.',
            waitingTitle: 'Waiting for Game Master response',
            waitingHint: 'Click to generate an AI response (optional)',
            placeholder: 'What do you do next?',
            loadingHint: 'The Game Master is weaving the tale…',
            resetConfirm: 'Start this adventure over? All story turns will be cleared — your cast, world, and persona are kept.',
        },
    }
}

export function characterChatConfig(
    { workspaceId, api }: ChatSessionScope,
    characterName: string,
    opts?: { group?: boolean; t?: TFunction },
): ChatSessionConfig {
    const t = opts?.t ?? i18n.t
    const name = characterName?.trim() || t('characterChat.fallbackTitle')
    const subject = opts?.group ? t('characterChat.conversation.group') : name
    return {
        workspaceId,
        api,
        kind: 'character',
        basePath: 'character-chats',
        loadTurns: async (sessionId) => {
            const history = await readHistory({ basePath: 'character-chats', sessionId, workspaceId }, () => api.getCharacterChatMessages(sessionId))
            return storedMessagesToTurns(history.messages)
        },
        updateMessage: async (sessionId, messageId, content) => {
            await api.updateCharacterChatMessage(sessionId, messageId, content)
            const history = await readHistory({ basePath: 'character-chats', sessionId, workspaceId }, () => api.getCharacterChatMessages(sessionId))
            return storedMessagesToTurns(history.messages)
        },
        deleteMessage: async (sessionId, messageId) => {
            await api.deleteCharacterChatMessage(sessionId, messageId)
            const history = await readHistory({ basePath: 'character-chats', sessionId, workspaceId }, () => api.getCharacterChatMessages(sessionId))
            return storedMessagesToTurns(history.messages)
        },
        selectReply: async (sessionId, messageId) => {
            await api.activateCharacterChatMessage(sessionId, messageId)
            const history = await readHistory({ basePath: 'character-chats', sessionId, workspaceId }, () => api.getCharacterChatMessages(sessionId))
            return storedMessagesToTurns(history.messages)
        },
        clearMessages: async (sessionId) => {
            await api.clearCharacterChatMessages(sessionId)
            const history = await readHistory({ basePath: 'character-chats', sessionId, workspaceId }, () => api.getCharacterChatMessages(sessionId))
            return storedMessagesToTurns(history.messages)
        },
        aiLabel: name,
        showForwardOptions: true,
        showImages: true,
        autoNarrateKeyPrefix: 'mw:autonarrate:char:',
        copy: {
            emptyTitle: t(opts?.group ? 'characterChat.conversation.groupTitle' : 'characterChat.conversation.title', { name }),
            emptyBody: t('characterChat.conversation.start', { name }),
            emptyHint: t(opts?.group ? 'characterChat.conversation.groupHint' : 'characterChat.conversation.hint'),
            waitingTitle: t('characterChat.conversation.waiting', { name: subject }),
            waitingHint: t('characterChat.conversation.generate'),
            placeholder: t(opts?.group ? 'characterChat.conversation.groupPlaceholder' : 'characterChat.conversation.placeholder', { name }),
            loadingHint: t('characterChat.conversation.responding', { name: subject }),
            resetConfirm: t('characterChat.conversation.reset', { name }),
        },
    }
}
