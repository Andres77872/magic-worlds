import { useId, useState } from 'react'
import { createPortal } from 'react-dom'
import { useTranslation } from 'react-i18next'
import { Check, ChevronDown, Clock3, FileText, Image, Save, TriangleAlert, X } from 'lucide-react'
import { ApiError, type ApiService } from '@/infrastructure/api'
import { resourceReview, studioReview, type ResourceReview } from '@/infrastructure/api/appAssistantToolsContract'
import { PendingImage } from '@/features/charaStudio/StudioImports'
import { CardChangeList } from '@/features/creation/review/CardChangeList'
import type { LabelledCard } from '@/features/creation/review/cardLabels'
import { LorebookChangeList, lorebookWords } from '@/features/lorebook/components/LorebookChangeList'
import type { LorebookChange } from '@/features/lorebook/lorebookChanges'
import type { McpOperation } from '@/shared/types/appAssistantTools.types'
import { ChangeComparison, ChangedValue } from '@/ui/components/common/ChangeComparison'
import { Badge, Button, Callout, Icon, Switch, SwitchRow, cx } from '@/ui/primitives'
import { mcpIntentKey } from '../toolCatalog'
import { McpIntent, McpReviewJson, McpReviewStatus } from './McpReviewSummary'

const prefix = 'appAssistantTools.mcp.'

/** What the resource holds, as plain text: nothing the app sent is rendered as markup or a link. */
function ResourceSummary({ resource }: { resource: ResourceReview }) {
    const { t, i18n } = useTranslation()
    const source = resource.source
    return <dl className="grid gap-x-3 gap-y-1.5 text-label sm:grid-cols-[auto_1fr]">
        <dt className="font-semibold text-parchment-100">{t(prefix + 'resourceFile')}</dt>
        <dd className="wrap-anywhere"><bdi>{resource.fileName}</bdi> · {t(prefix + 'resourceSize', {
            count: resource.characters, formatted: resource.characters.toLocaleString(i18n.language) })}</dd>
        <dt className="font-semibold text-parchment-100">{t(prefix + 'resourceSource')}</dt>
        <dd className="wrap-anywhere">{source.type === 'url'
            ? <>{t(prefix + 'resourceFrom.url')} <code dir="ltr" className="font-mono text-caption">{source.url}</code></>
            : t(prefix + 'resourceFrom.' + source.type)}</dd>
        {resource.description && <>
            <dt className="font-semibold text-parchment-100">{t(prefix + 'resourceDescription')}</dt>
            <dd dir="auto" className="wrap-anywhere whitespace-pre-line">{resource.description}</dd>
        </>}
        {resource.triggers.length > 0 && <>
            <dt className="font-semibold text-parchment-100">{t(prefix + 'resourceTriggers')}</dt>
            <dd className="flex flex-wrap gap-1.5">{resource.triggers.map(trigger =>
                <Badge key={trigger} tone="arcane"><bdi>{trigger}</bdi></Badge>)}</dd>
        </>}
    </dl>
}

/** Load the exact text only when the author asks for it. */
function ResourceText({ api, item }: { api: Pick<ApiService, 'getMcpResourcePreview'>; item: McpOperation }) {
    const { t } = useTranslation()
    const [open, setOpen] = useState(false)
    const [text, setText] = useState<string>()
    const [state, setState] = useState<'idle' | 'loading' | 'failed'>('idle')
    const textId = useId()
    const toggle = async () => {
        if (open) { setOpen(false); return }
        setOpen(true)
        if (text !== undefined || state === 'loading') return
        setState('loading')
        try {
            setText(await api.getMcpResourcePreview(item))
            setState('idle')
        } catch {
            setState('failed')
        }
    }
    return <div className="space-y-2">
        <Button variant="secondary" size="sm" aria-expanded={open} aria-controls={open ? textId : undefined}
            className="min-h-11 max-w-full" iconLeft={<Icon icon={FileText} size={16} />} onClick={() => void toggle()}>
            <span className="whitespace-normal">{t(prefix + (open ? 'resourceHide' : 'resourceRead'))}</span>
        </Button>
        {open && <div id={textId}>
            {state === 'loading' && <p role="status" className="text-label">{t(prefix + 'resourceLoading')}</p>}
            {state === 'failed' && <Callout tone="warning" role="alert">{t(prefix + 'resourceFailed')}</Callout>}
            {text !== undefined && <pre dir="auto" tabIndex={0} aria-label={t(prefix + 'resourceText')}
                className="max-h-[50dvh] overflow-auto rounded-lg border border-line bg-ink-900 p-3 font-mono text-label leading-relaxed whitespace-pre-wrap wrap-anywhere text-parchment-100">
                {text}
            </pre>}
        </div>}
    </div>
}

/** Which operations of a lorebook change the author keeps. Without it the change is taken whole. */
interface Keeping {
    excluded: readonly number[]
    disabled: boolean
    onChange: (index: number, keep: boolean) => void
}

/** The change read as the editor would show it: what was there, and what there will be. */
function Comparison({ item, keeping }: { item: McpOperation; keeping?: Keeping }) {
    const { t } = useTranslation()
    if (item.group === 'cards_edit') {
        return <CardChangeList kind={item.target.kind as LabelledCard} changes={item.changes} created={!item.target.id} />
    }
    if (item.group === 'lorebooks_edit') {
        const words = lorebookWords(t)
        const nameOf = (change: LorebookChange) => [
            change.op ? change.title?.trim() || t('copilot.lorebook.untitled') : '',
            change.op === 'add' || change.op === 'delete' ? '' : words.field(change.field ?? ''),
        ].filter(Boolean).join(' · ')
        return <LorebookChangeList changes={item.changes as LorebookChange[]} detail={keeping && ((change, index) => (
            <label className="mt-1 inline-flex min-h-9 cursor-pointer items-center gap-2 font-ui text-caption text-parchment-200">
                <Switch size="sm" disabled={keeping.disabled} checked={!keeping.excluded.includes(index)}
                    aria-label={`${t('lorebookStudio.review.include')}: ${nameOf(change)}`}
                    onChange={keep => keeping.onChange(index, keep)} />
                {t('lorebookStudio.review.include')}
            </label>
        ))} />
    }
    const fields = item.changes.filter(change => change.field && !change.op)
    if (item.group !== 'collections_edit' || fields.length === 0) return null
    return <ChangeComparison changes={fields.map(change => ({
        id: change.field!,
        label: t('copilot.changes.fields.' + change.field, { defaultValue: change.field }),
        ...(item.target.id ? { before: <ChangedValue value={change.before} /> } : {}),
        after: <ChangedValue value={change.after} />,
    }))} />
}

function Impact({ item, keeping }: { item: McpOperation; keeping?: Keeping }) {
    const { t } = useTranslation()
    const image = studioReview(item)
    const resource = resourceReview(item)
    const effect = item.group === 'cards_edit' ? (item.target.id ? 'draft' : 'created')
        : item.group === 'lorebooks_edit' ? (item.target.id ? 'lorebookDraft' : 'newLorebook')
        : resource ? 'newResource' : 'organizes'
    if (item.action === 'delete') return null
    return <div className="space-y-2 text-sm text-parchment-200">
        <p>{image ? t('charaStudio.imports.help') : t(prefix + effect)}</p>
        {resource && <ResourceSummary resource={resource} />}
        {keeping && <p>{t(prefix + 'partial')}</p>}
        {!image && !resource && <Comparison item={item} keeping={keeping} />}
        {item.group === 'collection_members_edit' && <ul className="space-y-1.5">
            {item.changes.map((change, index) => {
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
                </li>
            })}
        </ul>}
    </div>
}

interface Props {
    item: McpOperation
    api: Pick<ApiService, 'getMcpStudioPreview' | 'getMcpResourcePreview' | 'decideMcpOperation'>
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
    const [excluded, setExcluded] = useState<readonly number[]>([])
    const image = studioReview(item)
    const approved = item.state === 'approved'
    // An approved change already covers all of it.
    const divisible = item.group === 'lorebooks_edit' && !approved && item.changes.length > 1
    const kept = item.changes.flatMap((_, index) => excluded.includes(index) ? [] : [index])
    const partial = kept.length < item.changes.length
    const deletions = kept.filter(index => item.changes[index].op === 'delete').length
    const blocked = disabled || submitting || !!error
    const decide = async (approve: boolean) => {
        // An approved change already carries its confirmation. Approving it again only saves it.
        if (blocked || approve && (kept.length === 0 || !approved && deletions > 0 && !confirmed)) return
        setSubmitting(true)
        onBusy(true)
        try {
            const next = approve && partial ? await api.decideMcpOperation(item, true, confirmed, kept)
                : await api.decideMcpOperation(item, approve, approve && confirmed)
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
            disabled={blocked || kept.length === 0 || !approved && deletions > 0 && !confirmed}
            iconLeft={<Icon icon={approved ? Save : Check} size={16} className="hidden sm:block" />}
            onClick={() => void decide(true)}>{t(prefix + (approved ? 'saveNow' : partial ? 'approvePart' : 'approve'))}</Button>
    </div>
    return <div className="mt-3 space-y-3 border-t border-line pt-3">
        <Impact item={item} keeping={divisible ? {
            excluded, disabled: blocked,
            onChange: (index, keep) => {
                setConfirmed(false)
                setExcluded(prev => keep ? prev.filter(i => i !== index) : [...prev, index])
            },
        } : undefined} />
        {image && <div className="space-y-2">
            <Button variant="secondary" size="sm" aria-expanded={preview} className="min-h-11 max-w-full"
                iconLeft={<Icon icon={Image} size={16} />} onClick={() => setPreview(!preview)}>
                <span className="whitespace-normal">{t('charaStudio.imports.preview')} · {t('charaStudio.' + image.kind)} · {image.width} × {image.height}</span>
            </Button>
            {preview && <PendingImage api={api} item={item} />}
        </div>}
        {resourceReview(item) && <ResourceText api={api} item={item} />}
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
    const action = mcpIntentKey(item.group, item.action)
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
