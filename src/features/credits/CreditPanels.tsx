import { useTranslation } from 'react-i18next'
import { Activity, RefreshCw, WalletCards } from 'lucide-react'
import { useLanguage } from '@/app/hooks'
import type { CreditPeriod, CreditSnapshot } from '@/shared/types/credits.types'
import { Button, Callout, Card, Icon, SectionHeader } from '@/ui/primitives'
import { useCredits } from './context'

function Period({ period, label }: { period: CreditPeriod; label: string }) {
    const { intlLocale } = useLanguage()
    const { t } = useTranslation()
    const date = new Intl.DateTimeFormat(intlLocale, {
        day: 'numeric', month: 'short', hour: 'numeric', minute: '2-digit', timeZoneName: 'short',
    }).format(new Date(period.end))
    return <div className="flex min-w-0 flex-col gap-2">
        <p className="text-label text-parchment-300">{label}</p>
        <p className="font-display text-h3 font-semibold text-parchment-50">
            {t('accountCredits.remaining', { left: period.remaining.toLocaleString(intlLocale), total: period.allocation.toLocaleString(intlLocale) })}
        </p>
        <div role="meter" aria-label={label} aria-valuemin={0} aria-valuemax={period.allocation} aria-valuenow={period.remaining}
            className="h-2 overflow-hidden rounded-full bg-ink-600">
            <div className="h-full rounded-full bg-ember-500" style={{ width: `${100 * period.remaining / period.allocation}%` }} />
        </div>
        <p className="text-label text-parchment-200">{t('accountCredits.held', { used: period.used, held: period.reserved })}</p>
        <p className="text-caption text-parchment-400">{t('accountCredits.renew', { date })}</p>
    </div>
}

export function BalanceCard({ data }: { data: CreditSnapshot }) {
    const { t } = useTranslation()
    return <div className="flex flex-col gap-4">
        <SectionHeader icon={WalletCards} title={t('accountCredits.title')} />
        {data.mode === 'paused' && <Callout role="status" tone="warning">{t('accountCredits.paused')}</Callout>}
        <Card className="flex flex-col gap-6 p-5">
            <div className="flex flex-wrap items-baseline gap-3" aria-live="polite">
                <span className="font-display text-h1 font-semibold text-ember-300">{data.included_available} cr</span>
                <span className="text-body text-parchment-100">{t('accountCredits.available')}</span>
            </div>
            <div className="grid gap-6 sm:grid-cols-2">
                <Period label={t('accountCredits.day')} period={data.day} />
                <Period label={t('accountCredits.cycle')} period={data.cycle} />
            </div>
        </Card>
        <div className="flex flex-col gap-3">
            <h3 className="font-display text-h3 text-parchment-50">{t('accountCredits.extras')}</h3>
            <dl className="flex flex-col divide-y divide-line-faint">
                {(['promotional', 'dev_pack'] as const).map(key => {
                    const bucket = data.wallet[key]
                    return <div key={key} className="flex items-center justify-between gap-2 py-2">
                        <dt className="text-label text-parchment-200">{t(`accountCredits.${key}`)}</dt>
                        <dd className="text-end font-mono text-label text-parchment-50">
                            {bucket.available} cr
                            {!!bucket.reserved && <span className="ml-2 text-parchment-400">({bucket.reserved} {t('accountCredits.reserved')})</span>}
                        </dd>
                    </div>
                })}
            </dl>
            <p className="text-label text-parchment-300">{t('accountCredits.separate')}</p>
        </div>
    </div>
}

export function ActivityLimits() {
    const { balance, failed, reload } = useCredits()
    const { t } = useTranslation()
    const { intlLocale } = useLanguage()
    if (failed) return <Callout role="alert" tone="danger"
        action={<Button variant="secondary" onClick={reload}><Icon icon={RefreshCw} />{t('common.tryAgain')}</Button>}>
        {t('accountCredits.failed')}
    </Callout>
    if (!balance) return <p role="status">{t('accountCredits.loading')}</p>
    const month = new Intl.DateTimeFormat(intlLocale, { month: 'long', year: 'numeric', timeZone: 'UTC' })
        .format(new Date(balance.usage.month + '-01T00:00:00Z'))
    return <section className="flex flex-col gap-4">
        <SectionHeader icon={Activity} title={t('accountCredits.month', { month })} />
        {balance.mode === 'paused' && <Callout role="status" tone="warning">{t('accountCredits.paused')}</Callout>}
        <ul className="flex flex-col divide-y divide-line-faint">
            {Object.entries(balance.limits).map(([key, limit]) => {
                const record = balance.usage.operations[key]
                const quantity = limit.quantity_used + limit.quantity_pending
                const voice = limit.quantity_unit === 'milliseconds'
                return <li key={key} className="flex flex-wrap items-start justify-between gap-3 py-3">
                    <div className="flex flex-col gap-1">
                        <h3 className="font-semibold text-parchment-50">{t(`accountCredits.operations.${key}`)}</h3>
                        <p className="text-label text-parchment-300">
                            {!voice && <>{t('accountCredits.today')} {limit.used + limit.pending}/{limit.daily_limit} · </>}
                            {t('accountCredits.inFlight')} {limit.in_flight}/{limit.max_in_flight}
                        </p>
                        {limit.quantity_limit !== null && <p className="text-label text-parchment-300">
                            {t(voice ? 'accountCredits.seconds' : 'accountCredits.chars', {
                                used: voice ? quantity / 1000 : quantity,
                                max: voice ? limit.quantity_limit / 1000 : limit.quantity_limit,
                            })}
                        </p>}
                    </div>
                    {record && <p className="text-end text-label text-parchment-200">
                        {voice ? t('accountCredits.monthlyAudio', { seconds: record.billable_ms / 1000 })
                            : t('accountCredits.monthlyRequests', { count: record.used })}
                    </p>}
                </li>
            })}
        </ul>
    </section>
}
