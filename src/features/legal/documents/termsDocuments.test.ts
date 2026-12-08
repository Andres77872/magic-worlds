import { describe, expect, it } from 'vitest'
import { termsPageEn, termsPageEs } from '@/app/i18n/locales/voiceAccess'
import type { LegalDraft } from './legalPending'
import {
    LATEST_TERMS_VERSION,
    TERMS_DOCUMENTS,
    TERMS_VERSION_PATTERN,
    displayedTermsDocument,
    latestTermsDocument,
    publicationDate,
    termsAreEffective,
    termsDocumentFor,
    type TermsDocument,
} from './termsDocuments'

describe('termsDocuments', () => {
    it('keys every document by a version the BFF accepts, matching its id', () => {
        const versions = Object.keys(TERMS_DOCUMENTS)
        expect(versions.length).toBeGreaterThan(0)
        for (const version of versions) {
            expect(version).toMatch(TERMS_VERSION_PATTERN)
            expect(TERMS_DOCUMENTS[version].id).toBe(version)
        }
        expect(TERMS_VERSION_PATTERN.source).toBe('^[A-Za-z0-9][A-Za-z0-9._-]{0,63}$')
    })

    it('returns null for a version the SPA does not ship', () => {
        expect(termsDocumentFor('tos-v99')).toBeNull()
        expect(termsDocumentFor(null)).toBeNull()
        expect(termsDocumentFor(undefined)).toBeNull()
        expect(termsDocumentFor('')).toBeNull()
        // Never an inherited property.
        expect(termsDocumentFor('constructor')).toBeNull()
        expect(termsDocumentFor('toString')).toBeNull()
    })

    it('finds a shipped version, in any registry', () => {
        expect(termsDocumentFor('tos-v1')).toBe(TERMS_DOCUMENTS['tos-v1'])
        const v2: LegalDraft<TermsDocument> = { id: 'tos-v2', status: 'final', en: { sections: [], effectiveDate: '2027-01-15' }, es: { sections: [], effectiveDate: '2027-01-15' } }
        expect(termsDocumentFor('tos-v2', { ...TERMS_DOCUMENTS, 'tos-v2': v2 })).toBe(v2)
    })

    it('names the newest shipped document and falls back to it', () => {
        expect(TERMS_DOCUMENTS[LATEST_TERMS_VERSION]).toBeDefined()
        expect(latestTermsDocument().id).toBe(LATEST_TERMS_VERSION)
        expect(displayedTermsDocument('tos-v99').id).toBe(LATEST_TERMS_VERSION)
        expect(displayedTermsDocument(null).id).toBe(LATEST_TERMS_VERSION)
        expect(displayedTermsDocument('tos-v1').id).toBe('tos-v1')
    })

    it('publishes tos-v1 with the outline text of the Terms page, word for word', () => {
        const doc = TERMS_DOCUMENTS['tos-v1']
        expect(doc.status).toBe('final')
        expect(doc.en.effectiveDate).toBe('2026-12-07')
        expect(doc.es.effectiveDate).toBe('2026-12-07')
        expect(publicationDate(doc)).toBe('2026-12-07')
        expect(termsAreEffective(doc)).toBe(true)
        expect(doc.en.sections.map((section) => section.id)).toEqual(['eligibility', 'acceptableUse', 'providers', 'enforcement', 'aiVoices', 'changes'])
        for (const [language, page] of [['en', termsPageEn], ['es', termsPageEs]] as const) {
            for (const section of doc[language].sections) {
                const copy = page.sections[section.id as keyof typeof page.sections]
                expect(section.title).toBe(copy.title)
                expect(section.body).toEqual([copy.body1])
            }
        }
    })

    it('treats a document as in effect only when it is final and both languages share a date that has arrived', () => {
        const section = { id: 'scope', title: 'Scope', body: ['Text.'] }
        const terms = (status: 'draft' | 'final', en: string | null, es: string | null): LegalDraft<TermsDocument> => ({
            id: 'tos-test', status, en: { effectiveDate: en, sections: [section] }, es: { effectiveDate: es, sections: [section] },
        })

        expect(publicationDate(terms('final', '2025-01-01', '2025-01-01'))).toBe('2025-01-01')
        expect(termsAreEffective(terms('final', '2025-01-01', '2025-01-01'))).toBe(true)
        // A draft is never in effect, dated or not.
        expect(publicationDate(terms('draft', null, null))).toBeNull()
        expect(termsAreEffective(terms('draft', '2025-01-01', '2025-01-01'))).toBe(false)
        // The two languages must agree on a real calendar date.
        expect(publicationDate(terms('final', '2025-01-01', '2025-01-02'))).toBeNull()
        expect(publicationDate(terms('final', '2025-02-30', '2025-02-30'))).toBeNull()
        expect(publicationDate(terms('final', null, null))).toBeNull()
        // Published for a later day: shown, but not yet acceptable.
        expect(publicationDate(terms('final', '2999-01-01', '2999-01-01'))).toBe('2999-01-01')
        expect(termsAreEffective(terms('final', '2999-01-01', '2999-01-01'))).toBe(false)
        expect(termsAreEffective(null)).toBe(false)
    })
})
