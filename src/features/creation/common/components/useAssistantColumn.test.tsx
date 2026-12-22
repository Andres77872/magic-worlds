import { act, renderHook } from '@testing-library/react'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { useAssistantColumn } from './useAssistantColumn'

const auth = vi.hoisted(() => ({ userHash: 'author-1' as string | null }))
vi.mock('@/app/hooks', () => ({ useAuth: () => auth }))

const viewport = (width: number) => vi.stubGlobal('matchMedia', (query: string) => ({
    matches: width >= Number(/\d+/.exec(query)?.[0]),
    addEventListener: vi.fn(),
    removeEventListener: vi.fn(),
}))

describe('useAssistantColumn', () => {
    beforeEach(() => { localStorage.clear(); auth.userHash = 'author-1' })
    afterEach(() => vi.unstubAllGlobals())

    it('starts open on something new and closed on something saved, until the author chooses', () => {
        viewport(1440)
        const { result } = renderHook(() => useAssistantColumn())
        expect(result.current.panel({ fresh: true }).startOpen).toBe(true)
        expect(result.current.panel({ fresh: false }).startOpen).toBe(false)

        act(() => result.current.panel({ fresh: true }).onOpenChoice(false))
        const closed = renderHook(() => useAssistantColumn()).result.current
        expect(closed.panel({ fresh: true }).startOpen).toBe(false)

        act(() => closed.panel({ fresh: false }).onOpenChoice(true))
        const opened = renderHook(() => useAssistantColumn()).result.current
        expect(opened.panel({ fresh: false }).startOpen).toBe(true)
    })

    it('keeps each account its own choice', () => {
        viewport(1440)
        const { result } = renderHook(() => useAssistantColumn())
        act(() => result.current.panel({ fresh: true }).onOpenChoice(false))
        auth.userHash = 'author-2'
        const other = renderHook(() => useAssistantColumn()).result.current
        expect(other.panel({ fresh: true }).startOpen).toBe(true)
    })

    it('never opens by itself without a column: on a narrow screen or on the entry of a creator', () => {
        viewport(1440)
        const wide = renderHook(() => useAssistantColumn()).result.current
        expect(wide.panel({ away: true, fresh: true })).toMatchObject({ startOpen: false, sideHost: undefined })

        viewport(1200)
        const narrow = renderHook(() => useAssistantColumn()).result.current
        expect(narrow.side).toBeUndefined()
        expect(narrow.panel({ fresh: true }).startOpen).toBe(false)
        // Opening it over the page there says nothing about the column.
        act(() => narrow.panel({ fresh: true }).onOpenChoice(false))
        viewport(1440)
        expect(renderHook(() => useAssistantColumn()).result.current.panel({ fresh: true }).startOpen).toBe(true)
    })
})
