import type { LegalDraft } from '@/features/legal/documents/legalPending'
import type { TermsDocument } from '@/features/legal/documents/termsDocuments'

export function publishedTerms(id: string): LegalDraft<TermsDocument> {
    const effectiveDate = '2025-01-01'
    return { id, status: 'final',
        en: { effectiveDate, sections: [{ id: 'scope', title: 'Test terms', body: ['Fixture text.'] }] },
        es: { effectiveDate, sections: [{ id: 'scope', title: 'Términos de prueba', body: ['Texto de prueba.'] }] } }
}
