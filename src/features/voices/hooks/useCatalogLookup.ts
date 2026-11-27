/**
 * Catalog entries of voices a card, a session or a saved voice refers to
 * (R1-FE-03): `disable_at`, `replacement`, `locked` and `status`, for badges
 * and owner prompts.
 *
 * Read from the shared voice data (`useVoiceContext`): the keys travel in the
 * same `GET /voices/context` as everything else a page shows, a key already
 * described is not asked for again, and a page that opens while the data is
 * fresh reads nothing. Only while `enabled`. A key the catalog does not have,
 * or a read that failed, is simply missing from the map, so a lookup never
 * breaks the screen it decorates.
 */
import { useMemo } from 'react'
import type { CatalogVoice } from '@/shared'
import { useVoiceContext } from '@/shared/voice/voiceStore'

const EMPTY: ReadonlyMap<string, CatalogVoice> = new Map()

export function useCatalogLookup(keys: readonly (string | null | undefined)[], enabled = true): ReadonlyMap<string, CatalogVoice> {
    // Order-insensitive identity, so a render with the same keys in another order asks for nothing new.
    const signature = useMemo(
        () => [...new Set(keys.map((key) => (typeof key === 'string' ? key.trim() : '')).filter(Boolean))].sort().join(','),
        [keys],
    )
    const wanted = useMemo(() => (signature ? signature.split(',') : []), [signature])
    const active = enabled && wanted.length > 0
    const { voice } = useVoiceContext({ enabled: active, keys: wanted })

    return useMemo(() => {
        if (!active) return EMPTY
        const found = wanted.flatMap((key) => {
            const item = voice(key)
            return item ? [[key, item] as const] : []
        })
        return found.length > 0 ? new Map(found) : EMPTY
    }, [active, voice, wanted])
}
