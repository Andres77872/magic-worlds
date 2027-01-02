/**
 * Legal ship gate: ensures every shipped document in the registries is final
 * and free of placeholder markers, and that no placeholder ever enters the
 * locale bundles.
 */
import { describe, expect, it } from 'vitest'
import { LEGAL_PENDING, containsLegalPending, isShippable, shippable, type LegalDraft } from './legalPending'
import { PRIVACY_VOICE_VARIANT, PRIVACY_VOICE_VARIANTS, privacyVoiceCopy, type PrivacyVoiceCopy } from './privacyVoiceCopy'


describe('legal ship gate', () => {
    it('finds the marker anywhere in a nested value (self-test)', () => {
        expect(containsLegalPending(LEGAL_PENDING)).toBe(true)
        expect(containsLegalPending({ a: [{ b: { c: `text ${LEGAL_PENDING} text` } }] })).toBe(true)
        expect(containsLegalPending([['x'], { y: ['z'] }])).toBe(false)
        expect(containsLegalPending(null)).toBe(false)
        const cyclic: Record<string, unknown> = { text: 'fine' }
        cyclic.self = cyclic
        expect(containsLegalPending(cyclic)).toBe(false)
        const draft = { id: 'self-test', status: 'final' as const, en: { body: LEGAL_PENDING }, es: { body: 'ok' } }
        expect(isShippable(draft)).toBe(false)
    })

    it('falls back from a draft to the published document at runtime', () => {
        const published = PRIVACY_VOICE_VARIANTS[PRIVACY_VOICE_VARIANT]
        const prose = (text: string): PrivacyVoiceCopy => ({ title: published.en.title, body: [text, ...published.en.body.slice(1)] })
        const markedDraft: LegalDraft<PrivacyVoiceCopy> = {
            id: 'privacy-voice-marked-draft',
            status: 'draft',
            en: prose(`Character replies are spoken by AI voices. Before any text is spoken, an automated safety check run by ${LEGAL_PENDING} reviews it.`),
            es: prose(`Las respuestas de los personajes las pronuncian voces de IA. Antes de pronunciar cualquier texto, una revisión de seguridad automática de ${LEGAL_PENDING} lo revisa.`),
        }
        const unsignedDraft: LegalDraft<PrivacyVoiceCopy> = { id: 'privacy-voice-unsigned', status: 'draft', en: published.en, es: published.es }
        const markedFinal: LegalDraft<PrivacyVoiceCopy> = { ...markedDraft, id: 'privacy-voice-marked-final', status: 'final' }
        for (const draft of [markedDraft, unsignedDraft, markedFinal]) {
            expect(isShippable(draft), draft.id).toBe(false)
            expect(shippable(draft, published), draft.id).toBe(published)
            expect(shippable(published, draft), draft.id).toBe(published)
            expect(privacyVoiceCopy('en', draft), draft.id).toBeNull()
            expect(privacyVoiceCopy('es', draft), draft.id).toBeNull()
        }
    })
})
