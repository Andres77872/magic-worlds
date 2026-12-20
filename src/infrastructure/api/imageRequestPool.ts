import { createContext } from 'react'

/** One owner (character + workspace) per pool. Share active image reads
 * across thumbnails, gallery and canvas, never across user sessions. */
export function createImageRequestPool() {
    const active = new Map<string, { blob: Promise<Blob>; readers: number }>()
    return (url: string, load: () => Promise<Blob>) => {
        const entry = active.get(url) ?? { blob: load(), readers: 0 }
        if (!active.has(url)) {
            active.set(url, entry)
            entry.blob.catch(() => {
                if (active.get(url) === entry) active.delete(url)
            })
        }
        entry.readers++
        return {
            blob: entry.blob,
            release() {
                entry.readers--
                // Let another consumer in the same React commit take over
                // (switching templates or a StrictMode effect replay).
                if (!entry.readers) queueMicrotask(() => {
                    if (!entry.readers && active.get(url) === entry) active.delete(url)
                })
            },
        }
    }
}

export const ImageRequestContext = createContext<ReturnType<typeof createImageRequestPool> | null>(null)
