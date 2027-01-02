/** Mirrors the closed product vocabulary of the moderation service. */
export const SERVICE_MODALITIES = {
    chat: ['text'], assistants: ['text'], authoring: ['text'],
    image_generation: ['text', 'image'], image_upload: ['image'],
    voice_call: ['text', 'audio'], narration: ['text', 'audio'], voice_studio: ['text', 'audio'],
    music: ['text', 'audio'],
} as const
export type ReviewService = keyof typeof SERVICE_MODALITIES
export type ReviewModality = typeof SERVICE_MODALITIES[ReviewService][number]
export type ReviewEngine = 'openai' | 'clef'
export type ReviewStage = 'input' | 'handoff' | 'output'
export type ReviewReason = 'credentials_missing' | 'thresholds_missing' | 'incompatible'
export type ReviewSource = 'adapter' | 'local_rule' | 'destination'
export type ReviewEngines = Partial<Record<ReviewModality, ReviewEngine>>
export type ReviewThresholds = Partial<Record<ReviewModality, Record<string, number>>>

export interface ReviewOption {
    engine: ReviewEngine
    available: boolean
    compatible: boolean
    reason: ReviewReason | null
}
export interface ReviewSettings {
    enabled: boolean
    engines: ReviewEngines
    allow_profile_override: boolean
    thresholds: ReviewThresholds
}
export interface ReviewRow extends ReviewSettings {
    service: ReviewService
    row_version: string
    availability: 'available' | 'unavailable'
    options: Partial<Record<ReviewModality, ReviewOption[]>>
}
export interface ReviewPolicyUpdate extends ReviewSettings {
    group_code: string
    catalog_revision: string
}
export interface ReviewGroup {
    group_code: string
    display_name: string
    members: number
}
export interface EngineInfo {
    engine: ReviewEngine
    model: string
    adapter_revision: string
    available: boolean
    coverage: Partial<Record<ReviewModality, string[]>>
}
interface DurationSummary {
    p50_ms: number | null
    p95_ms: number | null
}
export interface EngineMeasurement extends DurationSummary {
    service: ReviewService
    modality: ReviewModality
    engine: ReviewEngine
    model: string | null
    samples: number
    unavailable: number
}
export interface ModerationConfig {
    capabilities?: import('./moderationOps.types').Capabilities
    catalog_revision: string
    as_of: string
    group_code: string
    groups: ReviewGroup[]
    engines: EngineInfo[]
    measurements: EngineMeasurement[]
    threshold_categories: string[]
    services: ReviewRow[]
}

export const FACETS = ['group_code', 'service', 'kind', 'origin', 'modality', 'stage', 'destination',
    'decision_source', 'engine', 'model', 'category', 'reason_code'] as const
export type DetectionFacet = typeof FACETS[number]
export type DetectionMeasure = 'decision_ms' | 'engine_ms'
export type DetectionPeriod = '1h' | '24h' | '7d' | '30d'
export type DetectionFilters = Partial<Record<DetectionFacet, string[]>> & {
    reference?: string
    measure?: DetectionMeasure
    min_ms?: number
    max_ms?: number
}
export interface DetectionSearch {
    period?: DetectionPeriod
    from?: string
    to?: string
    filters?: DetectionFilters
    cursor?: string
}
export interface Detection {
    event_id: string
    recorded_at: string
    group_code: string
    reference: string
    parent_reference: string | null
    kind: 'turn' | 'event'
    service: ReviewService
    origin: string
    stage: ReviewStage
    modality: ReviewModality
    destination: string
    decision_source: ReviewSource
    engine: ReviewEngine | null
    model: string | null
    adapter_revision: string | null
    service_revision: string
    policy_revision: string
    reason_code: string
    categories: string[]
    decision_ms: number | null
    engine_ms: number | null
}
export interface DetectionBucket {
    value: string | null
    count: number
}
export interface DetectionLatency extends DurationSummary {
    engine: ReviewEngine | null
    measure: DetectionMeasure
    measured: number
    missing: number
}
export interface DetectionStats {
    total: number
    turns: number
    events: number
    evaluated: number | null
    activation_rate: number | null
    interval: 'hour' | 'day'
    distributions: Record<DetectionFacet | 'timeline', DetectionBucket[]>
    latency: DetectionLatency[]
}
export interface DetectionPage {
    from: string
    to: string
    as_of: string
    coverage_from: string | null
    items: Detection[]
    stats: DetectionStats
    options: Record<DetectionFacet, string[]>
    first_cursor: string | null
    next_cursor: string | null
}
