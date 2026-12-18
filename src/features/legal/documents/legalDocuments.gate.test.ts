/**
 * Legal ship gate: ensures every shipped document in the registries is final
 * and free of placeholder markers, and that no placeholder ever enters the
 * locale bundles.
 */
import { describe, expect, it } from 'vitest'
import { en } from '@/app/i18n/locales/en'
import { es } from '@/app/i18n/locales/es'
import { minorReportsEn, minorReportsEs } from '@/app/i18n/locales/minorReports'
import { voiceSafetyEn, voiceSafetyEs } from '@/app/i18n/locales/voiceSafety'
import { CRISIS_RESOURCES } from '@/features/safety/crisisResources'
import { CONSENT_COPY, consentCopyFor } from './consentCopy'
import { LEGAL_PENDING, containsLegalPending, isShippable, shippable, type LegalDraft } from './legalPending'
import { PRIVACY_VOICE_VARIANT, PRIVACY_VOICE_VARIANTS, privacyVoiceCopy, type PrivacyVoiceCopy } from './privacyVoiceCopy'
import { TERMS_DOCUMENTS } from './termsDocuments'

/** Every registry document, by a readable name. */
const DOCUMENTS: Array<[string, LegalDraft<unknown>]> = [
    ...Object.entries(TERMS_DOCUMENTS).map(([version, doc]): [string, LegalDraft<unknown>] => [`terms ${version}`, doc]),
    ...Object.entries(PRIVACY_VOICE_VARIANTS).map(([variant, doc]): [string, LegalDraft<unknown>] => [`privacy ${variant}`, doc]),
    ...Object.entries(CONSENT_COPY).map(([version, doc]): [string, LegalDraft<unknown>] => [`consent ${version}`, doc]),
    ['crisis resources', CRISIS_RESOURCES],
]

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

    it('keeps the marker out of the wired privacy variant', () => {
        expect(containsLegalPending(PRIVACY_VOICE_VARIANTS[PRIVACY_VOICE_VARIANT])).toBe(false)
        for (const language of ['en', 'es'] as const) {
            const copy = privacyVoiceCopy(language)
            expect(copy, language).not.toBeNull()
            expect(containsLegalPending(copy)).toBe(false)
        }
    })

    it('wires a final privacy variant and final consent copies', () => {
        const wired = PRIVACY_VOICE_VARIANTS[PRIVACY_VOICE_VARIANT]
        expect(PRIVACY_VOICE_VARIANT).toBe('elevenlabsOnly')
        expect(wired.status).toBe('final')
        expect(isShippable(wired)).toBe(true)
        expect(privacyVoiceCopy('en')).toBe(wired.en)
        expect(privacyVoiceCopy('es')).toBe(wired.es)
        expect(isShippable(consentCopyFor())).toBe(true)
        expect(isShippable(consentCopyFor('voice-v3'))).toBe(true)
    })

    it.each(DOCUMENTS)('ships %s as final and marker-free in both languages', (_name, doc) => {
        expect(doc.en).toBeDefined()
        expect(doc.es).toBeDefined()
        expect(doc.status).toBe('final')
        expect(containsLegalPending(doc)).toBe(false)
        expect(isShippable(doc)).toBe(true)
    })

    it('gives every final Terms of Service version an effective date in both languages', () => {
        for (const doc of Object.values(TERMS_DOCUMENTS)) {
            if (doc.status !== 'final') continue
            expect(doc.en.effectiveDate, doc.id).toMatch(/^\d{4}-\d{2}-\d{2}$/)
            expect(doc.es.effectiveDate, doc.id).toBe(doc.en.effectiveDate)
        }
    })

    it('never puts the marker in the locale files', () => {
        expect(containsLegalPending(en)).toBe(false)
        expect(containsLegalPending(es)).toBe(false)
        expect(containsLegalPending([voiceSafetyEn, voiceSafetyEs, minorReportsEn, minorReportsEs])).toBe(false)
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
