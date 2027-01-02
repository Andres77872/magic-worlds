import { describe, expect, it } from 'vitest'
import type { LegalDraft } from './legalPending'
import {
    LATEST_TERMS_VERSION,
    TERMS_DOCUMENTS,
    displayedTermsDocument,
    latestTermsDocument,
    publicationDate,
    termsAreEffective,
    termsDocumentFor,
    type TermsDocument,
} from './termsDocuments'

describe('termsDocuments', () => {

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
