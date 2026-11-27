import { useCallback, useMemo } from 'react'
import { apiService } from '@/infrastructure/api'
import type { AdminCatalogSummary, AdminCatalogVoice } from '@/shared'
import { CATALOG_INDEX_PAGE_SIZE } from '../constants'
import { useAbortableLoad } from './useAbortableLoad'

/**
 * The most pages one index walk reads. It bounds the time a console load spends
 * on sequential requests and the rows it holds in memory (20 × 100 voices; the
 * launch catalog is far smaller). A catalog that needs more is reported as
 * `incomplete`, never shown as if it were whole.
 */
export const MAX_INDEX_PAGES = 20

interface CatalogIndexData {
    voices: AdminCatalogVoice[]
    summary: AdminCatalogSummary | null
    incomplete: boolean
}

export interface CatalogIndex {
    voices: AdminCatalogVoice[]
    byKey: Map<string, AdminCatalogVoice>
    summary: AdminCatalogSummary | null
    /** The walk stopped at its page limit with voices left: checks built on the index do not see them. */
    incomplete: boolean
    loading: boolean
    error: unknown
    reload: () => void
    /** Replace one row after a mutation (keeps pickers and checks current). */
    upsert: (voice: AdminCatalogVoice) => void
}

async function loadIndex(signal: AbortSignal): Promise<CatalogIndexData> {
    const voices: AdminCatalogVoice[] = []
    let summary: AdminCatalogSummary | null = null
    let after: string | undefined
    for (let page = 0; page < MAX_INDEX_PAGES; page += 1) {
        const result = await apiService.listAdminCatalog({ limit: CATALOG_INDEX_PAGE_SIZE, after }, signal)
        voices.push(...result.items)
        if (page === 0) summary = result.summary ?? null
        after = result.next_cursor ?? undefined
        if (!after) break
    }
    // Still a cursor after the last page read: the catalog is larger than the walk.
    return { voices, summary, incomplete: Boolean(after) }
}

/**
 * The whole catalog in memory, for the pickers and the cross-module checks
 * (acceptance queue, defaults readiness, preset voices, lab voice). The
 * Catalog manager keeps its own server-filtered list.
 */
export function useCatalogIndex(enabled = true): CatalogIndex {
    const load = useAbortableLoad(loadIndex, 'catalog-index', enabled)
    const { setData } = load
    const voices = useMemo(() => load.data?.voices ?? [], [load.data])
    const byKey = useMemo(() => new Map(voices.map((voice) => [voice.voice_key, voice])), [voices])

    const upsert = useCallback(
        (voice: AdminCatalogVoice) => {
            setData((previous) => {
                const list = previous?.voices ?? []
                const exists = list.some((item) => item.voice_key === voice.voice_key)
                return {
                    summary: previous?.summary ?? null,
                    incomplete: previous?.incomplete ?? false,
                    voices: exists ? list.map((item) => (item.voice_key === voice.voice_key ? voice : item)) : [voice, ...list],
                }
            })
        },
        [setData],
    )

    return {
        voices,
        byKey,
        summary: load.data?.summary ?? null,
        incomplete: load.data?.incomplete ?? false,
        loading: load.loading,
        error: load.error,
        reload: load.reload,
        upsert,
    }
}
