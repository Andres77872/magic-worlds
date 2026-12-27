import { beforeEach as beforeEachGrantedFeatures } from 'vitest'
import { setAllTestFeatureFlags as grantFixtureFeatures } from '@/shared/hooks/testing/featureFlagTestUtils'
beforeEachGrantedFeatures(() => grantFixtureFeatures(true))
import { describe, expect, it } from 'vitest'
import type { FishVoicePreset, CatalogVoice } from '@/shared'
import contract from './fishAudioContract.fixture.json'
import { parseStoredVoice, keepStoredVoice } from './parseStoredVoice'
import { providerSurface, toVoiceCapabilities } from './voiceCapabilities'
import { readEffectiveVoice } from './effectiveVoice'
import { catalogQueryString, toCatalogVoice } from './voiceCatalog'
import { voiceFromPreset } from '@/features/voices/voiceFromPreset'
import { voiceFromCatalog } from '@/features/voices/voiceFromCatalog'
import { previewPlan } from '@/features/voices/previewPlan'
import { previewRequestBody } from '@/features/voices/useVoicePreview'

describe('Fish voice contract 3', () => {
    it('offers Fish calls only when its entry lists a healthy call surface', () => {
        const enabled = structuredClone(contract.capabilities)
        const fish = enabled.providers.find((provider) => provider.provider === 'fish_audio')!
        const native = { ...fish, operations: [...fish.operations, 'call'],
            surfaces: { ...fish.surfaces, call: fish.surfaces.narration } }
        const caps = toVoiceCapabilities({ ...enabled, consent_version_required: 'voice-v3',
            providers: enabled.providers.map((provider) => provider.provider === 'fish_audio' ? native : provider) })!
        expect(providerSurface(caps, 'fish_audio', 'call')?.healthy).toBe(true)
        expect(caps.consent_version_required).toBe('voice-v3')
    })
    it('pins new catalog picks to the preferred approved model and keeps samples model-specific', () => {
        const row = toCatalogVoice({
            voice_key: contract.stored.voice_key, display_name: 'Lantern', provider: 'fish_audio',
            profile_id: 'fish_s3_pro', primary_language: 'en',
            languages: [{ language: 'en', native: true, model_ids: ['drama-3', 's3-pro'],
                accepted_models: ['standard'], sample_url: '/showcase.mp3', sample_model_id: 's3-pro' }],
        })!
        expect(voiceFromCatalog(row)).toMatchObject({ provider: 'fish_audio', model_id: 's3-pro' })
        expect(voiceFromCatalog({ ...row, languages: [{ ...row.languages[0], model_ids: ['drama-3'] }] }))
            .toMatchObject({ provider: 'fish_audio', model_id: 'drama-3' })
        const sample = (modelId: 's3-pro' | 'drama-3') => previewPlan({
            voice: row, recipe: { provider: 'fish_audio', modelId }, fallback: 'en',
        }).sample
        expect(sample('s3-pro')?.url).toBe('/showcase.mp3')
        expect(sample('drama-3')).toBeNull()
        expect(voiceFromPreset(contract.preset as FishVoicePreset)).toMatchObject({ model_id: 'drama-3' })
    })

    it('reads stored voices losslessly and copies provider identity through assignments', () => {
        expect(parseStoredVoice(contract.stored)).toBe(contract.stored)
        expect(voiceFromPreset(contract.preset as FishVoicePreset)).toMatchObject(contract.stored)
        expect(voiceFromCatalog({ voice_key: contract.stored.voice_key, display_name: 'Lantern', provider: 'fish_audio' })).toMatchObject({ schema_version: 3, provider: 'fish_audio' })
        const unknown = { ...contract.stored, schema_version: 4, settings: { future_control: true } }
        expect(parseStoredVoice(unknown)).toBeNull()
        expect(keepStoredVoice(unknown)).toBe(unknown)
    })

    it('keeps Fish controls separate and refuses missing/unknown health and calls', () => {
        const caps = toVoiceCapabilities(contract.capabilities)
        const surface = providerSurface(caps, 'fish_audio', 'preview')
        expect(surface).toMatchObject({ controls: [], supports_emotion: true, supports_speed: false, healthy: true })
        expect(providerSurface(caps, 'fish_audio', 'call')).toBeNull()
        const missing = structuredClone(contract.capabilities)
        delete (missing.providers[0].surfaces.preview as { healthy?: boolean }).healthy
        expect(providerSurface(toVoiceCapabilities(missing), 'fish_audio', 'preview')?.healthy).toBe(false)
        expect(providerSurface(toVoiceCapabilities({ providers: [] }), 'fish_audio', 'preview')).toBeNull()
        expect(providerSurface(toVoiceCapabilities({ ...contract.capabilities, providers: [{ provider: 'future' }] }), 'fish_audio', 'preview')).toBeNull()
    })

    it('preserves catalog/projection metadata and rejects unknown catalog providers', () => {
        const item = toCatalogVoice({ voice_key: contract.stored.voice_key, display_name: 'Lantern', provider: 'fish_audio', profile_id: 'fish_drama_3' }) as CatalogVoice
        expect(item.provider).toBe('fish_audio')
        expect(readEffectiveVoice({ provider_route: 'fish_audio', display_name: 'Lantern' })?.provider_route).toBe('fish_audio')
        expect(toCatalogVoice({ ...item, provider: 'unknown' })).toBeNull()
        expect(catalogQueryString({ provider: 'fish_audio' })).toContain('provider=fish_audio')
    })

    it('sends a fixed-text Fish preview as a version 3 recipe that names its model', () => {
        const ask = { provider: 'fish_audio' as const, voiceKey: contract.stored.voice_key, settings: null, emotion: 'calm' as const, textId: 'dialogue' as const, language: 'en' }
        // The model is always named: Fish falls back in silence on a request that names none.
        expect(previewRequestBody(ask)).toEqual({
            schema_version: 3, provider: 'fish_audio', model_id: 's3-pro', voice_key: contract.stored.voice_key, settings: null,
            emotion: 'calm', text_id: 'dialogue', language: 'en',
        })
        expect(previewRequestBody({ ...ask, modelId: 'drama-3' })).toMatchObject({ model_id: 'drama-3' })
        expect(previewRequestBody({ ...ask, modelId: 's2.1-pro' })).toMatchObject({ model_id: 's2.1-pro' })
    })
})
