/**
 * The model context: for every activity, what the caller can choose and what
 * they are on (`GET /llm/context`, and the answer of every pick).
 *
 * It describes; it never authorises. The server decides again when a request
 * is sent, with the same rules that built this document.
 */
import type { LlmCredentialMode, LlmFeature } from './llm.types'

export type AiActivityGroup = 'roleplay' | 'writing' | 'creation' | 'assistant' | 'voice' | 'media' | 'internal'

/**
 * Who chooses an activity's model. `any`: an app model or one of the caller's
 * own. `app_models`: an app model only. `none`: the app assigns it.
 */
export type AiUserChoice = 'none' | 'app_models' | 'any'

export type AiChoiceSource = 'user_feature' | 'user_default' | 'system_feature' | 'system_default'
export type AiRole = 'primary' | 'metadata' | 'preflight'
export type AiCapability = 'chat' | 'streaming' | 'json' | 'json_schema' | 'vision'

/** Why a model cannot run an activity: the server's own code, the role it failed on, and what the model lacks. */
export interface AiRefusal {
    code: string
    role?: AiRole
    missing?: AiCapability[]
}

/** Why an activity has nothing to run on. `profile_id` and `source` name the choice it stopped at. */
export interface AiProblem extends AiRefusal {
    profile_id?: string
    source?: AiChoiceSource
}

/**
 * What the caller stored for one activity: nothing (it follows their default), a model, or the app's choice
 * whatever their default is (`recommended`). The server keeps `recommended` only for an activity that follows
 * a default: elsewhere storing nothing already means the app's choice.
 */
export type AiPick = { kind: 'inherit' } | { kind: 'profile'; profile_id: string } | { kind: 'recommended' }

export interface AiEffective {
    profile_id: string
    revision_id: string
    source: AiChoiceSource
}

export interface AiActivity {
    feature: LlmFeature
    name: string
    group: AiActivityGroup
    user_choice: AiUserChoice
    pick: AiPick
    /** What the app would use for someone who chose nothing. */
    recommended_profile_id: string | null
    /** What a request sent now runs on; null when `problem` says why it cannot. */
    effective: AiEffective | null
    problem: AiProblem | null
}

/** Where the caller's own key goes. `provider_target_key` and `routing` identify it; both are opaque. */
export interface AiKeyEndpoint {
    provider_target_key: string
    routing: string
    custom: boolean
    label: string
}

export interface AiModel {
    offer?: import('./builtinSelection.types').TextOffer
    profile_id: string
    revision_id: string
    scope: 'system' | 'user'
    name: string
    description: string
    vendor: string | null
    main_model: string | null
    context_tokens: number | null
    credential_mode: LlmCredentialMode
    /** Null for an app model: the app pays for it. */
    key_endpoint: AiKeyEndpoint | null
}

export interface AiUnserved {
    feature: LlmFeature
    code: string
    role?: AiRole
}

/** The app's own assignment. Root only. */
export interface AiPolicy {
    default_profile_id: string | null
    feature_profiles: Partial<Record<LlmFeature, string>>
    row_version: number
    /** Activities that someone who chose nothing cannot run now. */
    unserved: AiUnserved[]
}

export interface AiContext {
    selection_version?: 2
    /** Opaque. Sent back as `If-None-Match`; the server answers 304 while the document is unchanged. */
    version: string
    activities: AiActivity[]
    models: AiModel[]
    /** Sparse: model → activity → why not. A pair that is absent can run. */
    unfit: Record<string, Partial<Record<LlmFeature, AiRefusal>>>
    preferences: { default_profile_id: string | null; row_version: number }
    policy?: AiPolicy
}
