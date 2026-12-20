import { beforeEach as beforeEachGrantedFeatures } from 'vitest'
import { setAllTestFeatureFlags as grantFixtureFeatures } from '@/shared/hooks/testing/featureFlagTestUtils'
beforeEachGrantedFeatures(() => grantFixtureFeatures(true))
import { describe, expect, it } from 'vitest'
import type { VoicePresetV2 } from '@/shared'
import { draftVoice, makeCatalogVoice, readyVoice } from './fixtures'
import {
    compactSettings,
    draftFromPreset,
    emptyGlobalPresetDraft,
    GLOBAL_PRESET_NAME_MAX,
    globalPresetIssues,
    globalPresetWarnings,
    toGlobalPresetInput,
    type GlobalPresetDraft,
} from './globalPresetRules'

const draft = (overrides: Partial<GlobalPresetDraft> = {}): GlobalPresetDraft => ({
    ...emptyGlobalPresetDraft(),
    name: 'Calm narrator',
    voice_key: readyVoice.voice_key,
    ...overrides,
})

const keys = (value: GlobalPresetDraft, voice = readyVoice) => globalPresetIssues(value, voice).map((issue) => `${issue.field}:${issue.key}`)

const V2: VoicePresetV2 = {
    preset_id: 'gp-1',
    name: 'Calm narrator',
    description: null,
    voice_key: readyVoice.voice_key,
    voice_name: 'Maren',
    settings: { stability: 0.4 },
    emotion: 'calm',
    language_code: 'en',
    is_global: true,
    schema_version: 2,
    provider: 'elevenlabs',
}

describe('globalPresetRules (EP-5)', () => {
    it('accepts a valid draft', () => {
        expect(keys(draft({ settings: { stability: 0, similarity_boost: 1, style: 0.5, speed: 1.2, use_speaker_boost: true }, language_code: 'en' }))).toEqual([])
    })

    it('requires a trimmed name of 1..255 characters', () => {
        expect(keys(draft({ name: '   ' }))).toEqual(['name:nameRequired'])
        expect(keys(draft({ name: ` ${'a'.repeat(GLOBAL_PRESET_NAME_MAX)} ` }))).toEqual([])
        expect(globalPresetIssues(draft({ name: 'a'.repeat(GLOBAL_PRESET_NAME_MAX + 1) }), readyVoice)).toEqual([
            { field: 'name', key: 'nameTooLong', values: { max: 255 } },
        ])
    })

    it('requires a voice', () => {
        expect(keys(draft({ voice_key: ' ' }), undefined)).toEqual(['voice_key:voiceRequired'])
    })

    it('keeps the settings a saved voice has inside the console ranges', () => {
        // Stability and similarity are the settings of the playback models; speed and style are not offered or checked.
        expect(globalPresetIssues(draft({ settings: { stability: 1.05, similarity_boost: Number.NaN, speed: 0.65, style: Number.NaN } }), readyVoice)).toEqual([
            { field: 'settings', key: 'settingOutOfRange', setting: 'stability', values: { min: 0, max: 1 } },
            { field: 'settings', key: 'settingOutOfRange', setting: 'similarity_boost', values: { min: 0, max: 1 } },
        ])
        expect(keys(draft({ settings: { stability: null, speed: undefined } }))).toEqual([])
    })

    it('takes a language among the voice languages, when the voice lists any', () => {
        expect(keys(draft({ language_code: 'es' }))).toEqual(['language_code:languageNotListed'])
        expect(keys(draft({ language_code: 'EN' }))).toEqual(['language_code:languageInvalid'])
        const unlisted = makeCatalogVoice({ languages: [] })
        expect(keys(draft({ language_code: 'es' }), unlisted)).toEqual([])
        expect(keys(draft({ language_code: '' }))).toEqual([])
    })

    it('builds the EP-5 body: trimmed, empty values as null, empty settings as null', () => {
        expect(toGlobalPresetInput(draft({ name: '  Calm  ', description: '  ', settings: { stability: null }, language_code: ' en ' }))).toEqual({
            provider: 'elevenlabs',
            schema_version: 2,
            name: 'Calm',
            description: null,
            voice_key: readyVoice.voice_key,
            settings: null,
            emotion: null,
            language_code: 'en',
        })
        // Only the settings a saved voice has are kept: speaker boost and speed are not among them.
        expect(compactSettings({ stability: 0.5, use_speaker_boost: false, speed: null })).toEqual({ stability: 0.5 })
    })

    it('round-trips a V2 preset into a draft', () => {
        expect(toGlobalPresetInput(draftFromPreset(V2))).toEqual({
            provider: 'elevenlabs',
            schema_version: 2,
            name: 'Calm narrator',
            description: null,
            voice_key: readyVoice.voice_key,
            settings: { stability: 0.4 },
            emotion: 'calm',
            language_code: 'en',
        })
    })

    it('warns when users could not apply the preset', () => {
        expect(globalPresetWarnings(readyVoice, true)).toEqual([])
        expect(globalPresetWarnings(readyVoice, false)).toEqual(['notPublic'])
        expect(globalPresetWarnings(makeCatalogVoice({ status: 'active', visibility: 'group_restricted' }))).toEqual(['notPublic'])
        expect(globalPresetWarnings(draftVoice)).toEqual(['notPublic', 'notActive'])
        expect(globalPresetWarnings(makeCatalogVoice({ status: 'deprecating', visibility: 'public' }))).toEqual(['notActive'])
        expect(globalPresetWarnings(undefined, null)).toEqual([])
    })
})

it('does not relabel unknown or music-only providers as a supported voice', () => {
    for (const provider of ['openrouter', 'unknown', 'fish_audio']) {
        expect(globalPresetIssues(draft(), makeCatalogVoice({ provider }))).toContainEqual({
            field: 'voice_key', key: 'unknownProvider',
        })
    }
    const directed = draft({ provider: 'fish_audio', model_id: 's2.1-pro', direction: '  Soft  ',
        settings: { stability: 0.5 } })
    expect(toGlobalPresetInput(directed)).toMatchObject({
        schema_version: 3, provider: 'fish_audio', model_id: 's2.1-pro', settings: null,
        performance: { version: 1, dictionary_refs: [], direction: 'Soft' },
    })
})
