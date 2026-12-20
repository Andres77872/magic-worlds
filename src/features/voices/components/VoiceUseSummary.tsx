import { useTranslation } from 'react-i18next'
import type { CatalogVoice, SavedVoice } from '@/shared'
import { builtinVoiceChoice } from '@/shared/ai/builtinSelection'

/** The player and the two uses are independent. A missing verdict never
 * turns a catalog hint into a promise that a voice will work on a call. */
export function VoiceUseSummary({ voice, preview }: {
    voice: CatalogVoice | SavedVoice
    preview: 'freeSample' | 'baseSample' | 'noSample' | 'render'
}) {
    const narration = builtinVoiceChoice(voice, 'narration')
    const call = builtinVoiceChoice(voice, 'call')
    if (!narration || !call) return null
    return <VoiceUseLabels preview={preview} narration={voice.usable && narration.selectable} call={voice.usable && call.selectable} />
}

export function VoiceUseLabels({ preview, narration, call }: {
    preview: 'freeSample' | 'baseSample' | 'noSample' | 'render' | 'noPreview'
    narration?: boolean
    call?: boolean
}) {
    const { t } = useTranslation()
    const parts = [
        t(`voices.picker.${preview}`),
        narration !== undefined && t(narration ? 'voices.picker.narration' : 'voices.picker.noNarration'),
        call !== undefined && t(call ? 'voices.picker.calls' : 'voices.picker.noCalls'),
    ]
    return <p className="font-ui text-caption text-parchment-300">{parts.filter(Boolean).join(' · ')}</p>
}
