import { describe, expect, it } from 'vitest'
import {
    FAIL_OPEN_VOICE_STATUS,
    SAFEGUARDS_OFF,
    providerSurface,
    readSafeguards,
    toVoiceCapabilities,
} from './voiceCapabilities'
import { BFF_R0_BODY } from './voiceCapabilities.fixtures'

function surface(overrides: Record<string, unknown> = {}) {
    return {
        controls: ['stability', 'similarity_boost', 'speed', 'emotion'],
        ranges: { stability: [0, 1], similarity_boost: [0, 1], speed: [0.7, 1.2] },
        defaults: { stability: 0.5, similarity_boost: 0.75, speed: 1 },
        steps: {},
        user_editable: {},
        supports_emotion: true,
        supports_speed: true,
        max_chars: 1200,
        max_turn_chars: 2500,
        healthy: true,
        unavailable_reason: null,
        ...overrides,
    }
}

function elevenlabs(surfaces: Record<string, unknown>, overrides: Record<string, unknown> = {}) {
    return {
        provider: 'elevenlabs', profile_id: 'elevenlabs', label: 'ElevenLabs', surfaces,
        languages: [], output_format: 'mp3_44100_128', operations: ['preview', 'narration', 'call'], models: [],
        ...overrides,
    }
}

describe('toVoiceCapabilities', () => {
    it('parses the exact BFF document: one entry per provider, switches and safeguards', () => {
        const capabilities = toVoiceCapabilities(BFF_R0_BODY)!
        expect(capabilities.consent_version_required).toBe('voice-v2')
        expect(capabilities.status).toEqual({ narration_available: true, calls_available: true, auto_narration_paused: false })
        expect(capabilities.safeguards).toEqual(SAFEGUARDS_OFF)
        expect(capabilities.providers.map((entry) => [entry.provider, entry.surfaces.map((item) => item.surface)])).toEqual([
            ['elevenlabs', ['narration', 'call', 'preview']],
            ['fish_audio', ['narration', 'preview']],
        ])

        const narration = providerSurface(capabilities, 'elevenlabs', 'narration')!
        // The emotion key is not a control: `supports_emotion` says it applies.
        expect(narration.controls).toEqual([
            { key: 'stability', min: 0, max: 1, step: 0.05, default: 0.5, user_editable: true },
            { key: 'similarity_boost', min: 0, max: 1, step: 0.05, default: 0.75, user_editable: true },
        ])
        expect(narration).toMatchObject({ supports_emotion: true, supports_speed: false, max_chars: 1200, max_turn_chars: 2500, healthy: true })
        expect(providerSurface(capabilities, 'elevenlabs', 'call')).toMatchObject({ max_chars: 1200, max_turn_chars: null, healthy: true })
        // No entry lists an `admin_lab` surface: the synth lab reads the narration limit.
        expect(providerSurface(capabilities, 'elevenlabs', 'admin_lab')).toBeNull()
        // Fish is listed but not configured: its surfaces are unhealthy and it offers no calls.
        expect(providerSurface(capabilities, 'fish_audio', 'preview')).toMatchObject({ controls: [], healthy: false })
        expect(providerSurface(capabilities, 'fish_audio', 'call')).toBeNull()
        expect(capabilities.providers[0].models.map((model) => [model.model_id, model.surfaces])).toEqual([
            ['eleven_v4', ['preview', 'narration', 'admin_lab']],
            ['eleven_v4_turbo', ['call']],
        ])
    })

    it('reads a switched-off status and never lets user_editable re-open style or speaker boost', () => {
        const capabilities = toVoiceCapabilities({
            ...BFF_R0_BODY,
            status: { narration_available: false, calls_available: false, auto_narration_paused: true },
            providers: [elevenlabs({
                narration: surface({
                    controls: ['stability', 'style', 'use_speaker_boost'],
                    defaults: { stability: 0.5, style: 0, use_speaker_boost: true },
                    user_editable: { stability: false, style: true, use_speaker_boost: true },
                }),
            })],
        })!
        expect(capabilities.status).toEqual({ narration_available: false, calls_available: false, auto_narration_paused: true })
        expect(providerSurface(capabilities, 'elevenlabs', 'narration')!.controls.map((control) => [control.key, control.user_editable])).toEqual([
            ['stability', false],
            ['style', false],
            ['use_speaker_boost', false],
        ])
    })

    it('reads the client switches field by field, dropping unknown values', () => {
        const capabilities = toVoiceCapabilities({
            ...BFF_R0_BODY,
            consent_version_required: 'voice-v9',
            status: { narration_available: false, auto_narration_paused: true, calls_available: 'no' },
        })!
        expect(capabilities.consent_version_required).toBe('voice-v2')
        expect(capabilities.status).toEqual({ narration_available: false, calls_available: true, auto_narration_paused: true })
        expect(toVoiceCapabilities({ ...BFF_R0_BODY, consent_version_required: 'voice-v3' })!.consent_version_required).toBe('voice-v3')
        expect(toVoiceCapabilities({ providers: [] })!.status).toEqual(FAIL_OPEN_VOICE_STATUS)
    })

    it('ignores unknown control keys, controls without a default, unknown surfaces, providers and models', () => {
        const capabilities = toVoiceCapabilities({
            providers: [
                elevenlabs({
                    narration: surface({
                        controls: ['stability', 'pitch', 'style', 'use_speaker_boost', 'speed'],
                        defaults: { stability: 0.4, style: 0, use_speaker_boost: true },
                        ranges: { stability: { min: 0.1, max: 0.9 } },
                    }),
                    karaoke: surface(),
                }, { models: [{ model_id: 'eleven_v4', label: 'v4' }, { model_id: 'drama-3', label: 'Drama 3' }] }),
                { provider: 'future', profile_id: 'future', surfaces: { narration: surface() } },
                { provider: 'fish_audio', profile_id: 'fish_s9', surfaces: { narration: surface() } },
            ],
        })!
        // `pitch` is unknown; `speed` has no default, so it cannot be rendered without a hard-coded fallback.
        expect(providerSurface(capabilities, 'elevenlabs', 'narration')!.controls).toEqual([
            { key: 'stability', min: 0.1, max: 0.9, default: 0.4, user_editable: true },
            { key: 'style', default: 0, user_editable: false },
            { key: 'use_speaker_boost', default: true, user_editable: false },
        ])
        expect(capabilities.providers.map((entry) => [entry.provider, entry.surfaces.map((item) => item.surface)])).toEqual([
            ['elevenlabs', ['narration']],
        ])
        // A provider names only its own playback models.
        expect(capabilities.providers[0].models.map((model) => model.model_id)).toEqual(['eleven_v4'])
        expect(providerSurface(capabilities, 'fish_audio', 'narration')).toBeNull()
    })

    it('reads a surface as healthy only when the server says so', () => {
        const capabilities = toVoiceCapabilities({
            providers: [elevenlabs({ narration: surface({ healthy: undefined }), call: surface({ healthy: 'yes' }), preview: surface() })],
        })!
        expect(providerSurface(capabilities, 'elevenlabs', 'narration')!.healthy).toBe(false)
        expect(providerSurface(capabilities, 'elevenlabs', 'call')!.healthy).toBe(false)
        expect(providerSurface(capabilities, 'elevenlabs', 'preview')!.healthy).toBe(true)
    })

    it('rejects a value that is not an object and lists no provider for a body without entries', () => {
        expect(toVoiceCapabilities(null)).toBeNull()
        expect(toVoiceCapabilities('<html>')).toBeNull()
        expect(toVoiceCapabilities(['providers'])).toBeNull()
        expect(toVoiceCapabilities({ detail: 'Not Found' })?.providers).toEqual([])
        expect(providerSurface(null, 'elevenlabs', 'narration')).toBeNull()
    })
})

describe('readSafeguards (EP-11)', () => {
    it('reads all-off when there is no read or no safeguards block', () => {
        const withoutSafeguards: Record<string, unknown> = { ...BFF_R0_BODY }
        delete withoutSafeguards.safeguards
        const capabilities = toVoiceCapabilities(withoutSafeguards)!
        expect(capabilities).not.toHaveProperty('safeguards')
        expect(readSafeguards(capabilities)).toEqual(SAFEGUARDS_OFF)
        expect(readSafeguards(null)).toEqual({ retention_guard: false, self_harm_pause: false, break_nudge_minutes: null, paused_until: null })
        expect(readSafeguards(undefined)).toEqual(SAFEGUARDS_OFF)
    })

    it('passes the companion block through, normalised', () => {
        const capabilities = toVoiceCapabilities({
            ...BFF_R0_BODY,
            safeguards: { retention_guard: true, self_harm_pause: true, break_nudge_minutes: 45, paused_until: '2026-10-13T12:30:00Z', extra: 'x' },
        })!
        expect(capabilities.safeguards).toEqual({ retention_guard: true, self_harm_pause: true, break_nudge_minutes: 45, paused_until: '2026-10-13T12:30:00Z' })
        expect(readSafeguards(capabilities)).toEqual(capabilities.safeguards)
    })

    it('reads a malformed block as off, field by field', () => {
        const capabilities = toVoiceCapabilities({
            ...BFF_R0_BODY,
            safeguards: { retention_guard: 'yes', self_harm_pause: 1, break_nudge_minutes: -5, paused_until: 42 },
        })!
        expect(readSafeguards(capabilities)).toEqual(SAFEGUARDS_OFF)
        expect(readSafeguards(toVoiceCapabilities({ ...BFF_R0_BODY, safeguards: { break_nudge_minutes: Number.POSITIVE_INFINITY } }))).toEqual(SAFEGUARDS_OFF)
        // Not an object: no key in the view model at all.
        expect(toVoiceCapabilities({ ...BFF_R0_BODY, safeguards: ['on'] })).not.toHaveProperty('safeguards')
        expect(toVoiceCapabilities({ ...BFF_R0_BODY, safeguards: null })).not.toHaveProperty('safeguards')
    })
})
