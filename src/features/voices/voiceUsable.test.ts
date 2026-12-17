import { describe, expect, it } from 'vitest'
import { i18n } from '@/app/i18n'
import type { VoiceUsable, VoiceUsableBySurface } from '@/shared'
import { callStartBlocked, voiceReasonText, voiceRowState, type VoiceRowReason } from './voiceUsable'

const t = i18n.getFixedT('en')
const tEs = i18n.getFixedT('es')

const on = (call: VoiceUsable, narration: VoiceUsable = { ok: true }): VoiceUsableBySurface => ({ narration, call })
const refused = (code: string, playsAs?: string): VoiceUsable => ({
    ok: false, code, ...(playsAs ? { plays_as: { voice_key: 'vk_default', display_name: playsAs } } : {}),
})

describe('voiceRowState', () => {
    it('offers a voice the server could not judge, or judged usable', () => {
        for (const usable of [undefined, null, on({ ok: true })]) {
            expect(voiceRowState(usable, 'call')).toEqual({ pickable: true, reason: null, playsAs: null })
            expect(voiceRowState(usable, 'narration')).toEqual({ pickable: true, reason: null, playsAs: null })
        }
    })

    it.each<[string, VoiceRowReason]>([
        ['not_call_eligible', 'notForCalls'],
        ['voice_removed', 'noLongerAvailable'],
        ['voice_blocked', 'noLongerAvailable'],
        ['voice_unavailable', 'noLongerAvailable'],
        ['voice_not_eligible', 'noLongerAvailable'],
        ['voice_invalid', 'noLongerAvailable'],
        ['default_voice', 'noLongerAvailable'],
        ['voice_group_locked', 'needsGroup'],
        ['provider_unavailable', 'temporarilyUnavailable'],
        ['language_unsupported', 'wrongLanguage'],
        // A code this client does not know yet.
        ['voice_quarantined', 'temporarilyUnavailable'],
    ])('reads %s on a call as %s, and disables the row', (code, reason) => {
        expect(voiceRowState(on(refused(code)), 'call')).toEqual({ pickable: false, reason, playsAs: null })
    })

    it('judges each surface by its own answer', () => {
        const usable = on(refused('not_call_eligible'), { ok: true })
        expect(voiceRowState(usable, 'narration').pickable).toBe(true)
        expect(voiceRowState(usable, 'call').pickable).toBe(false)
        expect(voiceRowState(on({ ok: true }, refused('voice_removed')), 'narration').reason).toBe('noLongerAvailable')
    })

    it('keeps a voice pickable for narration when only the account language failed; a call disables it', () => {
        const usable = on(refused('language_unsupported', 'Maren'), refused('language_unsupported', 'Maren'))
        expect(voiceRowState(usable, 'narration')).toEqual({ pickable: true, reason: null, playsAs: null })
        expect(voiceRowState(usable, 'call')).toEqual({ pickable: false, reason: 'wrongLanguage', playsAs: 'Maren' })
    })

    it('names the voice heard in its place, when the server names one', () => {
        expect(voiceRowState(on(refused('not_call_eligible', ' Maren ')), 'call').playsAs).toBe('Maren')
        expect(voiceRowState(on({ ok: false, code: 'voice_removed', plays_as: { voice_key: 'vk', display_name: '  ' } }), 'call').playsAs).toBeNull()
        // A refusal without a code still disables the row.
        expect(voiceRowState(on({ ok: false }), 'call')).toEqual({ pickable: false, reason: 'temporarilyUnavailable', playsAs: null })
    })
})

describe('voiceReasonText', () => {
    const say = (code: string, requiredGroup?: string | null, translate = t) => voiceReasonText(voiceRowState(on(refused(code)), 'call'), translate, requiredGroup)

    it('says nothing for a usable row', () => {
        expect(voiceReasonText(voiceRowState(on({ ok: true }), 'call'), t)).toBeNull()
    })

    it('says every reason in the server’s own terms', () => {
        expect(say('not_call_eligible')).toBe('Not for calls')
        expect(say('voice_removed')).toBe('No longer available')
        expect(say('voice_not_eligible')).toBe('No longer available')
        expect(say('voice_group_locked', 'artists')).toBe('Only for group artists')
        expect(say('voice_group_locked', 'Editors')).toBe('Only for group Editors')
        expect(say('provider_unavailable')).toBe('Temporarily unavailable')
        expect(say('language_unsupported')).toBe('Does not speak this chat’s language')
    })

    it('supports custom groups and a missing group', () => {
        expect(say('voice_group_locked')).toBe('Restricted access')
        expect(say('voice_group_locked', 'guild')).toBe('Only for group guild')
    })

    it('says them in Spanish too', () => {
        expect(say('not_call_eligible', null, tEs)).toBe('No sirve para llamadas')
        expect(say('voice_group_locked', 'artists', tEs)).toBe('Solo para el grupo artists')
        expect(say('provider_unavailable', null, tEs)).toBe('No disponible por ahora')
    })
})

/**
 * The server's truth table for a call start, `CASES` in the API's
 * `tests/voice/test_voice_usability.py`: `usable.call` for each case, whether the call start refuses it as a pick
 * (`refused`), and what happens when the same voice is the chat's own stored voice (it plays as itself or as the
 * voice the resolver puts in its place; only a voice the resolver has nothing for is refused).
 */
const SERVER_CASES: ReadonlyArray<{ name: string; call: VoiceUsable; refusedAsPick: boolean; refusedAsStored: boolean }> = [
    { name: 'a voice that takes calls', call: { ok: true }, refusedAsPick: false, refusedAsStored: false },
    { name: 'not for calls, with a replacement that is', call: refused('not_call_eligible', 'Voice 2'), refusedAsPick: false, refusedAsStored: false },
    { name: 'not for calls, no replacement', call: refused('not_call_eligible', 'Voice 82'), refusedAsPick: false, refusedAsStored: false },
    { name: 'removed from the catalog', call: refused('voice_removed', 'Voice 82'), refusedAsPick: true, refusedAsStored: false },
    { name: 'hidden: plays where it is stored, cannot be picked', call: refused('voice_not_eligible'), refusedAsPick: true, refusedAsStored: false },
    { name: 'requires an access group', call: refused('voice_group_locked'), refusedAsPick: true, refusedAsStored: false },
    { name: 'a restricted voice assigned to the caller’s group', call: { ok: true }, refusedAsPick: false, refusedAsStored: false },
    { name: 'root picks any visibility', call: { ok: true }, refusedAsPick: false, refusedAsStored: false },
    { name: 'not accepted on the call model', call: refused('voice_not_eligible'), refusedAsPick: true, refusedAsStored: false },
    { name: 'does not speak the chat’s language', call: refused('language_unsupported', 'Voice 82'), refusedAsPick: false, refusedAsStored: false },
    { name: 'not in the catalog', call: refused('voice_unavailable', 'Voice 82'), refusedAsPick: true, refusedAsStored: false },
    // `test_a_fish_voice_says_why_it_cannot_speak`: no Fish runtime, nothing to play instead.
    { name: 'a Fish voice without a runtime', call: refused('provider_unavailable'), refusedAsPick: true, refusedAsStored: true },
]

describe('callStartBlocked', () => {
    it.each(SERVER_CASES)('agrees with the call start: $name', ({ call, refusedAsPick, refusedAsStored }) => {
        expect(callStartBlocked(on(call), true)).toBe(refusedAsPick)
        expect(callStartBlocked(on(call), false)).toBe(refusedAsStored)
    })

    it('keeps what the caller knew when the server gave no answer', () => {
        expect(callStartBlocked(undefined, true)).toBeNull()
        expect(callStartBlocked(null, false)).toBeNull()
        expect(callStartBlocked({ narration: { ok: true } } as VoiceUsableBySurface, true)).toBeNull()
    })

    it('judges the call by the call answer alone', () => {
        expect(callStartBlocked(on({ ok: true }, refused('voice_removed')), true)).toBe(false)
    })
})
