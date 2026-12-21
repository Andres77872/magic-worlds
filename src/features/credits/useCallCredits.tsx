import { useState } from 'react'
import { useTranslation } from 'react-i18next'
import { CREDIT_POLICY, type CallCreditBudget } from '@/shared/types/credits.types'
import { Field, Select } from '@/ui/primitives'
import { useCredits } from './context'

/** The default is to stop. Changing the balance must never expand an earlier choice. */
export function useCallCredits(disabled: boolean, callKey: string) {
    const { balance, failed } = useCredits()
    const { t } = useTranslation()
    const [selected, setSelected] = useState<{ scope: string; budget: CallCreditBudget }>()
    const clear = () => setSelected(undefined)
    const call = balance?.limits.voice_call
    if (!balance || failed || !call || balance.mode !== 'active' || balance.policy_revision !== CREDIT_POLICY) {
        if (selected) clear()
        return { field: null, clear, budget: undefined }
    }

    const scope = JSON.stringify([callKey, balance.policy_hash, balance.activation_revision])
    const remainingMs = (call.quantity_limit ?? 0) - call.quantity_used - call.quantity_pending
    const msPerCredit = balance.prices.audio_ms_per_credit
    const available = Math.min(call.daily_limit - call.used - call.pending,
        Math.ceil(remainingMs / msPerCredit))
    const options: CallCreditBudget[] = []
    for (const source of ['promotional', 'dev_pack'] as const) {
        const amount = Math.min(available - balance.included_available, balance.wallet[source].available)
        if (amount > 0) options.push({
            source, max_credits: amount, policy_revision: CREDIT_POLICY,
            day_id: balance.day.id, cycle_id: balance.cycle.id,
        })
    }
    const budget = selected?.scope === scope ? options.find(row => row.source === selected.budget.source
        && row.max_credits === selected.budget.max_credits && row.policy_revision === selected.budget.policy_revision
        && row.day_id === selected.budget.day_id && row.cycle_id === selected.budget.cycle_id) : undefined
    // A revoked choice must not come back on its own if a balance later recovers.
    if (selected && !budget) clear()
    const includedMs = Math.min(remainingMs, Math.min(available, balance.included_available) * msPerCredit)
    const extension = options.length ? (
        <Field label={t('accountCredits.callBudget')} helper={t('accountCredits.thisCallOnly')}>
            <Select disabled={disabled} value={budget?.source ?? 'stop'}
                options={[{ value: 'stop', label: t('accountCredits.stopCall') }, ...options.map(row => ({
                    value: row.source, label: t('accountCredits.allowExtra', {
                        seconds: Math.min(remainingMs - includedMs, row.max_credits * msPerCredit) / 1000,
                        source: t(`accountCredits.extension.${row.source}`),
                    }),
                }))]}
                onChange={value => {
                    const choice = options.find(row => row.source === value)
                    setSelected(choice ? { scope, budget: choice } : undefined)
                }} />
        </Field>
    ) : null
    const field = <div className="flex flex-col gap-2">
        <p className="text-label text-parchment-200">{t('accountCredits.callAvailable', {
            duration: includedMs / 1000,
            seconds: remainingMs / 1000,
        })}</p>
        {extension}
    </div>
    return { field, clear, budget }
}
