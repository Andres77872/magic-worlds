import { useState } from 'react'
import { useTranslation } from 'react-i18next'
import { Activity } from 'lucide-react'
import { useLanguage } from '@/app/hooks'
import type { CreditOverviewResponse } from '@/shared'
import { Badge, Chip, SectionHeader } from '@/ui/primitives'
import { formatMonth, operationName, percentOf } from './accountFormat'

interface UsageBreakdownProps {
    overview: CreditOverviewResponse | null
}

type PayerFilter = 'all' | CreditOverviewResponse['capacity_month'][number]['payer_mode']
const PAYER_FILTERS: readonly PayerFilter[] = ['all', 'platform', 'user_byok', 'unattributed']

export function UsageBreakdown({ overview }: UsageBreakdownProps) {
    const { t } = useTranslation()
    const { intlLocale } = useLanguage()
    const [payerFilter, setPayerFilter] = useState<PayerFilter>('all')

    if (!overview) {
        return <p className="font-ui text-sm text-parchment-300">{t('admin.accounts.usage.empty')}</p>
    }

    const maxOperation = Math.max(0, ...overview.operations_month.map((operation) => operation.credits_used))
    const monthLabel = formatMonth(overview.month, intlLocale)
    const capacityRows = overview.capacity_month.filter((row) => (payerFilter === 'all' || row.payer_mode === payerFilter))

    return (
        <div className="flex flex-col gap-8">
            <section className="flex flex-col gap-3" aria-labelledby="usage-operations-heading">
                <SectionHeader icon={Activity} title={<span id="usage-operations-heading">{t('admin.accounts.usage.operationsTitle')}</span>} />
                <p className="max-w-[72ch] font-ui text-[13px] leading-relaxed text-parchment-300">
                    {t('admin.accounts.usage.operationsDescription')}
                </p>
                <ul className="flex flex-col divide-y divide-line-faint">
                    {overview.operations_month.map((operation) => (
                        <li key={operation.operation} className="grid grid-cols-[minmax(0,1fr)_minmax(120px,2fr)_auto] items-center gap-4 py-2.5">
                            <div className="min-w-0">
                                <span className="block truncate font-ui text-sm font-semibold text-parchment-100">{operationName(operation.operation, t)}</span>
                                <span className="block font-ui text-[11px] text-parchment-500">
                                    {t('admin.accounts.usage.operationUsed', { count: operation.used })} ·{' '}
                                    {t('admin.accounts.usage.operationUsers', { count: operation.active_users })}
                                </span>
                            </div>
                            <div className="h-1.5 w-full overflow-hidden rounded-full bg-ink-600" aria-hidden>
                                <div
                                    className="h-full rounded-full bg-arcane-500"
                                    style={{ width: `${percentOf(operation.credits_used, maxOperation)}%` }}
                                />
                            </div>
                            <span className="font-ui text-[13px] font-semibold tabular-nums text-parchment-100">
                                {t('admin.accounts.usage.credits', { count: operation.credits_used })}
                            </span>
                        </li>
                    ))}
                </ul>
            </section>
            <section className="flex flex-col gap-3" aria-labelledby="usage-capacity-heading">
                <SectionHeader
                    icon={Activity}
                    title={<span id="usage-capacity-heading">{t('admin.accounts.usage.capacityTitle')}</span>}
                    right={<Badge tone="neutral">{monthLabel}</Badge>}
                />
                <p className="max-w-prose font-ui text-label text-parchment-300">
                    {t('admin.accounts.usage.capacityDescription')}
                </p>
                {overview.capacity_month.length > 0 && (
                    <div className="flex flex-wrap gap-2" role="group" aria-label={t('admin.accounts.usage.payerFilter')}>
                        {PAYER_FILTERS.map((filter) => (
                            <Chip key={filter} active={payerFilter === filter} aria-pressed={payerFilter === filter} onClick={() => setPayerFilter(filter)}>
                                {t(`admin.accounts.usage.payerFilterOptions.${filter}`)}
                            </Chip>
                        ))}
                    </div>
                )}
                {overview.capacity_month.length === 0 ? (
                    <p className="font-ui text-label text-parchment-300">{t('admin.accounts.usage.empty')}</p>
                ) : capacityRows.length === 0 ? (
                    <p className="font-ui text-label text-parchment-300">{t('admin.accounts.usage.payerFilterEmpty')}</p>
                ) : (
                    <ul className="flex flex-col divide-y divide-line-faint">
                        {capacityRows.map((row) => (
                            <li key={`${row.operation}:${row.payer_mode}`} className="flex flex-wrap items-center justify-between gap-3 py-3">
                                <div className="flex flex-wrap items-center gap-2">
                                    <span className="font-ui text-label font-semibold text-parchment-100">{operationName(row.operation, t)}</span>
                                    <Badge tone={row.payer_mode === 'user_byok' ? 'arcane' : 'neutral'}>
                                        {t(`admin.accounts.usage.payers.${row.payer_mode}`)}
                                    </Badge>
                                </div>
                                <span className="font-ui text-label tabular-nums text-parchment-200">
                                    {t('admin.accounts.usage.requests', { count: row.request_count })} ·{' '}
                                    {t('admin.accounts.usage.operationUsers', { count: row.active_users })}
                                </span>
                            </li>
                        ))}
                    </ul>
                )}
            </section>
        </div>
    )
}
