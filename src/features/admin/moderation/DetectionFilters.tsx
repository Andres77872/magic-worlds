import { useState } from 'react'
import { useTranslation } from 'react-i18next'
import {
    FACETS, SERVICE_MODALITIES, type DetectionFacet, type DetectionFilters, type DetectionPage,
    type DetectionSearch, type DetectionMeasure, type DetectionPeriod,
} from '@/shared/types/adminModeration.types'
import { Button, Chip, Drawer, Field, Input, Select } from '@/ui/primitives'
import { displayValue, PERIODS } from './detectionFormat'

const staticValues: Partial<Record<DetectionFacet, string[]>> = {
    service: Object.keys(SERVICE_MODALITIES), modality: ['text', 'audio', 'image'],
    stage: ['input', 'handoff', 'output'], kind: ['turn', 'event'],
    engine: ['openai', 'clef'], decision_source: ['adapter', 'destination', 'local_rule'],
}
const inputDate = (value: string) => value.slice(0, 16)
const uuid = /^[a-f\d]{8}(?:-[a-f\d]{4}){3}-[a-f\d]{12}$/i

interface Props {
    applied: DetectionSearch
    page: DetectionPage
    apply: (next: DetectionSearch) => void
    close: () => void
}

export function FilterDrawer({ applied, page, apply, close }: Props) {
    const { t } = useTranslation()
    const [period, setPeriod] = useState<string>(applied.from ? 'custom' : applied.period ?? '24h')
    const [from, setFrom] = useState(inputDate(applied.from ?? page.from))
    const [to, setTo] = useState(inputDate(applied.to ?? page.to))
    const [filters, setFilters] = useState<DetectionFilters>(applied.filters ?? {})
    const [min, setMin] = useState(String(filters.min_ms ?? ''))
    const [max, setMax] = useState(String(filters.max_ms ?? ''))
    const ref = filters.reference?.trim()
    const validReference = !ref || uuid.test(ref)
    const start = Date.parse(from + 'Z')
    const end = Date.parse(to + 'Z')
    // The server retains 30 days of history.
    const validPeriod = period !== 'custom' || start < end && (end - start) <= 30 * 86400000
    const validLatency = [min, max].every(v => !v || /^\d+$/.test(v) && Number.isSafeInteger(Number(v)))
        && (!min || !max || Number(min) <= Number(max))

    function submit() {
        const next: DetectionFilters = {}
        if (ref) next.reference = ref.toLowerCase()
        for (const facet of FACETS) if (filters[facet]?.length) next[facet] = filters[facet]
        if (min || max) {
            next.measure = filters.measure ?? 'decision_ms'
            if (min) next.min_ms = Number(min)
            if (max) next.max_ms = Number(max)
        }
        const window = period === 'custom'
            ? { from: new Date(start).toISOString(), to: new Date(end).toISOString() }
            : { period: period as DetectionPeriod }
        apply({ ...window, filters: next })
    }
    return (
        <Drawer open title={t('moderation.filters')} eyebrow={t('moderation.detections')} size="lg" onClose={close}
            footer={<>
                <Button size="sm" variant="ghost" onClick={() => apply({ period: '24h' })}>{t('moderation.clear')}</Button>
                <Button size="sm" variant="secondary" onClick={close}>{t('moderation.cancel')}</Button>
                <Button size="sm" disabled={!validReference || !validLatency || !validPeriod} onClick={submit}>
                    {t('moderation.apply')}
                </Button>
            </>}>
            <div className="flex flex-col gap-5">
                <Field label={t('moderation.period')} error={!validPeriod && t('moderation.invalidPeriod')}>
                    <Select options={[...PERIODS, 'custom'].map(id => ({ value: id, label: t(`moderation.periods.${id}`) }))}
                        value={period} onChange={setPeriod} />
                </Field>
                {period === 'custom' && (
                    <div className="grid gap-3 sm:grid-cols-2">
                        <Field label={t('moderation.from')}><Input type="datetime-local" value={from} onChange={e => setFrom(e.target.value)} /></Field>
                        <Field label={t('moderation.to')}><Input type="datetime-local" value={to} onChange={e => setTo(e.target.value)} /></Field>
                    </div>
                )}
                <Field label={t('moderation.reference')} error={!validReference && t('moderation.invalidReference')}>
                    <Input autoComplete="off" spellCheck={false} value={filters.reference ?? ''}
                        onChange={e => setFilters({ ...filters, reference: e.target.value })} />
                </Field>
                <p className="text-sm text-fg-subtle">{t('moderation.filterHelp')}</p>
                {FACETS.map(key => {
                    const selected = filters[key] ?? []
                    const values = [...new Set([...(staticValues[key] ?? []), ...page.options[key], ...selected])]
                    if (!values.length) return null
                    return (
                        <fieldset className="min-w-0" key={key}>
                            <legend className="mb-2 text-sm font-semibold text-fg">{t(`moderation.labels.${key}`)}</legend>
                            <div className="flex flex-wrap gap-2">
                                {values.map(id => {
                                    const active = selected.includes(id)
                                    const next = active ? selected.filter(x => x !== id) : [...selected, id]
                                    return <Chip key={id} active={active} aria-pressed={active} className="max-w-full"
                                        onClick={() => setFilters({ ...filters, [key]: next })}>
                                        <span className="whitespace-normal break-words">{displayValue(t, key, id)}</span>
                                    </Chip>
                                })}
                            </div>
                        </fieldset>
                    )
                })}
                <Field label={t('moderation.latency')} error={!validLatency && t('moderation.invalidLatency')}>
                    <Select options={['decision_ms', 'engine_ms'].map(value => ({ value, label: t(`moderation.labels.${value}`) }))}
                        value={filters.measure ?? 'decision_ms'}
                        onChange={measure => setFilters({ ...filters, measure: measure as DetectionMeasure })} />
                </Field>
                <div className="grid grid-cols-2 gap-3">
                    <Field label={t('moderation.minimum')}><Input inputMode="numeric" value={min} onChange={e => setMin(e.target.value)} /></Field>
                    <Field label={t('moderation.maximum')}><Input inputMode="numeric" value={max} onChange={e => setMax(e.target.value)} /></Field>
                </div>
            </div>
        </Drawer>
    )
}
