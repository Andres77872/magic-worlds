import { useId, useState } from 'react'
import { useTranslation } from 'react-i18next'
import { Braces, Check, ChevronDown, Clock3, Plug } from 'lucide-react'
import type { McpOperation } from '@/shared/types/appAssistantTools.types'
import { Badge, Button, Icon, cx } from '@/ui/primitives'
import { formatApiDateTime } from '@/utils/time'

const prefix = 'appAssistantTools.mcp.'

type Description = Pick<McpOperation, 'group' | 'action'> & {
    kind: McpOperation['target']['kind']
    count: number
}

/** The exact invocation belongs in the review, alongside its human-readable effect. */
export function McpIntent({ group, action, kind, count }: Description) {
    const { t } = useTranslation()
    const subject = kind === 'collection' ? t(prefix + 'collection')
        : t('appAssistant.focusKinds.' + (kind === 'adventure_template' ? 'adventure' : kind))
    const intent = group === 'collections_edit' && action === 'create' ? 'createCollection' : action ?? 'edit'
    return <div className="min-w-0 space-y-1.5">
        <div className="flex flex-wrap items-baseline gap-x-2 gap-y-1 text-sm">
            <span className="font-semibold text-parchment-50">{t(prefix + 'intent.' + intent)}</span>
            <span className="text-label text-parchment-200">{subject} · {t(prefix + 'count', { count })}</span>
        </div>
        <p className="flex flex-wrap items-center gap-x-2 gap-y-1 font-mono text-caption text-arcane-300">
            <Icon icon={Plug} size={14} />
            <span className="sr-only">{t(prefix + 'tool')}</span>
            <code className="wrap-anywhere">mw_{group}</code>
            {action && <>
                <span className="sr-only">{t(prefix + 'action')}</span>
                <code className="rounded-xs bg-arcane-500/15 px-2 py-0.5">{action}</code>
            </>}
        </p>
    </div>
}

export function McpReviewStatus({ item, showRisk = true }: { item: McpOperation; showRisk?: boolean }) {
    const { t, i18n } = useTranslation()
    const approved = item.state === 'approved'
    const deletion = item.changes.some(c => c.op === 'delete')
    return <div className="flex flex-wrap items-center gap-2">
        <Badge tone={approved ? 'live' : 'ember'} icon={<Icon icon={approved ? Check : Clock3} size={13} />}>
            {t(prefix + (approved ? 'awaitingApply' : 'awaitingApproval'))}
        </Badge>
        {showRisk && deletion && <Badge tone="danger">{t(prefix + 'destructive')}</Badge>}
        {item.expires_at && <time dateTime={item.expires_at} className="text-caption text-parchment-300 sm:ml-auto">
            {t(prefix + 'expires', { date: formatApiDateTime(item.expires_at, { dateStyle: 'medium', timeStyle: 'short' }, i18n.language) })}
        </time>}
    </div>
}

/** Serialize only the expanded diff. No client-provided markup or remote links. */
export function McpReviewJson({ item }: { item: McpOperation }) {
    const { t } = useTranslation()
    const [json, setJson] = useState(false)
    const detailsId = useId()
    return <div className="overflow-hidden rounded-lg border border-line bg-ink-900">
        <Button variant="ghost" size="sm" full aria-expanded={json} aria-controls={json ? detailsId : undefined} className="min-h-11"
            iconLeft={<Icon icon={Braces} size={16} />} onClick={() => setJson(!json)}>
            <span className="flex-1 text-left whitespace-normal">{t(prefix + 'json')}</span>
            <Icon icon={ChevronDown} size={16} className={cx('transition-transform', json && 'rotate-180')} />
        </Button>
        {json && <div id={detailsId}>
            {item.target.id && <p className="px-4 py-1 wrap-anywhere text-caption text-parchment-300">
                {t(prefix + 'targetId')} <code className="font-mono">{item.target.id}</code>
            </p>}
            <pre dir="ltr" tabIndex={0} aria-label={t(prefix + 'json')}
                className="m-2 max-h-[40dvh] overflow-auto px-2 pb-2 font-mono text-label leading-relaxed whitespace-pre-wrap wrap-anywhere text-parchment-100">
                {JSON.stringify(item.changes, null, 2)}
            </pre>
        </div>}
    </div>
}
