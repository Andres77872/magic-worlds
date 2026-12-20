/**
 * `GET /voices/context`: what the voice picker and Voice Studio need, in one
 * read (the server's `routes/voices_context.py`).
 *
 * `usable` is the server's own answer to "can this voice be used here": the
 * rules the call start and the narration resolver run. The client never works
 * it out from catalog flags.
 */
import type { Offer } from './builtinSelection.types'
import type { CatalogVoice, VoiceCapabilities } from './voiceCatalog.types'
import type { PreviewTextItem, VoicePreset } from './voicePreset.types'

/** The surfaces a voice can be picked for. */
export type VoiceUsableSurface = 'narration' | 'call'

/** Published only for catalog entries and global presets. A saved voice may
 * execute through a replacement even after it stops accepting new picks. */
export interface SpeechOffer extends Offer {
    result: 'speech'
    surface: VoiceUsableSurface
    selectable: boolean
    executable: boolean
    write_allowed: boolean
    pending: boolean
    reason: string | null
    language: string | null
}

/**
 * One surface's answer. `code` is the server's reason when `ok` is false
 * (`not_call_eligible`, `voice_removed`, `voice_group_locked`, `provider_unavailable`, …);
 * `plays_as` names the voice heard in its place, where the voice is already stored.
 */
export interface VoiceUsable {
    ok: boolean
    offer?: SpeechOffer
    code?: string
    plays_as?: { voice_key: string; display_name: string }
}

export type VoiceUsableBySurface = Record<VoiceUsableSurface, VoiceUsable>

/** A saved voice with the catalog entry of its voice (null when the voice left the catalog). */
export type SavedVoice = VoicePreset & {
    voice: CatalogVoice | null
    /** Absent when the server could not judge it: the row is then offered and the server decides on use. */
    usable?: VoiceUsableBySurface
}

/** Previews left today; `freePreviewsLeft` null when the server does not say. */
export interface VoicePreviewAllowance {
    previewsLeft: number
    freePreviewsLeft: number | null
}

export interface VoiceContext {
    /** The body's digest: sent back as `If-None-Match`. */
    version: string
    /** Null when the capabilities part could not be read as one. */
    capabilities: VoiceCapabilities | null
    saved: SavedVoice[]
    /** The catalog entries asked for with `keys`. */
    voices: CatalogVoice[]
    /** The fixed preview lines, by language. */
    previewTexts: Readonly<Record<string, PreviewTextItem[]>>
    allowance: VoicePreviewAllowance | null
    /** The account's saved language (base code), or null when it saved none: what a voice list filters by at first. */
    preferredLanguage: string | null
}

/** What a `GET /voices/context` is asked for. */
export interface VoiceContextQuery {
    /** Voices to describe besides the saved ones (the voice a picker opens on, the one it plays as). */
    keys?: readonly string[]
    /** The chat a call would start in: `usable.call` then uses that chat's language. Needs the chat's workspace client. */
    callSessionId?: number | null
}
