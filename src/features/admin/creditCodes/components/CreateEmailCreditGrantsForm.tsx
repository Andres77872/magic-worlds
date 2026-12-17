import { useEffect, useMemo, useRef, useState, type FormEvent } from 'react'
import { useTranslation } from 'react-i18next'
import { Loader2, Send } from 'lucide-react'
import { ApiError, apiService } from '@/infrastructure/api'
import { pendingGrantKey } from '@/infrastructure/api/authSession'
import type { EmailCreditBatchSummary, EmailCreditGrant, EmailGrantProgress } from '@/shared'
import { Button, Field, Icon, Input, Textarea } from '@/ui/primitives'
import type { StudioToast } from '../hooks/useCreditCodesStudio'
import { parseEmails, toIsoOrNull } from './formUtils'
import { formatStamp } from './creditCodeFormat'

interface CreateEmailCreditGrantsFormProps {
    operator: string
    onCreated: (grants: EmailCreditGrant[]) => void
    notify: (toast: StudioToast) => void
    setError: (message: string | null) => void
}

// Bound the creation transaction to the same recipient count as Worlds API.
const MAX_EMAILS = 500
// Worlds reserves up to 20 recipients in one request. Stop on stalled progress.
const MAX_TRANCHES = Math.ceil(MAX_EMAILS / 20)

function counts(rows: EmailCreditGrant[]): EmailGrantProgress | null {
    const id = rows[0]?.batch_id
    if (!id) return null
    const result = { batch_id: id, pending: 0, reserved: 0, accepted: 0, uncertain: 0, blocked: 0, cancelled: 0 }
    for (const row of rows) if (row.email_admission_status) result[row.email_admission_status]++
    return result
}

export function CreateEmailCreditGrantsForm({ operator, onCreated, notify, setError }: CreateEmailCreditGrantsFormProps) {
    const { t } = useTranslation()
    const [emailsRaw, setEmailsRaw] = useState('')
    const [credits, setCredits] = useState('100')
    const [label, setLabel] = useState('')
    const [expiresAt, setExpiresAt] = useState('')
    const [reason, setReason] = useState('')
    const [sending, setSending] = useState(false)
    const busy = useRef(false)
    const active = useRef(true)
    const [progress, setProgress] = useState<EmailGrantProgress | null>(null)
    const [interruption, setInterruption] = useState<string | null>(null)
    const [pausedFor, setPausedFor] = useState(0)
    useEffect(() => {
        active.current = true
        return () => { active.current = false }
    }, [])
    useEffect(() => {
        if (pausedFor <= 0) return
        const timer = window.setTimeout(() => setPausedFor(value => Math.max(value - 1, 0)), 1000)
        return () => window.clearTimeout(timer)
    }, [pausedFor])
    const [batch, setBatch] = useState<EmailCreditGrant[]>([])
    const [recent, setRecent] = useState<EmailCreditBatchSummary[] | null>(null)
    const storageKey = pendingGrantKey(operator)
    const [pendingKey, setPendingKey] = useState<string | null>(() => {
        try {
            const key = sessionStorage.getItem(storageKey)
            return key && /^[0-9a-f]{32}$/.test(key) ? key : null
        } catch { return null }
    })
    const [retrySame, setRetrySame] = useState(false)
    const emails = useMemo(() => parseEmails(emailsRaw), [emailsRaw])
    const creditsValue = Number(credits)
    // The API stores whole credits in an unsigned MySQL column.
    const creditsValid = Number.isSafeInteger(creditsValue) && creditsValue > 0 && creditsValue <= 4294967295
    const tooMany = emails.length > MAX_EMAILS
    const canSend = emails.length > 0 && !tooMany && creditsValid && !sending && (!pendingKey || retrySame)

    function remember(key: string | null) {
        setPendingKey(key)
        setRetrySame(false)
        try {
            if (key) sessionStorage.setItem(storageKey, key)
            else sessionStorage.removeItem(storageKey)
        } catch {
            // The operator can also recover recent batches on the server.
        }
    }

    function showBatch(rows: EmailCreditGrant[]) {
        setBatch(rows)
        setProgress(counts(rows))
        setInterruption(null)
    }

    async function advance(rows: EmailCreditGrant[]) {
        let previous = counts(rows)
        if (!previous || pausedFor > 0) return
        const id = previous.batch_id
        setInterruption(null)
        try {
            for (let step = 0; active.current && step < MAX_TRANCHES; step++) {
                const next = await apiService.dispatchEmailGrantBatch(previous.batch_id, rows.length)
                if (!active.current) return
                setProgress(next)
                if (next.pending === 0 || next.pending >= previous.pending) break
                previous = next
            }
        } catch (err) {
            if (!active.current) return
            const wait = err instanceof ApiError ? err.retryAfterSeconds : undefined
            if (wait && wait > 0) setPausedFor(wait)
            setInterruption(t('admin.creditCodes.emailGrants.interrupted'))
            if (err instanceof ApiError && (err.status === 401 || err.status === 403)) return
        }
        if (!active.current) return
        try {
            // A disconnected response may have confirmed only part of this tranche.
            const latest = await apiService.getEmailGrantBatch(id)
            if (active.current && latest?.[0]?.batch_id === id) {
                setBatch(latest)
                setProgress(counts(latest))
            }
        } catch {
            if (active.current) setInterruption(t('admin.creditCodes.emailGrants.interrupted'))
        }
    }

    async function resume() {
        if (busy.current || !progress || pausedFor > 0) return
        busy.current = true
        setSending(true)
        try {
            await advance(batch)
            if (active.current) onCreated(batch)
        } finally {
            busy.current = false
            setSending(false)
        }
    }

    async function confirmed(rows: EmailCreditGrant[], start = false) {
        if (!active.current) return
        remember(null)
        showBatch(rows)
        setRecent(null)
        setEmailsRaw('')
        setLabel('')
        setExpiresAt('')
        setReason('')
        notify({
            tone: 'success',
            title: t('admin.creditCodes.emailGrants.toastCreated'),
            message: t('admin.creditCodes.emailGrants.toastCreatedCount', { count: rows.length }),
        })
        if (start) await advance(rows)
        if (active.current) onCreated(rows)
    }

    async function inspect(kind: 'pending' | 'recent' | 'batch', id?: string) {
        if (busy.current) return
        setSending(true)
        busy.current = true
        setError(null)
        try {
            if (kind === 'pending' && pendingKey) await confirmed(await apiService.lookupEmailGrantBatch(pendingKey))
            if (kind === 'recent') setRecent(await apiService.recentEmailGrantBatches())
            if (kind === 'batch' && id) showBatch(await apiService.getEmailGrantBatch(id))
        } catch (err) {
            if (kind === 'pending' && err instanceof ApiError && err.status === 404) setRetrySame(true)
            else setError(t('admin.creditCodes.emailGrants.lookupFailed'))
        } finally {
            busy.current = false
            setSending(false)
        }
    }

    const handleSubmit = async (event: FormEvent<HTMLFormElement>) => {
        event.preventDefault()
        if (!canSend || busy.current) return
        const key = pendingKey ?? Array.from(crypto.getRandomValues(new Uint8Array(16)),
            value => value.toString(16).padStart(2, '0')).join('')
        remember(key)
        busy.current = true
        setSending(true)
        setError(null)
        try {
            const created = await apiService.createEmailCreditGrants({
                emails,
                credits: creditsValue,
                label: label.trim() || null,
                expires_at: toIsoOrNull(expiresAt),
                reason: reason.trim() || null,
            }, key)
            await confirmed(created, true)
        } catch (err) {
            if (err instanceof ApiError && [400, 422].includes(err.status) && !pendingKey) {
                remember(null)
                setError(t('admin.creditCodes.emailGrants.invalid'))
            } else {
                setError(t('admin.creditCodes.emailGrants.unconfirmed'))
            }
        } finally {
            busy.current = false
            setSending(false)
        }
    }

    return (
        <form className="flex flex-col gap-4" onSubmit={(event) => void handleSubmit(event)}>
            <div className="flex flex-wrap items-center gap-2">
                <Button type="button" size="sm" variant="secondary" disabled={sending}
                    onClick={() => recent ? setRecent(null) : void inspect('recent')}>
                    {t('admin.creditCodes.emailGrants.recent')}
                </Button>
                {pendingKey && <Button type="button" size="sm" variant="primary" disabled={sending}
                    onClick={() => void inspect('pending')}>{t('admin.creditCodes.emailGrants.lookup')}</Button>}
            </div>
            {pendingKey && !sending && <p role="status" className="font-ui text-label text-amber-500">
                {t(retrySame ? 'admin.creditCodes.emailGrants.retryHint' : 'admin.creditCodes.emailGrants.unconfirmed')}
            </p>}
            {recent && <div className="flex flex-wrap gap-2">
                {recent.length === 0 && <p role="status">{t('admin.creditCodes.emailGrants.none')}</p>}
                {recent.map(item => <Button key={item.batch_id} type="button" variant="ghost" size="sm" disabled={sending}
                    onClick={() => void inspect('batch', item.batch_id)}>
                    {formatStamp(item.created_at)} · {item.batch_size} · {item.batch_id.slice(0, 8)}
                </Button>)}
            </div>}
            {batch.length > 0 && <div className="rounded-md bg-ink-700 p-3 font-ui text-label text-parchment-200">
                <p role="status">{t('admin.creditCodes.emailGrants.batchSummary', {
                    batch: batch[0].batch_id?.slice(0, 8),
                    count: batch.length,
                    amount: batch.reduce((sum, row) => sum + row.credits, 0),
                })}</p>
                {progress && <>
                    <p className="mt-2" role="status">{t('admin.creditCodes.emailGrants.progress', { ...progress })}</p>
                    {interruption && <p role="alert" className="mt-2 text-amber-500">{interruption}</p>}
                    {(progress.pending + progress.uncertain + progress.reserved > 0) && (
                        <Button type="button" variant="secondary" size="sm" className="mt-2"
                            disabled={sending || pausedFor > 0} onClick={() => void resume()}>
                            {pausedFor > 0
                                ? t('admin.creditCodes.emailGrants.wait', { seconds: pausedFor })
                                : t('admin.creditCodes.emailGrants.resume')}
                        </Button>
                    )}
                </>}
                <details className="mt-2">
                    <summary className="cursor-pointer text-ember-300">{t('admin.creditCodes.emailGrants.contents')}</summary>
                    <ul className="mt-2 flex flex-col gap-1">
                        {batch.map(row => <li className="break-words" key={row.grant_id}>
                            #{row.grant_id} · {row.email} · {row.credits}
                            {row.email_admission_status && <> · {t(`admin.creditCodes.emailGrants.admission.${row.email_admission_status}`)}</>}
                        </li>)}
                    </ul>
                </details>
            </div>}
            <Field
                label={t('admin.creditCodes.emailGrants.emailsLabel')}
                error={tooMany ? t('admin.creditCodes.emailGrants.tooMany', { max: MAX_EMAILS }) : undefined}
                helper={t('admin.creditCodes.emailGrants.emailsHelper', { count: emails.length })}
            >
                <Textarea
                    value={emailsRaw}
                    onChange={(event) => setEmailsRaw(event.target.value)}
                    placeholder={t('admin.creditCodes.emailGrants.emailsPlaceholder')}
                />
            </Field>
            <div className="grid gap-4 sm:grid-cols-2">
                <Field label={t('admin.creditCodes.fields.creditsLabel')} helper={t('admin.creditCodes.fields.creditsHelper')}>
                    <Input
                        type="number"
                        min={1}
                        step={1}
                        inputMode="numeric"
                        value={credits}
                        onChange={(event) => setCredits(event.target.value)}
                        placeholder="100"
                    />
                </Field>
                <Field label={t('admin.creditCodes.fields.expiresLabel')} helper={t('admin.creditCodes.fields.expiresHelper')}>
                    <Input type="datetime-local" value={expiresAt} onChange={(event) => setExpiresAt(event.target.value)} />
                </Field>
            </div>
            <Field label={t('admin.creditCodes.fields.labelLabel')} helper={t('admin.creditCodes.fields.labelHelper')}>
                <Input
                    value={label}
                    maxLength={120}
                    onChange={(event) => setLabel(event.target.value)}
                    placeholder={t('admin.creditCodes.fields.labelPlaceholder')}
                />
            </Field>
            <Field label={t('admin.creditCodes.fields.reasonLabel')} helper={t('admin.creditCodes.fields.reasonHelper')}>
                <Input
                    value={reason}
                    maxLength={255}
                    onChange={(event) => setReason(event.target.value)}
                    placeholder={t('admin.creditCodes.fields.reasonPlaceholder')}
                />
            </Field>
            <div className="flex justify-end">
                <Button
                    type="submit"
                    variant="primary"
                    disabled={!canSend}
                    iconLeft={<Icon icon={sending ? Loader2 : Send} size={15} className={sending ? 'animate-spin' : undefined} />}
                >
                    {t(retrySame ? 'admin.creditCodes.emailGrants.retry' : 'admin.creditCodes.emailGrants.create')}
                </Button>
            </div>
        </form>
    )
}
