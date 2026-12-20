import type { ImageProfileMutation } from './imageProfile.types'

export const adminStatuses = ['configured', 'delegated', 'unsupported_use', 'disabled', 'missing_credential',
    'adapter_unavailable', 'engine_disabled', 'catalog_unavailable', 'model_unavailable',
    'duration_unsupported', 'provider_unavailable', 'retired', 'snapshot', 'not_checked'] as const
export const reviewChanges = ['added', 'removed', 'route', 'capabilities', 'price', 'availability', 'settings'] as const
export const impactFields = ['profiles', 'defaults', 'preferences', 'chats', 'pending', 'voices'] as const
export type BuiltinImpact = Record<typeof impactFields[number], number>
export interface OperatorRate {
    variant: string
    unit: 'credits' | 'micros_character' | 'micros_byte' | 'ms_per_credit'
    amounts: number[]
}
export interface OperatorOffer {
    domain: 'text' | 'image' | 'music' | 'voice'
    operation: string
    provider_id: string
    provider_name: string
    connection: 'delegated' | 'media' | 'speech'
    executor: 'api.magic_llm' | 'magic-worlds-api'
    protocol: string
    model_key: string
    model_id: string
    name: string
    route_revision: string
    contract_revision: string
    status: typeof adminStatuses[number]
    capabilities: string[]
    coverage: 'covered' | 'partial' | 'missing' | 'not_applicable'
    rates: OperatorRate[]
    gaps: string[]
    impact: BuiltinImpact
}

export interface OperatorCatalog {
    revision: string
    deployment: string
    policy_revision: string
    rows: OperatorOffer[]
}

export type ReviewRequest = { version: number } & (
    | { domain: 'text'; id: string; payload: { action: 'publish' | 'archive' } | { action: 'rollback'; revision_id: string } }
    | { domain: 'image'; payload: { action: 'starter' } | { action: 'create'; profile: ImageProfileMutation }
        | { action: 'update'; profile_id: string; profile: ImageProfileMutation }
        | { action: 'archive'; profile_id: string } }
)
export interface PublicationReview {
    action: ReviewRequest['payload']['action']
    initial_default: string | null
    review_id: string
    row_version: number
    impact: BuiltinImpact
    before: OperatorOffer[]
    after: OperatorOffer[]
    changes: (typeof reviewChanges[number])[]
    parameters: { role: 'primary' | 'metadata' | 'preflight' | null; setting: string
        before: string | number | boolean | null; after: string | number | boolean | null }[]
    affected_accounts: number
    affected_features: string[]
    issues: string[]
    blocked: boolean
}
