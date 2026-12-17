import { CreditPanel } from '@/features/credits/CreditPanels'
import { useCredits } from '@/features/credits/context'
import { useFeatureFlags } from '@/shared/hooks/useFeatureFlags'
/**
 * Profile usage monitor. Daily usage remains a quota view; monthly usage is an
 * accumulated, month-to-date activity view and intentionally has no limit bars.
 * Requests on the user's own provider key (BYOK) are a separate panel: they use
 * no app credits, so they never mix into the credit totals above.
 */
import { isOperationFeatureEnabled } from '@/shared/featureFlags'
import { KeyRound } from 'lucide-react'
import { useTranslation } from 'react-i18next'
import type { TFunction } from 'i18next'
import { useLanguage } from '@/app/hooks'
import type { LlmOperationCapacityUsage } from '@/shared/types/llmProfile.types'
import { Eyebrow } from '@/ui/primitives'
import { cx } from '@/ui/primitives/cx'
import type { LlmCapacityUsageState } from '../hooks/useLlmCapacityUsage'
import { formatNumber, operationLabel } from './credit.helpers'

interface UsageSectionProps {
    /** Own-key request counts from `GET /llm/capacity-usage`; the panel is hidden when omitted. */
    llmUsage?: LlmCapacityUsageState
}

export function UsageSection({ llmUsage }: UsageSectionProps) {
    useFeatureFlags()
    const { t } = useTranslation()
    const { intlLocale } = useLanguage()
    const { balance } = useCredits()
    return <div className="flex flex-col gap-6">
        <CreditPanel usage />
        {llmUsage && balance && <ByokUsagePanel state={llmUsage} limits={balance.limits} t={t} locale={intlLocale} />}
    </div>
}

function ByokUsagePanel({
    state,
    limits,
    t,
    locale,
}: {
    state: LlmCapacityUsageState
    limits: import('@/shared/types/credits.types').CreditSnapshot['limits']
    t: TFunction
    locale: string
}) {
    useFeatureFlags()
    const operations = state.usage?.operations.filter((operation) => operation.byok_enabled && isOperationFeatureEnabled(operation.operation)) ?? []
    const active = operations.filter((operation) => operation.month.user_byok > 0)
    const historical = state.usage?.operations.reduce((total, operation) => total + operation.month.unattributed, 0) ?? 0

    return (
        <div className="flex flex-col gap-4 border-t border-line-faint pt-6" aria-labelledby="usage-byok-heading" role="group">
            <div className="flex flex-col gap-1">
                <span className="flex items-center gap-2">
                    <KeyRound size={14} strokeWidth={1.75} className="text-arcane-300" aria-hidden />
                    <Eyebrow tone="arcane" id="usage-byok-heading">{t('usage.byokTitle')}</Eyebrow>
                </span>
                <span className="max-w-prose font-ui text-[13px] text-fg-subtle">{t('usage.byokSubtitle')}</span>
            </div>
            {state.status === 'loading' && <p className="font-ui text-caption text-parchment-300" role="status">{t('usage.byokLoading')}</p>}
            {state.status === 'unavailable' && <p className="font-ui text-caption text-parchment-300">{t('usage.byokUnavailable')}</p>}
            {state.status === 'ready' && active.length === 0 && (
                <p className="font-ui text-caption text-parchment-300">{t('usage.byokEmpty')}</p>
            )}
            {active.length > 0 && (
                <div className="grid grid-cols-[repeat(auto-fit,minmax(min(100%,240px),1fr))] gap-x-6 gap-y-3">
                    {active.map((operation) => (
                        <ByokOperationMeter
                            key={operation.operation}
                            operation={operation}
                            dailyLimit={limits[operation.operation]?.daily_limit ?? 0}
                            t={t}
                            locale={locale}
                        />
                    ))}
                </div>
            )}
            {historical > 0 && (
                <p className="max-w-prose font-ui text-[12px] text-fg-subtle">
                    {t('usage.historicalRequests', { count: historical, value: formatNumber(historical, locale) })}
                </p>
            )}
        </div>
    )
}

function ByokOperationMeter({
    operation,
    dailyLimit,
    t,
    locale,
}: {
    operation: LlmOperationCapacityUsage
    dailyLimit: number
    t: TFunction
    locale: string
}) {
    useFeatureFlags()
    const label = operationName(operation.operation, t)
    return (
        <UsageMeter
            label={label}
            used={operation.today.user_byok}
            max={dailyLimit}
            ariaLabel={t('usage.byokMeterLabel', { label })}
            valueLabel={t('usage.byokCounts', {
                today: dailyLimit > 0
                    ? t('usage.of', { used: formatNumber(operation.today.user_byok, locale), max: formatNumber(dailyLimit, locale) })
                    : formatNumber(operation.today.user_byok, locale),
                month: formatNumber(operation.month.user_byok, locale),
            })}
            t={t}
            locale={locale}
        />
    )
}

interface UsageMeterProps {
    label: string
    used: number
    max: number
    ariaLabel?: string
    valueLabel?: string
    prominent?: boolean
    t: TFunction
    locale: string
}

function UsageMeter({ label, used, max, ariaLabel, valueLabel, prominent = false, t, locale }: UsageMeterProps) {
    useFeatureFlags()
    const percent = max > 0 ? Math.min(100, Math.max(0, Math.round((used / max) * 100))) : 0

    return (
        <div className="flex flex-col gap-1.5">
            <div className="flex flex-wrap items-baseline justify-between gap-x-3 gap-y-1">
                {prominent ? (
                    <Eyebrow tone="muted">{label}</Eyebrow>
                ) : (
                    <span className="min-w-0 font-ui text-caption font-semibold text-parchment-100">{label}</span>
                )}
                <span className="shrink-0 font-ui text-[11px] text-fg-subtle">
                    {valueLabel ?? t('usage.of', { used: formatNumber(used, locale), max: formatNumber(max, locale) })}
                </span>
            </div>
            <div
                role="progressbar"
                aria-valuemin={0}
                aria-valuemax={max}
                aria-valuenow={Math.max(0, Math.min(used, max))}
                aria-label={ariaLabel ?? t('usage.usageToday', { label })}
                className={cx('overflow-hidden rounded-full bg-ink-600', prominent ? 'h-2' : 'h-1.5')}
            >
                <div className={cx('h-full rounded-full', fillTone(used, max))} style={{ width: `${percent}%` }} />
            </div>
        </div>
    )
}

/** Ember normally, amber from 80% of the limit, blood once the limit is hit. */
function fillTone(used: number, max: number) {
    if (max <= 0) return 'bg-ember-500'
    if (used >= max) return 'bg-blood-500'
    if (used / max >= 0.8) return 'bg-amber-500'
    return 'bg-ember-500'
}

function operationName(operation: string, t: TFunction) {
    return t(`accountCredits.operations.${operation}`, { defaultValue: operationLabel(operation) })
}
