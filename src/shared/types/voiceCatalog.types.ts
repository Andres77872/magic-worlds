/**
 * Read-only voice projections the BFF attaches next to stored voices (D35,
 * 03 §5.12; FE mirror from 09 §1.2). They are never written back: every write
 * path removes them first (`stripVoiceProjections` in `@/shared/voice`).
 *
 * Sibling keys: `effective_voice` next to a card / preset / cast entry /
 * character-chat `voice`; `effective_narrator_voice` next to an adventure
 * snapshot's `narrator_voice` (Proposal, 09 §1.2).
 */

import type { NarrationTier } from './auth.types'
import type { VoiceUsableBySurface } from './voiceContext.types'
import type { FishSpeechModel, VoiceProvider } from './voicePreset.types'

/** 03 §5.4.2 — values verbatim. */
export type VoiceSubstitutionReason =
    | 'voice_removed' | 'voice_unavailable' | 'voice_blocked'
    | 'not_call_eligible' | 'default_voice' | 'distinct_voice' | 'language_unsupported' | 'tier_fallback'

/** 03 §5.12 badge inventory keys (badge-type entries only; `daily_limit`, `previews_left` and the notices are
 *  rendered from other fields). 03 does not enumerate which keys `effective_voice.badges[]` carries versus which the
 *  SPA derives from catalog fields (`locked`, `house_voice`, `not_tested_language`); [08] fixes that split. */
export type VoiceBadgeKey =
    | 'leaving' | 'needs_reselect' | 'retired' | 'replaced' | 'call_voice'
    | 'locked' | 'not_tested_language' | 'house_voice'

export interface EffectiveVoice {
    voice_key: string | null
    display_name: string
    /** Always `elevenlabs`; `readEffectiveVoice` reads a missing route as it. */
    provider_route: VoiceProvider
    substitution_reason: VoiceSubstitutionReason | null
    badges: VoiceBadgeKey[]  // unknown values are ignored by the UI (forward compatible)
}

// ---------------------------------------------------------------------------
// User catalog (D35, 03 §5.12; FE mirror of 09 §1.4): the rows `apiService.listVoiceCatalog`
// and the voice context (`GET /voices/context`) return.
// ---------------------------------------------------------------------------

/** Lifecycle of a catalog voice (03 §5.4.2). Non-active values appear only in `?keys=` lookups. */
export type CatalogVoiceStatus = 'active' | 'hidden' | 'deprecating' | 'removed' | 'blocked'

export interface CatalogVoiceLanguage {
    sample_model_id?: FishSpeechModel
    sample_urls_by_model?: Partial<Record<FishSpeechModel, string>>
    model_ids?: string[]
    language: string
    native: boolean
    accent: string | null
    /** Tier names (`standard` / `expressive`), never provider model ids (03 §5.12). */
    accepted_models: NarrationTier[]
    /** Relative BFF path of the own sample; fetched as an authed blob, never hotlinked (D10). */
    sample_url: string
}

export interface CatalogVoice {
    provider?: VoiceProvider
    profile_id?: string
    voice_key: string
    display_name: string
    description: string | null
    gender: string | null
    age: string | null
    accent: string | null
    primary_language: string
    languages: CatalogVoiceLanguage[]
    tags: string[]
    /** `source_kind` in designed | remixed | ivc. */
    house_voice: boolean
    call_eligible: boolean
    status: CatalogVoiceStatus
    disable_at: string | null
    /** Restricted to a group and the caller does not belong to `required_group`. */
    locked: boolean
    required_group: 'artists' | 'pro' | string | null
    /** Set when the voice is deprecating, removed or blocked. */
    replacement: { voice_key: string; display_name: string } | null
    /** Whether the caller can use it, per surface (the server's answer). Absent when the server could not judge it. */
    usable?: VoiceUsableBySurface
}

/** `GET /voices/catalog` filters. `after` is passed separately as the cursor. */
export interface CatalogQuery {
    provider?: VoiceProvider
    language?: string
    accent?: string
    gender?: string
    age?: string
    tags?: string[]
    use_case?: string
    works_in_calls?: boolean
    q?: string
    /** A card id. An owned card needs its workspace client (08 §5.1: 422 without, 404 elsewhere). */
    recommended_for?: string
    include_locked?: boolean
    /** At most 50 (08 §5.1). */
    limit?: number
}

/** One page of the catalog. `version` is the body's digest, sent back as `If-None-Match`. */
export interface CatalogPage {
    items: CatalogVoice[]
    next_cursor: string | null
    version?: string
}

// ---------------------------------------------------------------------------
// Capabilities (D13; 09 §1.5 view model). The wire shape (08 §5.6) is mapped
// into this model by one adapter, `toVoiceCapabilities` in `@/shared/voice`.
// ---------------------------------------------------------------------------

/** 03 §5.4.1 surfaces. */
export type VoiceSurface = 'narration' | 'call' | 'preview' | 'admin_lab'

/** Editable recipe controls. Emotion is not a control: `supports_emotion` says whether it applies. */
export type VoiceControlKey = 'stability' | 'similarity_boost' | 'style' | 'use_speaker_boost' | 'speed'

export interface VoiceControlSpec {
    key: VoiceControlKey
    min?: number
    max?: number
    step?: number
    default: number | boolean
    /** `style` and `use_speaker_boost` are never user-editable (D13). */
    user_editable: boolean
}

export interface VoiceSurfaceCapabilities {
    surface: VoiceSurface
    controls: VoiceControlSpec[]
    supports_emotion: boolean
    supports_speed: boolean
    max_chars: number | null
    /** Per-turn narration cap (03 §5.8 `not_narrated`), when the server sends one. */
    max_turn_chars: number | null
    /** The server's health flag for this surface. Absent on the wire reads as unhealthy. */
    healthy: boolean
}

/** One provider's entry: the surfaces it lists are the ones it offers. */
export interface VoiceProviderCapabilities {
    provider: VoiceProvider
    profile_id: string
    label: string
    surfaces: VoiceSurfaceCapabilities[]
    /** Empty when the catalog's per-voice language acceptance decides. */
    languages: string[]
    output_format: string
    operations: string[]
    models: VoiceModelCapabilities[]
}

export interface VoiceModelCapabilities {
    model_id: 'eleven_v4' | 'eleven_v4_turbo' | import('./voicePreset.types').FishSpeechModel
    label: string
    settings: string[]
    surfaces: string[]
    supports_emotion: boolean
    supports_direction: boolean
    supports_pronunciation: boolean
    supports_scoped_delivery: boolean
}

/**
 * Companion-safety switches (EP-11). The BFF always sends `safeguards`;
 * `readSafeguards` in `@/shared/voice` defaults a missing one to all-off.
 */
export interface VoiceCapabilitySafeguards {
    retention_guard: boolean
    self_harm_pause: boolean
    break_nudge_minutes: number | null
    paused_until: string | null
}

/** Kill switches and the budget circuit (D28, D37). Fail open when the server does not report them. */
export interface VoiceCapabilityStatus {
    narration_available: boolean
    calls_available: boolean
    auto_narration_paused: boolean
}

export interface VoiceCapabilities {
    /** Every provider, ElevenLabs included; read one surface with `providerSurface`. */
    providers: VoiceProviderCapabilities[]
    // Client switches (09 §1.5): fail-open defaults when the server does not send them.
    /** Selected by the server for eligible callers, independently of the reply voice. */
    call_input?: { mode: 'pcm_v1'; provider: 'fish'; model: 'transcribe-stream-2'; consent_version: 'voice-v4' }
    /** Consent for calls that send recordings. */
    consent_version_required: 'voice-v2' | 'voice-v3'
    status: VoiceCapabilityStatus
    /** EP-11; always sent by the BFF, optional on read (all-off when missing, see `readSafeguards`). */
    safeguards?: VoiceCapabilitySafeguards
}
