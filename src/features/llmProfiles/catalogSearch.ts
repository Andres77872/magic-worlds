/**
 * The model catalog as a searchable list. The server runs the search, so every
 * model can be reached by typing; nothing is paged through with "Load more".
 */
import { useCallback, useEffect, useState } from 'react'
import { apiService } from '@/infrastructure/api'
import type { LlmCredentialMode } from '@/shared/types/llm.types'
import type { LlmCatalogModel } from '@/shared/types/llmProfile.types'

/** Rows asked for per search. A page of a list, never a cut: the total is shown, and typing narrows it. */
export const CATALOG_SEARCH_ROWS = 50
/** A pause in typing before the server is asked. */
const SEARCH_DELAY_MS = 250

export interface CatalogSearch {
    /** `idle`: not asked yet. */
    status: 'idle' | 'loading' | 'ready' | 'failed'
    items: LlmCatalogModel[]
    /** How many models match, of which `items` are the first. */
    total: number
    /** Every provider with a model for this payer, whatever was searched. */
    providers: string[]
    /** Every model an answer has listed, by its key: a chosen model keeps its facts after the search moves on. */
    seen: ReadonlyMap<string, LlmCatalogModel>
    search: (query: string) => void
    reload: () => void
}

interface Answer { key: string; list: string; items: LlmCatalogModel[]; total: number; providers: string[]; failed: boolean }

/**
 * `providerTarget`: one provider's models; without it, every provider's. `enabled: false` asks nothing (a closed
 * editor). A slower answer to an earlier search is never shown.
 */
export function useCatalogSearch(credentialMode: LlmCredentialMode, providerTarget: string | undefined, enabled: boolean): CatalogSearch {
    const [query, setQuery] = useState('')
    const [attempt, setAttempt] = useState(0)
    const [answer, setAnswer] = useState<Answer | null>(null)
    const [seen, setSeen] = useState<ReadonlyMap<string, LlmCatalogModel>>(() => new Map())
    const list = `${credentialMode}|${providerTarget ?? ''}`
    const key = enabled ? `${list}|${query}|${attempt}` : ''

    useEffect(() => {
        if (!key) return
        let live = true
        // The first list of a provider is wanted at once; a search waits for the typing to pause.
        const timer = window.setTimeout(() => {
            apiService.getLlmModels({ credential_mode: credentialMode, provider_target: providerTarget, q: query || undefined, limit: CATALOG_SEARCH_ROWS }).then(
                page => {
                    if (!live) return
                    setAnswer({ key, list, items: page.items, total: page.total, providers: page.providers ?? [], failed: false })
                    if (page.items.length > 0) setSeen(before => new Map([...before, ...page.items.map(model => [model.catalog_model_key, model] as const)]))
                },
                () => { if (live) setAnswer(before => ({ key, list, items: [], total: 0, providers: before?.providers ?? [], failed: true })) })
        }, query ? SEARCH_DELAY_MS : 0)
        return () => { live = false; window.clearTimeout(timer) }
        // eslint-disable-next-line react-hooks/exhaustive-deps -- `key` is made of everything the request reads
    }, [key])

    const search = useCallback((next: string) => setQuery(next.trim()), [])
    const reload = useCallback(() => setAttempt(value => value + 1), [])
    const current = answer?.key === key ? answer : null
    // While a search of the same list is on its way its last rows stay, so they do not blink out between keystrokes.
    const shown = current ?? (answer?.list === list ? answer : null)
    return {
        status: !enabled ? 'idle' : current ? current.failed ? 'failed' : 'ready' : 'loading',
        items: shown?.items ?? [], total: shown?.total ?? 0,
        // The providers do not depend on which one is being listed.
        providers: answer?.providers ?? [],
        seen, search, reload,
    }
}
