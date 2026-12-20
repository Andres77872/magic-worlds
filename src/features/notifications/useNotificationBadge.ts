import { useEffect, useState } from 'react'
import { usePageVisible } from '@/app/hooks/usePageFocus'
import { apiService, NOTIFICATIONS_CHANGED_EVENT } from '@/infrastructure/api'

// Bound background traffic to the small count endpoint while the rail is visible.
export const INBOX_REFRESH_MS = 60_000

/** Connected apps can stage changes while the author is elsewhere in Reverie. */
export function useNotificationBadge(account: string | null) {
    const visible = usePageVisible()
    const [badge, setBadge] = useState<{ owner: string; count: number }>()
    useEffect(() => {
        if (!account || !visible) return
        let sequence = 0
        let timer: number
        const refresh = async () => {
            window.clearTimeout(timer)
            const ticket = ++sequence
            try {
                const { unread_count } = await apiService.getNotificationUnreadCount()
                if (ticket === sequence) setBadge({ owner: account, count: unread_count })
            } catch {
                // A transient failure leaves the last known count until the next poll.
            } finally {
                if (ticket === sequence) timer = window.setTimeout(refresh, INBOX_REFRESH_MS)
            }
        }
        void refresh()
        window.addEventListener('focus', refresh)
        window.addEventListener(NOTIFICATIONS_CHANGED_EVENT, refresh)
        return () => {
            sequence++
            window.clearTimeout(timer)
            window.removeEventListener('focus', refresh)
            window.removeEventListener(NOTIFICATIONS_CHANGED_EVENT, refresh)
        }
    }, [account, visible])
    return badge?.owner === account ? badge.count : 0
}
