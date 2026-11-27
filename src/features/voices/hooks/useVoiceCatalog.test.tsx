import { act, renderHook, waitFor } from '@testing-library/react'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import type { CatalogPage, CatalogQuery } from '@/shared'
import { authSession } from '@/infrastructure/api/authSession'
import { ELDRIN, IDRIS_SPANISH, MAREN } from '../voiceListFixtures'
import { clearVoiceListMemory, readVoiceListMemory } from '../voiceListMemory'
import { VOICE_CATALOG_PAGE_SIZE, VOICE_CATALOG_SEARCH_DEBOUNCE_MS, useVoiceCatalog, type UseVoiceCatalogOptions } from './useVoiceCatalog'

const api = vi.hoisted(() => ({
    listVoiceCatalog: vi.fn(),
    scopedListVoiceCatalog: vi.fn(),
    withWorkspace: vi.fn(),
}))

vi.mock('@/infrastructure/api', () => ({
    apiService: {
        listVoiceCatalog: (...args: unknown[]) => api.listVoiceCatalog(...args),
        getVoiceContext: vi.fn(),
        withWorkspace: (...args: unknown[]) => api.withWorkspace(...args),
    },
}))

const page = (items = [ELDRIN, MAREN], next: string | null = null, version = 'c1'): CatalogPage => ({ items, next_cursor: next, version })
const queryOf = (call: number) => api.listVoiceCatalog.mock.calls[call][0] as CatalogQuery
const lastQuery = () => api.listVoiceCatalog.mock.lastCall?.[0] as CatalogQuery

let account = 0

beforeEach(() => {
    // A new account per test: the shared voice store starts empty.
    authSession.authenticate(`usr-catalog-${++account}`, 'catalog-token')
    clearVoiceListMemory()
    api.listVoiceCatalog.mockReset().mockResolvedValue(page())
    api.scopedListVoiceCatalog.mockReset().mockResolvedValue(page([IDRIS_SPANISH]))
    api.withWorkspace.mockReset().mockReturnValue({ listVoiceCatalog: api.scopedListVoiceCatalog, getVoiceContext: vi.fn() })
})

afterEach(() => {
    vi.useRealTimers()
})

const render = (options: UseVoiceCatalogOptions) => renderHook((props: UseVoiceCatalogOptions) => useVoiceCatalog(props), { initialProps: options })

describe('useVoiceCatalog', () => {
    it('asks for the first page of 24 in the default language', async () => {
        const { result } = render({ memoryKey: 'character', defaultLanguage: 'es' })
        expect(result.current.loading).toBe(true)
        await waitFor(() => expect(result.current.items).toHaveLength(2))

        expect(api.listVoiceCatalog).toHaveBeenCalledTimes(1)
        expect(queryOf(0)).toEqual({ language: 'es', limit: VOICE_CATALOG_PAGE_SIZE })
        expect(VOICE_CATALOG_PAGE_SIZE).toBe(24)
        expect(result.current).toMatchObject({ loading: false, error: null, filters: { language: 'es' } })
    })

    it('loads the next page by cursor and keeps the rows', async () => {
        api.listVoiceCatalog.mockResolvedValueOnce(page([ELDRIN], 'c2')).mockResolvedValueOnce(page([MAREN, ELDRIN]))
        const { result } = render({})
        await waitFor(() => expect(result.current.nextCursor).toBe('c2'))
        act(() => result.current.loadMore())
        await waitFor(() => expect(result.current.items.map(item => item.display_name)).toEqual(['Eldrin', 'Maren']))
        expect(api.listVoiceCatalog.mock.calls[1][1]).toBe('c2')
        expect(result.current.nextCursor).toBeNull()
    })

    it('waits for the search text to settle', async () => {
        vi.useFakeTimers({ toFake: ['setTimeout', 'clearTimeout'] })
        const { result } = render({})
        await act(async () => { await vi.advanceTimersByTimeAsync(0) })
        expect(api.listVoiceCatalog).toHaveBeenCalledTimes(1)

        act(() => result.current.setFilters({ q: 'har' }))
        act(() => result.current.setFilters({ q: 'harbour ' }))
        await act(async () => { await vi.advanceTimersByTimeAsync(VOICE_CATALOG_SEARCH_DEBOUNCE_MS - 1) })
        expect(api.listVoiceCatalog).toHaveBeenCalledTimes(1)
        await act(async () => { await vi.advanceTimersByTimeAsync(1) })
        expect(api.listVoiceCatalog).toHaveBeenCalledTimes(2)
        expect(lastQuery()).toMatchObject({ q: 'harbour' })
        // The visible text is what was typed.
        expect(result.current.filters.q).toBe('harbour ')
    })

    it('holds the first page while the default language is being read', async () => {
        const { result, rerender } = render({ defaultsPending: true })
        await act(async () => {})
        expect(api.listVoiceCatalog).not.toHaveBeenCalled()
        expect(result.current.loading).toBe(true)

        rerender({ defaultsPending: false, defaultLanguage: 'en' })
        await waitFor(() => expect(api.listVoiceCatalog).toHaveBeenCalledTimes(1))
        expect(queryOf(0)).toMatchObject({ language: 'en' })
    })

    it('drops the default language once the person chooses one or "Any"', async () => {
        const { result } = render({ defaultLanguage: 'en' })
        await waitFor(() => expect(api.listVoiceCatalog).toHaveBeenCalledTimes(1))

        act(() => result.current.setFilters({ language: undefined }))
        await waitFor(() => expect(api.listVoiceCatalog).toHaveBeenCalledTimes(2))
        expect(lastQuery()).not.toHaveProperty('language')
        expect(result.current.filters.language).toBeUndefined()
    })

    it('remembers the filters of its place, and reopens on them without asking again while fresh', async () => {
        const first = render({ memoryKey: 'narrator', defaultLanguage: 'en' })
        await waitFor(() => expect(api.listVoiceCatalog).toHaveBeenCalledTimes(1))
        act(() => first.result.current.setFilters({ gender: 'female', language: 'es' }))
        await waitFor(() => expect(api.listVoiceCatalog).toHaveBeenCalledTimes(2))
        first.unmount()
        expect(readVoiceListMemory('narrator')).toMatchObject({ filters: { gender: 'female', language: 'es' }, languageTouched: true })

        const again = render({ memoryKey: 'narrator', defaultLanguage: 'en' })
        expect(again.result.current.filters).toMatchObject({ gender: 'female', language: 'es' })
        // The list for those filters is held and fresh: its rows show at once.
        expect(again.result.current.items).toHaveLength(2)
        expect(again.result.current.loading).toBe(false)
        await act(async () => {})
        expect(api.listVoiceCatalog).toHaveBeenCalledTimes(2)

        // Another place starts on its own defaults.
        const other = render({ memoryKey: 'character', defaultLanguage: 'en' })
        expect(other.result.current.filters).toEqual({ language: 'en' })
    })

    it('lists only voices that work in calls for a call', async () => {
        const { result } = render({ worksInCalls: true })
        await waitFor(() => expect(result.current.items).toHaveLength(2))
        expect(queryOf(0)).toMatchObject({ works_in_calls: true })
    })

    it('reads nothing while disabled, and keeps what it holds', async () => {
        const { result, rerender } = render({ enabled: false })
        await act(async () => {})
        expect(api.listVoiceCatalog).not.toHaveBeenCalled()
        expect(result.current.loading).toBe(false)

        rerender({ enabled: true })
        await waitFor(() => expect(result.current.items).toHaveLength(2))
        rerender({ enabled: false })
        expect(result.current.items).toHaveLength(2)
    })

    it('recommends through the card’s workspace, and drops the filter when the card cannot be recommended for', async () => {
        const recommendedFor = { cardId: 'card-lyra', workspaceId: '11111111-2222-4333-8444-555555555555' }
        const { result } = render({ recommendedFor })
        await waitFor(() => expect(result.current.items).toHaveLength(2))
        expect(result.current.canRecommend).toBe(true)

        act(() => result.current.setRecommended(true))
        await waitFor(() => expect(result.current.items.map(item => item.display_name)).toEqual(['Idris']))
        expect(api.withWorkspace).toHaveBeenCalledWith(recommendedFor.workspaceId)
        expect(api.scopedListVoiceCatalog.mock.calls[0][0]).toMatchObject({ recommended_for: 'card-lyra' })

        // Another card the server will not recommend for (422): the filter goes off and browsing goes on.
        api.scopedListVoiceCatalog.mockRejectedValueOnce(Object.assign(new Error('Unprocessable'), { status: 422 }))
        const refused = render({ recommendedFor: { cardId: 'card-other', workspaceId: recommendedFor.workspaceId } })
        await waitFor(() => expect(refused.result.current.items).toHaveLength(2))
        act(() => refused.result.current.setRecommended(true))
        await waitFor(() => expect(api.scopedListVoiceCatalog).toHaveBeenCalledTimes(2))
        await waitFor(() => expect(refused.result.current.recommended).toBe(false))
        expect(refused.result.current.error).toBeNull()
        expect(refused.result.current.items).toHaveLength(2)
    })

    it('offers no recommendation without a card', () => {
        const { result } = render({})
        act(() => result.current.setRecommended(true))
        expect(result.current).toMatchObject({ canRecommend: false, recommended: false })
    })

    it('says when the catalog is unavailable or failed, and a retry reads again', async () => {
        api.listVoiceCatalog.mockRejectedValueOnce(Object.assign(new Error('Not Found'), { status: 404 }))
        const missing = render({ memoryKey: 'a' })
        await waitFor(() => expect(missing.result.current.error).toBe('unavailable'))
        expect(missing.result.current.loading).toBe(false)
        missing.unmount()

        api.listVoiceCatalog.mockReset().mockRejectedValueOnce(Object.assign(new Error('Bad gateway'), { status: 502 })).mockResolvedValueOnce(page())
        authSession.authenticate(`usr-catalog-${++account}`, 'catalog-token')
        const failed = render({ memoryKey: 'b' })
        await waitFor(() => expect(failed.result.current.error).toBe('failed'))
        act(() => failed.result.current.retry())
        await waitFor(() => expect(failed.result.current.items).toHaveLength(2))
        expect(failed.result.current.error).toBeNull()
    })
})
