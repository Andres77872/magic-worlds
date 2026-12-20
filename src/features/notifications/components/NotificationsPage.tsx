import { useId, useRef, useState } from 'react'
import { useTranslation } from 'react-i18next'
import { Bell, CheckCheck, RefreshCw } from 'lucide-react'
import { useAuth, useBackgroundTasks, useNavigation } from '@/app/hooks'
import { useWorkspace } from '@/app/hooks/useWorkspace'
import { pageNeedsWorkspace } from '@/app/router/pageAccess'
import { pageFromHash } from '@/features/gallery/galleryLinks'
import { useOriginNavigation, type OriginTarget } from '@/features/workspaces/originNavigation'
import { normalizeRoute } from '@/features/workspaces/workspaceRouting'
import { useNotificationInbox } from '../useNotificationInbox'
import type { McpReviewNotice } from '@/shared/types/appAssistantTools.types'
import { McpNotificationReview } from './McpNotificationReview'
import { isWorkspaceUuid } from '@/infrastructure/api/workspaceContract'
import { isMcpReviewNotice } from '@/infrastructure/api/appAssistantToolsContract'
import type { BackgroundTaskPublic, UserNotification } from '@/shared'
import { NotificationTimeline } from './NotificationTimeline'
import { EmptyState } from '@/ui/components'
import { NotificationRow } from './NotificationRow'
import { Button, Callout, Icon, IconButton, PageHeader, TabPanel, Tabs, Toast } from '@/ui/primitives'
import { canReviewMcpNotice, notificationActionAvailable } from '../notificationAvailability'

function Counter({ count }: { count?: number }) {
    if (!count) return null
    return <span className="inline-block min-w-4 rounded-xs bg-parchment-50/[.08] px-1.5 text-center text-caption leading-5 tabular-nums">
        <span className="sr-only"> (</span>{count}<span className="sr-only">)</span>
    </span>
}

function InboxSkeleton() {
    const { t } = useTranslation()
    return <div role="status" className="pt-8 motion-safe:animate-pulse">
        <span className="sr-only">{t('common.loading')}</span>
        {['w-2/5', 'w-1/3', 'w-1/2', 'w-2/5'].map((width, index) =>
            <div key={index} className="flex h-14 items-center gap-3 border-b border-line-faint px-4" aria-hidden>
                <div className="size-5 rounded-full bg-ink-600" />
                <div className="flex-1 space-y-2"><div className={'h-2 rounded-xs bg-ink-600 ' + width} /><div className="h-2 w-1/4 rounded-xs bg-ink-700" /></div>
            </div>)}
    </div>
}

function metadataString(item: UserNotification, key: string): string | null {
    const value = item.metadata?.[key]
    return typeof value === 'string' && value ? value : null
}

/** The `#/…` route of a notice's action, if it has one. */
function actionHash(item: UserNotification): string | null {
    return item.action_url?.includes('#/') ? item.action_url.slice(item.action_url.indexOf('#/')) : null
}

/**
 * Workspace R1: the inbox is account-wide. A content notice (a generation job,
 * or an action into workspace content) opens in the workspace it came from:
 * `metadata.workspace_id`, else the workspace of a job this client tracks. A
 * legacy notice without either never falls back to the selected workspace.
 */
function noticeOrigin(item: UserNotification, tasks: BackgroundTaskPublic[]): string | null {
    const stated = metadataString(item, 'workspace_id')
    if (stated) return isWorkspaceUuid(stated) ? stated : null
    const jobId = metadataString(item, 'job_id')
    if (!jobId) return null
    const owned = tasks.find((task) => task.task_id === jobId && task.organization?.workspace_id)
    return owned?.organization?.workspace_id ?? null
}

function isContentNotice(item: UserNotification, isAuthenticated: boolean): boolean {
    if (metadataString(item, 'workspace_id') || metadataString(item, 'job_kind') || metadataString(item, 'job_id')) return true
    const hash = actionHash(item)
    const page = hash ? pageFromHash(hash) : null
    return Boolean(page && pageNeedsWorkspace(page, isAuthenticated))
}

export function NotificationsPage() {
    const { accountKey } = useAuth()
    return <Inbox key={accountKey} />
}

function Inbox() {
    const { t } = useTranslation()
    const { setPage } = useNavigation()
    const { isAuthenticated } = useAuth()
    const { openDrawer: openTasks, tasks, trackTask } = useBackgroundTasks()
    const { selectedWorkspaceId, activeWorkspaces, status } = useWorkspace()
    const { navigateToOrigin } = useOriginNavigation()
    /** Notices whose target is no longer available (missing, hidden or unknown workspace). */
    const [unavailableIds, setUnavailableIds] = useState<Set<number>>(() => new Set())
    const [review, setReview] = useState<McpReviewNotice>()
    const reviewWorkspace = activeWorkspaces.find(w => w.id === review?.workspace_id)
    const openReview = review && reviewWorkspace && status === 'ready' && canReviewMcpNotice(review)

    const { items, titles, pendingCount, dismissed, clearDismissed, restore, filter, selectFilter, unreadOnly, reviewsOnly, unreadCount, refreshing, refresh,
        loading, hasMore, loadingMore, loadMore, markRead, markAllRead, dismiss, markingAll, pendingIds,
        mutating, updating, error, resolveReview } = useNotificationInbox(!!openReview)

    const markUnavailable = (notificationId: number) =>
        setUnavailableIds((current) => new Set(current).add(notificationId))

    const followAction = async (item: UserNotification) => {
        if (!notificationActionAvailable(item)) return
        // Navigation is independent of the read receipt.
        void markRead(item)
        const hash = actionHash(item)
        const page = hash ? pageFromHash(hash) : null
        if (!isContentNotice(item, isAuthenticated)) {
            // Account notices (membership, credits, …) are not workspace content.
            if (page && hash) setPage(page, { hash })
            return
        }
        const origin = noticeOrigin(item, tasks)
        if (!origin) {
            markUnavailable(item.notification_id)
            return
        }
        const jobKind = metadataString(item, 'job_kind')
        const jobId = metadataString(item, 'job_id')
        if (!(page && hash) && (jobKind === 'theme_song' || item.type === 'job_failed' && (jobKind === 'tts' || jobKind === 'image'))) {
            // The tasks drawer is account-wide; another workspace's task is read there and labeled.
            if ((origin !== selectedWorkspaceId || item.type === 'job_failed') && jobId && trackTask) {
                try {
                    const operation = jobKind === 'tts' ? 'text_to_speech' : jobKind === 'image' ? 'image_generation' : 'theme_song'
                    await trackTask(operation, jobId, origin)
                } catch {
                    markUnavailable(item.notification_id)
                    return
                }
            }
            openTasks()
            return
        }
        // A notice saved with a retired gallery link opens the route that link names now.
        const target: Omit<OriginTarget, 'workspaceId'> | null = page && hash
            ? normalizeRoute(page, hash)
            : jobKind === 'image' ? { page: 'gallery-media' } : null
        if (!target) return
        const outcome = await navigateToOrigin({ workspaceId: origin, ...target })
        if (outcome === 'unavailable') markUnavailable(item.notification_id)
    }

    const id = useId()
    const filters = useRef<HTMLDivElement>(null)
    const showReview = (item: UserNotification, notice: McpReviewNotice) => {
        setReview(notice)
        void markRead(item)
    }
    // Only advance after an explicit click. Each proposal opens a new scoped
    // review, with fresh server data and no inherited deletion confirmation.
    const position = items.findIndex(item => item.metadata?.preparation_id === review?.preparation_id)
    const nextNotice = openReview && [...items.slice(position + 1), ...items.slice(0, Math.max(0, position))].find(item => {
        const pointer = item.metadata
        return item.type === 'mcp.review_requested' && isMcpReviewNotice(pointer) &&
            pointer.preparation_id !== review.preparation_id && canReviewMcpNotice(pointer) &&
            activeWorkspaces.some(w => w.id === pointer.workspace_id)
    })
    const closeReview = (resolved: boolean) => {
        setReview(undefined)
        if (resolved && review) resolveReview(review.preparation_id)
        if (resolved || unreadOnly) filters.current?.querySelector<HTMLButtonElement>('[aria-selected="true"]')?.focus()
    }
    const tabs = [
        { value: 'all' as const, label: t('sidebar.notifications.all') },
        { value: 'unread' as const, label: t('sidebar.notifications.unreadOnly'), trailing: <Counter count={unreadCount} /> },
        { value: 'reviews' as const, label: t('sidebar.notifications.reviews'), trailing: <Counter count={pendingCount} /> },
    ]

    return <div className="mx-auto w-full max-w-5xl px-3 py-3 sm:px-8 sm:py-7">
        <div className="flex items-center justify-between gap-1">
            <PageHeader title={t('sidebar.notifications.title')} className="min-w-0 flex-1" />
            <div className="flex shrink-0 items-center gap-1">
                {!reviewsOnly && <Button variant="ghost" size="sm" className="min-h-11 max-sm:w-11 max-sm:px-0!"
                    aria-label={t('sidebar.notifications.markAllRead')} title={t('sidebar.notifications.markAllRead')}
                    disabled={unreadCount === 0 || updating} onClick={() => void markAllRead()}>
                    <Icon icon={CheckCheck} size={18} />
                    <span className="hidden sm:inline">{t('sidebar.notifications.markAllRead')}</span>
                </Button>}
                <IconButton label={t('sidebar.notifications.refresh')} size="lg" disabled={refreshing || mutating} onClick={refresh}>
                    <Icon icon={RefreshCw} size={17} className={refreshing ? 'animate-spin' : undefined} />
                </IconButton>
            </div>
        </div>
        <div ref={filters} className="mt-1 sm:mt-3">
            <Tabs idBase={id} value={filter} aria-label={t('sidebar.notifications.filters')}
                options={tabs.map(tab => ({ ...tab, disabled: mutating }))} onChange={selectFilter}
                className="overflow-x-auto [&>button]:min-h-11 [&>button]:gap-1.5 [&>button>span]:pl-0! [&>button]:text-parchment-200 [&>button[aria-selected=true]]:text-ember-300 max-sm:justify-between max-sm:gap-0 max-sm:[&>button]:px-1.5 max-sm:[&>button]:text-label" />
        </div>
        <span role="status" className="sr-only">
            {!loading && unreadCount != null && t('sidebar.notifications.unreadCount', { count: unreadCount })}
        </span>
        {tabs.map(tab => <TabPanel key={tab.value} value={tab.value} idBase={id} active={filter}>
            {tab.value === filter && <div aria-busy={loading || refreshing || loadingMore}>
                {error && <Callout role="alert" tone="danger" className="mt-4"
                    action={<Button variant="secondary" size="sm" disabled={updating} onClick={refresh}>{t('common.tryAgain')}</Button>}>
                    {error}
                </Callout>}
                {loading ? <InboxSkeleton /> : !items.length && !error && !hasMore ? (
                    <EmptyState
                        icon={<Icon icon={reviewsOnly ? CheckCheck : Bell} size={26} />}
                        message={t('sidebar.notifications.' + (reviewsOnly ? 'noReviews' : unreadOnly ? 'emptyUnread' : 'empty'))}
                        secondaryText={t('sidebar.notifications.' + (reviewsOnly ? 'reviewHint' : 'emptyHint'))}
                    />
                ) : <NotificationTimeline items={items} render={(item, today) => {
                    const mcp = item.type === 'mcp.review_requested'
                    const actionable = !mcp && notificationActionAvailable(item) && Boolean(actionHash(item) || item.metadata?.job_kind)
                    return <NotificationRow key={item.notification_id} item={item} today={today} unreadOnly={unreadOnly}
                        origin={mcp ? null : noticeOrigin(item, tasks)}
                        targetName={titles[String(item.metadata?.preparation_id)]}
                        unavailable={unavailableIds.has(item.notification_id)}
                        disabled={pendingIds.has(item.notification_id) || markingAll || refreshing || loadingMore}
                        onRead={() => void markRead(item)} onDismiss={() => void dismiss(item.notification_id)}
                        onOpen={actionable ? () => void followAction(item) : undefined}
                        onReview={pointer => showReview(item, pointer)} />
                }} />}
                {hasMore && <div className="flex justify-center py-4">
                    <Button variant="secondary" disabled={updating} onClick={() => void loadMore()}>
                        {t(loadingMore ? 'sidebar.notifications.loadingMore' : 'sidebar.notifications.loadMore')}
                    </Button>
                </div>}
            </div>}
        </TabPanel>)}
        {openReview && <McpNotificationReview key={review.preparation_id} notice={review} workspace={reviewWorkspace.name}
            onClose={closeReview} onNext={nextNotice ? () => {
                if (!isMcpReviewNotice(nextNotice.metadata)) return
                resolveReview(review.preparation_id, false)
                showReview(nextNotice, nextNotice.metadata)
            } : undefined} />}
        {dismissed && !openReview && <Toast key={dismissed.notification_id} open tone="success" onClose={clearDismissed}
            title={t('sidebar.notifications.dismissed')} autoCloseMs={false}
            action={{ label: t('sidebar.notifications.undo'), onClick: () => void restore() }} />}
    </div>
}
