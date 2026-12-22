/**
 * The lorebook changes an assistant conversation proposed, for the author to read
 * and apply one by one. The server writes them into the saved book: this is the
 * review of the general assistant, which has no book open.
 */
import { useEffect, useLayoutEffect, useRef, useState } from 'react'
import { useTranslation } from 'react-i18next'
import { useWorkspace } from '@/app/hooks/useWorkspace'
import { authSession } from '@/infrastructure/api/authSession'
import { ApiError } from '@/infrastructure/api'
import { useScopedApi } from '@/shared/hooks/useScopedApi'
import type { Lorebook, LorebookProposal, LorebookSelection } from '@/shared/types/lorebook.types'
import { Button, Modal, Switch, SwitchRow } from '@/ui/primitives'
import type { LorebookChange } from '../lorebookChanges'
import { readSavedLorebook } from '../lorebookTransforms'
import { LorebookChangeList, lorebookWords } from './LorebookChangeList'

interface LorebookProposalsProps {
    conversationId: number
    workspaceId?: string | null
    /** Changes with each turn: the list is read again. */
    revision: string
    disabled: boolean
    /** The author lets the assistant edit lorebooks. */
    canApply: boolean
    /** The book as the server saved it. */
    onApplied: (book: Lorebook) => void
}

const PREFIX = 'lorebookStudio.review.'

export function LorebookProposals({ conversationId, workspaceId, revision, disabled, canApply, onApplied }: LorebookProposalsProps) {
    const { t } = useTranslation()
    const api = useScopedApi(workspaceId)
    const { capture, isCurrent, workspaceEpoch } = useWorkspace()
    const [items, setItems] = useState<LorebookProposal[]>([])
    const [review, setReview] = useState<LorebookProposal | null>(null)
    const [excluded, setExcluded] = useState<readonly number[]>([])
    const [selection, setSelection] = useState<LorebookSelection>()
    const [confirmed, setConfirmed] = useState(false)
    const [busy, setBusy] = useState(false)
    const [error, setError] = useState('')
    const [attempt, setAttempt] = useState(0)
    /** Applied, but the saved book could not be read yet. */
    const [unread, setUnread] = useState<string | null>(null)
    const mounted = useRef(false)
    const running = useRef(false)
    useLayoutEffect(() => { mounted.current = true; return () => { mounted.current = false } }, [])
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

    const open = (proposal: LorebookProposal) => {
        setReview(proposal)
        setConfirmed(false)
        setError('')
        setExcluded([])
        setSelection(undefined)
    }
    const choosing = Boolean(review && !review.receipt && !selection)
    const chosen = review?.changes.flatMap((_, index) => (excluded.includes(index) ? [] : [index])) ?? []
    const partial = excluded.length > 0 && !review?.receipt
    const deletions = chosen.some(index => review?.changes[index].op === 'delete')
    const eligible = Boolean(review) && !disabled && canApply

    const verify = async () => {
        if (!review || !api || busy || !chosen.length) return
        const scope = capture(), owner = authSession.getSnapshot()
        const current = () => mounted.current && isCurrent(scope) && authSession.isCurrent(owner)
        setBusy(true)
        setError('')
        try {
            const result = await api.reviewLoreSelection(conversationId, review, chosen)
            if (current()) setSelection(result)
        } catch { if (current()) setError('moved') }
        finally { if (mounted.current) setBusy(false) }
    }
    const apply = async () => {
        if (!review || !api || running.current || partial && !selection) return
        const readOnly = review.receipt !== null && unread === review.request_id
        if (!readOnly && (!eligible || review.receipt || deletions && !confirmed)) return
        const scope = capture(), owner = authSession.getSnapshot()
        const current = () => mounted.current && isCurrent(scope) && authSession.isCurrent(owner)
        running.current = true
        setBusy(true)
        setError('')
        let receipt = review.receipt
        try {
            receipt ??= selection ? await api.applyLorebookProposal(conversationId, review, confirmed, selection)
                : await api.applyLorebookProposal(conversationId, review, confirmed)
            if (!current()) return
            const applied = { ...review, changes: chosen.map(index => review.changes[index]), receipt }
            setItems(prev => prev.map(p => p.request_id === review.request_id ? applied : p))
            setReview(applied)
            setExcluded([])
            setUnread(review.request_id)
            // The receipt says what was asked; the book is what the server holds now.
            const head = readSavedLorebook(await api.getLorebookDraft(receipt.book_id), receipt.book_id)
            if (!current()) return
            onApplied(head)
            setUnread(null)
            setReview(null)
        } catch (e) {
            if (current()) setError(receipt ? 'readAfterApply' : e instanceof ApiError && [409, 412].includes(e.status) ? 'moved' : 'applyFailed')
        } finally {
            running.current = false
            if (mounted.current) setBusy(false)
        }
    }

    if (!items.length && !error && !review) return null
    const words = lorebookWords(t)
    const nameOf = (change: LorebookChange) => change.title?.trim() || (change.op ? t('copilot.lorebook.untitled') : words.field(change.field ?? ''))
    /** The place of each row on screen in the proposal, which is how the server knows it. */
    const shown = review?.changes.flatMap((change, index) => (selection && !review.receipt && excluded.includes(index) ? [] : [{ change, index }])) ?? []
    return <div className="flex max-h-36 flex-col gap-2 overflow-auto p-3">
        {items.map(p => <Button variant={p.receipt ? 'ghost' : 'arcane'} size="sm" key={p.request_id} onClick={() => open(p)}>
            {t(PREFIX + (p.receipt ? 'receiptButton' : 'reviewButton'), { count: p.changes.length, field: p.changes[0] ? nameOf(p.changes[0]) : '' })}
        </Button>)}
        {error && !review && <Button size="sm" variant="ghost" onClick={() => setAttempt(v => v + 1)}>{t(PREFIX + error)}</Button>}
        {review && <Modal open size="xl" title={t(PREFIX + (review.receipt ? 'applied' : 'title'))} onClose={() => { if (!busy) setReview(null) }}
            footer={review.receipt
                ? unread === review.request_id && <Button disabled={busy} onClick={() => void apply()}>{t(PREFIX + 'readHead')}</Button>
                : partial && !selection ? <Button disabled={!eligible || busy || !chosen.length} onClick={() => void verify()}>{t('lorePlan.check')}</Button>
                : <Button disabled={!eligible || busy || deletions && !confirmed} onClick={() => void apply()}>{t(PREFIX + 'apply')}</Button>}>
            <div className="flex flex-col gap-3 font-ui text-label">
                {choosing && !partial && <Button className="self-start" variant="ghost" size="sm" disabled={busy || !eligible} onClick={() => void verify()}>{t('lorePlan.runExamples')}</Button>}
                {selection && !review.receipt && <>
                    <p role="status">{t('lorePlan.checked')}</p>
                    {selection.examples?.map((item, i) => <p key={item.id} className={item.after ? 'text-parchment-200' : 'text-ember-300'}>
                        {t('lorePlan.examples')} {i + 1} · {review.changes.find(c => c.id === item.entry_id)?.title ?? item.entry_id}
                        {' · '}{t(item.before ? 'lorePlan.passed' : 'lorePlan.failed')} → {t(item.after ? 'lorePlan.passed' : 'lorePlan.failed')}
                    </p>)}
                    {selection.examples?.length === 0 && <p>{t('lorePlan.noExamples')}</p>}
                </>}
                <LorebookChangeList
                    changes={shown.map(({ change }) => change)}
                    detail={(change, position) => {
                        const { index } = shown[position]
                        if (!choosing || review.changes.length < 2) return null
                        return (
                            <label className="mt-2 inline-flex cursor-pointer items-center gap-2 font-ui text-caption text-parchment-200">
                                <Switch
                                    size="sm" disabled={busy} checked={!excluded.includes(index)}
                                    aria-label={`${t(PREFIX + 'include')}: ${nameOf(change)}${change.op === 'update' ? ` · ${words.field(change.field ?? '')}` : ''}`}
                                    onChange={on => {
                                        setConfirmed(false)
                                        setExcluded(prev => on ? prev.filter(i => i !== index) : [...prev, index])
                                    }}
                                />
                                {t(PREFIX + 'include')}
                            </label>
                        )
                    }}
                />
                {!review.receipt && selection && <Button className="self-start" size="sm" disabled={busy} variant="ghost" onClick={() => { setSelection(undefined); setConfirmed(false) }}>{t('lorePlan.partial')}</Button>}
                {!review.receipt && deletions && <SwitchRow checked={confirmed} onChange={setConfirmed} label={t(PREFIX + 'confirmDeletes')} />}
                {!review.receipt && !eligible && <p role="status">{t(PREFIX + 'mismatch')}</p>}
                {error && <p role="alert">{t(PREFIX + error)}</p>}
            </div>
        </Modal>}
    </div>
}
