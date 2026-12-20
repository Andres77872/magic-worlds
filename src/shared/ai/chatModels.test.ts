import { describe, expect, it, vi } from 'vitest'
import { ApiError } from '@/infrastructure/api'
import { parseAiContext } from '@/infrastructure/api/aiContext'
import memberWire from '@/test/fixtures/aiContext.member.json'
import type { ChatModelChoices } from '@/shared/types/llm.types'
import { chatModelKey, createChatModelsStore, type ChatModelKind, type ChatRef } from './chatModels'
import { PickNotSavedError, toPick, withPendingPicks, type ModelContextSnapshot } from './modelContext'
import { readChatModelChoice, readModelChoice } from './useModelChoice'

const A = '11111111-1111-4111-8111-111111111111'
const B = '22222222-2222-4222-8222-222222222222'
const IMAGE = '33333333-3333-4333-8333-333333333333'
const chat: ChatRef & { sessionId: number } = { basePath: 'character-chats', sessionId: 7, workspaceId: 'ws-1' }
const draft: ChatRef = { basePath: 'character-chats', sessionId: null, draftKey: 'draft-a', workspaceId: 'ws-1' }
const none: ChatModelChoices = { llm_profile_id: null, image_profile_id: null }
const network = () => new TypeError('Failed to fetch')
const refusal = (code = 'PROFILE_INCOMPATIBLE') => new ApiError(422, code, { code })

/** A store on a controllable account and server. */
function harness() {
    const setChatModel = vi.fn<(target: ChatRef & { sessionId: number }, kind: ChatModelKind, profileId: string | null) => Promise<ChatModelChoices>>()
    const session = { accountKey: 'user:alice:1', authEpoch: 1, sessionPhase: 'authenticated', listeners: new Set<() => void>() }
    const waits: number[] = []
    const store = createChatModelsStore({
        api: { setChatModel },
        session: { getSnapshot: () => session, subscribe: listener => { session.listeners.add(listener); return () => session.listeners.delete(listener) } },
        wait: async ms => { waits.push(ms) },
    })
    let changes = 0
    const stop = store.subscribe(() => { changes += 1 })
    const settle = async () => { for (let turn = 0; turn < 16; turn += 1) await Promise.resolve() }
    return {
        store, setChatModel, waits, settle, stop,
        changes: () => changes,
        switchAccount: (accountKey: string) => { session.accountKey = accountKey; session.listeners.forEach(listener => listener()) },
    }
}

/** A promise the test resolves by hand, to hold a request open. */
function held<T>() {
    let resolve!: (value: T) => void
    let reject!: (reason: unknown) => void
    const promise = new Promise<T>((yes, no) => { resolve = yes; reject = no })
    return { promise, resolve, reject }
}

describe('what a chat keeps', () => {
    it('is not known until its messages say, and is being read while they load', () => {
        const { store } = harness()
        expect(store.read(chat)).toMatchObject({ status: 'unknown', llmProfileId: null, imageProfileId: null })
        const done = store.reading(chat)
        expect(store.read(chat).status).toBe('loading')
        done({ llm_profile_id: A, image_profile_id: IMAGE })
        expect(store.read(chat)).toEqual({ status: 'known', llmProfileId: A, imageProfileId: IMAGE, savingLlm: false, savingImage: false })
    })

    it('leaves what it holds alone when a read fails or the server sends no block', () => {
        const { store } = harness()
        store.reading(chat)({ llm_profile_id: A, image_profile_id: null })
        // "Not said" is never "the chat keeps none".
        store.reading(chat)()
        store.reading(chat)(undefined)
        expect(store.read(chat)).toMatchObject({ status: 'known', llmProfileId: A })
    })

    it('reads a chat the server never described as keeping none, without a loading state on every later read', () => {
        const { store } = harness()
        store.reading(chat)()
        expect(store.read(chat).status).toBe('unknown')
        store.reading(chat)
        expect(store.read(chat).status).toBe('unknown')
    })

    it('keeps one object per chat until that chat changes', () => {
        const { store, changes } = harness()
        store.reading(chat)(none)
        const first = store.read(chat)
        const before = changes()
        // The same answer again, and another chat changing, are not a change of this one.
        store.reading(chat)(none)
        store.reading({ ...chat, sessionId: 8 })({ llm_profile_id: B, image_profile_id: null })
        expect(store.read(chat)).toBe(first)
        // Only the other chat told its controls anything: being read, then known.
        expect(changes()).toBe(before + 2)
    })

    it('keeps an adventure and a character chat with the same id apart', () => {
        const { store } = harness()
        store.reading(chat)({ llm_profile_id: A, image_profile_id: null })
        expect(chatModelKey(chat)).not.toBe(chatModelKey({ ...chat, basePath: 'adventure-sessions' }))
        expect(store.read({ ...chat, basePath: 'adventure-sessions' }).llmProfileId).toBeNull()
    })
})

describe('picking', () => {
    it('keeps a late response in its own workspace, including when the session number is reused', () => {
        const { store } = harness()
        const other = { ...chat, workspaceId: 'ws-2' }
        const finish = store.reading(chat)
        store.reading(other)({ llm_profile_id: null, image_profile_id: A })
        finish({ llm_profile_id: A, image_profile_id: null })
        expect(store.read(other)).toMatchObject({ llmProfileId: null, imageProfileId: A })
        expect(store.read(chat)).toMatchObject({ llmProfileId: A, imageProfileId: null })
    })

    it('shows a pick at once and confirms it with the server\'s answer', async () => {
        const { store, setChatModel, settle } = harness()
        store.reading(chat)(none)
        const answer = held<ChatModelChoices>()
        setChatModel.mockReturnValueOnce(answer.promise)
        const saved = store.pick(chat, 'llm', A)
        expect(store.read(chat)).toMatchObject({ llmProfileId: A, savingLlm: true, savingImage: false })
        await settle()
        expect(setChatModel).toHaveBeenCalledWith(expect.objectContaining({ basePath: 'character-chats', sessionId: 7, workspaceId: 'ws-1' }), 'llm', A)

        answer.resolve({ llm_profile_id: A, image_profile_id: null })
        await saved
        expect(store.read(chat)).toEqual({ status: 'known', llmProfileId: A, imageProfileId: null, savingLlm: false, savingImage: false })
    })

    it('gives a pick up with null', async () => {
        const { store, setChatModel } = harness()
        store.reading(chat)({ llm_profile_id: A, image_profile_id: null })
        setChatModel.mockResolvedValueOnce(none)
        await store.pick(chat, 'llm', null)
        expect(setChatModel).toHaveBeenCalledWith(expect.anything(), 'llm', null)
        expect(store.read(chat).llmProfileId).toBeNull()
    })

    it('goes back and gives the server\'s reason when the pick is refused', async () => {
        const { store, setChatModel, waits } = harness()
        store.reading(chat)({ llm_profile_id: A, image_profile_id: null })
        setChatModel.mockRejectedValueOnce(refusal('PROFILE_UNAVAILABLE'))
        await expect(store.pick(chat, 'llm', B)).rejects.toMatchObject({ code: 'PROFILE_UNAVAILABLE' })
        expect(store.read(chat)).toMatchObject({ llmProfileId: A, savingLlm: false })
        // A refusal is an answer: it is not asked again.
        expect(setChatModel).toHaveBeenCalledTimes(1)
        expect(waits).toEqual([])
    })

    it('does not ask again when the chat is not the caller\'s', async () => {
        const { store, setChatModel } = harness()
        setChatModel.mockRejectedValueOnce(new ApiError(404, 'Not found'))
        await expect(store.pick(chat, 'llm', A)).rejects.toBeInstanceOf(ApiError)
        expect(setChatModel).toHaveBeenCalledTimes(1)
        expect(store.read(chat).llmProfileId).toBeNull()
    })

    it('asks again after 1, 2 and 4 seconds, then says the pick was not saved', async () => {
        const { store, setChatModel, waits } = harness()
        store.reading(chat)({ llm_profile_id: A, image_profile_id: null })
        setChatModel.mockRejectedValue(network())
        await expect(store.pick(chat, 'llm', B)).rejects.toBeInstanceOf(PickNotSavedError)
        expect(setChatModel).toHaveBeenCalledTimes(4)
        expect(waits).toEqual([1_000, 2_000, 4_000])
        expect(store.read(chat)).toMatchObject({ llmProfileId: A, savingLlm: false })
    })

    it('saves a pick that reaches the server on a later try', async () => {
        const { store, setChatModel } = harness()
        setChatModel.mockRejectedValueOnce(network()).mockResolvedValueOnce({ llm_profile_id: B, image_profile_id: null })
        await store.pick(chat, 'llm', B)
        expect(store.read(chat)).toMatchObject({ status: 'known', llmProfileId: B })
    })

    it('sends the picks of one chat one after another, and the last one stands', async () => {
        const { store, setChatModel, settle } = harness()
        store.reading(chat)(none)
        const first = held<ChatModelChoices>()
        setChatModel.mockReturnValueOnce(first.promise).mockResolvedValueOnce({ llm_profile_id: B, image_profile_id: null })
        const one = store.pick(chat, 'llm', A)
        const two = store.pick(chat, 'llm', B)
        await settle()
        expect(setChatModel).toHaveBeenCalledTimes(1)
        expect(store.read(chat).llmProfileId).toBe(B)

        first.resolve({ llm_profile_id: A, image_profile_id: null })
        await Promise.all([one, two])
        expect(setChatModel).toHaveBeenCalledTimes(2)
        expect(store.read(chat)).toMatchObject({ llmProfileId: B, savingLlm: false })
    })

    it('serializes text and scene on the same document while an unrelated workspace advances', async () => {
        const { store, setChatModel, settle } = harness()
        const other = { ...chat, workspaceId: 'another-space' }
        store.reading(chat)(none)
        store.reading(other)(none)
        const first = held<ChatModelChoices>()
        setChatModel.mockReturnValueOnce(first.promise)
            .mockResolvedValueOnce({ llm_profile_id: B, image_profile_id: null })
            .mockResolvedValueOnce({ llm_profile_id: A, image_profile_id: IMAGE })
        const text = store.pick(chat, 'llm', A)
        const image = store.pick(chat, 'image', IMAGE)
        await store.pick(other, 'llm', B)
        await settle()
        expect(setChatModel.mock.calls.map(([, kind]) => kind)).toEqual(['llm', 'llm'])
        expect(store.read(chat)).toMatchObject({ llmProfileId: A, imageProfileId: IMAGE, savingImage: true })
        first.resolve({ llm_profile_id: A, image_profile_id: null })
        await Promise.all([text, image])
        expect(setChatModel).toHaveBeenLastCalledWith(expect.anything(), 'image', IMAGE)
        expect(store.read(chat)).toMatchObject({ llmProfileId: A, imageProfileId: IMAGE, savingImage: false })
        expect(store.read(other)).toMatchObject({ llmProfileId: B, imageProfileId: null })
    })

    it('holds the text and the image model apart', async () => {
        const { store, setChatModel } = harness()
        store.reading(chat)({ llm_profile_id: A, image_profile_id: null })
        setChatModel.mockResolvedValueOnce({ llm_profile_id: A, image_profile_id: IMAGE })
        await store.pick(chat, 'image', IMAGE)
        expect(setChatModel).toHaveBeenCalledWith(expect.anything(), 'image', IMAGE)
        expect(store.read(chat)).toMatchObject({ llmProfileId: A, imageProfileId: IMAGE })
    })

    it('drops a messages answer that is older than a pick made meanwhile', async () => {
        const { store, setChatModel } = harness()
        store.reading(chat)(none)
        const done = store.reading(chat)
        setChatModel.mockResolvedValueOnce({ llm_profile_id: A, image_profile_id: null })
        await store.pick(chat, 'llm', A)
        // The read began before the pick: its block still says the chat keeps none.
        done(none)
        expect(store.read(chat).llmProfileId).toBe(A)
    })
})

describe('a draft chat', () => {
    it('holds its picks in memory and sends nothing', async () => {
        const { store, setChatModel } = harness()
        expect(store.read(draft)).toMatchObject({ status: 'known', llmProfileId: null })
        await store.pick(draft, 'llm', A)
        await store.pick(draft, 'image', IMAGE)
        expect(store.read(draft)).toMatchObject({ status: 'known', llmProfileId: A, imageProfileId: IMAGE, savingLlm: false })
        expect(store.read({ ...draft, draftKey: 'draft-b' }).llmProfileId).toBeNull()
        expect(setChatModel).not.toHaveBeenCalled()
    })

    it('writes what was picked as soon as the chat exists, and reads as that chat\'s from then on', async () => {
        const { store, setChatModel } = harness()
        await store.pick(draft, 'llm', A)
        await store.pick(draft, 'image', IMAGE)
        const text = held<ChatModelChoices>()
        setChatModel.mockReturnValueOnce(text.promise).mockResolvedValueOnce({ llm_profile_id: A, image_profile_id: IMAGE })

        const adopted = store.adopt(draft, chat)
        // The first turn is sent before the server answered: the chat already reads as keeping the model.
        expect(store.read(chat)).toMatchObject({ status: 'known', llmProfileId: A, imageProfileId: IMAGE, savingLlm: true, savingImage: true })
        expect(store.read(draft).llmProfileId).toBeNull()

        text.resolve({ llm_profile_id: A, image_profile_id: null })
        await adopted
        expect(setChatModel.mock.calls.map(([target, kind, id]) => [target.sessionId, kind, id])).toEqual([[7, 'llm', A], [7, 'image', IMAGE]])
        expect(store.read(chat)).toEqual({ status: 'known', llmProfileId: A, imageProfileId: IMAGE, savingLlm: false, savingImage: false })
    })

    it('leaves a chat alone when nothing was picked for its draft', async () => {
        const { store, setChatModel } = harness()
        await store.adopt(draft, chat)
        expect(setChatModel).not.toHaveBeenCalled()
        // What the chat keeps is still the server's to say.
        expect(store.read(chat).status).toBe('unknown')
    })

    it('gives the reason when a model picked for the draft cannot be stored', async () => {
        const { store, setChatModel } = harness()
        await store.pick(draft, 'llm', A)
        setChatModel.mockRejectedValueOnce(refusal('PROFILE_INCOMPATIBLE'))
        await expect(store.adopt(draft, chat)).rejects.toMatchObject({ code: 'PROFILE_INCOMPATIBLE' })
        expect(store.read(chat)).toMatchObject({ status: 'known', llmProfileId: null, savingLlm: false })
    })

    it('forgets a draft that never became a chat', async () => {
        const { store } = harness()
        await store.pick(draft, 'llm', A)
        store.forget(draft)
        expect(store.read(draft).llmProfileId).toBeNull()
    })
})

describe('another account', () => {
    it('shows and sends nothing of the previous one', async () => {
        const { store, setChatModel, switchAccount, settle } = harness()
        store.reading(chat)({ llm_profile_id: A, image_profile_id: null })
        await store.pick(draft, 'llm', B)
        const answer = held<ChatModelChoices>()
        setChatModel.mockReturnValueOnce(answer.promise)
        const saved = store.pick(chat, 'llm', B)
        await settle()

        switchAccount('user:bob:1')
        expect(store.read(chat)).toMatchObject({ status: 'unknown', llmProfileId: null, savingLlm: false })
        expect(store.read(draft).llmProfileId).toBeNull()

        // The previous account's answer lands late: it changes nothing here.
        answer.resolve({ llm_profile_id: B, image_profile_id: null })
        await saved
        expect(store.read(chat)).toMatchObject({ status: 'unknown', llmProfileId: null })
    })

    it('drops a messages answer that was asked for by the previous account', () => {
        const { store, switchAccount } = harness()
        const done = store.reading(chat)
        switchAccount('user:bob:1')
        done({ llm_profile_id: A, image_profile_id: null })
        expect(store.read(chat).llmProfileId).toBeNull()
    })
})

describe('what a chat runs on', () => {
    const member = parseAiContext(JSON.parse(JSON.stringify(memberWire)))
    const ready: ModelContextSnapshot = { accountKey: 'user:alice:1', context: member, status: 'ready', offline: false, saving: new Set() }
    // In the fixture adventure chats run on the caller's pick for them.
    const activity = readModelChoice(ready, 'chat_adventure')
    const other = [...activity.app, ...activity.own].find(model => model.profile_id !== activity.current?.profile_id)!
    const keeps = (llmProfileId: string | null, more: Partial<ReturnType<ReturnType<typeof harness>['store']['read']>> = {}) =>
        ({ status: 'known' as const, llmProfileId, imageProfileId: null, savingLlm: false, savingImage: false, ...more })

    it('follows the activity while the chat keeps no model of its own', () => {
        const reading = readChatModelChoice(ready, 'chat_adventure', keeps(null))
        expect(reading.status).toBe('ready')
        expect(reading.current).toBe(activity.current)
        expect(reading.pickedId).toBeNull()
        // Giving up leads to what every chat of this kind runs on.
        expect(reading.fallback?.model).toBe(activity.current)
    })

    it('runs on the chat\'s own model, whatever the activity is on', () => {
        const reading = readChatModelChoice(ready, 'chat_adventure', keeps(other.profile_id))
        expect(reading.current).toBe(other)
        expect(reading.origin).toBe('pick')
        expect(reading.pickedId).toBe(other.profile_id)
        expect(reading.fallback?.model).toBe(activity.current)
        // The activity's own reading is untouched.
        expect(readModelChoice(ready, 'chat_adventure').current).toBe(activity.current)
    })

    it('runs on its own model where the activity itself has stopped, and shows the activity\'s stop when it keeps none', () => {
        // Character chats are set to a model whose context is too small for them.
        const tiny = member.models.find(model => model.name === 'App tiny')!
        const halted = { ...ready, context: withPendingPicks(member, new Map([['chat_character', toPick(tiny.profile_id)]])) }
        const stopped = readModelChoice(halted, 'chat_character')
        expect(stopped.current).toBeNull()
        const fits = [...stopped.app, ...stopped.own][0]
        expect(readChatModelChoice(halted, 'chat_character', keeps(fits.profile_id))).toMatchObject({ current: fits, problem: null })
        // Giving the chat's model up leads to a choice that cannot run: the row says why.
        expect(readChatModelChoice(halted, 'chat_character', keeps(fits.profile_id)).fallback?.refusal).toMatchObject({ code: stopped.problem!.code })
        expect(readChatModelChoice(halted, 'chat_character', keeps(null)).problem).toEqual(stopped.problem)
    })

    it('stops on a chat model that is gone, and names the way back', () => {
        const gone = '99999999-9999-4999-8999-999999999999'
        const reading = readChatModelChoice(ready, 'chat_adventure', keeps(gone))
        expect(reading.current).toBeNull()
        expect(reading.problem).toMatchObject({ code: 'PROFILE_UNAVAILABLE', profile_id: gone, source: 'user_feature' })
        expect(reading.fallback?.model).toBe(activity.current)
    })

    it('names no model while the chat\'s own choice is still being read', () => {
        expect(readChatModelChoice(ready, 'chat_adventure', keeps(null, { status: 'loading' })).status).toBe('loading')
        // A chat the server did not describe reads as following the activity.
        expect(readChatModelChoice(ready, 'chat_adventure', keeps(null, { status: 'unknown' })).current).toBe(activity.current)
    })

    it('says a pick is being saved for the chat, or for the activity it follows', () => {
        expect(readChatModelChoice(ready, 'chat_adventure', keeps(other.profile_id, { savingLlm: true })).saving).toBe(true)
        const savingActivity: ModelContextSnapshot = { ...ready, saving: new Set(['chat_adventure']) }
        expect(readChatModelChoice(savingActivity, 'chat_adventure', keeps(null)).saving).toBe(true)
        // A chat with its own model does not change with the activity.
        expect(readChatModelChoice(savingActivity, 'chat_adventure', keeps(other.profile_id)).saving).toBe(false)
    })
})

it('drops a chat write queued under another login after the last subscriber leaves', async () => {
    const { store, setChatModel, settle, stop, switchAccount } = harness()
    const answer = held<ChatModelChoices>()
    setChatModel.mockReturnValueOnce(answer.promise)
    const first = store.pick(chat, 'llm', A)
    await settle()
    const second = store.pick(chat, 'image', IMAGE)
    stop()
    switchAccount('user:bob:2')
    answer.resolve(none)
    await Promise.all([first, second])
    expect(setChatModel).toHaveBeenCalledTimes(1)
})
