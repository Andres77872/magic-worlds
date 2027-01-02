import { useCallback, useRef, useState } from 'react'
import { useTranslation } from 'react-i18next'
import { ChevronLeft, ChevronRight, ListFilter, RefreshCw, ScanSearch } from 'lucide-react'
import { apiService } from '@/infrastructure/api'
import { Badge, Button, Callout, Card, Chip, Icon } from '@/ui/primitives'
import { EmptyState } from '@/ui/components/common/EmptyState'
import type { Detection, DetectionSearch } from '@/shared/types/adminModeration.types'
import { useModerationQuery, type AccessLost } from './useModerationQuery'
import { displayValue, filterCount, milliseconds, PERIODS, utc } from './detectionFormat'
import { DetectionDetail } from './DetectionDetail'
import { FilterDrawer } from './DetectionFilters'
import { DetectionSummary } from './DetectionSummary'

interface SearchState {
    applied: DetectionSearch
    cursors: string[]
    index: number
}

export function DetectionsTab({ loseAccess, selection }: { loseAccess: AccessLost; selection?: import('./OverviewTab').Selection }) {
    const { t, i18n } = useTranslation()
    const [search, setSearch] = useState<SearchState>({ applied: selection ? {
        period: selection.period, filters: { service: [selection.service], group_code: [selection.group] },
    } : { period: '24h' }, cursors: [], index: 0 })
    const [filtering, setFiltering] = useState(false)
    const [detail, setDetail] = useState<string>()
    const [removed, setRemoved] = useState(false)
    const list = useRef<HTMLHeadingElement>(null)
    const { applied, cursors, index } = search
    const read = useCallback((signal: AbortSignal) =>
        apiService.moderationEvents({ ...search.applied, cursor: search.cursors[search.index] }, signal), [search])
    const { data, loading, error, cooldown } = useModerationQuery(read, loseAccess)
    const count = filterCount(applied)
    const onMissing = useCallback(() => {
        setRemoved(true)
        setDetail(undefined)
        setSearch(last => ({ applied: last.applied, cursors: [], index: 0 }))
        requestAnimationFrame(() => list.current?.focus())
    }, [])
    function apply(next: DetectionSearch) {
        setFiltering(false)
        setRemoved(false)
        setSearch({ applied: next, cursors: [], index: 0 })
    }
    function move(offset: -1 | 1) {
        if (!data?.first_cursor) return
        const next = [...cursors]
        next[0] = data.first_cursor
        if (offset === 1 && data.next_cursor) next[index + 1] = data.next_cursor
        setSearch({ applied, index: index + offset, cursors: next })
        list.current?.focus()
    }
    return (
        <div className="flex min-w-0 flex-col gap-4" aria-busy={loading}>
            <div className="flex flex-wrap items-center justify-between gap-3">
                <div className="flex flex-wrap gap-2" role="group" aria-label={t('moderation.period')}>
                    {PERIODS.map(id => <Chip active={applied.period === id} key={id} aria-pressed={applied.period === id}
                        disabled={!!cooldown} onClick={() => apply({ period: id, filters: applied.filters })}>
                        {t(`moderation.periods.${id}`)}
                    </Chip>)}
                </div>
                <div className="flex flex-wrap gap-2">
                    {(count > 0 || applied.from) && <Button size="sm" variant="ghost" disabled={!!cooldown}
                        onClick={() => apply({ period: '24h' })}>{t('moderation.clear')}</Button>}
                    <Button size="sm" variant="secondary" disabled={!data || !!cooldown}
                        iconLeft={<Icon icon={ListFilter} size={15} />} onClick={() => setFiltering(true)}>
                        {t('moderation.filters')}{count ? ` (${count})` : ''}
                    </Button>
                    <Button size="sm" variant="secondary" disabled={loading || !!cooldown}
                        iconLeft={<Icon icon={RefreshCw} size={15} />} onClick={() => apply(applied)}>
                        {t('moderation.refresh')}
                    </Button>
                </div>
            </div>
            {removed && <Callout tone="warning">{t('moderation.removed')}</Callout>}
            {error && <Callout tone="danger">{error === 'conflict' ? t('moderation.expired')
                : t(`moderation.errors.${error}`, { count: cooldown })}</Callout>}
            {loading && <p role="status" className="text-sm text-fg-subtle">{t('moderation.loading')}</p>}
            {data && <>
                <div className="flex flex-wrap justify-between gap-2 text-xs text-fg-subtle">
                    <span>{utc(data.from, i18n.language)} – {utc(data.to, i18n.language)} UTC</span>
                    <span>{t('moderation.cutoff', { at: utc(data.as_of, i18n.language) })}</span>
                </div>
                {data.coverage_from && Date.parse(data.from) < Date.parse(data.coverage_from) &&
                    <Callout tone="info">{t('moderation.coverageFrom', { at: utc(data.coverage_from, i18n.language) })}</Callout>}
                <DetectionSummary page={data} />
                {filtering && <FilterDrawer applied={applied} page={data} apply={apply} close={() => setFiltering(false)} />}
            </>}
            <h2 ref={list} tabIndex={-1} className="scroll-mt-5 font-display text-h3 font-semibold text-fg">
                {t('moderation.history')}
            </h2>
            {data && (data.items.length ? <>
                <Card className="min-w-0 overflow-hidden">
                    <div className="hidden gap-3 border-b border-line bg-ink-800/60 px-4 py-3 text-xs font-semibold text-fg-subtle lg:grid lg:grid-cols-[1.2fr_1.2fr_1fr_1.25fr_5rem]">
                        <span>{t('moderation.when')}</span><span>{t('moderation.labels.service')}</span>
                        <span>{t('moderation.labels.decision_source')}</span><span>{t('moderation.labels.reason_code')}</span>
                        <span>{t('moderation.latency')}</span>
                    </div>
                    <ul className="divide-y divide-line">
                        {data.items.map(row => <DetectionRow key={row.event_id} row={row} open={() => setDetail(row.event_id)} />)}
                    </ul>
                </Card>
                <div className="flex flex-wrap items-center justify-between gap-2">
                    <span className="text-sm text-fg-subtle" role="status">{t('moderation.page', {
                        current: index + 1, pages: Math.ceil(data.stats.total / 50), count: data.stats.total,
                    })}</span>
                    <div className="flex gap-2">
                        <Button variant="secondary" size="sm" disabled={index === 0} iconLeft={<Icon icon={ChevronLeft} />}
                            onClick={() => move(-1)}>{t('moderation.previous')}</Button>
                        <Button variant="secondary" size="sm" disabled={!data.next_cursor} iconRight={<Icon icon={ChevronRight} />}
                            onClick={() => move(1)}>{t('moderation.next')}</Button>
                    </div>
                </div>
            </> : (
                <EmptyState icon={<Icon icon={ScanSearch} size={30} />} message={t(count ? 'moderation.noMatches' : 'moderation.noEvents')}
                    secondaryText={t(count ? 'moderation.changeFilters' : 'moderation.noEventsHint')} />
            ))}
            {detail && <DetectionDetail id={detail} loseAccess={loseAccess} onMissing={onMissing} onClose={() => setDetail(undefined)} />}
        </div>
    )
}

function DetectionRow({ row, open }: { row: Detection; open: () => void }) {
    const { t, i18n } = useTranslation()
    const by = row.engine ? displayValue(t, 'engine', row.engine) : displayValue(t, 'decision_source', row.decision_source)
    return (
        <li>
            <button type="button" onClick={open} aria-haspopup="dialog"
                className="grid w-full min-w-0 grid-cols-2 items-start gap-3 px-4 py-4 text-left text-sm text-fg transition-colors hover:bg-parchment-50/5 lg:grid-cols-[1.2fr_1.2fr_1fr_1.25fr_5rem]">
                <span className="flex min-w-0 flex-col gap-1">
                    <time dateTime={row.recorded_at}>{utc(row.recorded_at, i18n.language)}</time>
                    <span className="font-mono text-xs text-fg-subtle">{row.reference.split('-')[0]}</span>
                </span>
                <span className="flex min-w-0 flex-col items-start gap-1">
                    <strong>{displayValue(t, 'service', row.service)}</strong>
                    <span className="text-xs text-fg-subtle">{displayValue(t, 'stage', row.stage)} · {displayValue(t, 'modality', row.modality)}</span>
                </span>
                <span className="flex min-w-0 flex-col items-start gap-1">
                    <Badge tone="arcane">{by}</Badge>
                    <span className="break-all text-xs text-fg-subtle">{row.group_code}</span>
                </span>
                <span className="break-words">{displayValue(t, 'reason_code', row.reason_code)}</span>
                <span className="col-span-2 flex items-center justify-between gap-1 text-xs tabular-nums text-fg-subtle lg:col-span-1">
                    <span className="lg:hidden">{t('moderation.labels.decision_ms')}</span>
                    {milliseconds(row.decision_ms)}<Icon icon={ChevronRight} size={16} className="text-arcane-300" />
                </span>
            </button>
        </li>
    )
}
