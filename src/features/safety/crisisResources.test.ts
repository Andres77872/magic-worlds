import { describe, expect, it } from 'vitest'
import { LEGAL_PENDING, containsLegalPending, type LegalDraft } from '@/features/legal/documents'
import { CRISIS_RESOURCES, shippableCrisisResources, type CrisisResource } from './crisisResources'

const SAMPLE: CrisisResource[] = [{ id: 'intl', country: null, name: 'Support line', contact: '000' }]

describe('crisisResources', () => {
    it('ships final, marker-free empty lists by default so only generic emergency guidance renders', () => {
        expect(CRISIS_RESOURCES.status).toBe('final')
        expect(containsLegalPending(CRISIS_RESOURCES)).toBe(false)
        expect(shippableCrisisResources('en')).toEqual([])
        expect(shippableCrisisResources('es')).toEqual([])
    })

    it('ships nothing from a draft or a document that still carries the pending marker', () => {
        const draft: LegalDraft<CrisisResource[]> = { id: 'x', status: 'draft', en: SAMPLE, es: SAMPLE }
        expect(shippableCrisisResources('en', draft)).toEqual([])
        const marked: LegalDraft<CrisisResource[]> = {
            id: 'x',
            status: 'final',
            en: SAMPLE,
            es: [{ ...SAMPLE[0], contact: LEGAL_PENDING }],
        }
        expect(shippableCrisisResources('en', marked)).toEqual([])
    })

    it('ships configured entries of a final document', () => {
        const configured: LegalDraft<CrisisResource[]> = { id: 'x', status: 'final', en: SAMPLE, es: SAMPLE }
        expect(shippableCrisisResources('es', configured)).toBe(SAMPLE)
    })
})
