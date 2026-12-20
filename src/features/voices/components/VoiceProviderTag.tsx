import { useTranslation } from 'react-i18next'
import { isSpeechProvider, speechAdapters } from '@/shared/voice/speechAdapters'
import { Tag } from '@/ui/primitives'

/** Missing providers are legacy ElevenLabs rows; keep unfamiliar admin providers visible as supplied. */
export function VoiceProviderTag({ provider, name }: { provider?: string | null; name?: string }) {
    const { t } = useTranslation()
    const id = provider ?? 'elevenlabs'
    const label = name ?? (isSpeechProvider(id) ? speechAdapters[id].label : id)

    return (
        <Tag data-voice-provider={id} title={t('voices.catalog.providerTag', { provider: label })}>
            {label}
        </Tag>
    )
}
