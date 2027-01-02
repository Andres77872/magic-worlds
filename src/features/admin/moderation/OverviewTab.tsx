import { useCallback, useState } from 'react'
import { useTranslation } from 'react-i18next'
import { ChevronRight, Activity, ShieldCheck } from 'lucide-react'
import { apiService } from '@/infrastructure/api'
import type { DetectionPeriod, ReviewService } from '@/shared/types/adminModeration.types'
import type { OpsCell } from '@/shared/types/moderationOps.types'
import { Badge, Button, Callout, Card, Chip, Disclosure, Drawer, Field, Icon, Select } from '@/ui/primitives'
import { PERIODS, milliseconds, utc } from './detectionFormat'
import { OpsRefresh } from './OpsRefresh'
import { useModerationQuery, type AccessLost } from './useModerationQuery'

export interface Selection { group: string; service: ReviewService; period: DetectionPeriod }
interface Props {
    loseAccess: AccessLost
    open: (tab: 'engines' | 'detections', selection: Selection) => void
}
const attempts = ({ checks: c }: OpsCell) => c.running + c.allow + c.deny + c.unavailable
const denials = ({ detections: d }: OpsCell) => d.adapter + d.local_rule + d.destination

export function OverviewTab({ loseAccess, open }: Props) {
    const { t, i18n } = useTranslation()
    const [period, setPeriod] = useState<DetectionPeriod>('24h')
    const [group, setGroup] = useState('')
    const [service, setService] = useState('')
    const [selected, select] = useState<string>()
    const read = useCallback((signal: AbortSignal) => apiService.moderationOps('overview', { period }, signal), [period])
    const query = useModerationQuery(read, loseAccess)
    const { data, error, cooldown } = query
    const cells = data?.cells.filter(c => (!group || c.group_code === group) && (!service || c.service === service)) ?? []
    const picked = cells.find(c => c.group_code + '/' + c.service === selected)
    const sum = (fn: (c: OpsCell) => number) => cells.reduce((n, c) => n + fn(c), 0)
    const { enabled, ...counts } = !group && !service && data ? data.totals : {
        enabled: sum(c => Number(c.enabled)), total: sum(c => c.operations.total),
        skipped: sum(c => c.operations.skipped), checks: sum(attempts), failed: sum(c => c.checks.unavailable), denied: sum(denials),
    }
    const measures = { cells: enabled + ' / ' + cells.length, ...counts }
    return <div className="flex min-w-0 flex-col gap-4" aria-busy={query.loading}>
        <OpsRefresh {...query} asOf={data?.as_of} frozen={!!picked} />
        {error && <Callout tone="danger">{t('moderation.errors.' + error, { count: cooldown })}</Callout>}
        <div role="group" aria-label={t('moderation.period')} className="flex flex-wrap gap-2">
            {PERIODS.map(p => <Chip key={p} active={period === p} aria-pressed={period === p} disabled={!!cooldown}
                onClick={() => setPeriod(p)}>{t('moderation.periods.' + p)}</Chip>)}
        </div>
        {data && <>
            <div className="grid items-end gap-3 sm:grid-cols-2">
                <Field label={t('moderation.group')}><Select value={group} onChange={setGroup}
                    options={[{ value: '', label: t('moderation.ops.all') }, ...data.groups.map(g => ({ value: g.group_code, label: g.display_name }))]} /></Field>
                <Field label={t('moderation.labels.service')}><Select value={service} onChange={setService}
                    options={[{ value: '', label: t('moderation.ops.services') }, ...data.services.map(s => ({ value: s, label: t('moderation.services.' + s) }))]} /></Field>
            </div>
            <span className="text-xs text-fg-subtle">{utc(data.from, i18n.language)} – {utc(data.to, i18n.language)} UTC</span>
            {data.coverage_from && Date.parse(data.from) < Date.parse(data.coverage_from) &&
                <Callout tone="info">{t('moderation.coverageFrom', { at: utc(data.coverage_from, i18n.language) })}</Callout>}
            <Card className="p-4">
                <div className="mb-4 flex items-center gap-2 text-xs text-fg-subtle"><Icon icon={ShieldCheck} size={16} />
                    {t(data.capabilities.can_publish ? 'moderation.ops.isolated' : 'moderation.ops.restricted')}</div>
                <dl className="grid grid-cols-2 gap-4 sm:grid-cols-3 xl:grid-cols-6">
                    {Object.entries(measures).map(([k,v]) => <div key={k}><dt className="text-xs text-fg-subtle">{t('moderation.ops.' + k)}</dt>
                        <dd className="mt-1 text-2xl font-semibold tabular-nums text-fg">{v}</dd></div>)}
                </dl>
                <p className="mt-3 text-xs text-fg-subtle">{t('moderation.ops.raw')}</p>
                {data.inactive_totals.operations > 0 && <p className="mt-2 text-xs text-fg-subtle">{t('moderation.ops.inactive')} · {data.inactive_totals.operations}</p>}
            </Card>
            {!group && <Disclosure title={t('moderation.ops.linkage')} headingLevel={3}>
                <div className="space-y-3 p-3 text-xs text-fg-subtle">
                    <p>{t('moderation.ops.linkageHint')}</p>
                    <div className="grid grid-cols-3 gap-3 font-semibold">
                        <span>{t('moderation.labels.service')}</span><span>{t('moderation.ops.linked')}</span><span>{t('moderation.ops.durable')}</span>
                    </div>
                    {data.linkage.filter(r => !service || service === r.service).map(r => <div key={r.service} className="grid grid-cols-3 gap-3 tabular-nums">
                        <span>{t('moderation.services.' + r.service)}</span>
                        <span>{r.eligible ? r.linked + ' / ' + r.eligible : '—'}</span>
                        <span>{r.durable ? r.durable_linked + ' / ' + r.durable : '—'}</span>
                    </div>)}
                </div>
            </Disclosure>}
            {data.source_status !== 'ok' && <Callout tone="warning">{t('moderation.ops.partial')}</Callout>}
            {data.groups.filter(g => !group || group === g.group_code).map(g => <section key={g.group_code} className="min-w-0">
                <h2 className="mb-2 font-display text-h3 font-semibold text-fg">{g.display_name}</h2>
                <Card className="divide-y divide-line overflow-hidden">
                    <div className="hidden grid-cols-[2fr_1.6fr_repeat(4,1fr)_1rem] gap-3 bg-surface-raised px-4 py-3 text-xs font-semibold text-fg-subtle lg:grid">
                        {['labels.service','engines','ops.total','ops.skipped','ops.checks','ops.denied'].map(k => <span key={k}>{t('moderation.' + k)}</span>)}
                    </div>
                    {cells.filter(c => c.group_code === g.group_code).map(c => <button key={c.service} type="button" aria-haspopup="dialog"
                        onClick={() => select(c.group_code + '/' + c.service)}
                        className="grid w-full min-w-0 grid-cols-2 items-center gap-3 px-4 py-3 text-left text-sm text-fg hover:bg-surface-raised lg:grid-cols-[2fr_1.6fr_repeat(4,1fr)_1rem]">
                        <span className="flex flex-col items-start gap-1"><strong>{t('moderation.services.' + c.service)}</strong>
                            <Badge tone={!c.enabled ? 'neutral' : c.modalities.some(m => m.missing) ? 'warning' : 'ember'}>
                                {t(c.enabled ? 'moderation.on' : 'moderation.ops.off')}</Badge>
                        </span>
                        <span className="flex flex-col gap-1 text-xs text-fg-subtle">{c.modalities.map(m => <span key={m.modality}>
                            {t('moderation.types.' + m.modality)} · {t('moderation.providers.' + m.engine)}
                            <span className={m.missing || m.health === 'degraded' ? 'block text-amber-500' : 'block'}>
                                {t(m.missing ? 'moderation.reasons.' + m.missing : 'moderation.ops.' + m.health)}
                            </span>
                        </span>)}</span>
                        {Object.entries({ total: c.operations.total, skipped: c.operations.skipped, checks: attempts(c), denied: denials(c) }).map(([k,v]) =>
                            <span key={k} className="tabular-nums"><span className="mr-2 text-xs text-fg-subtle lg:hidden">{t('moderation.ops.' + k)}</span>{v}</span>)}
                        <Icon icon={ChevronRight} size={16} className="hidden lg:block" />
                    </button>)}
                </Card>
            </section>)}
        </>}
        {picked && <ServiceBreakdown cell={picked} period={period} close={() => select(undefined)} loseAccess={loseAccess} open={open} />}
    </div>
}

function ServiceBreakdown({ cell, period, close, open, loseAccess }: Props & { cell: OpsCell; period: DetectionPeriod; close: () => void }) {
    const { t, i18n } = useTranslation()
    const { service, group_code: group, operations: op } = cell
    const read = useCallback((signal: AbortSignal) => apiService.moderationOps('health', { period, group_code: group, service }, signal), [group, service, period])
    const { data, error, cooldown } = useModerationQuery(read, loseAccess)
    const selection = { group, service, period }
    const percent = Intl.NumberFormat(i18n.language, { style: 'percent', maximumFractionDigits: 2 })
    const share = (rate: number | null, n: number, total: number) => rate === null ? t('moderation.noBase')
        : percent.format(rate) + ' (' + n + ' / ' + total + ')'
    return <Drawer open onClose={close} size="lg" eyebrow={group} title={t('moderation.services.' + service)}
        footer={<><Button size="sm" variant="secondary" onClick={() => open('detections', selection)}>{t('moderation.detections')}</Button>
            <Button size="sm" onClick={() => open('engines', selection)}>{t('moderation.engines')}</Button></>}>
        <div className="flex flex-col gap-4 text-sm text-fg-subtle">
            <p>{t('moderation.scope.' + service)}</p>
            <p>{cell.last_seen_at ? t('moderation.ops.last') + ' · ' + utc(cell.last_seen_at, i18n.language) + ' UTC' : t('moderation.ops.none')}</p>
            <dl className="grid grid-cols-2 gap-2">
                {Object.entries({ approval: op.with_verdict, pending: op.pending, off: op.off, exception: op.exception, failed: op.unavailable, denied: denials(cell) }).map(([k,v]) =>
                    <div key={k} className="flex items-center justify-between gap-1 border-b border-line py-2"><dt>{t('moderation.ops.' + k)}</dt><dd>{v}</dd></div>)}
            </dl>
            <p>{t('moderation.revision', { version: cell.row_version })} · {t(cell.allow_profile_override ? 'moderation.profileOn' : 'moderation.profileOff')}</p>
            <p>{t('moderation.ops.intervention')} · {share(op.observed_rate, op.with_verdict, op.total)}</p>
            <p>{t('moderation.ops.delivery')} · {Object.entries(cell.delivery).filter(([,v]) => v > 0)
                .map(([k,v]) => t('moderation.ops.product_' + k) + ' ' + v).join(' · ') || '—'}</p>
            <p>{t('moderation.ops.source')} · {Object.entries(cell.detections).map(([k,v]) => t('moderation.sources.' + k) + ' ' + v).join(' · ')}</p>
            <h3 className="flex items-center gap-2 font-semibold text-fg"><Icon icon={Activity} size={16} />{t('moderation.ops.health')}</h3>
            {error && <Callout tone="danger">{t('moderation.errors.' + error, { count: cooldown })}</Callout>}
            {!data && !error && <p role="status">{t('moderation.loading')}</p>}
            {data?.source_status === 'partial' && <Callout tone="warning">{t('moderation.ops.partial')}</Callout>}
            {data?.rows.filter(r => r.selected || r.samples > 0 || r.coverage.required > 0 || r.coverage.not_reached > 0).map(r => <Card key={r.modality+r.engine} className="space-y-2 p-4">
                <strong className="text-fg">{t('moderation.types.' + r.modality)} · {t('moderation.providers.' + r.engine)}</strong>
                <p>{t('moderation.ops.' + r.health)} · {t('moderation.ops.checks')} {r.samples} · {t('moderation.ops.failed')} {r.failed}</p>
                <p>{t('moderation.ops.rejection')} · {share(r.denial_rate, r.denied, r.verdicts)}</p>
                {r.expired_leases > 0 && <p>{t('moderation.ops.expired')} · {r.expired_leases}</p>}
                {r.missing && <p className="text-amber-500">{t('moderation.reasons.' + r.missing)}</p>}
                {r.last_success_at && <p>{utc(r.last_success_at, i18n.language)} UTC · {r.model}</p>}
                <p>{t('moderation.ops.coverage')} · {share(r.coverage.measured_rate, r.coverage.reviewed, r.coverage.required)}</p>
                {r.coverage.not_reached > 0 && <p>{t('moderation.ops.notReached')} · {r.coverage.not_reached}</p>}
                {r.coverage.exceptions > 0 && <p>{t('moderation.ops.exception')} · {r.coverage.exceptions}</p>}
                {r.coverage.off > 0 && <p>{t('moderation.ops.off')} · {r.coverage.off}</p>}
                {r.coverage.status === 'partial' && <p className="text-xs">{t('moderation.ops.partial')}</p>}
                <p>{t('moderation.ops.reuse')} · {r.coverage.reused}</p>
                <p>{Object.entries(r.stages).map(([s,n]) => t('moderation.stages.' + s) + ' ' + n).join(' · ')}</p>
                {Object.entries(r.technical_reasons).map(([k,n]) => <p key={k} className="text-amber-500">{t('moderation.ops.' + k, {defaultValue: k})} · {n}</p>)}
                <p className="pt-1 font-semibold">{t('moderation.ops.latency')}</p>
                {(['engine_ms','queue_ms','decision_ms'] as const).map(k => <div key={k} className="flex flex-wrap justify-between gap-1 text-xs">
                    <span>{t('moderation.ops.' + k)}</span><span className="tabular-nums">{milliseconds(r[k].p50)} / {milliseconds(r[k].p95)} · n={r[k].count} · {t('moderation.ops.missing')} {r[k].missing}</span>
                </div>)}
            </Card>)}
        </div>
    </Drawer>
}
