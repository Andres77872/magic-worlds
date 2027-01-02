/**
 * The one adapter from the `capabilities` of `GET /voices/context` wire shape (08 §5.6) to
 * the client view model (09 §1.5), so a wire rename touches this file only.
 *
 * The document describes every provider, ElevenLabs included, by its own entry in
 * `providers`; each entry lists the surfaces it offers. {@link providerSurface} is the
 * one lookup: a surface an entry does not list is not offered.
 *
 * Tolerant by design:
 * - control keys outside {@link VoiceControlKey} (`emotion` today, anything
 *   new tomorrow) are ignored; emotion support is `supports_emotion`;
 * - ranges come from the DTO only, never from constants (D13); a range may be
 *   a `[min, max]` pair or a `{min, max}` object;
 * - `steps` (D18: 0.05) and `user_editable` maps are read; `style` and
 *   `use_speaker_boost` stay non-editable whatever the map says;
 * - a surface is healthy only when the server says so;
 * - the 09 §1.5 client switch `status` (runtime switches, the spend circuit,
 *   and the caller's active restriction or revoked 18+ attestation), built by
 *   the BFF as 03 §5.16 I-32 describes. An absent or malformed value reads as
 *   the fail-open status (the server fails open on a guard read and still
 *   refuses what it must).
 */
import type {
    VoiceCapabilities,
    VoiceCapabilitySafeguards,
    VoiceCapabilityStatus,
    VoiceControlKey,
    VoiceControlSpec,
    VoiceModelCapabilities,
    VoiceProvider,
    VoiceProviderCapabilities,
    VoiceSurface,
    VoiceSurfaceCapabilities,
} from '@/shared/types'

import { FISH_ALIASES, isSpeechModel, isSpeechProvider } from './speechAdapters'

const CONTROL_KEYS: readonly VoiceControlKey[] = ['stability', 'similarity_boost', 'style', 'use_speaker_boost', 'speed']
const SURFACES: readonly VoiceSurface[] = ['narration', 'call', 'preview', 'admin_lab']
/** D13: these two ride along at their defaults and are never offered to users. */
const NOT_USER_EDITABLE: ReadonlySet<VoiceControlKey> = new Set<VoiceControlKey>(['style', 'use_speaker_boost'])
/** The only Fish profile the client renders recipes for. */

/** Status when the server does not report one: nothing is paused or off. */
export const FAIL_OPEN_VOICE_STATUS: VoiceCapabilityStatus = Object.freeze({
    narration_available: true,
    calls_available: true,
    auto_narration_paused: false,
})

/** EP-11 safeguards when there is no capabilities read: all off. */
export const SAFEGUARDS_OFF: VoiceCapabilitySafeguards = Object.freeze({
    retention_guard: false,
    self_harm_pause: false,
    break_nudge_minutes: null,
    paused_until: null,
})

/**
 * The companion safeguards of a capabilities view model, defaulting to
 * {@link SAFEGUARDS_OFF} for a missing read, a missing `safeguards` key or a
 * malformed field. `break_nudge_minutes` null means never nudge.
 */
export function readSafeguards(capabilities: VoiceCapabilities | null | undefined): VoiceCapabilitySafeguards {
    return safeguards(capabilities?.safeguards) ?? { ...SAFEGUARDS_OFF }
}

/** The EP-11 block, normalised; null when the value is not an object (no key). */
function safeguards(value: unknown): VoiceCapabilitySafeguards | null {
    const wire = record(value)
    if (!wire) return null
    const minutes = finite(wire.break_nudge_minutes)
    return {
        retention_guard: wire.retention_guard === true,
        self_harm_pause: wire.self_harm_pause === true,
        break_nudge_minutes: minutes !== undefined && minutes > 0 ? minutes : null,
        paused_until: typeof wire.paused_until === 'string' && wire.paused_until ? wire.paused_until : null,
    }
}

type WireRecord = Record<string, unknown>

function record(value: unknown): WireRecord | null {
    return typeof value === 'object' && value !== null && !Array.isArray(value) ? (value as WireRecord) : null
}

function finite(value: unknown): number | undefined {
    return typeof value === 'number' && Number.isFinite(value) ? value : undefined
}

function count(value: unknown): number | null {
    const n = finite(value)
    return n !== undefined && n >= 0 ? n : null
}

function strings(value: unknown): string[] {
    return Array.isArray(value) ? value.filter((item): item is string => typeof item === 'string') : []
}

function isControlKey(value: unknown): value is VoiceControlKey {
    return typeof value === 'string' && (CONTROL_KEYS as readonly string[]).includes(value)
}

function range(value: unknown): { min?: number; max?: number } {
    if (Array.isArray(value)) return { min: finite(value[0]), max: finite(value[1]) }
    const entry = record(value)
    return entry ? { min: finite(entry.min), max: finite(entry.max) } : {}
}

/** One control from the wire lists; null when the DTO gives it no usable default. */
function controlSpec(key: VoiceControlKey, wire: WireRecord): VoiceControlSpec | null {
    // No hard-coded fallback (09 §1.5): a control without a default cannot be rendered.
    const raw = record(wire.defaults)?.[key]
    if (typeof raw !== 'boolean' && finite(raw) === undefined) return null
    const value = raw as number | boolean
    const { min, max } = range(record(wire.ranges)?.[key])
    const step = finite(record(wire.steps)?.[key])
    const editable = record(wire.user_editable)?.[key]
    return {
        key,
        ...(min !== undefined ? { min } : {}),
        ...(max !== undefined ? { max } : {}),
        ...(step !== undefined ? { step } : {}),
        default: value,
        user_editable: typeof editable === 'boolean' ? editable && !NOT_USER_EDITABLE.has(key) : !NOT_USER_EDITABLE.has(key),
    }
}

function surfaceCapabilities(surface: VoiceSurface, wire: WireRecord): VoiceSurfaceCapabilities {
    const keys = Array.isArray(wire.controls) ? wire.controls.filter(isControlKey) : []
    const controls = [...new Set(keys)]
        .map((key) => controlSpec(key, wire))
        .filter((spec): spec is VoiceControlSpec => spec !== null)
    return {
        surface,
        controls,
        supports_emotion: wire.supports_emotion === true,
        supports_speed: wire.supports_speed === true,
        max_chars: count(wire.max_chars),
        max_turn_chars: count(wire.max_turn_chars),
        healthy: wire.healthy === true,
    }
}

function models(provider: VoiceProvider, raw: unknown): VoiceModelCapabilities[] {
    if (!Array.isArray(raw)) return []
    return raw.flatMap((item) => {
        const model = record(item)
        const id = model?.model_id
        if (!model || !isSpeechModel(provider, id)) return []
        return [{
            model_id: id,
            label: typeof model.label === 'string' ? model.label : id,
            settings: strings(model.settings),
            surfaces: strings(model.surfaces),
            supports_emotion: model.supports_emotion === true,
            supports_direction: model.supports_direction === true,
            supports_pronunciation: model.supports_pronunciation === true,
            supports_scoped_delivery: model.supports_scoped_delivery === true,
        }]
    })
}

function providerEntries(raw: unknown): VoiceProviderCapabilities[] {
    if (!Array.isArray(raw)) return []
    return raw.flatMap((item) => {
        const entry = record(item)
        if (!entry || !isSpeechProvider(entry.provider)) return []
        if (typeof entry.profile_id !== 'string' || !entry.profile_id) return []
        if (entry.provider === 'fish_audio' && !FISH_ALIASES.has(entry.profile_id)) return []
        const provider: VoiceProvider = entry.provider
        const wire = record(entry.surfaces)
        return [{
            provider,
            profile_id: entry.profile_id,
            label: typeof entry.label === 'string' ? entry.label : provider,
            surfaces: SURFACES.flatMap((surface) => {
                const caps = record(wire?.[surface])
                return caps ? [surfaceCapabilities(surface, caps)] : []
            }),
            languages: strings(entry.languages),
            output_format: typeof entry.output_format === 'string' ? entry.output_format : '',
            operations: strings(entry.operations),
            models: models(provider, entry.models),
        }]
    })
}

function status(value: unknown): VoiceCapabilityStatus {
    const wire = record(value)
    if (!wire) return { ...FAIL_OPEN_VOICE_STATUS }
    const flag = (key: keyof VoiceCapabilityStatus) =>
        typeof wire[key] === 'boolean' ? (wire[key] as boolean) : FAIL_OPEN_VOICE_STATUS[key]
    return {
        narration_available: flag('narration_available'),
        calls_available: flag('calls_available'),
        auto_narration_paused: flag('auto_narration_paused'),
    }
}

/**
 * Maps the `capabilities` of a `GET /voices/context` body to the view model. Returns null
 * when it is not an object at all, which callers treat as a failed read.
 */
export function toVoiceCapabilities(raw: unknown): VoiceCapabilities | null {
    const body = record(raw)
    if (!body) return null
    const companionSafeguards = safeguards(body.safeguards)
    const mic = record(body.call_input)
    const streaming = mic?.mode === 'pcm_v1' && mic.provider === 'fish'
        && mic.model === 'transcribe-stream-2' && mic.consent_version === 'voice-v4'
    return {
        providers: providerEntries(body.providers),
        ...(streaming ? { call_input: {
            mode: 'pcm_v1' as const, provider: 'fish' as const,
            model: 'transcribe-stream-2' as const, consent_version: 'voice-v4' as const,
        } } : {}),
        consent_version_required: body.consent_version_required === 'voice-v3' ? 'voice-v3' : 'voice-v2',
        status: body.call_input != null && !streaming
            ? { ...status(body.status), calls_available: false }
            : status(body.status),
        ...(companionSafeguards ? { safeguards: companionSafeguards } : {}),
    }
}

/** What `provider` offers on `surface`, or null when its entry does not list that surface. */
export function providerSurface(
    capabilities: VoiceCapabilities | null | undefined,
    provider: VoiceProvider,
    surface: VoiceSurface,
): VoiceSurfaceCapabilities | null {
    const entry = capabilities?.providers.find((item) => item.provider === provider)
    return entry?.surfaces.find((item) => item.surface === surface) ?? null
}
