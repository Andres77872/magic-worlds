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
    mode: 'ask' | 'propose'
    setMode: (mode: 'ask' | 'propose') => void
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

/** The request receipt is historical. Only an explicit Apply can initiate a write;
 * after that write, deliver a separately fetched current book to the editor. */
export function LorebookProposals({ conversationId, workspaceId, revision, disabled, canApply, onApplied, startApply, onApplyingChange }: Props) {
    const { t } = useTranslation()
    const prefix = 'lorebookStudio.review.'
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
    const deletions = review?.changes.some(change => change.op === 'delete') ?? false
    const eligible = review && !disabled && (!canApply || canApply(review))
    const apply = async () => {
        if (!review || !api || running.current) return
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
            receipt ??= await api.applyLorebookProposal(conversationId, review, confirmed)
            if (!current()) return
            const completed = { ...review, receipt }
            setItems(prev => prev.map(p => p.request_id === review.request_id ? completed : p))
            setReview(completed)
            setPendingRead({ requestId: review.request_id, generation })
            const head = readSavedLorebook(await api.getLorebook(receipt.book_id), receipt.book_id)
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
            onClick={() => { setReview(p); setConfirmed(false); setError('') }}>
            {t(prefix + (p.receipt ? 'receiptButton' : 'reviewButton'), { count: p.changes.length, field: p.changes[0]?.title ?? p.changes[0]?.field })}
        </Button>)}
        {error && !review && <Button size="sm" variant="ghost" onClick={() => setAttempt(v => v + 1)}>{t(prefix + error)}</Button>}
        {review && <Modal open title={t(prefix + (review.receipt ? 'applied' : 'title'))} onClose={() => { if (!busy) setReview(null) }}
            footer={review.receipt
                ? pendingRead?.requestId === review.request_id && <Button disabled={busy} onClick={() => void apply()}>{t(prefix + 'readHead')}</Button>
                : <Button disabled={!eligible || busy || deletions && !confirmed} onClick={() => void apply()}>{t(prefix + 'apply')}</Button>}>
            <div className="flex flex-col gap-3">
                {review.changes.map((change, index) => <section key={index} className="border-b border-line pb-3">
                    <strong>{change.op && t(prefix + change.op)} {change.title} {change.field}</strong>
                    <div className="text-caption text-fg-muted">{t(prefix + 'before')}</div>
                    <pre className="whitespace-pre-wrap break-words text-label">{JSON.stringify(change.before, null, 2)}</pre>
                    <div className="text-caption text-arcane-300">{t(prefix + 'after')}</div>
                    <pre className="whitespace-pre-wrap break-words text-label">{JSON.stringify(change.after, null, 2)}</pre>
                </section>)}
                {!review.receipt && deletions && <SwitchRow checked={confirmed} onChange={setConfirmed} label={t(prefix + 'confirmDeletes')} />}
                {!review.receipt && !eligible && <p role="status">{t(prefix + 'mismatch')}</p>}
                {error && <p role="alert">{t(prefix + error)}</p>}
            </div>
        </Modal>}
    </div>
}
