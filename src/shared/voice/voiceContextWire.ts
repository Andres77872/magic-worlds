/**
 * Reader of the `GET /voices/context` body. Tolerant like the catalog reader:
 * a saved voice without an id or a voice key is dropped, a part that is
 * missing or malformed reads as empty, and only a body without a `version`
 * is refused (the caller cannot revalidate it).
 */
import type { PreviewTextItem, SavedVoice, VoiceContext, VoiceContextQuery, VoicePreviewAllowance } from '@/shared/types'
import { toVoiceCapabilities } from './voiceCapabilities'
import { CATALOG_KEYS_PER_REQUEST, catalogKeyBatches, toCatalogVoice, toVoiceUsable } from './voiceCatalog'

type WireRecord = Record<string, unknown>

function record(value: unknown): WireRecord | null {
    return typeof value === 'object' && value !== null && !Array.isArray(value) ? (value as WireRecord) : null
}

function count(value: unknown): number | null {
    return typeof value === 'number' && Number.isFinite(value) && value >= 0 ? Math.floor(value) : null
}

/** Base ISO 639 code of a language tag (`es-MX` → `es`), or null when it is not one. */
function baseLanguage(value: unknown): string | null {
    const code = typeof value === 'string' ? value.trim().toLowerCase().split(/[-_]/)[0] : ''
    return /^[a-z]{2,3}$/.test(code) ? code : null
}

function savedVoice(raw: unknown): SavedVoice | null {
    const wire = record(raw)
    if (!wire || typeof wire.preset_id !== 'string' || !wire.preset_id || typeof wire.voice_key !== 'string' || !wire.voice_key) return null
    const { voice, usable: rawUsable, ...document } = wire
    const usable = toVoiceUsable(rawUsable)
    // The document is the saved-voice DTO, the shape `POST /voice-presets` answers; only the two added parts are read here.
    return { ...(document as unknown as SavedVoice), voice: toCatalogVoice(voice), ...(usable ? { usable } : {}) }
}

function previewTexts(raw: unknown): Record<string, PreviewTextItem[]> {
    const languages = record(record(raw)?.languages)
    const texts: Record<string, PreviewTextItem[]> = {}
    for (const [language, items] of Object.entries(languages ?? {})) {
        if (Array.isArray(items)) texts[language] = items as PreviewTextItem[]
    }
    return texts
}

function allowance(raw: unknown): VoicePreviewAllowance | null {
    const wire = record(raw)
    const left = count(wire?.previews_left)
    return left === null ? null : { previewsLeft: left, freePreviewsLeft: count(wire?.free_previews_left) }
}

/** The context, or null when the body is not one. */
export function toVoiceContext(raw: unknown): VoiceContext | null {
    const wire = record(raw)
    if (!wire || typeof wire.version !== 'string' || !wire.version) return null
    return {
        version: wire.version,
        capabilities: toVoiceCapabilities(wire.capabilities),
        saved: Array.isArray(wire.saved) ? wire.saved.map(savedVoice).filter((entry): entry is SavedVoice => entry !== null) : [],
        voices: Array.isArray(wire.voices) ? wire.voices.map(toCatalogVoice).filter((voice): voice is NonNullable<typeof voice> => voice !== null) : [],
        previewTexts: previewTexts(wire.preview_texts),
        allowance: allowance(wire.allowance),
        preferredLanguage: baseLanguage(wire.preferred_language),
    }
}

/** Query string for `GET /voices/context`, with a leading `?` or empty. Keys are sorted, so one set is one URL. */
export function voiceContextQueryString(query: VoiceContextQuery = {}): string {
    const search = new URLSearchParams()
    // The server reads one batch of keys here (the bound of the catalog's own lookup). A longer list is refused,
    // never cut: the voices left out would read as "not in the catalog".
    const batches = catalogKeyBatches(query.keys ?? [])
    if (batches.length > 1) throw new RangeError(`A voice context names at most ${CATALOG_KEYS_PER_REQUEST} voices.`)
    const keys = [...(batches[0] ?? [])].sort()
    if (keys.length > 0) search.set('keys', keys.join(','))
    if (typeof query.callSessionId === 'number' && Number.isInteger(query.callSessionId) && query.callSessionId > 0) {
        search.set('call_session_id', String(query.callSessionId))
    }
    const encoded = search.toString()
    return encoded ? `?${encoded}` : ''
}
