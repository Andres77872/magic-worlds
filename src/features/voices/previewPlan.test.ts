import { describe, expect, it } from 'vitest'
import type { CatalogVoice } from '@/shared'
import { toCatalogVoice } from '@/shared/voice/voiceCatalog'
import { isUntuned, previewLanguages, previewPlan, voiceSample } from './previewPlan'
import { ELDRIN, IDRIS_SPANISH, LIST_KEYS, MAREN, listVoice, sampleUrl } from './voiceListFixtures'

/** Eldrin speaks English (primary) and Spanish; this one also has a French row without acceptance and no sample. */
const POLYGLOT: CatalogVoice = listVoice({
    primary_language: 'es',
    languages: [
        { language: 'fr', native: false, accent: null, accepted_models: [], sample_url: '' },
        { language: 'en-GB', native: true, accent: 'british', accepted_models: ['standard'], sample_url: sampleUrl(LIST_KEYS.eldrin, 'en') },
        { language: 'es', native: false, accent: null, accepted_models: ['standard'], sample_url: sampleUrl(LIST_KEYS.eldrin, 'es') },
    ],
})

describe('voiceSample', () => {
    it('keeps the free Drama 3 recording for an explicit preset when S3 Pro becomes the catalog default', () => {
        const url = `/voices/catalog/${LIST_KEYS.idris}/preview.mp3?lang=es`
        const main = url + '&h=' + 'a'.repeat(64)
        const alternate = url + '&h=' + 'b'.repeat(64)
        const voice = toCatalogVoice({ ...IDRIS_SPANISH, provider: 'fish_audio', languages: [{
            ...IDRIS_SPANISH.languages[0], model_ids: ['s3-pro', 'drama-3'], sample_model_id: 's3-pro',
            sample_url: main, sample_urls_by_model: { 's3-pro': main, 'drama-3': alternate },
        }] })
        expect(voiceSample(voice, 'es')?.url).toBe(main)
        expect(voiceSample(voice, 'es', 'drama-3')?.url).toBe(alternate)
        const plan = previewPlan({ voice, recipe: { provider: 'fish_audio', modelId: 'drama-3' }, fallback: 'en' })
        expect(plan).toMatchObject({ free: true, sample: { url: alternate } })
        expect(voiceSample(voice, 'es', 's2.1-pro')).toBeNull()
    })

    it('does not play the Gabriel S3 Pro catalog sample for a Drama 3 pick', () => {
        const sample = { ...IDRIS_SPANISH.languages[0], sample_model_id: 's3-pro' as const }
        const fish = listVoice({ provider: 'fish_audio', languages: [sample], primary_language: 'es' })
        expect(voiceSample(fish, 'es', 'drama-3')).toBeNull()
        expect(voiceSample(fish, 'es', 's3-pro')).toEqual({ url: sample.sample_url, language: 'es' })
    })

    it('plays the wanted language, else the primary, else the first sample', () => {
        expect(voiceSample(ELDRIN, 'es-MX')).toEqual({ url: sampleUrl(LIST_KEYS.eldrin, 'es'), language: 'es' })
        expect(voiceSample(ELDRIN, 'de')).toEqual({ url: sampleUrl(LIST_KEYS.eldrin, 'en'), language: 'en' })
        expect(voiceSample(ELDRIN)).toEqual({ url: sampleUrl(LIST_KEYS.eldrin, 'en'), language: 'en' })
        // Idris's primary language is the only one it has.
        expect(voiceSample(IDRIS_SPANISH, 'en')).toEqual({ url: sampleUrl(LIST_KEYS.idris, 'es'), language: 'es' })
        // The primary language has no sample: the first one that has one.
        const noPrimarySample = listVoice({ primary_language: 'fr', languages: POLYGLOT.languages })
        expect(voiceSample(noPrimarySample, 'de')).toEqual({ url: sampleUrl(LIST_KEYS.eldrin, 'en'), language: 'en-GB' })
    })

    it('has nothing to play without a voice or a sample', () => {
        expect(voiceSample(null)).toBeNull()
        expect(voiceSample(undefined, 'en')).toBeNull()
        expect(voiceSample(listVoice({ languages: [{ language: 'en', native: true, accent: null, accepted_models: ['standard'], sample_url: '' }] }))).toBeNull()
    })
})

describe('isUntuned', () => {
    it('reads no setting and no emotion as the voice’s defaults', () => {
        expect(isUntuned(null, null)).toBe(true)
        expect(isUntuned({}, undefined)).toBe(true)
        expect(isUntuned({ stability: undefined }, null)).toBe(true)
        expect(isUntuned({ stability: 0.4 }, null)).toBe(false)
        expect(isUntuned(null, 'calm')).toBe(false)
    })
})

describe('previewLanguages', () => {
    it('lists the accepted languages it has lines for, once each, in the voice’s order', () => {
        expect(previewLanguages(POLYGLOT)).toEqual(['en', 'es'])
        expect(previewLanguages(MAREN)).toEqual(['en'])
        expect(previewLanguages(null)).toEqual([])
    })
})

describe('previewPlan', () => {
    it('reads in the first wanted language the voice speaks, then its primary, then the account’s', () => {
        expect(previewPlan({ voice: POLYGLOT, wanted: ['de', 'en-US'], fallback: 'en' }).language).toBe('en')
        expect(previewPlan({ voice: POLYGLOT, wanted: ['fr'], fallback: 'en' }).language).toBe('es')
        expect(previewPlan({ voice: MAREN, wanted: ['es'], preferred: 'es', fallback: 'es' }).language).toBe('en')
        expect(previewPlan({ voice: ELDRIN, wanted: [null, undefined], preferred: 'es', fallback: 'en' }).language).toBe('en')
    })

    it('keeps to the languages offered (a model’s own)', () => {
        expect(previewPlan({ voice: POLYGLOT, wanted: ['en'], offered: ['es'], fallback: 'en' }).language).toBe('es')
    })

    it('follows the wanted order before the catalog entry is known', () => {
        expect(previewPlan({ voice: null, wanted: ['es-MX'], fallback: 'en' })).toEqual({ language: 'es', sample: null, free: false })
        expect(previewPlan({ voice: undefined, fallback: 'es' }).language).toBe('es')
    })

    it('answers an untuned preview with the voice’s own sample, free', () => {
        expect(previewPlan({ voice: ELDRIN, wanted: ['es'], fallback: 'en' })).toEqual({
            language: 'es', sample: { url: sampleUrl(LIST_KEYS.eldrin, 'es'), language: 'es' }, free: true,
        })
        expect(previewPlan({ voice: ELDRIN, recipe: { settings: {}, emotion: null }, fallback: 'en' }).free).toBe(true)
    })

    it('renders tuned settings, an emotion or Fish direction, and counts them', () => {
        expect(previewPlan({ voice: ELDRIN, recipe: { settings: { stability: 0.3 } }, fallback: 'en' })).toMatchObject({ sample: null, free: false })
        expect(previewPlan({ voice: ELDRIN, recipe: { emotion: 'calm' }, fallback: 'en' }).free).toBe(false)
        const fish = listVoice({ provider: 'fish_audio' })
        expect(previewPlan({ voice: fish, recipe: { provider: 'fish_audio', modelId: 's2.1-pro' }, fallback: 'en' }).free).toBe(false)
        expect(previewPlan({ voice: fish, recipe: { provider: 'fish_audio', performance: { emotion: 'calm' } as never }, fallback: 'en' }).free).toBe(false)
        expect(previewPlan({ voice: fish, recipe: { provider: 'fish_audio', modelId: 'drama-3' }, fallback: 'en' }).free).toBe(true)
    })

    it('renders a language the voice has no sample in, instead of playing another language’s sample', () => {
        const englishOnlySample = listVoice({
            languages: [
                { language: 'en', native: true, accent: null, accepted_models: ['standard'], sample_url: sampleUrl(LIST_KEYS.eldrin, 'en') },
                { language: 'es', native: false, accent: null, accepted_models: ['standard'], sample_url: '' },
            ],
        })
        // The primary language's sample stands in for the untuned line (the server's own shortcut).
        expect(previewPlan({ voice: englishOnlySample, wanted: ['es'], fallback: 'en' })).toMatchObject({ language: 'es', sample: { language: 'en' }, free: true })
        const spanishOnly = listVoice({ primary_language: 'es', languages: [
            { language: 'en', native: true, accent: null, accepted_models: ['standard'], sample_url: '' },
            { language: 'es', native: false, accent: null, accepted_models: ['standard'], sample_url: '' },
        ] })
        expect(previewPlan({ voice: spanishOnly, wanted: ['en'], fallback: 'en' })).toMatchObject({ language: 'en', sample: null, free: false })
    })
})
