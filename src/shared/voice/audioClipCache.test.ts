import { describe, expect, it, vi } from 'vitest'
import { createAudioClipCache } from './audioClipCache'

vi.mock('@/infrastructure/api', () => ({ apiService: {} }))

function session(accountKey: string | null = 'alice') {
    const listeners = new Set<() => void>()
    let state = { accountKey }
    return {
        getSnapshot: () => state,
        subscribe: (listener: () => void) => { listeners.add(listener); return () => { listeners.delete(listener) } },
        become(next: string | null) {
            state = { accountKey: next }
            for (const listener of listeners) listener()
        },
    }
}

const clip = (bytes: number) => new Blob([new Uint8Array(bytes)], { type: 'audio/mpeg' })

describe('voice audio kept after its first play', () => {
    it('downloads a clip once and plays it from memory afterwards', async () => {
        const fetchBlob = vi.fn(async () => clip(10))
        const cache = createAudioClipCache({ fetchBlob, session: session() })
        const first = await cache.get('/a.mp3')
        expect(cache.has('/a.mp3')).toBe(true)
        expect(await cache.get('/a.mp3')).toBe(first)
        expect(fetchBlob).toHaveBeenCalledTimes(1)
    })

    it('two players asking for the same clip share one download', async () => {
        const fetchBlob = vi.fn(async () => clip(10))
        const cache = createAudioClipCache({ fetchBlob, session: session() })
        await Promise.all([cache.get('/a.mp3'), cache.get('/a.mp3')])
        expect(fetchBlob).toHaveBeenCalledTimes(1)
    })

    it('a failed download is not kept: the next play tries again', async () => {
        const fetchBlob = vi.fn().mockRejectedValueOnce(new Error('offline')).mockResolvedValueOnce(clip(10))
        const cache = createAudioClipCache({ fetchBlob, session: session() })
        await expect(cache.get('/a.mp3')).rejects.toThrow('offline')
        await cache.get('/a.mp3')
        expect(fetchBlob).toHaveBeenCalledTimes(2)
    })

    it('past its size it drops the clips played longest ago, never the one just played', async () => {
        const fetchBlob = vi.fn(async () => clip(40))
        const cache = createAudioClipCache({ fetchBlob, session: session(), maxBytes: 100 })
        await cache.get('/a.mp3')
        await cache.get('/b.mp3')
        await cache.get('/a.mp3') // played again: b is now the oldest
        await cache.get('/c.mp3')
        expect(cache.has('/b.mp3')).toBe(false)
        expect(cache.has('/a.mp3')).toBe(true)
        expect(cache.has('/c.mp3')).toBe(true)
        expect(cache.size()).toBe(80)
    })

    it('a clip larger than the whole cache is played and not kept', async () => {
        const cache = createAudioClipCache({ fetchBlob: async () => clip(200), session: session(), maxBytes: 100 })
        expect((await cache.get('/big.mp3')).size).toBe(200)
        expect(cache.has('/big.mp3')).toBe(false)
        expect(cache.size()).toBe(0)
    })

    it('keeps nothing across accounts, and a download for the old account is not kept', async () => {
        let release!: (blob: Blob) => void
        const fetchBlob = vi.fn()
            .mockResolvedValueOnce(clip(10))
            .mockImplementationOnce(() => new Promise<Blob>((resolve) => { release = resolve }))
        const auth = session()
        const cache = createAudioClipCache({ fetchBlob, session: auth })
        await cache.get('/a.mp3')
        const slow = cache.get('/b.mp3')
        auth.become('bob')
        expect(cache.has('/a.mp3')).toBe(false)
        release(clip(10))
        await slow
        expect(cache.has('/b.mp3')).toBe(false)
    })

    it('forgets one clip or all of them', async () => {
        const cache = createAudioClipCache({ fetchBlob: async () => clip(10), session: session() })
        await cache.get('/a.mp3')
        await cache.get('/b.mp3')
        cache.forget('/a.mp3')
        expect(cache.has('/a.mp3')).toBe(false)
        expect(cache.size()).toBe(10)
        cache.forget()
        expect(cache.size()).toBe(0)
    })
})
