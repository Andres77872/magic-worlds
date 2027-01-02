import { useCallback, useEffect, useRef, useState } from 'react'
import { useTranslation } from 'react-i18next'
import { BellRing } from 'lucide-react'
import { apiService } from '@/infrastructure/api'
import { generateUUID } from '@/utils/uuid'
import type { AlertsQuery, OpsAlert, Overview } from '@/shared/types/moderationOps.types'
import { Badge, Button, Callout, Card, Drawer, Field, Icon, Select } from '@/ui/primitives'
import { EmptyState } from '@/ui/components/common/EmptyState'
import { OpsRefresh } from './OpsRefresh'
import { PERIODS, utc } from './detectionFormat'
import { panelError, useModerationQuery, type AccessLost } from './useModerationQuery'

type Action = 'ack' | 'silence' | 'unsilence' | 'retry_delivery'
const reason = { ack: 'investigating', silence: 'maintenance', unsilence: 'recovered', retry_delivery: 'delivery_verified' }

export function AlertsTab({ loseAccess }: { loseAccess: AccessLost }) {
    const { t, i18n } = useTranslation()
    const [filters, setFilters] = useState<AlertsQuery>({ period:'24h' })
    const [pages, setPages] = useState<string[]>([])
    const [selected, setSelected] = useState<OpsAlert>()
    const read = useCallback((signal: AbortSignal) => apiService.moderationOps('alerts/search', { ...filters, cursor:pages[pages.length - 1] }, signal), [filters,pages])
    const query = useModerationQuery(read, loseAccess)
    const meta = useModerationQuery(useCallback((signal: AbortSignal) => apiService.moderationOps('overview', {period:'1h'}, signal), []), loseAccess)
    const { data, error, cooldown, loading, reload } = query
    const fmt = (time: string) => utc(time, i18n.language) + ' UTC'
    const options = (values: string[], prefix: string) => [
        { value:'', label:t('moderation.ops.any') }, ...values.map(value => ({ value,label:t('moderation.' + prefix + '.' + value) })),
    ]
    function filter(key: keyof AlertsQuery, values: {value:string;label:string}[], label: string) {
        return <Field label={t('moderation.' + label)}><Select options={values} disabled={!!cooldown} value={filters[key] ?? ''}
            onChange={value => { setPages([]); setFilters({ ...filters, [key]: value || undefined }) }} /></Field>
    }
    return <div className="flex flex-col gap-4">
        <OpsRefresh {...query} asOf={data?.as_of} frozen={!!selected || pages.length > 0} />
        <p className="text-sm text-fg-subtle">{t('moderation.ops.alertsHint')}</p>
        <div className="grid grid-cols-2 gap-3 lg:grid-cols-3">
            {filter('period',PERIODS.map(value => ({ value,label:t('moderation.periods.' + value) })),'period')}
            {filter('status',options(['open','acknowledged','resolved'],'ops'),'ops.status')}
            {filter('severity',options(['critical','high','warning'],'ops'),'ops.severity')}
            {filter('group_code',[{value:'',label:t('moderation.ops.all')},...(meta.data?.groups ?? []).map(g => ({value:g.group_code,label:g.display_name}))],'group')}
            {filter('service',options(meta.data?.services ?? [],'services'),'labels.service')}
            {filter('engine',options(['openai','clef'],'providers'),'labels.engine')}
        </div>
        {(error || meta.error) && <Callout tone="danger">{t('moderation.errors.' + (error ?? meta.error), {count:cooldown || meta.cooldown})}</Callout>}
        {data && <>
            <div className="flex flex-wrap items-center justify-between gap-2 text-xs text-fg-subtle">
                <span>{t('moderation.ops.heartbeat')} · {data.monitor_last_seen_at ? fmt(data.monitor_last_seen_at) : '—'}</span>
                <Badge tone="neutral">{t(data.external_delivery ? 'moderation.ops.external' : 'moderation.ops.console')}</Badge>
            </div>
            <p className="text-xs text-fg-subtle">{t('moderation.ops.supervision')}</p>
            {(!data.monitor_last_seen_at || Date.parse(data.as_of)-Date.parse(data.monitor_last_seen_at)>180_000) &&
                <Callout tone="warning">{t('moderation.ops.noHeartbeat')}</Callout>}
            {data.items.length ? <Card className="divide-y divide-line">{data.items.map(a =>
                <button key={a.alert_id} type="button" aria-haspopup="dialog" onClick={() => setSelected(a)}
                    className="flex w-full flex-wrap items-center gap-3 px-4 py-4 text-left text-sm hover:bg-surface-raised">
                    <Badge tone={a.state === 'resolved' ? 'neutral' : a.severity === 'critical' ? 'danger' : 'warning'}>{t('moderation.ops.' + a.severity)}</Badge>
                    <span className="mr-auto flex min-w-0 flex-col gap-1">
                        <strong>{t('moderation.ops.' + a.rule)}</strong>
                        <span className="text-xs text-fg-subtle">{[a.dimensions.group_code,
                            a.dimensions.service && t('moderation.services.' + a.dimensions.service),
                            a.dimensions.engine && t('moderation.providers.' + a.dimensions.engine),fmt(a.last_seen_at)].filter(Boolean).join(' · ')}</span>
                    </span>
                    <Badge tone={a.state === 'resolved' ? 'live' : 'neutral'}>{t('moderation.ops.' + a.state)}</Badge>
                </button>)}</Card> : <EmptyState icon={<Icon icon={BellRing} />} message={t('moderation.ops.empty')} />}
            <div className="flex flex-wrap justify-between gap-2">
                <Button variant="secondary" size="sm" disabled={loading || !!cooldown || pages.length === 0} onClick={() => setPages(pages.slice(0,-1))}>{t('moderation.previous')}</Button>
                <Button variant="secondary" size="sm" disabled={loading || !!cooldown || !data.next_cursor}
                    onClick={() => data.next_cursor && setPages([...pages,data.next_cursor])}>{t('moderation.next')}</Button>
            </div>
        </>}
        {selected && <AlertDetail snapshot={meta.data} serverTime={data?.as_of ?? selected.last_seen_at} item={selected} loseAccess={loseAccess} permitted={!!meta.data?.capabilities.can_manage_alerts}
            close={() => setSelected(undefined)} refresh={() => { setSelected(undefined); reload() }} />}
    </div>
}

function AlertDetail({ item, permitted, close, refresh, loseAccess, serverTime, snapshot }: {
    snapshot?: Overview
    serverTime: string; item: OpsAlert; permitted: boolean; close: () => void; refresh: () => void; loseAccess: AccessLost
}) {
    const { t, i18n } = useTranslation()
    const [busy,setBusy] = useState(false)
    const [failed,setFailed] = useState(false)
    const request = useRef<AbortController | null>(null)
    useEffect(() => () => request.current?.abort(), [])
    const { group_code, service, engine, modality, service_revision } = item.dimensions
    const dependencies = !service && engine && snapshot?.cells.filter(c => c.enabled && (!group_code || c.group_code === group_code)
        && c.modalities.some(m => m.engine === engine && (!modality || m.modality === modality)))
    const groupLabel = (code: string) => snapshot?.groups.find(g => g.group_code === code)?.display_name ?? code
    const guide = ['unexpected_activation','coverage_missing'].includes(item.rule) ? 'guidePlatform'
        : ['engine_unavailable','slow_review','quota_pressure'].includes(item.rule) ? 'guideEngine'
            : ['delivery_late','monitor_stale'].includes(item.rule) ? 'guideChannel' : 'guideData'
    async function act(action: Action) {
        if (request.current || failed) return
        const controller = new AbortController()
        request.current = controller
        setBusy(true)
        try {
            const until = action === 'silence' ? new Date(Date.parse(serverTime) + 3_600_000).toISOString() : undefined
            await apiService.moderationOps('alerts/action', { alert_id:item.alert_id,action,reason_code:reason[action],until,
                mutation_id:generateUUID() },controller.signal,item.version)
            if (!controller.signal.aborted) refresh()
        } catch (err) {
            if (!controller.signal.aborted && panelError(err,loseAccess)!=='access') setFailed(true)
        } finally {
            request.current = null
            if (!controller.signal.aborted) setBusy(false)
        }
    }
    const actions: Action[] = []
    if (item.state === 'open') actions.push('ack')
    if (!['unexpected_activation','monitor_stale'].includes(item.rule)) actions.push(item.silenced_until ? 'unsilence' : 'silence')
    if (['failed','uncertain'].includes(item.delivery_state)) actions.push('retry_delivery')
    return <Drawer open title={t('moderation.ops.' + item.rule)} eyebrow={t('moderation.ops.' + item.severity)} onClose={close}>
        <div className="flex flex-col gap-4 text-sm text-fg-subtle">
            <p>{utc(item.opened_at,i18n.language)} UTC · {t('moderation.ops.' + item.state)}</p>
            <p>{[group_code && groupLabel(group_code), service && t('moderation.services.' + service),
                engine && t('moderation.providers.' + engine), modality && t('moderation.types.' + modality),
                service_revision !== undefined && t('moderation.revision', { version: service_revision })].filter(Boolean).join(' · ')}</p>
            {dependencies && dependencies.length > 0 && <div>
                <h3 className="font-semibold text-fg">{t('moderation.ops.dependencies')}</h3>
                <ul>{dependencies.map(c => <li key={c.group_code + '/' + c.service}>
                    {groupLabel(c.group_code)} · {t('moderation.services.' + c.service)}
                </li>)}</ul>
            </div>}
            <dl className="divide-y divide-line">
                {Object.entries({value:item.observed,threshold:item.threshold,sample:item.sample,delivery:t('moderation.ops.delivery_' + item.delivery_state)}).map(([k,v]) =>
                    <div key={k} className="flex justify-between gap-3 py-3"><dt>{t('moderation.ops.'+k)}</dt><dd className="text-fg">{v}</dd></div>)}
            </dl>
            <h3 className="font-semibold text-fg">{t('moderation.ops.guide')}</h3><p>{t('moderation.ops.' + guide)}</p>
            {item.silenced_until && <p>{t('moderation.ops.until')} · {utc(item.silenced_until,i18n.language)} UTC</p>}
            {!permitted && <Callout tone="info">{t('moderation.ops.restricted')}</Callout>}
            {failed && <Callout tone="warning">{t('moderation.ops.draftError')} <Button size="sm" onClick={refresh}>{t('moderation.refresh')}</Button></Callout>}
            {permitted && item.state !== 'resolved' && <div className="flex flex-wrap gap-2">
                {actions.map(k => <Button key={k} size="sm" variant="secondary" disabled={busy || failed}
                    onClick={() => void act(k)}>{t('moderation.ops.' + k)}</Button>)}
            </div>}
        </div>
    </Drawer>
}
