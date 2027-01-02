import { describe, expect, it } from 'vitest'
import { LEGAL_PENDING, type LegalDraft } from './legalPending'
import { PRIVACY_VOICE_VARIANTS, privacyVoiceCopy, type PrivacyVoiceCopy } from './privacyVoiceCopy'


describe('privacy voice copy variants', () => {

    it('answers null for a document that is not shippable (the page then shows the locale text)', () => {
        const published = PRIVACY_VOICE_VARIANTS.elevenlabsOnly
        const unsigned: LegalDraft<PrivacyVoiceCopy> = { ...published, id: 'privacy-voice-unsigned', status: 'draft' }
        const marked: LegalDraft<PrivacyVoiceCopy> = {
            ...published,
            id: 'privacy-voice-marked',
            en: { ...published.en, body: [LEGAL_PENDING] },
        }
        for (const doc of [unsigned, marked]) {
            expect(privacyVoiceCopy('en', doc), doc.id).toBeNull()
            expect(privacyVoiceCopy('es', doc), doc.id).toBeNull()
        }
        expect(privacyVoiceCopy('es', published)).toBe(published.es)
    })
})
