import { act, renderHook } from '@testing-library/react'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { i18n } from '@/app/i18n'
import type { AudioClipCache } from '@/shared/voice/audioClipCache'
import { useSamplePlayer } from './useSamplePlayer'

vi.mock('@/infrastructure/api', () => ({ apiService: {} }))

function deferred<T>() {
    let resolve!: (value: T) => void
    let reject!: (reason: unknown) => void
    const promise = new Promise<T>((res, rej) => { resolve = res; reject = rej })
    return { promise, resolve, reject }
}

const ELDRIN = '/voices/catalog/vk_eldrin/preview.mp3'
const MAREN = '/voices/catalog/vk_maren/preview.mp3'

let objectUrls = 0
const created: string[] = []
const revoked: string[] = []

beforeEach(() => {
    objectUrls = 0
    created.length = 0
    revoked.length = 0
    Object.assign(URL, {
        createObjectURL: vi.fn(() => {
            const url = `blob:sample-${++objectUrls}`
            created.push(url)
            return url
        }),
        revokeObjectURL: vi.fn((url: string) => { revoked.push(url) }),
    })
})

afterEach(() => vi.restoreAllMocks())

function cacheOf(get: (url: string) => Promise<Blob>): AudioClipCache {
    return { get: vi.fn(get), has: vi.fn(() => false), forget: vi.fn(), size: vi.fn(() => 0) }
}

const blob = () => new Blob(['audio'], { type: 'audio/mpeg' })

describe('useSamplePlayer', () => {
    it('loads a sample from the clip cache, then plays it with its own object URL', async () => {
        const answer = deferred<Blob>()
        const cache = cacheOf(() => answer.promise)
        const { result } = renderHook(() => useSamplePlayer(cache))

        act(() => { void result.current.play(ELDRIN, { title: 'Eldrin', gainDb: -6 }) })
        expect(result.current).toMatchObject({ loading: true, loadingUrl: ELDRIN, clip: null })

        await act(async () => answer.resolve(blob()))
        expect(cache.get).toHaveBeenCalledWith(ELDRIN)
        expect(result.current.loading).toBe(false)
        expect(result.current.clip).toMatchObject({ src: 'blob:sample-1', sampleUrl: ELDRIN, title: 'Eldrin' })
        // −6 dB of catalog attenuation plays at about half the amplitude.
        expect(result.current.clip!.volume).toBeGreaterThan(0.45)
        expect(result.current.clip!.volume).toBeLessThan(0.55)
    })

    it('plays one sample at a time: the latest press wins', async () => {
        const first = deferred<Blob>()
        const second = deferred<Blob>()
        const cache = cacheOf(url => (url === ELDRIN ? first.promise : second.promise))
        const { result } = renderHook(() => useSamplePlayer(cache))

        act(() => { void result.current.play(ELDRIN, { title: 'Eldrin' }) })
        act(() => { void result.current.play(MAREN, { title: 'Maren' }) })
        expect(result.current.loadingUrl).toBe(MAREN)

        await act(async () => second.resolve(blob()))
        await act(async () => first.resolve(blob()))
        expect(result.current.clip).toMatchObject({ sampleUrl: MAREN, title: 'Maren' })
        expect(created).toHaveLength(1)
    })

    it('replacing a clip revokes the one before; stopping drops the clip and any load', async () => {
        const cache = cacheOf(async () => blob())
        const { result } = renderHook(() => useSamplePlayer(cache))

        await act(async () => { await result.current.play(ELDRIN) })
        await act(async () => { await result.current.play(MAREN) })
        expect(revoked).toEqual(['blob:sample-1'])

        act(() => result.current.stop())
        expect(result.current).toMatchObject({ clip: null, loading: false })
        expect(revoked).toEqual(['blob:sample-1', 'blob:sample-2'])

        // A sample stopped while it loads never starts.
        const late = deferred<Blob>()
        const slow = cacheOf(() => late.promise)
        const other = renderHook(() => useSamplePlayer(slow))
        act(() => { void other.result.current.play(ELDRIN) })
        act(() => other.result.current.stop())
        await act(async () => late.resolve(blob()))
        expect(other.result.current).toMatchObject({ clip: null, loading: false })
    })

    it('says why a sample did not load, on the row it was for', async () => {
        const cache = cacheOf(url => Promise.reject(Object.assign(new Error('busy'), { status: url === ELDRIN ? 429 : 503 })))
        const { result } = renderHook(() => useSamplePlayer(cache))

        await act(async () => { await result.current.play(ELDRIN) })
        expect(result.current).toMatchObject({ error: i18n.t('voices.preview.rateLimited'), errorUrl: ELDRIN, loading: false, clip: null })

        await act(async () => { await result.current.play(MAREN) })
        expect(result.current).toMatchObject({ error: i18n.t('voices.preview.unavailable'), errorUrl: MAREN })
    })

    it('revokes its object URL when it unmounts, and ignores a load that lands after', async () => {
        const cache = cacheOf(async () => blob())
        const { result, unmount } = renderHook(() => useSamplePlayer(cache))
        await act(async () => { await result.current.play(ELDRIN) })

        const late = deferred<Blob>()
        ;(cache.get as ReturnType<typeof vi.fn>).mockImplementationOnce(() => late.promise)
        act(() => { void result.current.play(MAREN) })
        unmount()
        expect(revoked).toEqual(['blob:sample-1'])
        await act(async () => late.resolve(blob()))
        expect(created).toHaveLength(1)
    })

    it('keeps `play` and `stop` stable across renders', async () => {
        const cache = cacheOf(async () => blob())
        const { result, rerender } = renderHook(() => useSamplePlayer(cache))
        const { play, stop } = result.current
        await act(async () => { await result.current.play(ELDRIN) })
        rerender()
        expect(result.current.play).toBe(play)
        expect(result.current.stop).toBe(stop)
    })
})
