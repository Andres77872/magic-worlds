import { useId, useState } from 'react'
import { createPortal } from 'react-dom'
import { useTranslation } from 'react-i18next'
import { Check, ChevronDown, Clock3, Image, Save, TriangleAlert, X } from 'lucide-react'
import { ApiError, type ApiService } from '@/infrastructure/api'
import { studioReview } from '@/infrastructure/api/appAssistantToolsContract'
import { PendingImage } from '@/features/charaStudio/StudioImports'
import type { McpOperation } from '@/shared/types/appAssistantTools.types'
import { Button, Callout, Icon, SwitchRow, cx } from '@/ui/primitives'
import { McpIntent, McpReviewJson, McpReviewStatus } from './McpReviewSummary'

const prefix = 'appAssistantTools.mcp.'

function Impact({ item }: { item: McpOperation }) {
    const { t } = useTranslation()
    const image = studioReview(item)
    const effect = item.group === 'cards_edit' ? (item.target.id ? 'draft' : 'created')
        : item.group === 'lorebooks_edit' ? (item.target.id ? 'lorebookDraft' : 'newLorebook')
        : 'organizes'
    const fields = [...new Set(item.changes.flatMap(c => c.field && !c.op ? [c.field] : []))]
    const entries = item.changes.filter(change => change.op)
    const fieldLabel = (key: string) => {
        const name = key.replace(/^settings\./, '')
        if (name === 'position' || name === 'role') return t(prefix + name)
        const source = item.group === 'lorebooks_edit' ? 'assistantChat.review.' : 'streamFields.'
        return t(source + name, { defaultValue: key })
    }
    if (item.action === 'delete') return null
    return <div className="space-y-2 text-sm text-parchment-200">
        <p>{image ? t('charaStudio.imports.help') : t(prefix + effect)}</p>
        {!image && fields.length > 0 && <p className="wrap-anywhere">
            <span className="font-semibold text-parchment-100">{t(prefix + 'fields')}</span>{' '}
            {fields.map(fieldLabel).join(', ')}
        </p>}
        {entries.length > 0 && item.group !== 'collections_edit' && <ul className="space-y-1.5">
            {entries.map((change, index) => {
                const before = change.before as { card?: unknown; collection?: unknown } | null
                const after = change.after as { card?: unknown; collection?: unknown } | null
                const name = change.title ?? after?.card ?? before?.card
                const places = [before?.collection, after?.collection].filter(value => typeof value === 'string')
                return <li key={index} className="flex flex-wrap items-baseline gap-x-2 wrap-anywhere text-label">
                    <span className={cx('font-semibold', change.op === 'delete' ? 'text-blood-300' : 'text-parchment-100')}>
                        {t(prefix + 'operation.' + change.op)}
                    </span>
                    <bdi>{typeof name === 'string' ? name : change.id}</bdi>
                    {places.length > 0 && <span className="text-parchment-300">
                        {t(prefix + (change.op === 'add' ? 'to' : 'from'))} <bdi>{places.join(' → ')}</bdi>
                    </span>}
                    {change.op === 'update' && change.field && <span>{fieldLabel(change.field)}</span>}
                </li>
            })}
        </ul>}
    </div>
}

interface Props {
    item: McpOperation
    api: Pick<ApiService, 'getMcpStudioPreview' | 'decideMcpOperation'>
    disabled: boolean
    onBusy: (value: boolean) => void
    /** `saved` once the approved change is in the workspace, the change itself while it waits to be saved, `null` once rejected. */
    onDecision: (next: McpOperation | 'saved' | null) => void
    expanded: boolean
    onToggle?: () => void
    /** In the notification drawer the decision stays in its fixed footer. */
    decisionBar?: HTMLDivElement | null
}

type DecisionError = 'failedDecision' | 'stale' | 'savedElsewhere'

/** Mount only the chosen review. Leaving it drops its deletion consent and private preview. */
function ReviewDetails({ api, item, disabled, onBusy, onDecision, error, onError, decisionBar }: Props & {
    error?: DecisionError
    onError: (reason: DecisionError) => void
}) {
    const { t } = useTranslation()
    const [confirmed, setConfirmed] = useState(false)
    const [preview, setPreview] = useState(false)
    const [submitting, setSubmitting] = useState(false)
    const image = studioReview(item)
    const approved = item.state === 'approved'
    const deletions = item.changes.filter(c => c.op === 'delete').length
    const blocked = disabled || submitting || !!error
    const decide = async (approve: boolean) => {
        // An approved change already carries its confirmation. Approving it again only saves it.
        if (blocked || approve && !approved && deletions > 0 && !confirmed) return
        setSubmitting(true)
        onBusy(true)
        try {
            const next = await api.decideMcpOperation(item, approve, approve && confirmed)
            onDecision(next)
        } catch (cause) {
            // A review can stay open while its change is saved from the app or another tab.
            onError(!(cause instanceof ApiError) ? 'failedDecision' : cause.code === 'MCP_CHANGE_ALREADY_SAVED' ? 'savedElsewhere'
                : [403, 404, 409].includes(cause.status) ? 'stale' : 'failedDecision')
            setConfirmed(false)
        } finally {
            setSubmitting(false)
            onBusy(false)
        }
    }

    const actions = <div className="flex flex-wrap items-center justify-end gap-2">
        {submitting && <span role="status" className="text-label">{t(prefix + 'deciding')}</span>}
        <Button variant={approved ? 'ghost' : 'secondary'} size="sm" className="min-h-11 max-w-full" disabled={blocked}
            iconLeft={<Icon icon={X} size={16} className="hidden sm:block" />}
            onClick={() => void decide(false)}>{t(prefix + (approved ? 'withdraw' : 'reject'))}</Button>
        <Button variant={deletions ? 'danger' : 'primary'} size="sm" className="min-h-11"
            disabled={blocked || !approved && deletions > 0 && !confirmed}
            iconLeft={<Icon icon={approved ? Save : Check} size={16} className="hidden sm:block" />}
            onClick={() => void decide(true)}>{t(prefix + (approved ? 'saveNow' : 'approve'))}</Button>
    </div>
    return <div className="mt-3 space-y-3 border-t border-line pt-3">
        <Impact item={item} />
        {image && <div className="space-y-2">
            <Button variant="secondary" size="sm" aria-expanded={preview} className="min-h-11 max-w-full"
                iconLeft={<Icon icon={Image} size={16} />} onClick={() => setPreview(!preview)}>
                <span className="whitespace-normal">{t('charaStudio.imports.preview')} · {t('charaStudio.' + image.kind)} · {image.width} × {image.height}</span>
            </Button>
            {preview && <PendingImage api={api} item={item} />}
        </div>}
        {deletions > 0 && <Callout tone="danger" icon={<Icon icon={TriangleAlert} />}>
            <p>{t(prefix + (item.group === 'collections_edit' ? 'deleteCollection' : 'deleteEntries'), { count: deletions })}</p>
            {!approved && <SwitchRow variant="plain" label={t(prefix + 'confirm')} checked={confirmed}
                disabled={blocked} onChange={setConfirmed} className="pb-0!" />}
        </Callout>}
        <McpReviewJson item={item} />
        {approved && <p role="status" className="text-sm text-parchment-100">
            {t(prefix + (item.decided_by === 'app' ? 'acceptedByApp' : 'approved'))}
        </p>}
        {error && <Callout tone="warning" role="alert">{t(prefix + error)}</Callout>}
        {decisionBar && !approved ? createPortal(actions, decisionBar) : actions}
    </div>
}

export function McpReviewCard(props: Props) {
    const { item, expanded, onToggle, disabled } = props
    const { t } = useTranslation()
    const headingId = useId()
    // A collapsed card still represents the same server response. Require a fresh
    // read before retrying a conflict or a decision whose response was lost.
    const [error, setError] = useState<DecisionError>()
    const name = item.title || item.target.id || t(prefix + 'create')
    const approved = item.state === 'approved'
    const risk = item.changes.some(change => change.op === 'delete')
    const state = t(prefix + (approved ? 'awaitingApply' : 'awaitingApproval'))
    const action = item.group === 'collections_edit' && item.action === 'create' ? 'createCollection' : item.action ?? 'edit'
    return <article aria-labelledby={headingId} className="min-w-0 font-ui text-parchment-200">
        {onToggle ? <div className="relative flex min-h-14 items-center gap-2 py-2 hover:bg-ink-600/40 sm:gap-3">
            <Icon icon={approved ? Check : risk ? TriangleAlert : Clock3} size={17}
                className={cx('shrink-0', approved ? 'text-verdant-500' : risk ? 'text-blood-300' : 'text-ember-300')} />
            <div className="min-w-0 flex-1">
                <h3 id={headingId} dir="auto" title={name} className={cx('text-sm leading-5 font-semibold text-parchment-50',
                    expanded ? 'wrap-anywhere' : 'truncate')}>{name}</h3>
                {!expanded && <p className="truncate text-label leading-5 text-parchment-300">
                    <span className={approved ? 'text-verdant-500' : 'sr-only'}>{state} · </span>
                    {t(prefix + 'intent.' + action)}
                </p>}
            </div>
            <button type="button" aria-expanded={expanded} aria-label={t(prefix + (expanded ? 'collapse' : 'open'))}
                aria-describedby={headingId} disabled={disabled} onClick={onToggle}
                className="flex cursor-pointer items-center gap-1 text-label font-medium text-ember-300 after:absolute after:inset-0 disabled:cursor-wait disabled:opacity-50">
                <span className="hidden sm:inline">{t(prefix + (expanded ? 'collapse' : 'open'))}</span>
                <Icon icon={ChevronDown} size={18} className={cx('transition-transform', expanded && 'rotate-180')} />
            </button>
        </div> : <h3 id={headingId} dir="auto" className="wrap-anywhere font-display text-h3 font-semibold text-parchment-50">{name}</h3>}
        {expanded && <div className="space-y-2 pt-2 pb-4">
            <McpReviewStatus item={item} showRisk={false} />
            <McpIntent group={item.group} action={item.action} kind={item.target.kind} count={item.changes.length} />
            <ReviewDetails key={item.review_hash + item.state} {...props} error={error} onError={setError} />
        </div>}
    </article>
}
