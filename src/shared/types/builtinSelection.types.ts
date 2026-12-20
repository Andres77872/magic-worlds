/** Only published offers carry this contract. A displayed cost never authorizes a charge. */
export type SelectionProblem = 'provider_unavailable' | 'model_unavailable' | 'model_retired' | 'duration_unsupported'
    | 'tariff_unavailable' | 'unsupported_use'

export interface Eligibility {
    selectable: boolean
    executable: boolean
    reason?: SelectionProblem | null
}

export interface Offer {
    provider_id: string
    provider_name: string
    model_id: string
    offering_id: string
    offering_revision: string
    credential_mode: 'platform'
    payer: 'platform'
}

export interface TextOffer extends Offer {
    result: 'text'
}

export interface ImageOffer extends Offer {
    result: 'image'
    uses: { card_image_generation: Eligibility; image_generation: Eligibility }
    /** Absent on older catalogs, null when the published route accepts no source images. */
    inputs?: {
        model_id: string
        price_key: string
        max_inputs: number
        scene_reference: Eligibility
        card_reference: Eligibility
        image_edit: Eligibility
        markup: Eligibility
    } | null
    price_key: string
}

export interface MusicOffer extends Offer {
    result: 'theme_song'
    uses: { theme_song_generation: Eligibility }
    duration_seconds: number
    duration_mode?: 'target' | 'maximum'
    max_lyrics_chars?: number | null
}

interface Preference {
    preference_version: string
    origin: 'system_default' | 'user_default' | 'unavailable'
}

export interface MusicPreference extends Preference {
    pick: { kind: 'inherit' } | { kind: 'model'; alias: string }
    problem?: 'model_retired'
}

export interface ImagePreference extends Preference {
    pick: { kind: 'inherit' } | { kind: 'profile'; profile_id: string }
}

/** A root-only view of local execution routes, independent of model availability. */
export interface PlatformConnections {
    revision: string
    providers: {
        provider_id: string
        provider_name: string
        operations: ({
            operation: 'text'
            executor: 'api.magic_llm'
            status: 'delegated' | 'disabled'
        } | {
            operation: 'card_image_generation' | 'image_generation' | 'theme_song_generation'
            executor: 'magic-worlds-api'
            status: 'configured' | 'unsupported_use' | 'disabled' | 'missing_credential' | 'adapter_unavailable' | 'engine_disabled'
        })[]
    }[]
}
