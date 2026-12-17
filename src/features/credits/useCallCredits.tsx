import { useState } from 'react'
import { useTranslation } from 'react-i18next'
import { CREDIT_POLICY, type CallCreditBudget } from '@/shared/types/credits.types'
import { Field, Select } from '@/ui/primitives'
import { useCredits } from './context'

/** The default is to stop. Changing the balance must never expand an earlier choice. */
export function useCallCredits(disabled: boolean) {
    const { balance, failed } = useCredits()
    const { t } = useTranslation()
    const [selected, setSelected] = useState<CallCreditBudget>()
    const clear = () => setSelected(undefined)
    const call = balance?.limits.voice_call
    if (!balance || failed || !call || balance.mode !== 'active') return { field: null, clear, budget: undefined }

    const available = call.daily_limit - call.used - call.pending
    const options: CallCreditBudget[] = []
    for (const source of ['promotional', 'dev_pack'] as const) {
        const amount = Math.min(available - balance.included_available, balance.wallet[source].available)
        if (amount > 0) options.push({
            source, max_credits: amount, policy_revision: CREDIT_POLICY,
            day_id: balance.day.id, cycle_id: balance.cycle.id,
        })
    }
    const budget = options.find(row => row.source === selected?.source && row.max_credits === selected.max_credits
        && row.day_id === selected.day_id && row.cycle_id === selected.cycle_id)
    const seconds = balance.prices.audio_ms_per_credit / 1000
    const spending = options.length ? (
        <Field label={t('accountCredits.callBudget')} helper={t('accountCredits.callRate', { seconds })}>
            <Select disabled={disabled} value={budget?.source ?? 'stop'}
                options={[{ value: 'stop', label: t('accountCredits.stopCall') }, ...options.map(row => ({
                    value: row.source, label: t('accountCredits.allowExtra', {
                        amount: row.max_credits, source: t(`accountCredits.${row.source}`),
                    }),
                }))]}
                onChange={value => setSelected(options.find(row => row.source === value))} />
        </Field>
    ) : <p className="text-label text-parchment-300">{t('accountCredits.audio', { seconds })}</p>
    const field = <div className="flex flex-col gap-2">
        <p className="text-label text-parchment-200">{t('accountCredits.callAvailable', {
            amount: Math.min(available, balance.included_available),
            seconds: ((call.quantity_limit ?? 0) - call.quantity_used - call.quantity_pending) / 1000,
        })}</p>
        {spending}
    </div>
    return { field, clear, budget }
}
