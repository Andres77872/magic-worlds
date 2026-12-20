/**
 * Test and story fixtures for the voice list and the voice picker (never
 * imported by the application): catalog voices, saved voices and the voice
 * context, each with the server's `usable` answer.
 *
 * The voices are a small harbour town's: a storyteller, a tavern regular, the
 * harbour master restricted to a group, a voice that is leaving, a lighthouse keeper
 * who narrates but does not take calls, and a Spanish-speaking ferrywoman.
 */
import type { CatalogVoice, SavedVoice, VoiceContext, VoiceUsable, VoiceUsableBySurface, VoiceUsableSurface } from '@/shared'

export const LIST_KEYS = {
    eldrin: 'vk_3f0c2a9e5b7d4c1a8e6f0b2d4a6c8e1f',
    maren: 'vk_0a1b2c3d4e5f60718293a4b5c6d7e8f9',
    tobias: 'vk_1111aaaa2222bbbb3333cccc4444dddd',
    sela: 'vk_9f8e7d6c5b4a39281706f5e4d3c2b1a0',
    orrin: 'vk_abcdefabcdefabcdefabcdefabcdef01',
    idris: 'vk_5a5a5a5a6b6b6b6b7c7c7c7c8d8d8d8d',
    wren: 'vk_7e7e7e7e8f8f8f8f9a9a9a9a0b0b0b0b',
} as const

export const sampleUrl = (key: string, language = 'en') => `/voices/catalog/${key}/preview.mp3?language=${language}`

/** Usable everywhere. */
export const USABLE: VoiceUsableBySurface = Object.freeze({ narration: { ok: true }, call: { ok: true } })

/** The server's refusal on one surface (`call` by default); the other surface is usable. */
export function refusedOn(code: string, options: { playsAs?: string; surface?: VoiceUsableSurface } = {}): VoiceUsableBySurface {
    const answer: VoiceUsable = {
        ok: false,
        code,
        ...(options.playsAs ? { plays_as: { voice_key: LIST_KEYS.maren, display_name: options.playsAs } } : {}),
    }
    return options.surface === 'narration' ? { narration: answer, call: { ok: true } } : { narration: { ok: true }, call: answer }
}

/** Refused on both surfaces (a voice that left the catalog, a group restriction). */
export function refusedEverywhere(code: string): VoiceUsableBySurface {
    return { narration: { ok: false, code }, call: { ok: false, code } }
}

export function listVoice(overrides: Partial<CatalogVoice> = {}): CatalogVoice {
    const key = overrides.voice_key ?? LIST_KEYS.eldrin
    return {
        provider: 'elevenlabs',
        voice_key: key,
        display_name: 'Eldrin',
        description: 'A warm, unhurried storyteller.',
        gender: 'male',
        age: 'middle_aged',
        accent: 'british',
        primary_language: 'en',
        languages: [
            { language: 'en', native: true, accent: 'british', accepted_models: ['standard'], sample_url: sampleUrl(key, 'en') },
            { language: 'es', native: false, accent: null, accepted_models: ['standard'], sample_url: sampleUrl(key, 'es') },
        ],
        tags: ['narration', 'calm'],
        house_voice: false,
        call_eligible: true,
        status: 'active',
        disable_at: null,
        locked: false,
        required_group: null,
        replacement: null,
        usable: USABLE,
        ...overrides,
    }
}

const english = (key: string) => [{ language: 'en', native: true, accent: null, accepted_models: ['standard' as const], sample_url: sampleUrl(key, 'en') }]

export const ELDRIN = listVoice()
export const MAREN = listVoice({
    voice_key: LIST_KEYS.maren, display_name: 'Maren', description: 'Bright and quick, a tavern regular.',
    gender: 'female', age: 'young', accent: 'american', house_voice: true, tags: ['dialogue', 'warm'], languages: english(LIST_KEYS.maren),
})
export const TOBIAS_RESTRICTED = listVoice({
    voice_key: LIST_KEYS.tobias, display_name: 'Tobias', description: 'A gravel-voiced harbour master.',
    locked: true, required_group: 'artists', tags: ['gruff'], languages: english(LIST_KEYS.tobias), usable: refusedEverywhere('voice_group_locked'),
})
export const SELA_LEAVING = listVoice({
    voice_key: LIST_KEYS.sela, display_name: 'Sela', description: 'Soft-spoken, from the northern isles.', gender: 'female',
    status: 'deprecating', disable_at: '2026-12-01T00:00:00Z', replacement: { voice_key: LIST_KEYS.maren, display_name: 'Maren' },
    languages: english(LIST_KEYS.sela),
})
export const ORRIN_NARRATION_ONLY = listVoice({
    voice_key: LIST_KEYS.orrin, display_name: 'Orrin', description: 'An old lighthouse keeper who reads by lamplight.', age: 'old',
    call_eligible: false, tags: ['narration'], languages: english(LIST_KEYS.orrin), usable: refusedOn('not_call_eligible', { playsAs: 'Maren' }),
})
export const IDRIS_SPANISH = listVoice({
    voice_key: LIST_KEYS.idris, display_name: 'Idris', description: 'A ferrywoman who sings the tide tables.', gender: 'female',
    primary_language: 'es', tags: ['dialogue'],
    languages: [{ language: 'es', native: true, accent: 'castilian', accepted_models: ['standard'], sample_url: sampleUrl(LIST_KEYS.idris, 'es') }],
})

/** A fresh pick is blocked by the account's group even though the stored voice
 * still speaks. A different language alone stays provisional for narration. */
const published = {
    provider_id: 'elevenlabs', provider_name: 'ElevenLabs', credential_mode: 'platform', payer: 'platform',
    result: 'speech', language: 'es', model_id: 'eleven_v4', offering_id: '1'.repeat(64), offering_revision: '2'.repeat(64),
} as const
export const STORED_ONLY = listVoice({ ...TOBIAS_RESTRICTED, usable: {
    narration: { ok: false, code: 'voice_group_locked', offer: { ...published, surface: 'narration',
        selectable: false, executable: true, write_allowed: false, reason: 'voice_group_locked', pending: false } },
    call: { ok: false, code: 'voice_group_locked', offer: { ...published, surface: 'call', model_id: 'eleven_v4_turbo',
        offering_id: '3'.repeat(64), selectable: false, executable: true,
        write_allowed: false, reason: 'voice_group_locked', pending: false } },
} })
export const PROVISIONAL_LANGUAGE = listVoice({ ...ELDRIN, usable: {
    narration: { ...refusedOn('language_unsupported', { surface: 'narration', playsAs: 'Maren' }).narration, offer: {
        ...published, surface: 'narration', offering_id: '4'.repeat(64), selectable: true,
        executable: false, write_allowed: true, reason: 'language_unsupported', pending: true,
    } },
    call: { ok: true, offer: { ...published, surface: 'call', model_id: 'eleven_v4_turbo', offering_id: '5'.repeat(64),
        selectable: true, executable: true, write_allowed: true, reason: null, pending: false } },
} })
export const LIST_CATALOG: CatalogVoice[] = [ELDRIN, MAREN, TOBIAS_RESTRICTED, SELA_LEAVING, ORRIN_NARRATION_ONLY, IDRIS_SPANISH]

export function savedVoice(overrides: Partial<SavedVoice> & { voice?: CatalogVoice | null } = {}): SavedVoice {
    const voice = overrides.voice === undefined ? ELDRIN : overrides.voice
    return {
        preset_id: 'saved-harbour',
        name: 'Harbour master',
        description: 'Gruff but kind.',
        voice_key: voice?.voice_key ?? LIST_KEYS.wren,
        voice_name: voice?.display_name ?? 'Wren',
        settings: { stability: 0.4, similarity_boost: 0.8, speed: 0.95 },
        emotion: 'calm',
        language_code: null,
        is_global: false,
        schema_version: 2,
        provider: 'elevenlabs',
        usable: voice?.usable ?? USABLE,
        ...overrides,
        voice,
    } as SavedVoice
}

export const SAVED_HARBOUR = savedVoice()
export const SAVED_FIRESIDE = savedVoice({
    preset_id: 'saved-fireside', name: 'Fireside narrator', description: 'The house storyteller.', voice: MAREN,
    settings: null, emotion: null, language_code: 'en', is_global: true,
})
export const SAVED_LIGHTHOUSE = savedVoice({ preset_id: 'saved-lighthouse', name: 'Lighthouse keeper', description: null, voice: ORRIN_NARRATION_ONLY })
export const SAVED_HERALD = savedVoice({ preset_id: 'saved-herald', name: 'Tidewatch herald', description: null, voice: TOBIAS_RESTRICTED })
/** A saved voice whose voice left the catalog. */
export const SAVED_FERRYMAN_GONE = savedVoice({
    preset_id: 'saved-ferryman', name: 'Old ferryman', description: null, voice: null, voice_name: 'Wren', usable: refusedEverywhere('voice_removed'),
})
/** A Fish Audio saved voice while Fish has no runtime. */
export const SAVED_STORM_FISH = savedVoice({
    preset_id: 'saved-storm', name: 'Storm-caller', description: null, voice: listVoice({ voice_key: LIST_KEYS.wren, display_name: 'Wren', provider: 'fish_audio', languages: english(LIST_KEYS.wren) }),
    provider: 'fish_audio', schema_version: 3, settings: null, usable: refusedEverywhere('provider_unavailable'),
} as Partial<SavedVoice>)

export const LIST_SAVED: SavedVoice[] = [SAVED_HARBOUR, SAVED_FIRESIDE, SAVED_LIGHTHOUSE, SAVED_HERALD, SAVED_FERRYMAN_GONE, SAVED_STORM_FISH]

export function listContext(overrides: Partial<VoiceContext> = {}): VoiceContext {
    return {
        version: 'ctx-1',
        capabilities: null,
        saved: [SAVED_HARBOUR, SAVED_FIRESIDE],
        voices: [],
        previewTexts: {},
        allowance: null,
        preferredLanguage: 'en',
        ...overrides,
    }
}
