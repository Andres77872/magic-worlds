import { SERVICE_MODALITIES } from '@/shared/types/adminModeration.types'
import type { Capabilities, OpsResponses } from '@/shared/types/moderationOps.types'

type Check = (v: unknown) => boolean
const object = (v: unknown): v is Record<string, unknown> => !!v && typeof v === 'object' && !Array.isArray(v)
const exact = (fields: Record<string, Check>): Check => v => object(v)
    && Object.keys(v).length === Object.keys(fields).length && Object.entries(fields).every(([k, test]) => Object.prototype.hasOwnProperty.call(v, k) && test(v[k]))
const nullable = (test: Check): Check => v => v === null || test(v)
const one = (...values: string[]): Check => v => typeof v === 'string' && values.includes(v)
const list = (test: Check): Check => v => Array.isArray(v) && v.every(test)
const text: Check = v => typeof v === 'string' && !!v.trim()
const token: Check = v => typeof v === 'string' && /^[a-z0-9_./-]+$/i.test(v) && !['__proto__', 'constructor', 'prototype'].includes(v)
const bool: Check = v => typeof v === 'boolean'
const date: Check = v => typeof v === 'string' && v.endsWith('Z') && Number.isFinite(Date.parse(v))
const id: Check = v => typeof v === 'string' && /^[a-f0-9]{8}(-[a-f0-9]{4}){3}-[a-f0-9]{12}$/.test(v)
const numeric: Check = v => typeof v === 'number' && Number.isFinite(v) && v >= 0
const count: Check = v => numeric(v) && Number.isSafeInteger(v)
const rate: Check = v => numeric(v) && Number(v) <= 1
const service = one(...Object.keys(SERVICE_MODALITIES))
const modality = one('text', 'image', 'audio')
const engine = one('openai', 'clef')
const health = one('unknown', 'recent', 'degraded', 'unavailable')
const dictionary = (key: Check, value: Check): Check => v => object(v) && Object.entries(v).every(([k, item]) => key(k) && value(item))
const counts = (...names: string[]) => Object.fromEntries(names.map(k => [k, count]))
const caps = exact({ can_edit_drafts: bool, can_publish: bool, can_manage_alerts: bool, can_run_lab: bool, can_review_cases: bool })
export function parseCapabilities(value: unknown) {
    if (!caps(value)) throw new Error('Invalid permissions')
    return value as Capabilities
}

const base = { schema: (v: unknown) => v === 1, as_of: date }
const windowFields = { ...base, from: date, to: date, source_status: one('ok', 'partial') }
const target = { group_code: token, service }
const prepared = { engine, modality, missing: nullable(token), health, last_success_at: nullable(date) }
const settings = exact({
    enabled: bool, allow_profile_override: bool,
    engines: dictionary(modality, engine), thresholds: dictionary(modality, dictionary(token, rate)),
})
const cell = exact({
    ...target, enabled: bool, row_version: v => typeof v === 'string' && /^\d+$/.test(v), rule_origin: one('group_default', 'revision'),
    allow_profile_override: bool, last_seen_at: nullable(date), modalities: list(exact({ ...prepared, configured: bool })),
    operations: exact({ ...counts('total','skipped','pending','allow','deny','unavailable','off','exception','unknown','with_verdict',
        'required','disabled','optional_skip','unknown_policy'), observed_rate: nullable(rate) }),
    checks: exact({ ...counts('running','allow','deny','unavailable'), denial_rate: nullable(rate) }),
    delivery: exact(counts('delivered','cancelled','stopped','failed','unknown')),
    detections: exact(counts('adapter','local_rule','destination')),
})
const quantiles = exact({ count, missing: count, p50: nullable(count), p95: nullable(count) })
const row = exact({
    ...target, ...prepared, selected: bool, model: nullable(text), samples: count, failed: count, expired_leases: count,
    verdicts: count, denied: count, denial_rate: nullable(rate),
    last_activity_at: nullable(date), technical_reasons: dictionary(token, count), stages: dictionary(one('input','handoff','output'), count),
    engine_ms: quantiles, decision_ms: quantiles, queue_ms: quantiles, coverage: exact({
        ...counts('required','reviewed','exceptions','off','not_reached','reused'), rate: nullable(rate), measured_rate: nullable(rate), status: one('partial','complete'),
    }),
})
const draft = exact({ ...target, draft_id: id, version: count, base_version: count, source_version: nullable(count),
    catalog_revision: token, settings, issues: list(token), expires_at: date })
const draftResponse = exact({ ...base, draft: nullable(draft) })
const finished = exact({ ...base, draft: v => v === null, published_version: nullable(count) })
const dimensions = new Map<string, Check>(Object.entries({ ...target, modality, engine, service_revision: count }))
const alert = exact({
    alert_id: id, rule: token, severity: one('critical','high','warning'), state: one('open','acknowledged','resolved'),
    dimensions: v => object(v) && Object.entries(v).every(([k,x]) => dimensions.get(k)?.(x)),
    observed: numeric, threshold: numeric, sample: count, opened_at: date, last_seen_at: date, silenced_until: nullable(date),
    version: count, delivery_state: one('console','pending','sending','sent','failed','uncertain','cancelled'),
})
const diff: Check = v => object(v) && Object.entries(v).every(([k,x]) => {
    const field = new Map<string, Check>(Object.entries({ enabled: bool, allow_profile_override: bool, engines: dictionary(modality,engine),
        thresholds: dictionary(modality,dictionary(token,rate)) })).get(k)
    return !!field && exact({ before: field, after: field })(x)
})
const parsers: Record<keyof OpsResponses, Check> = {
    overview: exact({ ...windowFields, capabilities: caps, groups: list(exact({ group_code: token, display_name: text, restricted_voices: count })),
        linkage: list(exact({ service, ...counts('eligible','linked','durable','durable_linked'),rate:nullable(rate),status:one('partial','complete') })),
        totals: exact(counts('enabled','total','skipped','checks','failed','denied')),
        cells: list(cell), services: list(service), coverage_from: nullable(date),
        inactive_totals: exact(counts('operations','checks','detections')) }),
    health: exact({ ...windowFields, rows: list(row), monitor_last_seen_at: nullable(date) }),
    'revisions/search': exact({ ...base, next_cursor: nullable(text), items: list(exact({ version: count,
        actor_label: nullable(text), recorded_at: nullable(date), source: one('initial','edit','restore'),
        source_version: nullable(count), settings, catalog_revision: nullable(token) })) }),
    'drafts/read': draftResponse, 'drafts/save': draftResponse, 'drafts/restore': draftResponse,
    'drafts/discard': finished, 'drafts/publish': finished,
    'drafts/preview': exact({ ...base, diff, issues: list(token), affected_members: count, observed_operations: count,
        possible_checks_range: v => v === null, unknowns: list(token) }),
    'alerts/search': exact({ ...base, items: list(alert), next_cursor: nullable(text),
        monitor_last_seen_at: nullable(date), external_delivery: bool }),
    'alerts/action': exact({ ...base, alert_id: id, state: one('open','acknowledged','resolved'), version: count }),
}

export function parseOps<K extends keyof OpsResponses>(path: K, value: unknown, query: object): OpsResponses[K] {
    function check(condition: boolean) { if (!condition) throw new Error('Invalid operational data') }
    check(Object.prototype.hasOwnProperty.call(parsers, path) && parsers[path](value))
    const filter = query as Record<string, unknown>
    const matches = (r: {service: string; group_code: string}) =>
        (!filter.group_code || filter.group_code === r.group_code) && (!filter.service || filter.service === r.service)
    if (path === 'overview') {
        const p = value as OpsResponses['overview']
        const groups = new Set(p.groups.map(g => g.group_code))
        const unique = new Set(p.cells.map(c => c.group_code + '/' + c.service))
        const n = Object.keys(SERVICE_MODALITIES).length
        check(groups.size === p.groups.length && !!groups.size && p.services.length === n && new Set(p.services).size === n
            && unique.size === p.cells.length && unique.size === (filter.group_code ? 1 : groups.size) * (filter.service ? 1 : n))
        const totals = { enabled: 0, total: 0, skipped: 0, checks: 0, failed: 0, denied: 0 }
        for (const c of p.cells) {
            const types: readonly string[] = SERVICE_MODALITIES[c.service]
            check(groups.has(c.group_code) && matches(c) && c.modalities.length === types.length
                && types.every(m => c.modalities.some(x => x.modality === m && (m !== 'audio' || x.engine === 'clef'))))
            const op = c.operations
            check(op.skipped + op.allow + op.deny + op.unavailable + op.pending === op.total)
            totals.enabled += Number(c.enabled)
            totals.total += op.total
            totals.skipped += op.skipped
            totals.checks += c.checks.running + c.checks.allow + c.checks.deny + c.checks.unavailable
            totals.failed += c.checks.unavailable
            totals.denied += c.detections.adapter + c.detections.local_rule + c.detections.destination
        }
        for (const name of Object.keys(totals) as (keyof typeof totals)[]) check(totals[name] === p.totals[name])
    }
    if (path === 'health') check((value as OpsResponses['health']).rows.every(r => matches(r)
        && (!filter.engine || filter.engine === r.engine) && (!filter.modality || filter.modality === r.modality)
        && r.verdicts <= r.samples && r.denied <= r.verdicts && (r.verdicts === 0) === (r.denial_rate === null)
        && r.coverage.reviewed <= r.coverage.required))
    if (object(value) && object(value.draft)) check(matches(value.draft as {service:string; group_code:string}))
    return value as OpsResponses[K]
}
