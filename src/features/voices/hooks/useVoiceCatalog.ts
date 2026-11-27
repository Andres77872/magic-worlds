/**
 * The catalog side of a voice list: its filters and the list they select,
 * read from the shared voice store.
 *
 * - The list is one of the store's: every page loaded so far stays while the
 *   list is hidden (the other side of the picker, an editor on top) and while
 *   the picker is closed. `enabled: false` reads nothing and keeps showing
 *   what is held.
 * - The search text, the filters and "recommended" are remembered under
 *   `memoryKey` while the app is open, so a picker reopens where it was left.
 * - The search text is debounced 300 ms; any filter change selects another
 *   list (which may already be held).
 * - "Recommended for this character" sends `recommended_for=<card id>` through
 *   the card's own workspace. A card that cannot be recommended for (422, or
 *   404 from another workspace) switches the filter off and keeps browsing.
 * - The language filter starts at `defaultLanguage` (the card's language when
 *   known, else the account's) until the person picks one or "Any"; while
 *   `defaultsPending` the first page waits, so it is the filtered one.
 */
import { useCallback, useEffect, useMemo, useState } from 'react'
import type { CatalogQuery } from '@/shared'
import { useCatalogList, type CatalogListQuery, type VoiceScope } from '@/shared/voice/voiceStore'
import { readVoiceListMemory, rememberVoiceList, type VoiceListFilters } from '../voiceListMemory'

export const VOICE_CATALOG_PAGE_SIZE = 24
export const VOICE_CATALOG_SEARCH_DEBOUNCE_MS = 300
/** The server accepts at most 20 tags per query. */
export const VOICE_CATALOG_MAX_TAGS = 20

export interface CatalogRecommendationTarget {
    cardId: string
    /** The card's workspace; null for a card without one (public cards are read without a workspace). */
    workspaceId: string | null
}

export type VoiceCatalogError = 'unavailable' | 'failed'

export interface UseVoiceCatalogOptions {
    /** Read while true. False reads nothing and keeps what is held. */
    enabled?: boolean
    /** Where the filters are remembered while the app is open; null remembers nothing. */
    memoryKey?: string | null
    /** Who the rows are judged for (a call setup reads in the scope of its chat). */
    scope?: VoiceScope | null
    recommendedFor?: CatalogRecommendationTarget | null
    /** The language filter until the person changes it. */
    defaultLanguage?: string | null
    /** The default language is still being read: hold the first page until it settles. */
    defaultsPending?: boolean
    /** Only voices that can speak on a call (the call setup). */
    worksInCalls?: boolean
}

export function useVoiceCatalog({
    enabled = true,
    memoryKey = null,
    scope = null,
    recommendedFor = null,
    defaultLanguage = null,
    defaultsPending = false,
    worksInCalls = false,
}: UseVoiceCatalogOptions = {}) {
    // Read once: what this place was left on.
    const [remembered] = useState(() => readVoiceListMemory(memoryKey))
    const [filterState, setFilterState] = useState<VoiceListFilters>(remembered.filters)
    const [languageTouched, setLanguageTouched] = useState(remembered.languageTouched)
    const [recommended, setRecommendedState] = useState(remembered.recommended)
    const filters = useMemo<VoiceListFilters>(
        () => (languageTouched || filterState.language || !defaultLanguage ? filterState : { ...filterState, language: defaultLanguage }),
        [defaultLanguage, filterState, languageTouched],
    )
    const waiting = defaultsPending && !languageTouched && !filterState.language
    // A remembered search is not waited for again: its list may already be held.
    const [debouncedQ, setDebouncedQ] = useState(filterState.q ?? '')
    const recommendationCard = recommendedFor?.cardId ?? null
    const recommendationWorkspace = recommendedFor?.workspaceId ?? null
    const recommending = recommended && Boolean(recommendationCard)

    useEffect(() => {
        const handle = setTimeout(() => setDebouncedQ(filters.q ?? ''), VOICE_CATALOG_SEARCH_DEBOUNCE_MS)
        return () => clearTimeout(handle)
    }, [filters.q])

    useEffect(() => {
        rememberVoiceList(memoryKey, { filters: filterState, languageTouched, recommended })
    }, [memoryKey, filterState, languageTouched, recommended])

    const list = useMemo<CatalogListQuery | null>(() => {
        if (waiting) return null
        // Never cut here: the filter control stops at the server's bound and says so (`CatalogFilters`).
        const tags = filters.tags ?? []
        const query: CatalogQuery = {
            ...filters,
            q: debouncedQ.trim() || undefined,
            tags: tags.length > 0 ? tags : undefined,
            limit: VOICE_CATALOG_PAGE_SIZE,
            ...(recommending && recommendationCard ? { recommended_for: recommendationCard } : {}),
            ...(worksInCalls ? { works_in_calls: true } : {}),
        }
        return { query, workspaceId: recommending ? recommendationWorkspace : null }
    }, [waiting, filters, debouncedQ, recommending, recommendationCard, recommendationWorkspace, worksInCalls])

    const state = useCatalogList(list, { enabled, scope })
    const refused = state.error === 'recommendation'
    useEffect(() => {
        // The card cannot be recommended for here: drop the filter, keep browsing.
        /* eslint-disable-next-line react-hooks/set-state-in-effect -- the server's answer to the filter just sent */
        if (refused) setRecommendedState(false)
    }, [refused])

    const setFilters = useCallback((patch: Partial<VoiceListFilters>) => {
        if ('language' in patch) setLanguageTouched(true)
        setFilterState((current) => ({ ...current, ...patch }))
    }, [])
    const setRecommended = useCallback((value: boolean) => setRecommendedState(value && Boolean(recommendationCard)), [recommendationCard])

    return {
        filters,
        /** The person chose the language filter ("Any" included); false while it is still the default. */
        languagePicked: languageTouched,
        setFilters,
        recommended: recommending,
        canRecommend: Boolean(recommendationCard),
        setRecommended,
        items: state.items,
        nextCursor: state.nextCursor,
        // Before the first page: asked for, waiting for the default language, or about to be asked for.
        loading: enabled && !state.loaded && (state.error === null || refused),
        loadingMore: state.loadingMore,
        error: (refused ? null : state.error) as VoiceCatalogError | null,
        /** A further page failed; the rows shown stay. */
        moreFailed: state.moreFailed,
        loadMore: state.loadMore,
        retry: state.retry,
    }
}

export type VoiceCatalog = ReturnType<typeof useVoiceCatalog>
