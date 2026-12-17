import { describe, expect, it } from 'vitest'
import type { TFunction } from 'i18next'
import { i18n } from '@/app/i18n'
import {
    CATALOG_ELDRIN,
    CATALOG_IDRIS_ES_UNACCEPTED,
    CATALOG_ORRIN_UNTESTED,
    CATALOG_SELA_LEAVING,
    PRESET_V2_GLOBAL,
    PRESET_V2_USER,
    VOICE_KEY_ELDRIN,
    VOICE_KEY_MAREN,
    catalogVoice,
    effectiveVoice,
} from './fixtures'
import { PRESET_FISH } from './fishFixtures'
import { previewLanguages, previewPlan } from './previewPlan'
import {
    baseVoiceBadges,
    editorModeFor,
    editorSeed,
    emotionLabel,
    presetLanguage,
    presetRowBadges,
    savedVoicePreview,
    VOICE_EMOTIONS,
} from './presetRows'
import { voiceWriteErrorCode, voiceWriteErrorMessage } from './voiceWriteError'

const t = i18n.getFixedT('en') as TFunction

describe('preset rows (R1-FE-02, EP-4)', () => {
    it('maps each row kind to its editor action', () => {
        expect(editorModeFor(PRESET_V2_USER)).toBe('edit')
        expect(editorModeFor(PRESET_V2_GLOBAL)).toBe('duplicate')
    })

    it('seeds the editor: edit keeps the name, duplicate renames', () => {
        expect(editorSeed('edit', PRESET_V2_USER, t)).toEqual({
            name: 'Harbour master',
            description: 'Gruff but kind.',
            voiceKey: VOICE_KEY_ELDRIN,
            voiceName: 'Eldrin',
            settings: { stability: 0.4, similarity_boost: 0.8, speed: 0.95 },
            emotion: 'calm',
        })
        expect(editorSeed('duplicate', PRESET_V2_GLOBAL, t)).toMatchObject({ name: 'Fireside narrator (copy)', voiceKey: VOICE_KEY_MAREN, settings: null })
        expect(editorSeed('create', PRESET_V2_USER, t)).toMatchObject({ name: '', voiceKey: null })
    })

    it('merges projection and catalog badges', () => {
        expect(presetRowBadges(PRESET_V2_USER, null)).toEqual([])
        expect(presetRowBadges({ ...PRESET_V2_USER, effective_voice: effectiveVoice({ badges: ['replaced'] }) }, CATALOG_SELA_LEAVING))
            .toEqual(['replaced', 'leaving'])
        expect(presetRowBadges(PRESET_V2_USER, catalogVoice({ status: 'removed' }))).toEqual(['retired'])
        expect(presetRowBadges(PRESET_V2_USER, catalogVoice({ status: 'blocked', locked: true }))).toEqual(['needs_reselect', 'locked'])
    })

    it('derives not_tested_language from the preset language (05 §5.5, §7.7)', () => {
        expect(presetRowBadges(PRESET_V2_USER, CATALOG_ORRIN_UNTESTED, 'es')).toEqual(['not_tested_language'])
        expect(presetRowBadges(PRESET_V2_USER, CATALOG_ORRIN_UNTESTED, 'en-GB')).toEqual([])
        expect(presetRowBadges(PRESET_V2_USER, CATALOG_ORRIN_UNTESTED, null)).toEqual([])
        expect(presetRowBadges(PRESET_V2_USER, null, 'es')).toEqual([])
        // The preset's own language first, else the preferred one.
        expect(presetLanguage({ ...PRESET_V2_USER, language_code: 'fr' }, 'es')).toBe('fr')
        expect(presetLanguage(PRESET_V2_USER, 'es')).toBe('es')
        expect(presetLanguage({ ...PRESET_V2_USER, language_code: '  ' }, null)).toBeNull()
        expect(presetLanguage(null, 'en')).toBe('en')
    })

    it('treats a language row without an acceptance pass as not tested (05 §5.5)', () => {
        expect(presetRowBadges(PRESET_V2_USER, CATALOG_IDRIS_ES_UNACCEPTED, 'es')).toEqual(['not_tested_language'])
        expect(baseVoiceBadges(CATALOG_IDRIS_ES_UNACCEPTED, 'es')).toEqual(['not_tested_language'])
        expect(previewLanguages(CATALOG_IDRIS_ES_UNACCEPTED)).toEqual(['en'])
        expect(previewLanguages(CATALOG_ELDRIN)).toEqual(['en', 'es'])
        expect(previewPlan({ voice: CATALOG_IDRIS_ES_UNACCEPTED, wanted: ['es'], fallback: 'es' }).language).toBe('en')
    })

    it('previews a saved voice in its language_code, then the voice’s primary one, then the preferred one, among accepted languages (05 §5.5, D17)', () => {
        const language = (voice: Parameters<typeof previewPlan>[0]['voice'], languageCode: string | null, preferred: string | null = null, fallback = 'es') =>
            previewPlan({ voice, recipe: savedVoicePreview({ ...PRESET_V2_USER, language_code: languageCode }), wanted: [languageCode], preferred, fallback }).language
        // The saved voice's own language when the voice accepts it.
        expect(language(CATALOG_ELDRIN, 'es', 'en')).toBe('es')
        // No language_code: the voice's primary language, never the interface one.
        expect(language(CATALOG_ELDRIN, null, 'es')).toBe('en')
        // An unaccepted language_code falls through to the primary language.
        expect(language(CATALOG_IDRIS_ES_UNACCEPTED, 'es')).toBe('en')
        // Primary not accepted: the preferred language when accepted, else the first accepted one.
        const spanishOnly = catalogVoice({ primary_language: 'fr', languages: [CATALOG_ELDRIN.languages[1]] })
        expect(language(spanishOnly, null, 'es', 'en')).toBe('es')
        expect(language(spanishOnly, null, 'en', 'en')).toBe('es')
        // Before the catalog entry is known: the same order without the check, the fallback last.
        expect(language(null, 'en')).toBe('en')
        expect(language(null, null, 'en')).toBe('en')
        expect(language(null, null)).toBe('es')
    })

    it('gives the editor’s base voice its catalog and state badges', () => {
        expect(baseVoiceBadges(CATALOG_SELA_LEAVING, 'en')).toEqual(['leaving'])
        expect(baseVoiceBadges(CATALOG_ORRIN_UNTESTED, 'es')).toEqual(['not_tested_language'])
        expect(baseVoiceBadges(catalogVoice({ status: 'removed' }))).toEqual(['retired'])
        expect(baseVoiceBadges(catalogVoice({ status: 'hidden', locked: true, required_group: 'editors' }))).toEqual(['locked', 'needs_reselect'])
    })

    it('labels every emotion, in en and es (05 §5.3)', () => {
        const es = i18n.getFixedT('es') as TFunction
        for (const emotion of VOICE_EMOTIONS) {
            expect(emotionLabel(emotion, t)).not.toMatch(/voices\./)
            expect(emotionLabel(emotion, es)).not.toMatch(/voices\./)
        }
    })
})

describe('voice write refusals (I-36)', () => {
    it('reads the code from the error or its details', () => {
        expect(voiceWriteErrorCode({ status: 422, code: 'voice_group_locked' })).toBe('voice_group_locked')
        expect(voiceWriteErrorCode({ status: 422, details: { code: 'voice_invalid' } })).toBe('voice_invalid')
        expect(voiceWriteErrorCode(new Error('boom'))).toBeNull()
        expect(voiceWriteErrorCode(null)).toBeNull()
    })

    it('translates known codes only', () => {
        expect(voiceWriteErrorMessage({ code: 'voice_group_locked' }, t)).toBe(t('voices.errors.groupLocked'))
        expect(voiceWriteErrorMessage({ code: 'workspace_archived' }, t)).toBeNull()
    })
})

describe('a saved voice’s preview (AC-P5, 05 §6.1, the preview plan)', () => {
    const plan = (row: typeof PRESET_V2_USER, voice: Parameters<typeof previewPlan>[0]['voice'], preferred: string | null = null) =>
        previewPlan({ voice, recipe: savedVoicePreview(row), wanted: [row.language_code], preferred, fallback: 'en' })

    it('auditions what the saved voice keeps', () => {
        expect(savedVoicePreview(PRESET_V2_USER)).toEqual({ provider: 'elevenlabs', settings: PRESET_V2_USER.settings, emotion: 'calm' })
        expect(savedVoicePreview({ ...PRESET_FISH, model_id: undefined })).toMatchObject({ provider: 'fish_audio', modelId: 'drama-3', settings: null })
    })

    it('is the voice’s free sample only when nothing is tuned and the voice has that sample', () => {
        const untuned = { ...PRESET_V2_USER, settings: null, emotion: null }
        expect(plan(untuned, CATALOG_ELDRIN)).toMatchObject({ free: true, language: 'en' })
        expect(plan({ ...untuned, settings: {} }, CATALOG_ELDRIN).free).toBe(true)
        expect(plan(PRESET_V2_USER, CATALOG_ELDRIN)).toMatchObject({ free: false, sample: null })
        expect(plan({ ...untuned, emotion: 'calm' }, CATALOG_ELDRIN).free).toBe(false)
        // The catalog entry is not known, or the voice has no sample: a render.
        expect(plan(untuned, null).free).toBe(false)
        expect(plan(untuned, catalogVoice({ languages: [{ ...CATALOG_ELDRIN.languages[0], sample_url: '' }] })).free).toBe(false)
    })
})
