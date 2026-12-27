/** Validate an entire selection before it enters a shared store. Legacy documents
 * have neither the selection discriminator nor any of the new offer fields. */
import { STORED_FISH_MODEL, isSpeechModel, isSpeechProvider, speechAdapters } from '@/shared/voice/speechAdapters'
import { acceptsPersonalImageKey } from '@/shared/ai/mediaOffers'
import type { PlatformConnections } from '@/shared/types/builtinSelection.types'
import type { ImageCatalog, ImageProfile, ImageProfileList } from '@/shared/types/imageProfile.types'
import type { ThemeSongModelList } from '@/shared/types/media.types'

type Row = Record<string, unknown>
export const record = (v: unknown): v is Row => !!v && typeof v === 'object' && !Array.isArray(v)
export const fields = (value: Row, required: string[], optional: string[] = []): boolean =>
    required.every(key => Object.prototype.hasOwnProperty.call(value, key)) && Object.keys(value).every(key => required.includes(key) || optional.includes(key))
export const prose = (v: unknown): v is string => typeof v === 'string' && v.length > 0 && v.trim() === v
const positive = (v: unknown) => typeof v === 'number' && Number.isSafeInteger(v) && v > 0
export const digest = (v: unknown): v is string => typeof v === 'string' && /^[0-9a-f]{64}$/.test(v)
// Published provider keys and public aliases use the same varchar(32) contract.
export const identity = (v: unknown): v is string => typeof v === 'string' && /^[a-z][a-z0-9_]{0,31}$/.test(v)
    && v !== 'constructor' && v !== 'prototype'
const id = (v: unknown): v is string => typeof v === 'string' && /^[a-f0-9]{8}(?:-[a-f0-9]{4}){3}-[a-f0-9]{12}$/i.test(v)
const optionalId = (v: unknown) => v === null || id(v)
const reasons = ['provider_unavailable', 'model_unavailable', 'model_retired', 'duration_unsupported', 'unsupported_use', 'tariff_unavailable']

function eligibility(value: unknown) {
    return record(value) && fields(value, ['selectable', 'executable'], ['reason'])
        && typeof value.selectable === 'boolean' && typeof value.executable === 'boolean'
        && value.selectable === value.executable
        && (value.executable ? value.reason == null : typeof value.reason === 'string' && reasons.includes(value.reason))
}

const common = ['provider_id', 'provider_name', 'model_id', 'offering_id', 'offering_revision',
    'credential_mode', 'payer', 'result']

function platformOffer(v: unknown): v is Row {
    return record(v) && v.credential_mode === 'platform' && v.payer === 'platform' && identity(v.provider_id)
        && prose(v.provider_name) && prose(v.model_id) && digest(v.offering_id) && digest(v.offering_revision)
}

function speechVerdict(raw: unknown, provider: unknown, surface: 'narration' | 'call') {
    if (!record(raw)) return false
    const v = raw.offer
    if (typeof raw.ok !== 'boolean' || !platformOffer(v) || v.provider_id !== provider || v.result !== 'speech'
        || v.surface !== surface || !fields(v, [...common, 'surface', 'selectable', 'executable', 'write_allowed',
            'pending', 'reason', 'language'])
        || typeof v.selectable !== 'boolean' || typeof v.executable !== 'boolean'
        || typeof v.write_allowed !== 'boolean' || typeof v.pending !== 'boolean'
        || (v.language !== null && !prose(v.language)) || (v.reason !== null && !prose(v.reason))) return false
    if (!isSpeechProvider(provider) || !isSpeechModel(provider, v.model_id)) return false
    if (raw.plays_as != null && (!record(raw.plays_as) || !prose(raw.plays_as.voice_key)
        || !prose(raw.plays_as.display_name) || raw.ok)) return false
    if (v.pending) return surface === 'narration' && v.reason === 'language_unsupported'
        && !raw.ok && v.selectable && v.write_allowed && !v.executable
    return v.selectable ? raw.ok && v.write_allowed && v.executable && v.reason === null : v.reason !== null
}

/** Missing answers are allowed when the resolver is down. Never silently
 * downgrade a malformed offer, or treat a private recipe as a public one. */
export function verifyVoiceSelections(value: unknown, kind: 'catalog' | 'context'): boolean {
    if (!record(value)) return false
    const v2 = value.selection_version === 2
    if (!v2 && 'selection_version' in value) return false
    const valid = (row: unknown, saved: boolean, included = true): boolean => {
        if (!record(row)) return !v2
        const published = v2 && included && (!saved || row.is_global === true)
        const provider = row.provider ?? 'elevenlabs'
        if (published && (!prose(row.voice_key) || !isSpeechProvider(provider))) return false
        if (saved && v2 && typeof row.is_global !== 'boolean') return false
        if (saved && published && (!prose(row.preset_id) || !isSpeechProvider(provider) || row.schema_version !== speechAdapters[provider].identity.schema_version
            || (row.voice != null && (!record(row.voice) || row.voice.voice_key !== row.voice_key
                || (row.voice.provider ?? 'elevenlabs') !== provider)))) return false
        if (saved && row.voice != null && !valid(row.voice, false, published)) return false
        if (row.usable == null) return true
        const usable = row.usable
        if (!record(usable)) return !published
        if (!published) return [usable.narration, usable.call].every(item => !record(item) || !('offer' in item))
        if (!speechVerdict(usable.narration, provider, 'narration') || !speechVerdict(usable.call, provider, 'call')) return false
        if (provider !== 'fish_audio') return true
        const narration = (usable.narration as { offer: Row }).offer
        const call = (usable.call as { offer: Row }).offer
        return narration.model_id === call.model_id && (!saved || narration.model_id === (row.model_id ?? STORED_FISH_MODEL))
    }
    const rows = kind === 'context' ? value.voices : value.items
    if (Array.isArray(rows) ? !rows.every(row => valid(row, false)) : v2) return false
    if (kind === 'catalog') return true
    return Array.isArray(value.saved) ? value.saved.every(row => valid(row, true)) : !v2
}

export function validTextOffer(v: unknown, model: string | null): v is import('@/shared/types/builtinSelection.types').TextOffer {
    return platformOffer(v) && v.result === 'text' && fields(v, common) && v.model_id === model
}

function offer(v: unknown, result: 'theme_song' | 'image'): v is Row {
    if (!platformOffer(v) || v.result !== result || !record(v.uses)) return false
    const required = [...common, 'uses']
    if (result === 'image') {
        const inputs = v.inputs
        if (inputs != null && (!record(inputs)
            || !fields(inputs, ['model_id', 'price_key', 'max_inputs', 'scene_reference', 'card_reference', 'image_edit', 'markup'])
            || !prose(inputs.model_id) || !prose(inputs.price_key) || !positive(inputs.max_inputs)
            || !eligibility(inputs.scene_reference) || !eligibility(inputs.card_reference)
            || !eligibility(inputs.image_edit) || !eligibility(inputs.markup))) return false
        return fields(v, [...required, 'price_key'], ['inputs']) && prose(v.price_key)
            && fields(v.uses, ['card_image_generation', 'image_generation'])
            && eligibility(v.uses.card_image_generation) && eligibility(v.uses.image_generation)
    }
    return fields(v, [...required, 'duration_seconds'], ['max_lyrics_chars', 'duration_mode'])
        && (v.duration_mode === undefined || v.duration_mode === 'target' || v.duration_mode === 'maximum')
        && positive(v.duration_seconds) && (v.max_lyrics_chars == null || positive(v.max_lyrics_chars))
        && fields(v.uses, ['theme_song_generation']) && eligibility(v.uses.theme_song_generation)
}

export function validMusicOffer(value: unknown, reason: unknown): boolean {
    if (!offer(value, 'theme_song') || !record(value.uses) || !record(value.uses.theme_song_generation)) return false
    const problem = value.uses.theme_song_generation.reason
    return reason === undefined ? problem == null || problem === 'tariff_unavailable' : reason === problem
}

function preference(value: unknown): value is Row & { pick: Row } {
    return record(value) && fields(value, ['preference_version', 'pick', 'origin'], ['problem'])
        && digest(value.preference_version) && record(value.pick)
}

export function validMusicSelection(value: Row, aliases: string[]): value is Row & ThemeSongModelList {
    const p = value.selection
    if (!preference(p)) return false
    const pick = p.pick
    if (pick.kind === 'inherit') return fields(pick, ['kind']) && p.origin === 'system_default'
        && p.problem === undefined && value.selected_alias === value.default_alias
    if (pick.kind !== 'model' || !fields(pick, ['kind', 'alias']) || !identity(pick.alias)) return false
    return aliases.includes(pick.alias)
        ? p.origin === 'user_default' && p.problem === undefined && pick.alias === value.selected_alias
        : p.origin === 'system_default' && p.problem === 'model_retired' && value.selected_alias === value.default_alias
}

function imageOption(v: unknown, v2: boolean): v is ImageProfile {
    if (!record(v) || !id(v.profile_id) || !identity(v.provider) || !prose(v.model_id)
        || !prose(v.name) || typeof v.description !== 'string' || !positive(v.row_version)
        || typeof v.available !== 'boolean' || v.status !== 'active' || !record(v.settings) || !record(v.provider_options)
        || (v.model_display_name !== null && !prose(v.model_display_name))
        || ['moderation_enabled', 'supports_character_reference', 'supports_image_edit', 'supports_markup']
            .some(key => v[key] !== undefined && typeof v[key] !== 'boolean')) return false
    if (v.scope === 'user') {
        const endpoint = v.key_endpoint
        return v.credential_mode === 'user_byok' && v.offer === undefined && acceptsPersonalImageKey(v.provider)
            && record(endpoint) && endpoint.custom === false && endpoint.routing === 'image'
            && endpoint.provider_target_key === v.provider && prose(endpoint.label)
    }
    if (v.scope !== 'system' || v.credential_mode !== 'platform' || v.key_endpoint !== null) return false
    if (!v2) return v.offer === undefined && acceptsPersonalImageKey(v.provider)
    return offer(v.offer, 'image') && v.offer.provider_id === v.provider && v.offer.model_id === v.model_id
}

export function verifyImageProfileList(value: unknown): value is ImageProfileList {
    if (!record(value)) return false
    const v2 = value.selection_version === 2
    if (!fields(value, ['items', 'version', 'system_default_profile_id', 'user_default_profile_id',
        'effective_default_profile_id', 'default_problem', ...(v2 ? ['selection_version', 'selection'] : [])],
        v2 ? ['scene_default'] : [])
        || !prose(value.version) || !optionalId(value.user_default_profile_id)
        || !optionalId(value.system_default_profile_id) || !optionalId(value.effective_default_profile_id)
        || !Array.isArray(value.items) || !value.items.every(row => imageOption(row, v2))) return false
    const rows = new Map(value.items.map(row => [row.profile_id, row]))
    if (rows.size !== value.items.length) return false
    const { default_problem: problem, user_default_profile_id: chosen, effective_default_profile_id: active,
        system_default_profile_id: system } = value
    if (problem !== null && (!record(problem) || !optionalId(problem.profile_id) || !prose(problem.code)
        || !['system_default', 'user_default'].includes(String(problem.source)))) return false
    if (system && rows.has(system) && rows.get(system)?.scope !== 'system') return false
    if (active && (!rows.get(active)?.available || (active !== chosen && active !== system))) return false
    if (!v2) return true
    // Earlier v2 catalogs only have the card default. When the API also
    // supplies a scene choice, validate that projection independently.
    const retired = !!chosen && rows.get(chosen)?.offer?.uses.image_generation.reason === 'model_retired'
    if (retired && active) return false
    if (value.scene_default !== undefined) {
        const scene = value.scene_default
        if (!record(scene) || !fields(scene, ['effective_profile_id', 'origin', 'skipped_profile_id'])
            || !optionalId(scene.effective_profile_id) || !optionalId(scene.skipped_profile_id)) return false
        const expected = retired ? null : [chosen, system].find(id => id && rows.get(id)?.available
            && rows.get(id)?.offer?.uses.image_generation.executable) ?? null
        if (scene.effective_profile_id !== expected
            || scene.skipped_profile_id !== (chosen && chosen !== expected ? chosen : null)
            || scene.origin !== (!expected ? 'unavailable' : expected === chosen ? 'user_default' : 'system_default')) return false
    }
    const p = value.selection
    if (!preference(p) || p.problem !== undefined || p.origin !== (!active ? 'unavailable'
        : active === chosen ? 'user_default' : 'system_default')) return false
    return chosen === null
        ? p.pick.kind === 'inherit' && fields(p.pick, ['kind'])
        : p.pick.kind === 'profile' && fields(p.pick, ['kind', 'profile_id']) && p.pick.profile_id === chosen
}


const controlKey = (value: unknown) => typeof value === 'string' && /^[a-z][a-z0-9_]*$/.test(value)
    && value !== 'constructor' && value !== 'prototype'

function controls(settings: Row) {
    const destinations = new Set<string>()
    return Object.entries(settings).every(([key, item]) => {
        if (!controlKey(key) || !record(item) || !fields(item, ['kind', 'choices', 'default', 'minimum', 'maximum', 'field'])) return false
        const { kind, choices, default: initial, minimum, maximum } = item
        const dest = item.field === null ? key : item.field
        if (typeof dest !== 'string' || !controlKey(dest) || destinations.has(dest) || key !== dest && dest in settings) return false
        destinations.add(dest)
        if (!Array.isArray(choices) || (kind !== 'enum' && choices.length)) return false
        if (kind === 'bool' || kind === 'enum') {
            if (minimum !== null || maximum !== null) return false
            if (kind === 'bool') return initial === null || typeof initial === 'boolean'
            return choices.length > 0 && choices.length === new Set(choices).size
                && choices.every(v => prose(v) || Number.isSafeInteger(v)) && (initial === null || choices.includes(initial))
        }
        if (kind !== 'float' && kind !== 'int') return false
        if (minimum !== null && (typeof minimum !== 'number' || !Number.isFinite(minimum))) return false
        if (maximum !== null && (typeof maximum !== 'number' || !Number.isFinite(maximum))) return false
        if (minimum !== null && maximum !== null && minimum > maximum) return false
        return initial === null || (typeof initial === 'number' && (kind === 'int' ? Number.isSafeInteger(initial) : Number.isFinite(initial))
            && (minimum === null || initial >= minimum) && (maximum === null || initial <= maximum))
    })
}

/** Trusted system editors can only select a provider/model pair in the returned catalog. */
export function verifyImageCatalog(value: unknown): value is ImageCatalog {
    if (!record(value) || !Array.isArray(value.providers) || !Array.isArray(value.models)) return false
    const v2 = value.selection_version === 2
    if (!fields(value, ['providers', 'models', ...(v2 ? ['selection_version'] : [])])) return false
    const providers = new Set<string>()
    for (const item of value.providers) {
        if (!record(item) || !identity(item.provider) || providers.has(item.provider)
            || typeof item.platform_available !== 'boolean') return false
        if (v2 ? !prose(item.provider_name) || typeof item.personal_allowed !== 'boolean'
            : !acceptsPersonalImageKey(item.provider)) return false
        providers.add(item.provider)
    }
    const seen = new Set<string>()
    return value.models.every(model => {
        if (!record(model) || !identity(model.provider) || !providers.has(model.provider) || !prose(model.model_id)
            || !prose(model.display_name) || !prose(model.family) || !prose(model.vendor) || typeof model.summary !== 'string'
            || typeof model.supports_negative_prompt !== 'boolean' || !record(model.settings)) return false
        const key = model.provider + ':' + model.model_id
        if (seen.has(key)) return false
        seen.add(key)
        return controls(model.settings)
    })
}

export function verifyPlatformConnections(value: unknown): value is PlatformConnections {
    if (!record(value) || !fields(value, ['revision', 'providers']) || !digest(value.revision)
        || !Array.isArray(value.providers)) return false
    const providers = new Set<string>()
    return value.providers.every(row => {
        if (!record(row) || !fields(row, ['provider_id', 'provider_name', 'operations'])
            || !identity(row.provider_id) || providers.has(row.provider_id) || !prose(row.provider_name)
            || !Array.isArray(row.operations) || !row.operations.length) return false
        providers.add(row.provider_id)
        const seen = new Set<string>()
        return row.operations.every((op: unknown) => {
            if (!record(op) || !fields(op, ['operation', 'executor', 'status'])
                || typeof op.operation !== 'string' || seen.has(op.operation) || typeof op.status !== 'string') return false
            seen.add(op.operation)
            return op.operation === 'text'
                ? op.executor === 'api.magic_llm' && ['delegated', 'disabled'].includes(op.status)
                : op.executor === 'magic-worlds-api'
                    && ['card_image_generation', 'image_generation', 'theme_song_generation'].includes(op.operation)
                    && ['configured', 'unsupported_use', 'disabled', 'missing_credential', 'adapter_unavailable', 'engine_disabled'].includes(op.status)
        })
    })
}
