import {
    FACETS, SERVICE_MODALITIES, type Detection, type DetectionPage, type ModerationConfig,
    type ReviewRow, type ReviewService,
} from '@/shared/types/adminModeration.types'

type RecordValue = Record<string, unknown>

function valid(ok: unknown): asserts ok {
    if (!ok) throw new Error('Invalid moderation response')
}
function record(value: unknown, fields?: readonly string[]): asserts value is RecordValue {
    valid(value !== null && typeof value === 'object' && !Array.isArray(value))
    if (fields) valid(Object.keys(value).length === fields.length && fields.every(k => Object.prototype.hasOwnProperty.call(value, k)))
}
function array(value: unknown): asserts value is unknown[] { valid(Array.isArray(value)) }
function token(value: unknown): value is string {
    return typeof value === 'string' && /^[a-z0-9_./-]+$/i.test(value) && !['__proto__', 'constructor', 'prototype'].includes(value)
}
function tokens(value: unknown): asserts value is string[] {
    array(value)
    valid(value.every(token) && new Set(value).size === value.length)
}
function timestamp(v: unknown) { return typeof v === 'string' && v.endsWith('Z') && Number.isFinite(Date.parse(v)) }
function version(v: unknown) { return typeof v === 'string' && /^(0|[1-9]\d*)$/.test(v) }
function count(v: unknown): v is number { return typeof v === 'number' && Number.isSafeInteger(v) && v >= 0 }
function fraction(v: unknown) { return typeof v === 'number' && v >= 0 && v <= 1 }
function nullableCount(v: unknown) { return v === null || count(v) }
function uuid(v: unknown) { return typeof v === 'string' && /^[a-f\d]{8}(?:-[a-f\d]{4}){3}-[a-f\d]{12}$/.test(v) }
function engine(v: unknown) { return v === 'openai' || v === 'clef' }
function modalities(v: unknown): readonly string[] {
    valid(token(v) && Object.prototype.hasOwnProperty.call(SERVICE_MODALITIES, v))
    return SERVICE_MODALITIES[v as ReviewService]
}
function duration(row: RecordValue) {
    valid(nullableCount(row.p50_ms) && nullableCount(row.p95_ms))
    valid(row.p50_ms === null ? row.p95_ms === null :
        count(row.p50_ms) && count(row.p95_ms) && row.p50_ms <= row.p95_ms)
}

export function parseReviewRow(value: unknown, categories: readonly string[], expected?: ReviewService): ReviewRow {
    record(value, ['service', 'enabled', 'row_version', 'engines', 'thresholds', 'options', 'availability', 'allow_profile_override'])
    const types = modalities(value.service)
    valid(!expected || value.service === expected)
    valid(typeof value.enabled === 'boolean' && typeof value.allow_profile_override === 'boolean' && version(value.row_version))
    record(value.engines, types)
    record(value.options, types)
    record(value.thresholds)
    for (const [type, thresholds] of Object.entries(value.thresholds)) {
        valid(types.includes(type))
        record(thresholds, categories)
        valid(Object.values(thresholds).every(fraction))
    }
    let ready = true
    for (const type of types) {
        const picked = value.engines[type]
        const options = value.options[type]
        valid(engine(picked))
        array(options)
        const known = new Set()
        for (const item of options) {
            record(item, ['available', 'compatible', 'engine', 'reason'])
            valid(engine(item.engine) && !known.has(item.engine))
            known.add(item.engine)
            valid(item.reason === null || item.reason === 'credentials_missing' || item.reason === 'incompatible'
                || item.reason === 'thresholds_missing')
            valid(item.compatible === (item.reason !== 'incompatible') && item.available === (item.reason === null))
            valid(item.compatible === (type !== 'audio' || item.engine === 'clef'))
            if (item.engine === picked) {
                valid(item.compatible)
                if (!item.available) ready = false
                if (item.engine === 'clef' && item.available) valid(value.thresholds[type])
            }
        }
        valid(known.size === 2 && known.has(picked))
    }
    valid(value.availability === (ready ? 'available' : 'unavailable'))
    return value as unknown as ReviewRow
}

export function parseModerationConfig(value: unknown, groupCode: string): ModerationConfig {
    record(value, ['catalog_revision', 'group_code', 'as_of', 'groups', 'threshold_categories', 'engines', 'measurements', 'services'])
    valid(token(value.catalog_revision) && timestamp(value.as_of) && value.group_code === groupCode)
    tokens(value.threshold_categories)
    const categories = value.threshold_categories
    valid(categories.length > 0)
    array(value.groups)
    const groups = new Set()
    for (const item of value.groups) {
        record(item, ['group_code', 'display_name', 'members'])
        valid(token(item.group_code) && !groups.has(item.group_code) && typeof item.display_name === 'string'
            && item.display_name.trim() && count(item.members))
        groups.add(item.group_code)
    }
    valid(groups.has(groupCode))
    array(value.engines)
    const engines = new Set()
    for (const item of value.engines) {
        record(item, ['engine', 'model', 'adapter_revision', 'available', 'coverage'])
        valid(engine(item.engine) && !engines.has(item.engine) && token(item.model)
            && token(item.adapter_revision) && typeof item.available === 'boolean')
        engines.add(item.engine)
        record(item.coverage, item.engine === 'clef' ? ['text', 'image', 'audio'] : ['text', 'image'])
        for (const labels of Object.values(item.coverage)) tokens(labels)
    }
    valid(engines.size === 2)
    array(value.measurements)
    for (const item of value.measurements) {
        record(item, ['service', 'modality', 'engine', 'model', 'samples', 'unavailable', 'p50_ms', 'p95_ms'])
        valid(token(item.modality) && modalities(item.service).includes(item.modality) && engine(item.engine)
            && (item.model === null || token(item.model)) && count(item.samples) && count(item.unavailable)
            && item.unavailable <= item.samples)
        duration(item)
    }
    array(value.services)
    const ids = value.services.map(row => parseReviewRow(row, categories).service)
    valid(ids.length === Object.keys(SERVICE_MODALITIES).length && new Set(ids).size === ids.length)
    return value as unknown as ModerationConfig
}

export function parseDetection(item: unknown, expected?: string): Detection {
    record(item, ['event_id', 'recorded_at', 'stage', 'modality', 'destination', 'decision_source', 'engine', 'model',
        'adapter_revision', 'reason_code', 'categories', 'decision_ms', 'engine_ms', 'reference', 'parent_reference',
        'origin', 'service', 'group_code', 'service_revision', 'policy_revision', 'kind'])
    valid(uuid(item.event_id) && (!expected || item.event_id === expected) && uuid(item.reference)
        && (item.parent_reference === null || uuid(item.parent_reference)) && timestamp(item.recorded_at))
    valid(token(item.modality) && modalities(item.service).includes(item.modality))
    valid(item.stage === 'input' || item.stage === 'output' || item.stage === 'handoff')
    valid(item.kind === 'event' || item.kind === 'turn')
    valid(token(item.origin) && token(item.destination) && token(item.group_code) && token(item.reason_code))
    valid(item.decision_source === 'adapter' || item.decision_source === 'destination' || item.decision_source === 'local_rule')
    valid(item.decision_source === 'adapter' ? engine(item.engine) && token(item.model) && token(item.adapter_revision)
        : item.engine === null && item.model === null && item.adapter_revision === null && item.engine_ms === null)
    valid(version(item.service_revision) && token(item.policy_revision) && nullableCount(item.decision_ms) && nullableCount(item.engine_ms))
    tokens(item.categories)
    return item as unknown as Detection
}

export function parseDetections(value: unknown): DetectionPage {
    record(value, ['items', 'stats', 'next_cursor', 'first_cursor', 'options', 'as_of', 'coverage_from', 'from', 'to'])
    valid(timestamp(value.as_of) && timestamp(value.from) && timestamp(value.to)
        && (value.coverage_from === null || timestamp(value.coverage_from)))
    const durationMs = Date.parse(String(value.to)) - Date.parse(String(value.from))
    // Bound the time series to the same history window as the server.
    valid(durationMs >= 0 && durationMs <= 30 * 86400000)
    valid(value.next_cursor === null || typeof value.next_cursor === 'string' && value.next_cursor.length > 0)
    valid(value.first_cursor === null || typeof value.first_cursor === 'string' && value.first_cursor.length > 0)
    record(value.options, FACETS)
    for (const values of Object.values(value.options)) tokens(values)
    array(value.items)
    const ids = value.items.map(row => parseDetection(row).event_id)
    valid(ids.length <= 50 && new Set(ids).size === ids.length)
    const stats = value.stats
    record(stats, ['total', 'turns', 'events', 'evaluated', 'activation_rate', 'interval', 'distributions', 'latency'])
    valid(count(stats.total) && count(stats.turns) && count(stats.events) && stats.total === stats.turns + stats.events
        && ids.length <= stats.total && (stats.interval === 'hour' || stats.interval === 'day'))
    valid(stats.interval !== 'hour' || durationMs <= 86400000)
    valid(stats.evaluated === null ? stats.activation_rate === null :
        count(stats.evaluated) && stats.evaluated > 0 && stats.evaluated >= stats.total && fraction(stats.activation_rate))
    record(stats.distributions, [...FACETS, 'timeline'])
    for (const [key, buckets] of Object.entries(stats.distributions)) {
        array(buckets)
        for (const entry of buckets) {
            record(entry, ['value', 'count'])
            valid(count(entry.count) && (key === 'timeline' ? timestamp(entry.value) : entry.value === null || token(entry.value)))
        }
    }
    array(stats.latency)
    for (const item of stats.latency) {
        record(item, ['engine', 'measure', 'measured', 'missing', 'p50_ms', 'p95_ms'])
        valid(item.engine === null || engine(item.engine))
        valid((item.measure === 'decision_ms' || item.measure === 'engine_ms') && count(item.measured) && count(item.missing))
        duration(item)
    }
    return value as unknown as DetectionPage
}
