import { useEffect, useRef, useState } from 'react'
import { useTranslation } from 'react-i18next'
import { Button, Callout, Field, Input, Modal, Select } from '@/ui/primitives'
import type { CreditAccount } from '@/shared'
import type { AdminCredits, CreditAdjustment } from '@/shared/types/credits.types'
import { apiService } from '@/infrastructure/api'
import { generateUUID } from '@/utils/uuid'
import { llmRecoveryMessage } from '@/features/llmProfiles/llmRecovery'
import { BalanceCard } from './CreditPanels'
import { useCredits } from './context'

interface Props {
    actor: string
    member: CreditAccount
    onClose: () => void
    onSaved: () => void
}

function Preview({ pending, data }: { pending: CreditAdjustment; data: AdminCredits }) {
    const { t } = useTranslation()
    if ('period' in pending) {
        const period = data[pending.period]
        return <p>{t('accountCredits.adminEffect', {
            source: t(`accountCredits.${pending.period}`), before: period.remaining, after: period.allocation,
        })}</p>
    }
    if ('action_id' in pending) {
        const receipt = data.recent.find(item => item.action_id === pending.action_id)
        if (!receipt) return null
        return <p>{t('accountCredits.adminEffect', {
            source: t('accountCredits.adminCharge', { source: t(`accountCredits.${receipt.sources[0]}`) }),
            before: receipt.net_credits, after: receipt.net_credits - pending.credits,
        })}</p>
    }
    const before = data.wallet.dev_pack.available
    return <p>{t('accountCredits.adminEffect', {
        source: t('accountCredits.dev_pack'), before, after: before + (pending.grant_id ? -pending.credits : pending.credits),
    })}</p>
}

export function AdminCreditDialog({ member, actor, onClose, onSaved }: Props) {
    const { t } = useTranslation()
    const { balance, failed } = useCredits()
    const [data, setData] = useState<AdminCredits | null>(null)
    const [reason, setReason] = useState('')
    const [action, setAction] = useState('')
    const [pending, setPending] = useState<CreditAdjustment | null>(null)
    const [saving, setSaving] = useState(false)
    const [error, setError] = useState('')
    const [saved, setSaved] = useState('')
    const [version, setVersion] = useState(0)
    const previewRef = useRef<HTMLElement>(null)
    useEffect(() => {
        if (pending) previewRef.current?.focus()
    }, [pending])
    useEffect(() => {
        let alive = true
        void apiService.getAdminCredits(member.user_id).then(row => {
            if (alive) setData(row)
        }).catch(() => { if (alive) setError(t('accountCredits.failed')) })
        return () => { alive = false }
    }, [member.user_id, version, t])
    const options = [
        ...(balance?.prices.packs ?? []).map(amount => ({ value: String(amount), label: t('accountCredits.grant') + ' · ' + amount })),
        ...(data?.packs ?? []).map(pack => ({ value: '#' + pack.event_id, label: t('accountCredits.adjust') + ' · #' + pack.event_id + ' · ' + pack.available })),
        ...(data?.recent ?? []).filter(row => row.status === 'settled' && row.net_credits > 0).map(row => ({
            value: 'refund-' + row.action_id, label: t('accountCredits.refund', {
                id: row.action_id, amount: row.net_credits,
                activity: t(row.with_character_reference ? 'accountCredits.referenceScene' : `accountCredits.operations.${row.operation}`),
            }),
        })),
        { value: 'day', label: t('accountCredits.resetDay') },
        { value: 'cycle', label: t('accountCredits.resetCycle') },
    ]
    const hint = t(action === 'day' || action === 'cycle' ? 'accountCredits.resetHint'
        : action.startsWith('refund-') ? 'accountCredits.refundHint' : 'accountCredits.grantHint')
    // Paused spending still permits a correction of an existing settlement.
    const canApply = !failed && !!data && !!balance && data.mode === balance.mode
        && data.activation_revision === balance.activation_revision
        && (data.mode === 'active' || action.startsWith('refund-'))
    const prepare = () => {
        if (!canApply || !data || !action || !reason.trim()) return
        setError('')
        setSaved('')
        const command = { user_id: member.user_id, request_id: generateUUID(), reason: reason.trim() }
        if (action === 'day' || action === 'cycle') {
            setPending({ ...command, period: action, expected_period: data[action].id })
        } else if (action.startsWith('refund-')) {
            const receipt = data.recent.find(row => 'refund-' + row.action_id === action)
            if (receipt) setPending({ ...command, action_id: receipt.action_id, credits: receipt.net_credits })
        } else if (action.startsWith('#')) {
            const pack = data.packs.find(row => '#' + row.event_id === action)
            if (pack) setPending({ ...command, grant_id: pack.event_id, credits: pack.available })
        } else setPending({ ...command, credits: Number(action) })
    }
    const apply = async () => {
        if (!pending || !canApply || saving) return
        setSaving(true)
        setError('')
        try {
            const receipt = await apiService.adjustDevCredits(pending)
            setSaved(receipt.event_id ?? receipt.correction_id ?? '')
            setReason('')
            setAction('')
            setPending(null)
            setData(null)
            setVersion(n => n + 1)
            onSaved()
        } catch (e) {
            setError(llmRecoveryMessage(e, t) ?? t('accountCredits.failed'))
        } finally {
            setSaving(false)
        }
    }

    return <Modal open size="lg" onClose={() => { if (!saving) onClose() }}
        title={t('accountCredits.admin') + ' · ' + member.username}
        footer={<>
            <Button variant="ghost" disabled={saving} onClick={() => pending ? setPending(null) : onClose()}>{t('common.cancel')}</Button>
            {pending
                ? <Button disabled={saving || !canApply} onClick={() => void apply()}>{t('accountCredits.confirmAdmin')}</Button>
                : <Button disabled={!reason.trim() || !action || !canApply} onClick={prepare}>{t('accountCredits.admin')}</Button>}
        </>}>
        <div className="flex flex-col gap-4">
            {saved && <p role="status" className="text-verdant-300">{t('accountCredits.receiptId', { id: saved })}</p>}
            {error && <Callout role="alert" tone="danger">{error}</Callout>}
            {data && (pending ? (
                <section ref={previewRef} tabIndex={0} aria-label={t('accountCredits.confirmAdmin')}
                    className="flex flex-col gap-3 rounded-lg text-body text-parchment-100 [overflow-wrap:anywhere]">
                    <p className="text-label text-parchment-300">
                        {t('accountCredits.adminParties', { actor, account: member.username, id: member.user_id })}
                    </p>
                    <strong>{options.find(row => row.value === action)?.label}</strong>
                    <Callout tone="warning" role="note"><Preview data={data} pending={pending} /></Callout>
                    <p className="text-label text-parchment-300">{hint}</p>
                    <p>{t('accountCredits.reason')} · {pending.reason}</p>
                </section>
            ) : (
                <>
                    <BalanceCard data={data} />
                    <Field label={t('accountCredits.action')}>
                        <Select value={action} onChange={setAction} options={options} placeholder={t('accountCredits.action')} />
                    </Field>
                    <Field label={t('accountCredits.reason')} helper={hint}>
                        <Input value={reason} onChange={event => setReason(event.target.value)}
                            maxLength={255} /* credit_admin_event.reason */ />
                    </Field>
                </>
            ))}
        </div>
    </Modal>
}
