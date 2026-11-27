import { renderHook, waitFor } from '@testing-library/react'
import { beforeEach, expect, it, vi } from 'vitest'
import { MAX_INDEX_PAGES, useCatalogIndex } from './useCatalogIndex'

const listAdminCatalog = vi.fn()
vi.mock('@/infrastructure/api', () => ({ apiService: { listAdminCatalog: (...args: unknown[]) => listAdminCatalog(...args) } }))

const voice = (key: string) => ({ voice_key: key, display_name: key })
beforeEach(() => { listAdminCatalog.mockReset() })

it('walks every page and reports a whole index', async () => {
    listAdminCatalog
        .mockResolvedValueOnce({ items: [voice('a')], summary: { total: 2 }, next_cursor: 'c1' })
        .mockResolvedValueOnce({ items: [voice('b')], next_cursor: null })
    const { result } = renderHook(() => useCatalogIndex())
    await waitFor(() => expect(result.current.loading).toBe(false))
    expect(result.current.voices.map(item => item.voice_key)).toEqual(['a', 'b'])
    expect(result.current.incomplete).toBe(false)
    expect(listAdminCatalog.mock.calls.map(call => call[0].after)).toEqual([undefined, 'c1'])
})
it('says the index is incomplete when the walk stops at its page limit with voices left', async () => {
    let page = 0
    listAdminCatalog.mockImplementation(async () => ({ items: [voice(`v${page}`)], summary: null, next_cursor: `c${++page}` }))
    const { result } = renderHook(() => useCatalogIndex())
    await waitFor(() => expect(result.current.loading).toBe(false))
    expect(listAdminCatalog).toHaveBeenCalledTimes(MAX_INDEX_PAGES)
    expect(result.current.voices).toHaveLength(MAX_INDEX_PAGES)
    expect(result.current.incomplete).toBe(true)
    // A local patch after a mutation keeps the warning.
    result.current.upsert(voice('new') as never)
    await waitFor(() => expect(result.current.voices).toHaveLength(MAX_INDEX_PAGES + 1))
    expect(result.current.incomplete).toBe(true)
})
