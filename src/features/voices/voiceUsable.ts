/**
 * What a voice row does with the server's `usable` answer: whether it can be
 * picked on a surface, and the words for why not.
 *
 * The answer is the server's (`usable` on saved voices and catalog rows, from
 * the rules the call start and the narration resolver run). Nothing here works
 * a reason out from catalog flags; it only chooses how to say the one given.
 *
 * One reason is treated differently per surface. `language_unsupported` on
 * **narration** was judged with the account's language, and narration speaks
 * in the language of each turn, which is not known when a voice is picked: the
 * row stays pickable and the language badge says what was tested. On a
 * **call** the language is the chat's, the one the call start will use, so the
 * row is disabled like any other.
 */
import { STORED_FISH_MODEL } from '@/shared/voice/speechAdapters'
import type { TFunction } from 'i18next'
import type { CatalogVoice, SavedVoice, StoredCharacterVoice, VoiceUsableBySurface, VoiceUsableSurface } from '@/shared'
import { builtinVoiceChoice, voiceEligibility } from '@/shared/ai/builtinSelection'

/** The reasons, as the row says them. Several server codes read the same to a person. */
export type VoiceRowReason = 'notForCalls' | 'noLongerAvailable' | 'needsGroup' | 'temporarilyUnavailable' | 'wrongLanguage'

const REASONS: Readonly<Record<string, VoiceRowReason>> = {
    not_call_eligible: 'notForCalls',
    voice_removed: 'noLongerAvailable',
    voice_blocked: 'noLongerAvailable',
    voice_unavailable: 'noLongerAvailable',
    voice_not_eligible: 'noLongerAvailable',
    voice_invalid: 'noLongerAvailable',
    default_voice: 'noLongerAvailable',
    voice_group_locked: 'needsGroup',
    provider_unavailable: 'temporarilyUnavailable',
    language_unsupported: 'wrongLanguage',
}

/** Codes the write path gives a new pick. A voice already stored where it is used still plays there. */
const PICK_ONLY_CODES: ReadonlySet<string> = new Set(['voice_not_eligible', 'voice_group_locked', 'voice_invalid'])

export interface VoiceRowState {
    /** The row can be picked. */
    pickable: boolean
    /** Why not; null when it can. A code this client does not know reads as "temporarily unavailable". */
    reason: VoiceRowReason | null
    /** The voice heard in its place where it is already stored, when the server names one. */
    playsAs: string | null
    notice?: 'checkOnUse' | 'checkLanguage' | 'stillPlays'
}

const PICKABLE: VoiceRowState = Object.freeze({ pickable: true, reason: null, playsAs: null })

/**
 * The row's state on `surface`. Without an answer (the server could not judge the voice) the row is offered: the
 * server decides when the voice is used.
 */
export function voiceRowState(usable: VoiceUsableBySurface | null | undefined, surface: VoiceUsableSurface,
                              choice = voiceEligibility(usable, surface)): VoiceRowState {
    if (choice.selectable) return PICKABLE
    return {
        pickable: false,
        reason: REASONS[choice.problem ?? ''] ?? 'temporarilyUnavailable',
        playsAs: usable?.[surface]?.plays_as?.display_name?.trim() || null,
    }
}

export function resourceVoiceState(voice: CatalogVoice | SavedVoice, surface: VoiceUsableSurface): VoiceRowState {
    const choice = builtinVoiceChoice(voice, surface)
    const state = voiceRowState(voice.usable, surface, choice ?? undefined)
    if (!choice) return state
    const answer = voice.usable?.[surface]
    if (choice.pending) return {
        ...state, notice: answer ? 'checkLanguage' : 'checkOnUse',
        playsAs: answer?.plays_as?.display_name?.trim() || null,
    }
    return !choice.selectable && choice.executable && !state.playsAs ? { ...state, notice: 'stillPlays' } : state
}

export function voiceReasonText(state: VoiceRowState, t: TFunction, requiredGroup?: string | null): string | null {
    if (!state.reason) return null
    if (state.reason === 'needsGroup') {
        const group = requiredGroup?.trim()
        return group ? t('voices.picker.reason.needsGroup', { group }) : t('voices.picker.reason.restricted')
    }
    return t(`voices.picker.reason.${state.reason}`)
}

/** A stored recipe is a snapshot. A newer catalog default or edited
 * global preset must not lend its permission or refusal to another model. */
export function callVoiceVerdict(voice: StoredCharacterVoice | null, saved: readonly SavedVoice[], base: CatalogVoice | null) {
    if (!voice) return undefined
    const preset = voice.preset_id ? saved.find(row =>
        row.is_global === true && row.preset_id === voice.preset_id && row.voice_key === voice.voice_key
        && row.provider === voice.provider && (row.provider !== 'fish_audio'
            || (voice.provider === 'fish_audio' && (row.model_id ?? STORED_FISH_MODEL) === (voice.model_id ?? STORED_FISH_MODEL)))) : null
    const answer = preset ? preset.usable : base?.usable
    const offer = answer?.call.offer
    if (offer && (offer.provider_id !== voice.provider
        || (voice.provider === 'fish_audio' && offer.model_id !== (voice.model_id ?? STORED_FISH_MODEL)))) return undefined
    return answer
}

/** Reasons that replace a voice on one surface while the voice itself is still a valid choice. */
const SURFACE_ONLY_CODES: ReadonlySet<string> = new Set(['not_call_eligible', 'language_unsupported'])

/**
 * Whether a call cannot start on this voice, from its `usable.call`. The two cases are the two the call start has
 * (`tests/voice/test_voice_usability.py` in the API holds the server side of both):
 *
 * - The chat's own voice (`picked` false) is already stored: the call starts on it or on the voice that replaces
 *   it, and is refused only when the server has no voice at all for it.
 * - A voice picked for calls is sent with the call as a new pick, so the write rules judge it first: it starts
 *   (as itself or as its replacement) only when the voice is still a valid choice.
 *
 * Null when the server gave no answer; the caller then keeps what it knew.
 */
export function callStartBlocked(usable: VoiceUsableBySurface | null | undefined, picked: boolean): boolean | null {
    const answer = usable?.call
    if (!answer) return null
    if (answer.offer) return !answer.offer.executable || (picked && !answer.offer.write_allowed)
    if (answer.ok) return false
    const code = answer.code ?? ''
    if (picked) return !(answer.plays_as && SURFACE_ONLY_CODES.has(code))
    return !answer.plays_as && !PICK_ONLY_CODES.has(code)
}
