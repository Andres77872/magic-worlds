import { useId, useState, type ReactNode } from 'react'
import { useTranslation } from 'react-i18next'
import { ChevronDown, CircleAlert } from 'lucide-react'
import type { UserNotification } from '@/shared'
import { isWorkspaceUuid } from '@/infrastructure/api/workspaceContract'
import { Icon, cx } from '@/ui/primitives'
import { dateFromApiTimestamp, formatApiDateTime, parseApiTimestamp } from '@/utils/time'

type RenderRow = (item: UserNotification, today: boolean) => ReactNode

/** Never group decisions. Combine adjacent, identical job failures only
 * within the same local day and origin. Each job keeps its own read state. */
function sameFailure(first: UserNotification, item: UserNotification) {
    const kind = first.metadata?.job_kind
    return first.type === 'job_failed' && item.type === first.type && first.body === item.body
        && isWorkspaceUuid(first.metadata?.workspace_id)
        && (kind === 'image' || kind === 'theme_song' || kind === 'tts')
        && first.severity === item.severity && first.title === item.title
        && ['job_kind', 'operation', 'source', 'status', 'error_category', 'workspace_id'].every(
            field => item.metadata?.[field] === first.metadata?.[field])
        && dateFromApiTimestamp(first.created_at)?.toDateString() === dateFromApiTimestamp(item.created_at)?.toDateString()
}

function groupByDate(items: UserNotification[]) {
    const start = new Date()
    start.setHours(0, 0, 0, 0)
    const today = start.getTime()
    const yesterday = start.setDate(start.getDate() - 1)
    const week = start.setDate(start.getDate() - 5)
    const groups = new Map<string, UserNotification[][]>()
    for (const item of items) {
        const date = parseApiTimestamp(item.created_at)
        const period = date >= today ? 'today' : date >= yesterday ? 'yesterday' : date >= week ? 'week' : 'older'
        const list = groups.get(period) ?? []
        const previous = list[list.length - 1]
        if (previous && sameFailure(previous[0], item)) previous.push(item)
        else list.push([item])
        groups.set(period, list)
    }
    return [...groups]
}

function RepeatedFailure({ rows, today, render }: { rows: UserNotification[]; today: boolean; render: RenderRow }) {
    const [expanded, setExpanded] = useState(false)
    const { t, i18n } = useTranslation()
    const first = rows[0]
    const unread = rows.filter(row => !row.read_at).length
    return <div>
        <button type="button" aria-expanded={expanded} onClick={() => setExpanded(!expanded)}
            className={cx('flex min-h-14 w-full cursor-pointer items-center gap-2 py-2 pr-3 pl-1 text-left text-sm transition-colors hover:bg-ink-700 sm:gap-3 sm:pl-3',
                !!unread && 'bg-ember-500/[.035]')}>
            <span className={cx('size-1.5 shrink-0 rounded-full', !!unread && 'bg-ember-400')} aria-hidden />
            <Icon icon={CircleAlert} className="shrink-0 text-blood-300" />
            <span className="min-w-0 flex-1">
                <span className={unread ? 'font-semibold text-parchment-50' : 'text-parchment-200'}>
                    {t('sidebar.notifications.repeated.' + first.metadata?.job_kind, { count: rows.length })}
                </span>
                <span className="block text-label text-parchment-300">
                    {t('sidebar.notifications.unreadCount', { count: unread })} · {formatApiDateTime(first.created_at, undefined, i18n.language)}
                </span>
            </span>
            <Icon icon={ChevronDown} className={cx('shrink-0 text-parchment-200 transition-transform', expanded && 'rotate-180')} />
        </button>
        {expanded && <div className="divide-y divide-line-faint pl-2 sm:pl-6">{rows.map(row => render(row, today))}</div>}
    </div>
}

export function NotificationTimeline({ items, render }: { items: UserNotification[]; render: RenderRow }) {
    const { t } = useTranslation()
    const id = useId()
    return groupByDate(items).map(([period, groups]) => (
        <section key={period} aria-labelledby={id + period}>
            <h2 id={id + period} className="pt-4 pb-1.5 pl-1 font-ui text-label font-semibold text-parchment-300 sm:pt-5">
                {t('sidebar.notifications.period.' + period)}
            </h2>
            <div className="divide-y divide-line-faint border-b border-line-faint">
                {groups.map(rows => rows.length === 1 ? render(rows[0], period === 'today')
                    : <RepeatedFailure key={rows[0].notification_id} rows={rows} today={period === 'today'} render={render} />)}
            </div>
        </section>
    ))
}
