/**
 * Copy keys for the voice write refusals (I-36): the 422/409 `detail.code`
 * a voice write (card, draft, template, preset, refresh) can answer.
 * Picker, Studio and refresh UIs share this one map, so
 * a code never reads as a generic failure in one place and specific in
 * another. Unknown codes return null and the caller keeps its own fallback.
 */
const VOICE_WRITE_ERROR_KEYS: Readonly<Record<string, string>> = Object.freeze({
    voice_not_eligible: 'voices.picker.eligibilityError',
    voice_group_locked: 'voices.errors.groupLocked',
    voice_invalid: 'voices.errors.invalid',
    voice_reload_required: 'voices.errors.reloadRequired',
})

/** The i18n key for a voice write refusal code, or null when the code is not one. */
export function voiceWriteErrorKey(code: string): string | null {
    return Object.prototype.hasOwnProperty.call(VOICE_WRITE_ERROR_KEYS, code) ? VOICE_WRITE_ERROR_KEYS[code] : null
}
