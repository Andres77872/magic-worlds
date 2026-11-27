/**
 * Voice audio that was already fetched: catalog samples and rendered previews.
 *
 * Before this cache a sample was downloaded again on every play (stopping it
 * dropped the audio), and a preview that had just played was downloaded again
 * to play once more. Every player now asks here: the first play downloads, the
 * next ones play from memory.
 *
 * What is kept is the downloaded `Blob`. Each player makes its own object URL
 * from it and revokes that URL when it is done, so dropping an entry here
 * never cuts a clip that is playing.
 *
 * The audio is read with the account's token, so nothing is kept across
 * accounts: a sign-out or a change of account empties the cache.
 */
import { apiService } from '@/infrastructure/api'
import { authSession } from '@/infrastructure/api/authSession'

/**
 * The most audio kept, in bytes. The resource it protects is the tab's memory: a catalog sample is about 100 KB and
 * a preview about 60 KB, so this is a few hundred clips, far more than one visit plays. Past it the clips played
 * longest ago are dropped and download again if they are played again; nothing is refused and no clip is cut.
 */
export const AUDIO_CLIP_CACHE_MAX_BYTES = 32 * 1024 * 1024

export interface AudioClipCacheDeps {
    fetchBlob: (url: string) => Promise<Blob>
    session: { getSnapshot(): { accountKey: string | null }; subscribe(listener: () => void): () => void }
    maxBytes?: number
}

export function createAudioClipCache(deps: AudioClipCacheDeps) {
    const maxBytes = deps.maxBytes ?? AUDIO_CLIP_CACHE_MAX_BYTES
    /** In order of use: the first entry is the one played longest ago. */
    const kept = new Map<string, Blob>()
    const reading = new Map<string, Promise<Blob>>()
    let bytes = 0
    let accountKey = deps.session.getSnapshot().accountKey
    /** Bumped when the account changes: a download that started before it is not kept. */
    let epoch = 0
    deps.session.subscribe(syncAccount)

    function syncAccount(): void {
        const current = deps.session.getSnapshot().accountKey
        if (current === accountKey) return
        accountKey = current
        epoch += 1
        kept.clear()
        reading.clear()
        bytes = 0
    }

    function keep(url: string, blob: Blob): void {
        // A clip larger than the whole cache is played and not kept.
        if (blob.size > maxBytes) return
        const before = kept.get(url)
        if (before) {
            bytes -= before.size
            kept.delete(url)
        }
        kept.set(url, blob)
        bytes += blob.size
        for (const [oldest, entry] of kept) {
            if (bytes <= maxBytes) break
            kept.delete(oldest)
            bytes -= entry.size
        }
    }

    return {
        /** The clip at `url`: from memory when it was played before, else downloaded. One download per clip at a time. */
        get(url: string): Promise<Blob> {
            syncAccount()
            const held = kept.get(url)
            if (held) {
                // Played again: it is now the most recently used.
                kept.delete(url)
                kept.set(url, held)
                return Promise.resolve(held)
            }
            const pending = reading.get(url)
            if (pending) return pending
            const started = epoch
            const read = deps.fetchBlob(url).then((blob) => {
                if (epoch === started) keep(url, blob)
                return blob
            }).finally(() => {
                if (reading.get(url) === read) reading.delete(url)
            })
            reading.set(url, read)
            return read
        },

        /** Whether the clip plays without a download. */
        has(url: string): boolean {
            syncAccount()
            return kept.has(url)
        },

        /** Forget one clip (its audio was rendered again) or, without a url, all of them. */
        forget(url?: string): void {
            if (url === undefined) {
                kept.clear()
                reading.clear()
                bytes = 0
                return
            }
            const held = kept.get(url)
            if (held) {
                bytes -= held.size
                kept.delete(url)
            }
            reading.delete(url)
        },

        /** Bytes held now (tests, and nothing else). */
        size(): number { return bytes },
    }
}

export type AudioClipCache = ReturnType<typeof createAudioClipCache>

export const audioClips = createAudioClipCache({
    fetchBlob: (url) => apiService.fetchProtectedMediaBlob(url, 'audio/mpeg'),
    session: authSession,
})
