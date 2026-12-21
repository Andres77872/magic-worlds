import { useId, useRef, useState } from 'react'
import { useTranslation } from 'react-i18next'
import { Archive, Bell, BookOpen, ChevronRight, CircleAlert, CircleCheck, Ellipsis, FilePenLine, FilePlus, FolderInput, FolderPen, FolderPlus, Image, ImagePlus, MailOpen, Music, FolderMinus, TriangleAlert, Volume2 } from 'lucide-react'
import { useWorkspace } from '@/app/hooks/useWorkspace'
import { useWorkspaceOrigin } from '@/ui/components/useWorkspaceOrigin'
import { Button, Icon, IconButton, Popover, cx } from '@/ui/primitives'
import { formatApiDateTime, formatApiTime } from '@/utils/time'
import { isMcpReviewNotice } from '@/infrastructure/api/appAssistantToolsContract'
import type { McpReviewNotice } from '@/shared/types/appAssistantTools.types'
import type { UserNotification } from '@/shared'
import { mcpIntentKey } from '@/features/appAssistant/toolCatalog'
import { canReviewMcpNotice } from '../notificationAvailability'

const key = 'sidebar.notifications.'

interface RowProps {
    item: UserNotification
    targetName?: string
    origin?: string | null
    today: boolean
    unreadOnly: boolean
    disabled: boolean
    unavailable: boolean
    onOpen?: () => void
    onReview: (notice: McpReviewNotice) => void
    onRead: () => void
    onDismiss: () => void
}

function reviewIcon(notice: McpReviewNotice) {
    if (notice.action === 'delete') return FolderMinus
    if (notice.action === 'stage_image') return ImagePlus
    if (notice.group === 'collection_members_edit') return FolderInput
    if (notice.group === 'collections_edit') return notice.action === 'create' ? FolderPlus : FolderPen
    if (notice.group === 'lorebooks_edit') return BookOpen
    if (notice.group === 'resources_create') return FilePlus
    return FilePenLine
}

const regularIcon = { info: Bell, success: CircleCheck, warning: TriangleAlert, error: CircleAlert }

export function NotificationRow({ item, targetName, origin, today, unreadOnly, disabled, unavailable, onOpen,
    onReview, onRead, onDismiss }: RowProps) {
    const { t, i18n } = useTranslation()
    const { activeWorkspaces, status } = useWorkspace()
    const from = useWorkspaceOrigin(origin)
    const [menu, setMenu] = useState(false)
    const [expanded, setExpanded] = useState(false)
    const anchor = useRef<HTMLButtonElement>(null)
    const description = useId()
    const grant = item.type === 'credit_grant_available'
    const promotion = grant || item.type === 'credits_added' || item.category === 'credits'
    const isReview = item.type === 'mcp.review_requested'
    const proposal = isReview && isMcpReviewNotice(item.metadata) ? item.metadata : null
    const workspace = activeWorkspaces.find(w => w.id === proposal?.workspace_id)
    const reviewable = proposal && workspace && status === 'ready' && canReviewMcpNotice(proposal)
    const action = proposal ? mcpIntentKey(proposal.group, proposal.action) : undefined
    const intent = proposal ? t('appAssistantTools.mcp.intent.' + action) : ''
    const kind = proposal?.target_type
    const subject = kind === 'collection' ? t('appAssistantTools.mcp.collection')
        : kind ? t('appAssistant.focusKinds.' + (kind === 'adventure_template' ? 'adventure' : kind)) : ''
    const job = item.type === 'job_failed' ? item.metadata?.job_kind : null
    const mediaIcon = job === 'image' ? Image : job === 'theme_song' ? Music : job === 'tts' ? Volume2 : null
    const title = isReview ? targetName && reviewable ? t(key + 'action.' + action, { name: targetName })
        : intent || t('appAssistantTools.mcp.reviewTitle') : mediaIcon ? t(key + 'failure.' + job)
        : promotion ? t(grant ? 'creditDetails.emailCreditGrants.cardTitle' : 'profile.tabs.promotions') : item.title
    const date = formatApiDateTime(item.created_at, { dateStyle: 'medium', timeStyle: 'short' }, i18n.language)
    const read = !!item.read_at
    const warning = item.severity === 'warning' || item.severity === 'error'
    const blocked = isReview ? !reviewable : unavailable
    const detail = unavailable ? t('workspaceActivity.notifications.unavailable')
        : isReview && !reviewable && status !== 'loading' ? t(key + 'reviewUnavailable')
        : isReview ? ['MCP', subject, workspace?.name].filter(Boolean).join(' · ')
        : mediaIcon ? t(key + 'jobHint')
        : promotion ? t(grant ? 'creditDetails.promotionNotice' : 'creditDetails.redeem.successBody') : item.body
    const when = today ? formatApiTime(item.created_at, undefined, i18n.language) :
        formatApiDateTime(item.created_at, { day: 'numeric', month: 'short' }, i18n.language)
    const primary = isReview ? t(key + 'review') : onOpen && !blocked
        ? mediaIcon ? t(key + 'jobHint') : promotion ? t(key + 'open') : item.action_label || t(key + 'open') : title
    const toggle = () => {
        setExpanded(value => !value)
        // In Unread a read receipt removes the row. Keep the full message
        // available until the reader closes it or explicitly marks it read.
        if (!read && (expanded || !unreadOnly)) onRead()
    }
    const activate = () => {
        if (reviewable && proposal) onReview(proposal)
        else if (onOpen && !blocked) onOpen()
        else toggle()
    }

    return <article aria-labelledby={description + '-title'}
        className={cx('group flex min-w-0 items-center gap-0 font-ui transition-colors hover:bg-ink-700 focus-within:bg-ink-700',
            !read && 'bg-ember-500/[.035]')}>
        <button type="button" aria-label={blocked || title === primary ? title : primary + ' · ' + title} aria-describedby={description + '-meta'}
            aria-haspopup={reviewable ? 'dialog' : undefined}
            aria-expanded={!isReview && !onOpen || blocked ? expanded : undefined}
            disabled={disabled} onClick={activate}
            className="flex min-h-14 min-w-0 flex-1 cursor-pointer items-center gap-2 py-2 pr-1 pl-1 text-left focus-visible:-outline-offset-2 disabled:cursor-wait sm:gap-3 sm:pl-3">
            <span className={cx('size-1.5 shrink-0 rounded-full', !read && 'bg-ember-400')} aria-hidden />
            <Icon icon={proposal ? reviewIcon(proposal) : mediaIcon || regularIcon[item.severity]} size={18}
                className={cx('shrink-0', warning ? 'text-blood-300' : isReview ? 'text-arcane-300'
                    : item.severity === 'success' ? 'text-verdant-500' : 'text-parchment-300')} />
            <span id={description} className="min-w-0 flex-1">
                <span id={description + '-title'} dir="auto" title={title} className={cx('block text-sm leading-5 sm:text-body sm:leading-5',
                    expanded ? 'wrap-anywhere' : 'truncate', read ? 'font-medium text-parchment-200' : 'font-semibold text-parchment-50')}>
                    {title}
                </span>
                <span id={description + '-meta'} className="flex items-baseline justify-between gap-2 text-label leading-5 text-parchment-300">
                    <span title={detail} className={expanded ? 'min-w-0 wrap-anywhere' : 'truncate'}>
                        {!read && <span className="sr-only">{t(key + 'new')} </span>}
                        {from.foreign && <span>{from.name ? t('workspaceActivity.origin.label', { name: from.name }) : t('workspaceActivity.origin.unknown')}</span>}
                        {from.foreign && ' · '}
                        {reviewable ? <>
                            <span className="text-arcane-300">MCP</span>
                            <span className="hidden sm:inline"> · {subject}</span>
                            {' · '}<bdi>{workspace.name}</bdi>
                        </> : <span role={blocked ? 'status' : undefined}>{detail}</span>}
                    </span>
                    <time dateTime={item.created_at} title={date} className="shrink-0 text-caption tabular-nums sm:hidden">{when}</time>
                </span>
                {expanded && <>
                    {mediaIcon && <span className="block pt-1 wrap-anywhere text-label text-parchment-200">{item.body}</span>}
                    <span className="block text-caption text-parchment-300">{date}</span>
                </>}
            </span>
            {reviewable && <span className="hidden items-center text-label font-medium text-ember-300 sm:flex">
                {t(key + 'reviewShort')}<Icon icon={ChevronRight} size={14} />
            </span>}
            <time className="hidden min-w-16 text-right text-caption text-parchment-300 tabular-nums sm:block" dateTime={item.created_at} title={date}>{when}</time>
        </button>
        {blocked && isReview && read ? <span className="w-10" /> : <IconButton label={t(key + 'options')} ref={anchor} disabled={disabled} aria-haspopup="dialog" aria-expanded={menu}
            aria-describedby={description} className="text-parchment-300!" onClick={() => setMenu(!menu)}>
            <Icon icon={Ellipsis} size={17} />
        </IconButton>}
        {menu && <Popover anchorRef={anchor} open label={t(key + 'options')} width={240}
            onClose={() => setMenu(false)} className="gap-0.5 p-1.5">
            <div className="px-3 py-2 wrap-anywhere text-label text-parchment-200">
                {title}<span className="block text-caption text-parchment-300">{date}</span>
            </div>
            {reviewable && <Button variant="ghost" size="sm" className="min-h-11 justify-start!" iconLeft={<Icon icon={FilePenLine} />}
                onClick={() => { setMenu(false); activate() }}>{t(key + 'review')}</Button>}
            {!read && <Button variant="ghost" size="sm" className="min-h-11 justify-start!" iconLeft={<Icon icon={MailOpen} />}
                onClick={() => { setMenu(false); onRead() }}>{t(key + 'markRead')}</Button>}
            {!isReview && <>
                {onOpen && !blocked && <Button variant="ghost" size="sm" className="min-h-11 justify-start!"
                    iconLeft={<Icon icon={Bell} />} onClick={() => { setMenu(false); toggle() }}>
                    {t(key + (expanded ? 'hideDetails' : 'details'))}
                </Button>}
                <Button variant="ghost" size="sm" className="min-h-11 justify-start!" iconLeft={<Icon icon={Archive} />}
                    onClick={() => { setMenu(false); onDismiss() }}>{t(key + 'dismiss')}</Button>
            </>}
        </Popover>}
    </article>
}
