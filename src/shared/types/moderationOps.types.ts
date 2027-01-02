import type { DetectionPeriod, ReviewEngine, ReviewModality, ReviewService, ReviewSettings } from './adminModeration.types'

export interface Capabilities {
    can_edit_drafts: boolean
    can_publish: boolean
    can_manage_alerts: boolean
    can_run_lab: boolean
    can_review_cases: boolean
}

type Health = 'recent' | 'degraded' | 'unavailable' | 'unknown'
export interface OpsCell {
    group_code: string
    service: ReviewService
    enabled: boolean
    row_version: string
    rule_origin: 'revision' | 'group_default'
    allow_profile_override: boolean
    last_seen_at: string | null
    modalities: { modality: ReviewModality; engine: ReviewEngine; health: Health; configured: boolean; missing: string | null; last_success_at: string | null }[]
    operations: Record<'total' | 'skipped' | 'pending' | 'allow' | 'deny' | 'unavailable' | 'off' | 'exception' | 'unknown' | 'required' | 'disabled' | 'optional_skip' | 'unknown_policy' | 'with_verdict', number> & { observed_rate: number | null }
    checks: Record<'running' | 'allow' | 'deny' | 'unavailable', number> & { denial_rate: number | null }
    delivery: Record<'delivered' | 'cancelled' | 'stopped' | 'failed' | 'unknown', number>
    detections: Record<'adapter' | 'local_rule' | 'destination', number>
}
interface Snapshot { schema: 1; as_of: string }
export interface Overview extends Snapshot {
    capabilities: Capabilities
    from: string
    to: string
    coverage_from: string | null
    groups: { group_code: string; display_name: string; restricted_voices: number }[]
    services: ReviewService[]
    cells: OpsCell[]
    totals: Record<'enabled' | 'total' | 'skipped' | 'checks' | 'failed' | 'denied', number>
    linkage: { service: ReviewService; eligible: number; linked: number; durable: number; durable_linked: number; rate: number | null; status: string }[]
    inactive_totals: { operations: number; checks: number; detections: number }
    source_status: string
}
interface Quantiles { count: number; missing: number; p50: number | null; p95: number | null }
export interface HealthRow {
    group_code: string
    service: ReviewService
    modality: ReviewModality
    engine: ReviewEngine
    selected: boolean
    model: string | null
    health: Health
    missing: string | null
    samples: number
    verdicts: number
    denied: number
    denial_rate: number | null
    failed: number
    expired_leases: number
    last_activity_at: string | null
    last_success_at: string | null
    technical_reasons: Record<string, number>
    stages: Record<string, number>
    decision_ms: Quantiles
    engine_ms: Quantiles
    queue_ms: Quantiles
    coverage: { required: number; reviewed: number; exceptions: number; off: number; not_reached: number; reused: number; rate: number | null; measured_rate: number | null; status: string }
}
export interface HealthPage extends Snapshot {
    rows: HealthRow[]
    monitor_last_seen_at: string | null
    from: string
    to: string
    source_status: string
}

export interface Revision {
    version: number
    recorded_at: string | null
    actor_label: string | null
    source: 'initial' | 'edit' | 'restore'
    source_version: number | null
    settings: ReviewSettings
    catalog_revision: string | null
}
export interface PolicyDraft {
    draft_id: string
    group_code: string
    service: ReviewService
    version: number
    base_version: number
    source_version: number | null
    catalog_revision: string
    settings: ReviewSettings
    issues: string[]
    expires_at: string
}
export interface OpsAlert {
    alert_id: string
    rule: string
    severity: 'warning' | 'high' | 'critical'
    state: 'open' | 'acknowledged' | 'resolved'
    dimensions: { service?: ReviewService; group_code?: string; engine?: ReviewEngine; modality?: ReviewModality; service_revision?: number }
    observed: number
    threshold: number
    sample: number
    opened_at: string
    last_seen_at: string
    silenced_until: string | null
    delivery_state: string
    version: number
}
interface Page<T> extends Snapshot { items: T[]; next_cursor: string | null }
export interface AlertsPage extends Page<OpsAlert> { monitor_last_seen_at: string | null; external_delivery: boolean }
export type AlertsQuery = { period: DetectionPeriod; status?: string; service?: string; group_code?: string; severity?: string; engine?: string; cursor?: string }
export interface DraftResult extends Snapshot { draft: PolicyDraft | null; published_version?: number | null }
export interface OpsResponses {
    overview: Overview
    health: HealthPage
    'revisions/search': Page<Revision>
    'drafts/read': DraftResult
    'drafts/save': DraftResult
    'drafts/restore': DraftResult
    'drafts/discard': DraftResult
    'drafts/publish': DraftResult
    'drafts/preview': Snapshot & { affected_members: number; observed_operations: number; issues: string[]; possible_checks_range: null; unknowns: string[]; diff: Record<string, {before: unknown; after: unknown}> }
    'alerts/search': AlertsPage
    'alerts/action': Snapshot & { alert_id: string; version: number; state: string }
}
