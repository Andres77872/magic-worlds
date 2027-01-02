import { describe, expect, it } from 'vitest'
import { voiceFieldErrorKey } from './voiceFieldError'

const refusal = (status: number, code?: string, viaDetails = false) =>
    Object.assign(new Error('Refused'), viaDetails ? { status, details: { code, path: 'voice' } } : { status, code })

describe('voiceFieldErrorKey (05 §7.4)', () => {
    it('maps a 422 eligibility refusal of the picked voice to the field copy', () => {
        expect(voiceFieldErrorKey(refusal(422, 'voice_not_eligible'))).toBe('voices.picker.eligibilityError')
        expect(voiceFieldErrorKey(refusal(422, 'voice_not_eligible', true))).toBe('voices.picker.eligibilityError')
        expect(voiceFieldErrorKey(refusal(422, 'voice_group_locked'))).toBe('voices.errors.groupLocked')
    })

    it('leaves every other failure to the form error', () => {
        expect(voiceFieldErrorKey(refusal(409, 'voice_not_eligible'))).toBeNull()
        expect(voiceFieldErrorKey(refusal(409, 'voice_reload_required'))).toBeNull()
        expect(voiceFieldErrorKey(refusal(422, 'voice_invalid'))).toBeNull()
        expect(voiceFieldErrorKey(refusal(422))).toBeNull()
        expect(voiceFieldErrorKey(new Error('offline'))).toBeNull()
        expect(voiceFieldErrorKey(null)).toBeNull()
    })
})
