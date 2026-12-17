/** Shared Fish contract fixtures for stories and behavior tests only. */
import type { CatalogVoice, FishVoicePreset, VoiceCapabilities } from '@/shared'
import contract from '@/shared/voice/fishAudioContract.fixture.json'
import { toVoiceCapabilities } from '@/shared/voice/voiceCapabilities'
import { ELEVENLABS_CAPABILITIES, catalogVoice } from './fixtures'

export const PRESET_FISH = contract.preset as FishVoicePreset
export const CATALOG_FISH: CatalogVoice = catalogVoice({
    voice_key: PRESET_FISH.voice_key, display_name: 'Lantern', provider: 'fish_audio', profile_id: 'fish_drama_3',
    call_eligible: false, primary_language: 'en', house_voice: false,
    languages: [{ language: 'en', native: true, accent: null, accepted_models: ['standard'], sample_url: '' }],
})
/** The ElevenLabs entry of the BFF body beside the shared contract's healthy Fish entry. */
export const CAPABILITIES_FISH: VoiceCapabilities = {
    ...ELEVENLABS_CAPABILITIES,
    providers: [
        ...ELEVENLABS_CAPABILITIES.providers.filter((entry) => entry.provider !== 'fish_audio'),
        ...toVoiceCapabilities(contract.capabilities)!.providers,
    ],
}
