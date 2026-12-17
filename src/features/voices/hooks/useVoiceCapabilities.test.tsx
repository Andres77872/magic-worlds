import { act, renderHook, waitFor } from '@testing-library/react'
import { describe, expect, it, vi } from 'vitest'
import { createVoiceStore } from '@/shared/voice/voiceStore'
import { ELEVENLABS_CAPABILITIES, voiceContext } from '../fixtures'
import { useVoiceCapabilities } from './useVoiceCapabilities'

vi.mock('@/infrastructure/api', () => ({ apiService: {} }))

/** A store over a fake api, for an account that is signed in unless `signedIn` is false. */
function setup(getVoiceContext: ReturnType<typeof vi.fn>, signedIn = true) {
    const state = { accountKey: signedIn ? 'alice' : null, sessionPhase: signedIn ? 'authenticated' : 'signed_out' }
    const session = { getSnapshot: () => state, subscribe: () => () => {} }
    const store = createVoiceStore({ api: { getVoiceContext, listVoiceCatalog: vi.fn() } as never, session, now: () => 1_000_000 })
    return store
}

function deferred<T>() {
    let resolve!: (value: T) => void
    let reject!: (reason: unknown) => void
    const promise = new Promise<T>((res, rej) => { resolve = res; reject = rej })
    return { promise, resolve, reject }
}

describe('useVoiceCapabilities (the shared voice data’s capabilities)', () => {
    it('reads them with the voice context, loading until it answers', async () => {
        const answer = deferred<ReturnType<typeof voiceContext>>()
        const getVoiceContext = vi.fn(() => answer.promise)
        const store = setup(getVoiceContext)
        const { result } = renderHook(() => useVoiceCapabilities({ store }))
        expect(result.current).toMatchObject({ capabilities: null, loading: true, error: false })
        await act(async () => { answer.resolve(voiceContext()) })
        await waitFor(() => expect(result.current.loading).toBe(false))
        expect(result.current).toMatchObject({ capabilities: ELEVENLABS_CAPABILITIES, error: false })
        expect(getVoiceContext).toHaveBeenCalledTimes(1)
    })

    it('shares one read with every other reader on the page', async () => {
        const getVoiceContext = vi.fn().mockResolvedValue(voiceContext())
        const store = setup(getVoiceContext)
        const first = renderHook(() => useVoiceCapabilities({ store }))
        const second = renderHook(() => useVoiceCapabilities({ store }))
        await waitFor(() => expect(first.result.current.capabilities).toBe(ELEVENLABS_CAPABILITIES))
        expect(second.result.current.capabilities).toBe(ELEVENLABS_CAPABILITIES)
        expect(getVoiceContext).toHaveBeenCalledTimes(1)
    })

    it('says a failed read failed, and asks again on retry', async () => {
        const getVoiceContext = vi.fn().mockRejectedValueOnce(new Error('offline')).mockResolvedValue(voiceContext())
        const store = setup(getVoiceContext)
        const { result } = renderHook(() => useVoiceCapabilities({ store }))
        await waitFor(() => expect(result.current.error).toBe(true))
        expect(result.current).toMatchObject({ capabilities: null, loading: false })
        act(() => result.current.retry())
        await waitFor(() => expect(result.current.capabilities).toBe(ELEVENLABS_CAPABILITIES))
        expect(result.current.error).toBe(false)
    })

    it('gives null capabilities when the context carries none (the settings show read-only)', async () => {
        const store = setup(vi.fn().mockResolvedValue(voiceContext({ capabilities: null })))
        const { result } = renderHook(() => useVoiceCapabilities({ store }))
        await waitFor(() => expect(result.current.loading).toBe(false))
        expect(result.current).toMatchObject({ capabilities: null, error: false })
    })

    it('reads nothing while disabled or signed out, and is not loading then', () => {
        const getVoiceContext = vi.fn()
        const disabled = renderHook(() => useVoiceCapabilities({ store: setup(getVoiceContext), enabled: false }))
        expect(disabled.result.current).toMatchObject({ capabilities: null, loading: false })
        const signedOut = renderHook(() => useVoiceCapabilities({ store: setup(getVoiceContext, false) }))
        expect(signedOut.result.current).toMatchObject({ capabilities: null, loading: false })
        expect(getVoiceContext).not.toHaveBeenCalled()
    })
})
