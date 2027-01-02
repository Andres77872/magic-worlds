/**
 * Image generation profiles — mirrors magic-worlds-api `src/models/image_profiles.py`.
 *
 * A profile is a catalog model plus its settings and custom provider fields.
 * Root's system profiles run on the platform key and cost credits; a user's own
 * profiles run on the user's provider key (sent per request, never stored) and
 * cost no credits.
 */

/** Builtin ids come from the catalog. Personal providers remain explicitly approved. */
export type ImageProvider = string
export type PersonalImageProvider = 'fal' | 'openrouter'
export type ImageProfileScope = 'system' | 'user'
export type ImageCredentialMode = 'platform' | 'user_byok'

/** A setting value: bool, int, float, or an enum choice (string or number). */
export type ImageSettingValue = boolean | number | string

export interface ImageCatalogSetting {
    kind: 'bool' | 'int' | 'float' | 'enum'
    /** Sent when the profile leaves the setting unset; null lets the provider decide. */
    default: ImageSettingValue | null
    minimum: number | null
    maximum: number | null
    choices: Array<string | number>
    /** The provider field the setting is sent as; null when it is the setting key. */
    field: string | null
}

export interface ImageCatalogModel {
    provider: ImageProvider
    model_id: string
    display_name: string
    vendor: string
    summary: string
    /** Prompt family: how the prompt writer phrases prompts for this model. */
    family: string
    supports_negative_prompt: boolean
    settings: Record<string, ImageCatalogSetting>
}

export interface ImageCatalogProvider {
    provider_name: string
    personal_allowed: boolean
    provider: ImageProvider
    /** Whether system profiles on this provider can run (a platform key exists). */
    platform_available: boolean
}

export interface ImageCatalog {
    selection_version: 2
    models: ImageCatalogModel[]
    providers: ImageCatalogProvider[]
}

/** Where the caller's own key goes: one key per provider. The two identifiers are compared, never read. */
export interface ImageKeyEndpoint {
    provider_target_key: string
    routing: string
    custom: boolean
    label: string
}

/** A stored default that cannot run now (`profile_id` names it), or the absence of any default. */
export interface ImageDefaultProblem {
    code: string
    profile_id: string | null
    source: 'user_default' | 'system_default'
}

export interface ImageProfile {
    moderation_enabled?: boolean
    /** Every app profile has one. A personal profile runs on the user's key and has none. */
    offer?: import('./builtinSelection.types').ImageOffer
    profile_id: string
    scope: ImageProfileScope
    name: string
    description: string
    status: 'active' | 'archived'
    provider: ImageProvider
    model_id: string
    model_display_name: string | null
    /** Server capability for the exact route. Missing means no visual input. */
    supports_character_reference?: boolean
    supports_image_edit?: boolean
    supports_markup?: boolean
    /** Null when the platform has no edit tariff. A personal profile returns zero. */
    reference_scene_credits?: number | null
    family: string | null
    settings: Record<string, ImageSettingValue>
    provider_options: Record<string, unknown>
    credential_mode: ImageCredentialMode
    /** Null for an app profile: the app pays for it. */
    key_endpoint: ImageKeyEndpoint | null
    /** False when the model left the catalog or the platform key is missing. */
    available: boolean
    row_version: number
    created_at: string
    updated_at: string
}

export interface ImageProfileList {
    selection_version: 2
    selection: import('./builtinSelection.types').ImagePreference
    scene_default: {
        effective_profile_id: string | null
        origin: 'system_default' | 'user_default' | 'unavailable'
        skipped_profile_id: string | null
    }
    /** Changes exactly when the list does. Sent back to ask "has it changed?" without reading it again. */
    version: string
    items: ImageProfile[]
    system_default_profile_id: string | null
    user_default_profile_id: string | null
    /** What a generation uses when no profile is picked. */
    effective_default_profile_id: string | null
    /**
     * Set when a stored default was passed over because it cannot run (the generation then uses the next one,
     * which may be paid for differently), or when there is none to run.
     */
    default_problem: ImageDefaultProblem | null
}

export interface ImageProfileMutation {
    moderation_enabled?: boolean
    name: string
    description: string
    provider: ImageProvider
    model_id: string
    settings: Record<string, ImageSettingValue>
    provider_options: Record<string, unknown>
}
