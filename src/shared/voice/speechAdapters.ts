import type { CatalogVoice, FishSpeechModel, StoredCharacterVoice, VoiceModelCapabilities, VoiceProvider } from '@/shared/types'

export const FISH_MODELS = ['s3-pro', 'drama-3', 's2.1-pro'] as const satisfies readonly FishSpeechModel[]
export const DEFAULT_FISH_MODEL = FISH_MODELS[0]
/** Persisted schema 3 voices without an id were created with Drama 3. */
export const STORED_FISH_MODEL = 'drama-3'
export const FISH_PROFILES = {
    's3-pro': 'fish_s3_pro',
    'drama-3': 'fish_drama_3',
    's2.1-pro': 'fish_s2_1_pro',
} as const satisfies Record<FishSpeechModel, string>
export const FISH_LABELS = {
    's3-pro': 'S3 Pro',
    'drama-3': 'Drama 3',
    's2.1-pro': 'S2.1 Pro',
} as const satisfies Record<FishSpeechModel, string>
export const FISH_ALIASES: ReadonlySet<string> = new Set(Object.values(FISH_PROFILES))

/** The server's offer reflects locale and acceptance. Never upgrade a saved preset here. */
export function preferredFishModel(voice?: Pick<CatalogVoice, 'usable' | 'languages'> | null): FishSpeechModel {
    const offered = voice?.usable?.narration.offer?.model_id
    if (isSpeechModel('fish_audio', offered)) return offered
    return FISH_MODELS.find(id => voice?.languages.some(row => row.model_ids?.includes(id))) ?? DEFAULT_FISH_MODEL
}

/** Supported native recipe codecs. Registering a music or text route alone
 * cannot make a provider a voice. The server still decides live availability. */
export const speechAdapters = {
    elevenlabs: {
        identity: { provider: 'elevenlabs', schema_version: 2 },
        label: 'ElevenLabs', models: ['eleven_v4', 'eleven_v4_turbo'],
    },
    fish_audio: {
        identity: { provider: 'fish_audio', schema_version: 3 },
        label: 'Fish Audio', models: FISH_MODELS,
    },
} as const satisfies { [P in VoiceProvider]: {
    identity: { provider: P; schema_version: 2 | 3 }
    label: string
    models: readonly VoiceModelCapabilities['model_id'][]
} }

export function isSpeechProvider(id: unknown): id is VoiceProvider {
    return typeof id === 'string' && Object.prototype.hasOwnProperty.call(speechAdapters, id)
}

export function isSpeechModel<P extends VoiceProvider>(provider: P, id: unknown): id is typeof speechAdapters[P]['models'][number] {
    return typeof id === 'string' && (speechAdapters[provider].models as readonly string[]).includes(id)
}

/** A model is only shown when the provider confirms it or the saved recipe specifies it. */
export function speechLabel(provider: VoiceProvider, modelId?: string | null): string {
    const label = speechAdapters[provider].label
    if (provider === 'fish_audio' && isSpeechModel(provider, modelId)) return `${label} · ${FISH_LABELS[modelId]}`
    if (provider === 'elevenlabs' && isSpeechModel(provider, modelId)) return `${label} · ${modelId === 'eleven_v4_turbo' ? 'v4 Turbo' : 'v4'}`
    return label
}

export function storedSpeechLabel(voice: StoredCharacterVoice): string {
    return speechLabel(voice.provider ?? 'elevenlabs', voice.provider === 'fish_audio' ? voice.model_id ?? STORED_FISH_MODEL : null)
}
