import { useState } from 'react'
import { useTranslation } from 'react-i18next'
import { Clock3, MessageSquareText, Ratio, ScanSearch, Shapes } from 'lucide-react'
import { Card, Disclosure, Icon, Select } from '@/ui/primitives'
import { FACETS, type DetectionFacet, type DetectionPage } from '@/shared/types/adminModeration.types'
import { displayValue, milliseconds } from './detectionFormat'

function timeline(page: DetectionPage, language: string) {
    const hourly = page.stats.interval === 'hour'
    const step = hourly ? 3600000 : 86400000
    const start = Math.floor(Date.parse(page.from) / step) * step
    const seen = new Map(page.stats.distributions.timeline.map(item => [Date.parse(item.value!), item.count]))
    const slots = []
    for (let at = start; at < Date.parse(page.to); at += step) {
        const label = new Date(at).toLocaleString(language, {
            timeZone: 'UTC', month: 'short', day: 'numeric', ...(hourly ? { hour: '2-digit', minute: '2-digit' } : {}),
        })
        slots.push({ at, label, count: seen.get(at) ?? 0 })
    }
    return slots
}

export function DetectionSummary({ page }: { page: DetectionPage }) {
    const { t, i18n } = useTranslation()
    const [dimension, setDimension] = useState<DetectionFacet>('service')
    const stats = page.stats
    const rate = stats.activation_rate === null ? null : Intl.NumberFormat(i18n.language, {
        style: 'percent', maximumFractionDigits: 2,
    }).format(stats.activation_rate)
    const metrics = [
        { label: t('moderation.total'), value: stats.total, icon: ScanSearch },
        { label: t('moderation.turns'), value: stats.turns, icon: MessageSquareText },
        { label: t('moderation.events'), value: stats.events, icon: Shapes },
        { label: t('moderation.activation'), value: rate ?? '—', icon: Ratio,
            hint: stats.evaluated === null ? t('moderation.noBase') : t('moderation.evaluated', { count: stats.evaluated }) },
    ]
    const points = timeline(page, i18n.language)
    const maximum = Math.max(1, ...points.map(p => p.count))
    const buckets = [...stats.distributions[dimension]].sort((a, b) => b.count - a.count)
    return (
        <Card className="min-w-0 overflow-hidden">
            <dl className="grid grid-cols-2 gap-5 p-4 sm:grid-cols-4 sm:px-5">
                {metrics.map(item => (
                    <div key={item.label} className="min-w-0">
                        <dt className="flex items-center gap-2 text-xs text-fg-subtle">
                            <Icon icon={item.icon} size={15} className="shrink-0 text-arcane-300" />{item.label}
                        </dt>
                        <dd className="mt-1 font-display text-2xl font-semibold tabular-nums text-fg">
                            {item.value.toLocaleString(i18n.language)}
                        </dd>
                        {item.hint && <dd className="text-xs text-fg-subtle">{item.hint}</dd>}
                    </div>
                ))}
            </dl>
            {stats.total > 0 && <>
                <div className="grid gap-6 border-t border-line p-4 sm:p-5 md:grid-cols-2">
                    <div className="min-w-0">
                        <h3 className="text-sm font-semibold text-fg">{t('moderation.trend')} · UTC</h3>
                        <div className="mt-4 flex h-24 items-end gap-1 border-b border-line" role="img"
                            aria-label={t('moderation.trendAlt', { count: maximum })}>
                            {points.map(p => (
                                <div key={p.at} title={p.label + ' · ' + p.count}
                                    className="flex h-full min-w-0 flex-1 items-end rounded-t-sm bg-ink-600/40">
                                    <span className="w-full rounded-t-sm bg-arcane-400" style={{ height: p.count * 100 / maximum + '%' }} />
                                </div>
                            ))}
                        </div>
                        <div className="mt-2 flex justify-between text-xs text-fg-subtle">
                            <span>{points[0]?.label}</span><span>{points[points.length - 1]?.label}</span>
                        </div>
                        <Disclosure title={t('moderation.values')} headingLevel={4} className="mt-3">
                            <dl className="grid gap-2 p-3 text-xs tabular-nums">
                                {points.map(p => <div key={p.at} className="flex justify-between"><dt>{p.label}</dt><dd>{p.count}</dd></div>)}
                            </dl>
                        </Disclosure>
                    </div>
                    <div className="min-w-0">
                        <div className="flex flex-wrap items-center justify-between gap-2">
                            <h3 className="text-sm font-semibold text-fg">{t('moderation.breakdown')}</h3>
                            <div className="min-w-0 sm:w-48">
                                <Select size="sm" aria-label={t('moderation.breakdown')} value={dimension}
                                    options={FACETS.map(value => ({ value, label: t(`moderation.labels.${value}`) }))}
                                    onChange={value => setDimension(value as DetectionFacet)} />
                            </div>
                        </div>
                        <dl className="mt-3 grid max-h-48 gap-3 overflow-auto pr-1 text-xs">
                            {buckets.map(({ value, count }) => (
                                <div key={value ?? ''} className="flex flex-wrap items-center justify-between gap-1">
                                    <dt className="min-w-0 break-all text-fg">{displayValue(t, dimension, value)}</dt>
                                    <dd className="tabular-nums text-fg-subtle">{count}</dd>
                                    <div aria-hidden className="h-1.5 w-full overflow-hidden rounded-full bg-ink-600">
                                        <div style={{ width: count * 100 / stats.total + '%' }} className="h-full rounded-full bg-arcane-400" />
                                    </div>
                                </div>
                            ))}
                        </dl>
                        {dimension === 'category' && <p className="mt-3 text-xs text-fg-subtle">{t('moderation.categoryNote')}</p>}
                    </div>
                </div>
                <Disclosure title={t('moderation.latency')} icon={<Icon icon={Clock3} size={16} />} headingLevel={3}>
                    <div className="grid gap-3 px-4 pb-4 sm:grid-cols-2">
                        {stats.latency.map(row => (
                            <dl key={row.engine + row.measure} className="rounded-lg bg-ink-800/60 p-3 text-sm">
                                <dt className="font-semibold">{displayValue(t, 'engine', row.engine)} · {t(`moderation.labels.${row.measure}`)}</dt>
                                <dd className="my-1 tabular-nums">p50 {milliseconds(row.p50_ms)} · p95 {milliseconds(row.p95_ms)}</dd>
                                <dd className="text-xs text-fg-subtle">{t('moderation.sampleSize', { count: row.measured, missing: row.missing })}</dd>
                            </dl>
                        ))}
                    </div>
                </Disclosure>
            </>}
        </Card>
    )
}
