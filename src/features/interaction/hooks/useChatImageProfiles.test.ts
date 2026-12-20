import { act, renderHook, waitFor } from '@testing-library/react'
import { describe, expect, it, vi } from 'vitest'
import { kreaProfile, passedOverList, personalProfile, userList } from '@/features/imageProfiles/imageProfileFixtures'
import { publishedCardOnly, publishedScene } from '@/test/fixtures/builtinScene'
import { createImageModelsStore } from '@/shared/ai/imageModels'
import { useChatImageProfiles } from './useChatImageProfiles'

const session = { getSnapshot: () => ({ accountKey: 'alice', sessionPhase: 'authenticated' }), subscribe: () => () => {} }
const storeOn = (getImageProfiles: ReturnType<typeof vi.fn>) => createImageModelsStore({
    api: { getImageProfiles, setImagePreference: vi.fn() } as never, session: session as never, now: () => 0,
})

describe('useChatImageProfiles', () => {
    it('reads the chat profiles and the default a turn runs on from the shared list', async () => {
        const read = vi.fn().mockResolvedValue(userList)
        const store = storeOn(read)
        const { result } = renderHook(() => useChatImageProfiles(true, store))
        // A second control on the same page shares the read.
        renderHook(() => useChatImageProfiles(true, store))

        await waitFor(() => expect(result.current.loading).toBe(false))

        expect(result.current.profiles.map(profile => profile.profile_id)).toContain(personalProfile.profile_id)
        expect(result.current.profiles.every(profile => profile.provider === 'fal')).toBe(true)
        // The player's default runs on their own key, which a turn does not carry: the app's is what a turn uses.
        expect(result.current.defaultId).toBe(kreaProfile.profile_id)
        expect(result.current.follows).toBe('recommended')
        expect(read).toHaveBeenCalledTimes(1)
    })

    it('explains the skipped builtin card model without rewriting that preference', async () => {
        const card = publishedCardOnly()
        const scene = publishedScene()
        const read = vi.fn().mockResolvedValue({
            ...userList, items: [card, scene], user_default_profile_id: card.profile_id,
            effective_default_profile_id: card.profile_id, default_problem: null,
            scene_default: { effective_profile_id: scene.profile_id, origin: 'system_default', skipped_profile_id: card.profile_id },
        })
        const store = storeOn(read)
        const { result } = renderHook(() => useChatImageProfiles(true, store))
        await waitFor(() => expect(result.current.defaultId).toBe(scene.profile_id))
        expect(result.current.profiles).toEqual([scene])
        expect(result.current.problem).toEqual({ source: 'user_default', profile_id: card.profile_id, code: 'unsupported_use' })
        expect(store.getSnapshot().list?.user_default_profile_id).toBe(card.profile_id)
        expect(read).toHaveBeenCalledOnce()
    })

    it('waits until images are available', () => {
        const read = vi.fn().mockResolvedValue(userList)
        const store = storeOn(read)
        renderHook(() => useChatImageProfiles(false, store))
        expect(read).not.toHaveBeenCalled()
    })

    it('passes on a default that was passed over', async () => {
        const store = storeOn(vi.fn().mockResolvedValue(passedOverList))
        const { result } = renderHook(() => useChatImageProfiles(true, store))
        await waitFor(() => expect(result.current.loaded).toBe(true))
        expect(result.current.problem).toEqual(passedOverList.default_problem)
        expect(result.current.known).toEqual(passedOverList.items)
    })

    it('tells a server with images off from a failed load, and retries on demand', async () => {
        const off = vi.fn().mockRejectedValue(Object.assign(new Error('Image generation is unavailable.'), { status: 503 }))
        const offStore = storeOn(off)
        const disabled = renderHook(() => useChatImageProfiles(true, offStore))
        await waitFor(() => expect(disabled.result.current.unavailable).toBe(true))
        expect(disabled.result.current.failed).toBe(false)

        const flaky = vi.fn().mockRejectedValueOnce(new Error('network')).mockResolvedValue(userList)
        const flakyStore = storeOn(flaky)
        const { result } = renderHook(() => useChatImageProfiles(true, flakyStore))
        await waitFor(() => expect(result.current.failed).toBe(true))
        act(() => result.current.reload())
        await waitFor(() => expect(result.current.profiles.length).toBeGreaterThan(0))
        expect(flaky).toHaveBeenCalledTimes(2)
    })
})
