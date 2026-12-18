import { describe, expect, it } from 'vitest'
import { en } from '@/app/i18n/locales/en'
import { es } from '@/app/i18n/locales/es'
import { CONSENT_COPY, CURRENT_CONSENT_VERSION, consentCopyFor } from './consentCopy'
import { containsLegalPending, isShippable } from './legalPending'

function lookup(root: unknown, path: string): unknown {
    return path.split('.').reduce<unknown>(
        (node, part) => (typeof node === 'object' && node !== null ? (node as Record<string, unknown>)[part] : undefined),
        root,
    )
}

describe('CONSENT_COPY', () => {
    it('ships both voice-v2 (default) and voice-v3 (Fish) as final and marker-free', () => {
        expect(CURRENT_CONSENT_VERSION).toBe('voice-v2')
        expect(Object.keys(CONSENT_COPY).sort()).toEqual(['voice-v2', 'voice-v3'])
        expect(consentCopyFor()).toBe(CONSENT_COPY['voice-v2'])
        expect(consentCopyFor('voice-v3')).toBe(CONSENT_COPY['voice-v3'])

        for (const version of ['voice-v2', 'voice-v3'] as const) {
            const doc = CONSENT_COPY[version]
            expect(doc.status).toBe('final')
            expect(containsLegalPending(doc)).toBe(false)
            expect(isShippable(doc)).toBe(true)
            for (const language of ['en', 'es'] as const) {
                expect(doc[language].processing).toContain('ElevenLabs')
                expect(doc[language].processing).toContain('Groq')
            }
        }
        for (const language of ['en', 'es'] as const) {
            expect(CONSENT_COPY['voice-v3'][language].processing).toContain('Fish Audio')
        }
    })

    it('keeps no processing line in the locale files: the consent copy is the only source', () => {
        expect(lookup(en, 'interaction.voiceConsent.disclosures.processing')).toBeUndefined()
        expect(lookup(es, 'interaction.voiceConsent.disclosures.processing')).toBeUndefined()
    })
})
