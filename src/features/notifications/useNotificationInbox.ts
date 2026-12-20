import { useCallback, useEffect, useRef, useState } from 'react'
import { useTranslation } from 'react-i18next'
import { isPageVisible } from '@/app/hooks/usePageFocus'
import { apiService } from '@/infrastructure/api'
import type { UserNotification } from '@/shared'
import { useMcpNoticeTitles } from './useMcpNoticeTitles'
import { INBOX_REFRESH_MS } from './useNotificationBadge'

const NOTIFICATION_PAGE_SIZE = 20
type Filter = 'all' | 'unread' | 'reviews'

export function useNotificationInbox(reviewing: boolean) {
    const { t } = useTranslation()
    const [items, setItems] = useState<UserNotification[]>([])
    const [snapshot, setSnapshot] = useState(0)
    const titles = useMcpNoticeTitles(items, snapshot, NOTIFICATION_PAGE_SIZE)
    const [pendingCount, setPendingCount] = useState<number>()
    const [dismissed, setDismissed] = useState<UserNotification>()
    const [restoring, setRestoring] = useState(false)
    const [loading, setLoading] = useState(true)
    const [refreshing, setRefreshing] = useState(false)
    const [filter, setFilter] = useState<Filter>('all')
    const unreadOnly = filter === 'unread'
    const reviewsOnly = filter === 'reviews'
    const category = reviewsOnly ? 'mcp_review' : undefined
    const [unreadCount, setUnreadCount] = useState<number>()
    const [pendingIds, setPendingIds] = useState<Set<number>>(() => new Set())
    const [markingAll, setMarkingAll] = useState(false)
    const [error, setError] = useState<string | null>(null)
    const [hasMore, setHasMore] = useState(false)
    const [loadingMore, setLoadingMore] = useState(false)

    const [revision, setRevision] = useState(0)
    const loadSeqRef = useRef(0)

    // Changing the filter or refreshing invalidates every earlier list and append.
    useEffect(() => {
        const seq = ++loadSeqRef.current
        void Promise.all([
            apiService.listNotifications({ unreadOnly, category, limit: NOTIFICATION_PAGE_SIZE, offset: 0 }),
            // An unavailable counter must not block access to the list itself.
            apiService.getNotificationUnreadCount(true).catch(() => null),
        ]).then(([response, unread]) => {
            if (seq !== loadSeqRef.current) return
            setError(null)
            setItems(response.items)
            setSnapshot(seq)
            setPendingCount(unread?.pending_count)
            setHasMore(response.items.length === response.limit)
            setUnreadCount(unread?.unread_count)
        }).catch(() => {
            if (seq !== loadSeqRef.current) return
            setError(t('sidebar.notifications.errors.load'))
        }).finally(() => {
            if (seq === loadSeqRef.current) {
                setLoading(false)
                setRefreshing(false)
            }
        })
        return () => { loadSeqRef.current += 1 }
    }, [t, unreadOnly, category, revision])

    const loadMore = async () => {
        if (!hasMore || loadingMore) return
        // Take a ticket without incrementing: appending a page must not invalidate
        // an in-flight refresh, but a refresh started meanwhile must invalidate
        // this append — otherwise its rows land in a list filtered differently.
        const seq = loadSeqRef.current
        setLoadingMore(true)
        setError(null)
        try {
            const response = await apiService.listNotifications({
                unreadOnly,
                category,
                limit: NOTIFICATION_PAGE_SIZE,
                offset: items.length,
            })
            if (seq !== loadSeqRef.current) return
            setItems((current) => {
                const seen = new Set(current.map((item) => item.notification_id))
                return [...current, ...response.items.filter((item) => !seen.has(item.notification_id))]
            })
            setHasMore(response.items.length === response.limit)
        } catch {
            if (seq !== loadSeqRef.current) return
            setError(t('sidebar.notifications.errors.load'))
        } finally {
            if (seq === loadSeqRef.current) setLoadingMore(false)
        }
    }

    const selectFilter = (value: Filter) => {
        if (value === filter) return
        setItems([])
        setHasMore(false)
        setLoadingMore(false)
        setLoading(true)
        setError(null)
        setFilter(value)
    }

    const refresh = useCallback(() => {
        setRefreshing(true)
        setLoadingMore(false)
        setError(null)
        setRevision(previous => previous + 1)
    }, [])

    const markRead = async (item: UserNotification): Promise<boolean> => {
        if (item.read_at) return true
        const seq = loadSeqRef.current
        setPendingIds((current) => new Set(current).add(item.notification_id))
        setError(null)
        try {
            const updated = await apiService.markNotificationRead(item.notification_id)
            if (seq !== loadSeqRef.current) return false
            setItems((current) => unreadOnly
                ? current.filter((candidate) => candidate.notification_id !== updated.notification_id)
                : current.map((candidate) => candidate.notification_id === updated.notification_id ? updated : candidate))
            setUnreadCount(current => current == null ? current : Math.max(0, current - 1))
            return true
        } catch {
            setError(t('sidebar.notifications.errors.update'))
            return false
        } finally {
            setPendingIds((current) => {
                const next = new Set(current)
                next.delete(item.notification_id)
                return next
            })
        }
    }

    const markAllRead = async () => {
        setMarkingAll(true)
        setError(null)
        try {
            await apiService.markAllNotificationsRead()
            const now = new Date().toISOString()
            setItems((current) => unreadOnly ? [] : current.map((item) => item.read_at ? item : { ...item, read_at: now }))
            if (unreadOnly) setHasMore(false)
            setUnreadCount(0)
        } catch {
            setError(t('sidebar.notifications.errors.update'))
        } finally {
            setMarkingAll(false)
        }
    }

    const dismiss = async (notificationId: number) => {
        const dismissed = items.find(item => item.notification_id === notificationId)
        if (!dismissed || dismissed.type === 'mcp.review_requested') return
        setPendingIds((current) => new Set(current).add(notificationId))
        setError(null)
        try {
            await apiService.dismissNotification(notificationId)
            setItems((current) => current.filter((item) => item.notification_id !== notificationId))
            setDismissed(dismissed)
            if (!dismissed.read_at) setUnreadCount(current => current == null ? current : Math.max(0, current - 1))
        } catch {
            setError(t('sidebar.notifications.errors.update'))
        } finally {
            setPendingIds((current) => {
                const next = new Set(current)
                next.delete(notificationId)
                return next
            })
        }
    }

    const restore = async () => {
        if (!dismissed || restoring) return
        setRestoring(true)
        try {
            await apiService.restoreNotification(dismissed.notification_id)
            setDismissed(undefined)
            refresh()
        } catch {
            setError(t('sidebar.notifications.errors.restore'))
        } finally {
            setRestoring(false)
        }
    }

    const mutating = markingAll || pendingIds.size > 0 || restoring
    const updating = loading || refreshing || mutating || loadingMore

    // A connected app can send requests while the inbox is open. Never replace a
    // review, interrupt a decision or reset a list the user has paged through.
    const live = !reviewing && !updating && !error && items.length <= NOTIFICATION_PAGE_SIZE
    useEffect(() => {
        if (!live) return
        let requested = false
        const update = () => {
            if (requested || !isPageVisible()) return
            requested = true
            refresh()
        }
        const timer = window.setTimeout(update, INBOX_REFRESH_MS)
        window.addEventListener('focus', update)
        document.addEventListener('visibilitychange', update)
        return () => {
            window.clearTimeout(timer)
            window.removeEventListener('focus', update)
            document.removeEventListener('visibilitychange', update)
        }
    }, [live, refresh])

    const resolveReview = (preparationId: string, revalidate = true) => {
        setPendingCount(count => count == null ? count : Math.max(0, count - 1))
        setItems(current => current.filter(n => n.type !== 'mcp.review_requested' || n.metadata?.preparation_id !== preparationId))
        if (revalidate && items.length <= NOTIFICATION_PAGE_SIZE) refresh()
    }

    const clearDismissed = useCallback(() => setDismissed(undefined), [])
    return { items, titles, pendingCount, dismissed, clearDismissed, restore, filter, selectFilter, unreadOnly, reviewsOnly, unreadCount, refreshing, refresh,
        loading, hasMore, loadingMore, loadMore, markRead, markAllRead, dismiss, markingAll, pendingIds,
        mutating, updating, error, resolveReview }
}
