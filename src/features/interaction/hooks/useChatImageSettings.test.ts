import { act, renderHook } from '@testing-library/react'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { ApiError } from '@/infrastructure/api'
import { gptProfile, kreaProfile, personalProfile } from '@/features/imageProfiles/imageProfileFixtures'
import { createChatModelsStore, type ChatModelKind, type ChatRef } from '@/shared/ai/chatModels'
import type { ChatModelChoices } from '@/shared/types/llm.types'
import {
    chatImageChoice,
    chatImageSettingsKey,
    readChatImagesEnabled,
    useChatImageSettings,
} from './useChatImageSettings'

beforeEach(() => localStorage.clear())
afterEach(() => vi.restoreAllMocks())

const chat = (sessionId: number): ChatRef => ({ basePath: 'character-chats', sessionId, workspaceId: 'ws-1' })
const draft: ChatRef = { basePath: 'character-chats', sessionId: null, draftKey: 'draft-1', workspaceId: 'ws-1' }

/** The shared store on a server the test answers for. */
function models() {
    const setChatModel = vi.fn<(target: ChatRef & { sessionId: number }, kind: ChatModelKind, profileId: string | null) => Promise<ChatModelChoices>>(
        async (_target, _kind, profileId) => ({ llm_profile_id: null, image_profile_id: profileId }))
    const store = createChatModelsStore({
        api: { setChatModel },
        session: { getSnapshot: () => ({ accountKey: 'user:alice:1', authEpoch: 1, sessionPhase: 'authenticated' }), subscribe: () => () => {} },
        wait: async () => {},
    })
    return { store, setChatModel }
}

describe('useChatImageSettings', () => {
    it('starts with images on and the default profile', () => {
        const { store } = models()
        const { result } = renderHook(() => useChatImageSettings('character', '17', chat(17), store))
        expect(result.current.enabled).toBe(true)
        expect(result.current.profileId).toBeNull()
    })

    it('keeps the switch per chat and per kind, in this browser', () => {
        const { store, setChatModel } = models()
        const { result } = renderHook(() => useChatImageSettings('character', '17', chat(17), store))
        act(() => result.current.setEnabled(false))

        expect(JSON.parse(localStorage.getItem(chatImageSettingsKey('character', '17'))!)).toEqual({ enabled: false })
        // Another adventure has no entry of its own and adventures have no last-used switch yet.
        expect(readChatImagesEnabled('adventure', '17')).toBe(true)
        expect(setChatModel).not.toHaveBeenCalled()
    })

    it('stores the model with the chat on the server, never in this browser', async () => {
        const { store, setChatModel } = models()
        const { result } = renderHook(() => useChatImageSettings('character', '17', chat(17), store))
        await act(() => result.current.setProfileId(gptProfile.profile_id))

        expect(setChatModel).toHaveBeenCalledWith(expect.objectContaining({ basePath: 'character-chats', sessionId: 17 }), 'image', gptProfile.profile_id)
        expect(result.current.profileId).toBe(gptProfile.profile_id)
        expect(localStorage.getItem(chatImageSettingsKey('character', '17'))).toBeNull()
        expect(localStorage.getItem('mw:chat-image:character:default')).toBeNull()

        // Another chat of the same kind does not start from it: a chat that keeps none follows the account default.
        const other = renderHook(() => useChatImageSettings('character', '18', chat(18), store))
        expect(other.result.current.profileId).toBeNull()

        await act(() => result.current.setProfileId(null))
        expect(setChatModel).toHaveBeenLastCalledWith(expect.anything(), 'image', null)
        expect(result.current.profileId).toBeNull()
    })

    it('reads the model the chat\'s messages named', () => {
        const { store } = models()
        store.reading(chat(17))({ llm_profile_id: null, image_profile_id: kreaProfile.profile_id })
        const { result } = renderHook(() => useChatImageSettings('character', '17', chat(17), store))
        expect(result.current.profileId).toBe(kreaProfile.profile_id)
    })

    it('shows the previous model again and gives the reason when the server refuses', async () => {
        const { store, setChatModel } = models()
        store.reading(chat(17))({ llm_profile_id: null, image_profile_id: kreaProfile.profile_id })
        setChatModel.mockRejectedValueOnce(new ApiError(404, 'gone', { code: 'IMAGE_PROFILE_UNAVAILABLE' }))
        const { result } = renderHook(() => useChatImageSettings('character', '17', chat(17), store))
        let failure: unknown
        await act(() => result.current.setProfileId(gptProfile.profile_id).catch((error: unknown) => { failure = error }))
        expect(failure).toMatchObject({ code: 'IMAGE_PROFILE_UNAVAILABLE' })
        expect(result.current).toMatchObject({ profileId: kreaProfile.profile_id, saving: false })
    })

    it('holds a draft chat\'s model in memory and writes it once the chat exists', async () => {
        const { store, setChatModel } = models()
        const { result, rerender } = renderHook(({ id, ref }) => useChatImageSettings('character', id, ref, store),
            { initialProps: { id: null as string | null, ref: draft } })
        act(() => result.current.setEnabled(false))
        await act(() => result.current.setProfileId(kreaProfile.profile_id))
        expect(result.current.profileId).toBe(kreaProfile.profile_id)
        expect(setChatModel).not.toHaveBeenCalled()

        // The draft's server id arrives: the same switch, and the model is now the chat's.
        await act(() => store.adopt(draft, { ...draft, sessionId: 42 }))
        rerender({ id: '42', ref: chat(42) })
        expect(result.current).toMatchObject({ enabled: false, profileId: kreaProfile.profile_id })
        expect(setChatModel).toHaveBeenCalledWith(expect.objectContaining({ sessionId: 42 }), 'image', kreaProfile.profile_id)
    })

    it('re-reads the switch and the model when the chat changes under a mounted composer', () => {
        const { store } = models()
        localStorage.setItem(chatImageSettingsKey('adventure', '1'), JSON.stringify({ enabled: false }))
        localStorage.setItem(chatImageSettingsKey('adventure', '2'), JSON.stringify({ enabled: true }))
        const adventure = (sessionId: number): ChatRef => ({ basePath: 'adventure-sessions', sessionId })
        store.reading(adventure(2))({ llm_profile_id: null, image_profile_id: gptProfile.profile_id })
        const { result, rerender } = renderHook(({ id }) => useChatImageSettings('adventure', String(id), adventure(id), store), { initialProps: { id: 1 } })
        expect(result.current.enabled).toBe(false)
        expect(result.current.profileId).toBeNull()

        rerender({ id: 2 })

        expect(result.current.enabled).toBe(true)
        expect(result.current.profileId).toBe(gptProfile.profile_id)
    })

    it('ignores malformed entries, a model left by an older build, and survives storage that throws', () => {
        const { store } = models()
        localStorage.setItem(chatImageSettingsKey('adventure', '1'), '{"enabled":"yes"}')
        // Written before the model moved to the server: the switch is read, the model is not.
        localStorage.setItem(chatImageSettingsKey('adventure', '2'), JSON.stringify({ enabled: false, profileId: gptProfile.profile_id }))
        expect(readChatImagesEnabled('adventure', '1')).toBe(true)
        expect(readChatImagesEnabled('adventure', '2')).toBe(false)
        const old = renderHook(() => useChatImageSettings('adventure', '2', { basePath: 'adventure-sessions', sessionId: 2 }, store))
        expect(old.result.current).toMatchObject({ enabled: false, profileId: null })

        vi.spyOn(Storage.prototype, 'getItem').mockImplementation(() => { throw new Error('blocked') })
        vi.spyOn(Storage.prototype, 'setItem').mockImplementation(() => { throw new Error('blocked') })
        const { result } = renderHook(() => useChatImageSettings('character', '9', chat(9), store))
        expect(result.current.enabled).toBe(true)
        act(() => result.current.setEnabled(false))
        expect(result.current.enabled).toBe(false)
    })
})

describe('chatImageChoice', () => {
    const profiles = [kreaProfile, gptProfile, personalProfile]

    it('turns images off, or on with the default or a chosen app profile', () => {
        expect(chatImageChoice({ enabled: false, profileId: gptProfile.profile_id }, profiles)).toEqual({ generate: false })
        expect(chatImageChoice({ enabled: true, profileId: null }, profiles)).toEqual({ generate: true })
        expect(chatImageChoice({ enabled: true, profileId: gptProfile.profile_id }, profiles))
            .toEqual({ generate: true, image_profile_id: gptProfile.profile_id })
    })

    it('never sends a profile that is no longer offered', () => {
        expect(chatImageChoice({ enabled: true, profileId: '0b6f1d7e-4f6a-4c55-9a1e-7a3f0c1d2eff' }, profiles)).toEqual({ generate: true })
    })

    it('keeps the chosen profile while the profiles are still loading', () => {
        expect(chatImageChoice({ enabled: true, profileId: gptProfile.profile_id }, null))
            .toEqual({ generate: true, image_profile_id: gptProfile.profile_id })
        expect(chatImageChoice({ enabled: true, profileId: null }, null)).toEqual({ generate: true })
    })

    it('names the provider of a personal profile so its key rides along, never the key itself', () => {
        expect(chatImageChoice({ enabled: true, profileId: personalProfile.profile_id }, profiles))
            .toEqual({ generate: true, image_profile_id: personalProfile.profile_id, byok_provider: 'fal' })
    })
})
