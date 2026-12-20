import type { VoiceModelCapabilities, VoiceProvider } from '@/shared/types'

/** Supported native recipe codecs. Registering a music or text route alone
 * cannot make a provider a voice. The server still decides live availability. */
export const speechAdapters = {
    elevenlabs: {
        identity: { provider: 'elevenlabs', schema_version: 2 },
        label: 'ElevenLabs', models: ['eleven_v4', 'eleven_v4_turbo'],
    },
    fish_audio: {
        identity: { provider: 'fish_audio', schema_version: 3 },
        label: 'Fish Audio', models: ['drama-3', 's2.1-pro'],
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
