import type { LorebookSelection } from '@/shared/types/lorebook.types'
import { useEffect, useLayoutEffect, useRef, useState } from 'react'
import { useTranslation } from 'react-i18next'
import { useWorkspace } from '@/app/hooks/useWorkspace'
import { authSession } from '@/infrastructure/api/authSession'
import { ApiError } from '@/infrastructure/api'
import { useScopedApi } from '@/shared/hooks/useScopedApi'
import type { Lorebook, LorebookProposal } from '@/shared/types/lorebook.types'
import { Button, Modal, SwitchRow } from '@/ui/primitives'
import { readSavedLorebook } from '../lorebookTransforms'

export interface LorebookReviewControls {
    canApply: (proposal: LorebookProposal) => boolean
    canContinueConversation?: (conversationId: number) => boolean
    onConversation?: (conversationId: number | null) => void
    onApplyingChange?: (busy: boolean) => void
    startApply: (proposal: LorebookProposal) => number | null
    onApplied: (book: Lorebook, generation: number, proposal: LorebookProposal) => void
}

interface Props {
    conversationId: number
    workspaceId?: string | null
    revision: string
    disabled: boolean
    canApply?: LorebookReviewControls['canApply']
    onApplied?: LorebookReviewControls['onApplied']
    startApply?: LorebookReviewControls['startApply']
    onApplyingChange?: LorebookReviewControls['onApplyingChange']
}

function ReviewValue({ value, field }: { value: unknown; field?: string }) {
    const { t } = useTranslation()
    if (value == null || value === '' || Array.isArray(value) && !value.length)
        return <span className="italic text-fg-muted">{t('assistantChat.review.empty')}</span>
    if (typeof value === 'boolean') return <>{t(value ? 'assistantChat.review.yes' : 'assistantChat.review.no')}</>
    if (Array.isArray(value)) return <ul className="flex flex-wrap gap-2">
        {value.map((item, index) => <li key={index} className="rounded-md border border-line px-2 py-1">
            <ReviewValue value={item} />
        </li>)}
    </ul>
    if (typeof value === 'object') return <dl className="space-y-1.5">
        {Object.entries(value).map(([key, item]) => <div key={key}>
            <dt className="text-caption text-fg-muted">{t('assistantChat.review.' + key, { defaultValue: key })}</dt>
            <dd><ReviewValue value={item} field={key} /></dd>
        </div>)}
    </dl>
    const option = field === 'entryType' || field === 'selectiveLogic' || field === 'insertionPosition'
    const label = option ? t('lorebookStudio.options.' + field + '.' + value + (field === 'entryType' ? '' : '.label'),
        { defaultValue: String(value) }) : String(value)
    return <span className="whitespace-pre-wrap [overflow-wrap:anywhere]">{label}</span>
}

/** The request receipt is historical. Only an explicit Apply can initiate a write;
 * after that write, deliver a separately fetched current book to the editor. */
export function LorebookProposals({ conversationId, workspaceId, revision, disabled, canApply, onApplied, startApply, onApplyingChange }: Props) {
    const { t } = useTranslation()
    const prefix = 'lorebookStudio.review.'
    const fieldLabel = (key?: string) => key ? t('assistantChat.review.' + key, { defaultValue: key }) : ''
    const api = useScopedApi(workspaceId)
    const { capture, isCurrent, workspaceEpoch } = useWorkspace()
    const [items, setItems] = useState<LorebookProposal[]>([])
    const [review, setReview] = useState<LorebookProposal | null>(null)
    const [confirmed, setConfirmed] = useState(false)
    const [busy, setBusy] = useState(false)
    const [error, setError] = useState('')
    const [attempt, setAttempt] = useState(0)
    const [pendingRead, setPendingRead] = useState<{ requestId: string; generation: number } | null>(null)
    const mounted = useRef(false)
    const running = useRef(false)
    useLayoutEffect(() => { mounted.current = true; return () => { mounted.current = false } }, [])
    useLayoutEffect(() => () => { if (running.current) onApplyingChange?.(false) }, [onApplyingChange])
    useEffect(() => {
        if (!api) return
        const controller = new AbortController()
        const scope = capture(), owner = authSession.getSnapshot()
        const current = () => !controller.signal.aborted && isCurrent(scope) && authSession.isCurrent(owner)
        api.listLorebookProposals(conversationId, controller.signal).then(records => {
            if (current()) {
                // An older list response cannot make a confirmed receipt pending again.
                setItems(prev => records.map(p => !p.receipt ? prev.find(r => r.request_id === p.request_id && r.receipt) ?? p : p))
                setError('')
            }
        }).catch(() => { if (current()) setError('loadFailed') })
        return () => controller.abort()
    }, [api, conversationId, revision, attempt, capture, isCurrent, workspaceEpoch])
    const [excluded, setExcluded] = useState<number[]>([])
    const [selection, setSelection] = useState<LorebookSelection>()
    const chosen = review?.changes.flatMap((_, i) => excluded.includes(i) ? [] : [i]) ?? []
    const partial = !!excluded.length && !review?.receipt
    const verify = async () => {
        if (!review || !api || busy || !chosen.length) return
        const scope = capture(), owner = authSession.getSnapshot()
        const current = () => mounted.current && isCurrent(scope) && authSession.isCurrent(owner)
        setBusy(true)
        setError('')
        try {
            const result = await api.reviewLoreSelection(conversationId, review, chosen)
            if (current()) setSelection(result)
        } catch { if (current()) setError('conflict') }
        finally { if (mounted.current) setBusy(false) }
    }
    const deletions = review?.changes.filter((_, i) => !excluded.includes(i)).some(change => change.op === 'delete') ?? false
    const eligible = review && !disabled && (!canApply || canApply(review))
    const apply = async () => {
        if (!review || !api || running.current || partial && !selection) return
        const retryRead = review.receipt && pendingRead?.requestId === review.request_id ? pendingRead : null
        if (!retryRead && (!eligible || review.receipt || deletions && !confirmed)) return
        const scope = capture(), owner = authSession.getSnapshot()
        const generation = retryRead ? retryRead.generation : startApply ? startApply(review) : 0
        if (generation === null) { setError('storageFailed'); return }
        const current = () => mounted.current && isCurrent(scope) && authSession.isCurrent(owner)
        running.current = true
        onApplyingChange?.(true)
        setBusy(true)
        setError('')
        let receipt = review.receipt
        try {
            receipt ??= selection ? await api.applyLorebookProposal(conversationId, review, confirmed, selection)
                : await api.applyLorebookProposal(conversationId, review, confirmed)
            if (!current()) return
            const completed = { ...review, changes: chosen.map(i => review.changes[i]), receipt }
            setItems(prev => prev.map(p => p.request_id === review.request_id ? completed : p))
            setReview(completed)
            setPendingRead({ requestId: review.request_id, generation })
            const head = readSavedLorebook(await api.getLorebookDraft(receipt.book_id), receipt.book_id)
            if (!current()) return
            onApplied?.(head, generation, review)
            setPendingRead(null)
            setReview(null)
        } catch (e) {
            if (current()) setError(receipt ? 'readAfterApply' : e instanceof ApiError && [409, 412].includes(e.status) ? 'conflict' : 'applyFailed')
        } finally {
            running.current = false
            if (mounted.current) { setBusy(false); onApplyingChange?.(false) }
        }
    }
    if (!items.length && !error && !review) return null
    return <div className="flex max-h-36 flex-col gap-2 overflow-auto p-3">
        {items.map(p => <Button variant={p.receipt ? 'ghost' : 'arcane'} size="sm" key={p.request_id}
            onClick={() => { setReview(p); setConfirmed(false); setError(''); setExcluded([]); setSelection(undefined) }}>
            {t(prefix + (p.receipt ? 'receiptButton' : 'reviewButton'), { count: p.changes.length, field: p.changes[0]?.title ?? fieldLabel(p.changes[0]?.field) })}
        </Button>)}
        {error && !review && <Button size="sm" variant="ghost" onClick={() => setAttempt(v => v + 1)}>{t(prefix + error)}</Button>}
        {review && <Modal open title={t(prefix + (review.receipt ? 'applied' : 'title'))} onClose={() => { if (!busy) setReview(null) }}
            footer={review.receipt
                ? pendingRead?.requestId === review.request_id && <Button disabled={busy} onClick={() => void apply()}>{t(prefix + 'readHead')}</Button>
                : partial && !selection ? <Button disabled={!eligible || busy || !chosen.length} onClick={() => void verify()}>{t('lorePlan.check')}</Button>
                : <Button disabled={!eligible || busy || deletions && !confirmed} onClick={() => void apply()}>{t(prefix + 'apply')}</Button>}>
            <div className="flex flex-col gap-3">
                {!review.receipt && !partial && !selection && <Button variant="ghost" size="sm" disabled={busy || !eligible} onClick={() => void verify()}>{t('lorePlan.runExamples')}</Button>}
                {selection && !review.receipt && <>
                    <p role="status">{t('lorePlan.checked')}</p>
                    {selection.examples?.map((item, i) => <p key={item.id} className={item.after ? 'text-parchment-200' : 'text-ember-300'}>
                        {t('lorePlan.examples')} {i + 1} · {review.changes.find(c => c.id === item.entry_id)?.title ?? item.entry_id}
                        {' · '}{t(item.before ? 'lorePlan.passed' : 'lorePlan.failed')} → {t(item.after ? 'lorePlan.passed' : 'lorePlan.failed')}
                    </p>)}
                    {selection.examples?.length === 0 && <p>{t('lorePlan.noExamples')}</p>}
                </>}
                {review.changes.map((change, index) => selection && !review.receipt && excluded.includes(index) ? null : <section key={index} className="border-b border-line pb-3">
                    {!review.receipt && review.changes.length > 1 && !selection && <SwitchRow variant="plain"
                        disabled={busy} label={t('lorePlan.partial') + ' · ' + (index + 1)}
                        checked={!excluded.includes(index)} onChange={on => {
                            setConfirmed(false)
                            setExcluded(prev => on ? prev.filter(i => i !== index) : [...prev, index])
                        }} />}
                    <h3 className="mb-3 font-semibold">{change.op && t(prefix + change.op)} {change.title} {fieldLabel(change.field)}</h3>
                    <div className="grid gap-3 text-label sm:grid-cols-2">
                        <div className="min-w-0 rounded-lg border border-line p-3">
                            <h4 className="mb-2 text-caption text-fg-muted">{t(prefix + 'before')}</h4>
                            <ReviewValue value={change.before} field={change.field} />
                        </div>
                        <div className="min-w-0 rounded-lg bg-arcane-500/10 p-3">
                            <h4 className="mb-2 text-caption text-arcane-300">{t(prefix + 'after')}</h4>
                            <ReviewValue value={change.after} field={change.field} />
                        </div>
                    </div>
                    <details className="mt-2 text-caption text-fg-muted">
                        <summary className="cursor-pointer">{t('assistantChat.review.details')}</summary>
                        <pre className="whitespace-pre-wrap [overflow-wrap:anywhere]">{JSON.stringify(change, null, 2)}</pre>
                    </details>
                </section>)}
                {!review.receipt && selection && <Button disabled={busy} variant="ghost" onClick={() => { setSelection(undefined); setConfirmed(false) }}>{t('lorePlan.partial')}</Button>}
                {!review.receipt && deletions && <SwitchRow checked={confirmed} onChange={setConfirmed} label={t(prefix + 'confirmDeletes')} />}
                {!review.receipt && !eligible && <p role="status">{t(prefix + 'mismatch')}</p>}
                {error && <p role="alert">{t(prefix + error)}</p>}
            </div>
        </Modal>}
    </div>
}
