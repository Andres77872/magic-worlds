import { describe, expect, it } from 'vitest'
import { voiceWriteErrorKey } from './voiceWriteErrors'

const CODES = [
    ['voice_not_eligible', 'voices.picker.eligibilityError'],
    ['voice_group_locked', 'voices.errors.groupLocked'],
    ['voice_invalid', 'voices.errors.invalid'],
    ['voice_reload_required', 'voices.errors.reloadRequired'],
] as const


describe('voiceWriteErrorKey', () => {
    it.each(CODES)('maps %s to %s', (code, key) => {
        expect(voiceWriteErrorKey(code)).toBe(key)
    })

    it('returns null for unknown codes and prototype keys', () => {
        expect(voiceWriteErrorKey('voice_unavailable')).toBeNull()
        // Never emitted after the voice purge (I-68): every authenticated caller may pick a V2 voice.
        expect(voiceWriteErrorKey('voice_v2_not_allowed')).toBeNull()
        expect(voiceWriteErrorKey('')).toBeNull()
        expect(voiceWriteErrorKey('toString')).toBeNull()
        expect(voiceWriteErrorKey('__proto__')).toBeNull()
    })
})
