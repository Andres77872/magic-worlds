import { act, renderHook } from '@testing-library/react'
import { afterEach, describe, expect, it, vi } from 'vitest'
import { apiService } from '@/infrastructure/api'
import { INBOX_REFRESH_MS, useNotificationBadge } from './useNotificationBadge'

afterEach(() => {
    vi.useRealTimers()
    vi.restoreAllMocks()
})

describe('notification badge', () => {
    it('refreshes for visible sessions, decisions and elapsed time, then stops on sign out', async () => {
        vi.useFakeTimers()
        const count = vi.spyOn(apiService, 'getNotificationUnreadCount')
            .mockResolvedValueOnce({ unread_count: 3 }).mockResolvedValue({ unread_count: 1 })
        const page = renderHook((owner: string | null) => useNotificationBadge(owner), { initialProps: null as string | null })
        expect(count).not.toHaveBeenCalled()
        await act(async () => page.rerender('alice'))
        expect(page.result.current).toBe(3)
        await act(async () => { window.dispatchEvent(new Event('notifications:changed')) })
        expect(page.result.current).toBe(1)
        await act(() => vi.advanceTimersByTimeAsync(INBOX_REFRESH_MS))
        expect(count).toHaveBeenCalledTimes(3)
        await act(async () => { window.dispatchEvent(new Event('focus')) })
        expect(count).toHaveBeenCalledTimes(4)
        page.rerender(null)
        expect(page.result.current).toBe(0)
        await act(() => vi.advanceTimersByTimeAsync(INBOX_REFRESH_MS))
        expect(count).toHaveBeenCalledTimes(4)
    })

    it('ignores a delayed count from the previous account', async () => {
        let finish!: (value: { unread_count: number }) => void
        vi.spyOn(apiService, 'getNotificationUnreadCount')
            .mockImplementationOnce(() => new Promise(resolve => { finish = resolve }))
            .mockResolvedValue({ unread_count: 2 })
        const page = renderHook(useNotificationBadge, { initialProps: 'alice' })
        await act(async () => page.rerender('bob'))
        await act(async () => finish({ unread_count: 17 }))
        expect(page.result.current).toBe(2)
    })
})
