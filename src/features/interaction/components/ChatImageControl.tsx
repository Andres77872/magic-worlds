/**
 * The composer's scene image control: a toggle (images on or off for the next
 * turns of this chat) and, while on, the image model chip. The chip opens the
 * same panel as every other model picker; the model picked there is this
 * chat's own, stored with the chat. App models cost credits; the player's own
 * run on their provider key, entered in that panel.
 */
import { useTranslation } from 'react-i18next'
import { Images } from 'lucide-react'
import type { ImageDefaultProblem, ImageProfile } from '@/shared'
import { useImageModelKeys } from '@/features/imageProfiles/ImageModelPicker'
import { ImageModelPickerView } from '@/features/imageProfiles/ImageModelPickerView'
import { IconButton } from '@/ui/primitives'

export interface ChatImageControlProps {
    enabled: boolean
    forCharacterScene?: boolean
    /** The chosen profile; null runs on the default. A chosen id that is no longer offered reads as the default. */
    profileId: string | null
    /** The profiles chat images can run on (`chatPickableProfiles`). */
    profiles: readonly ImageProfile[]
    /** Every profile the list names, to name a default that was passed over. */
    known?: readonly ImageProfile[]
    /** The profile a turn runs on when none is chosen. */
    defaultId: string | null
    /** Whether that default is the player's own or the app's choice. */
    follows?: 'default' | 'recommended'
    problem?: ImageDefaultProblem | null
    loading?: boolean
    failed?: boolean
    /** The chat's model is on its way to the server. */
    saving?: boolean
    disabled?: boolean
    onToggle: () => void
    onSelectProfile: (profileId: string | null) => void
    onRetry?: () => void
    /** Starts with the panel open (stories and visual review). */
    defaultOpen?: boolean
}

export function ChatImageControl({ enabled, forCharacterScene, profileId, profiles, known, defaultId, follows = 'recommended', problem, loading = false, failed = false,
    saving = false, disabled = false, onToggle, onSelectProfile, onRetry, defaultOpen = false }: ChatImageControlProps) {
    const { t } = useTranslation()
    const keys = useImageModelKeys()
    return <>
        <IconButton
            label={t(enabled ? 'interaction.composer.generatedImagesOn' : 'interaction.composer.generatedImagesOff')}
            size="sm"
            tone={enabled ? 'active' : 'default'}
            aria-pressed={enabled}
            onClick={onToggle}
            disabled={disabled}
        >
            <Images size={17} strokeWidth={1.75} />
        </IconButton>
        {enabled && <ImageModelPickerView variant="chip" label={t('aiModels.image.sceneLabel')} forCharacterScene={forCharacterScene}
            status={failed ? 'failed' : loading && profiles.length === 0 ? 'loading' : 'ready'}
            models={profiles} known={known} value={profileId} defaultId={defaultId} follows={follows} problem={problem} keys={keys}
            saving={saving} disabled={disabled} note={t('aiModels.image.sessionNote')} onChange={onSelectProfile} onRetry={onRetry} defaultOpen={defaultOpen} />}
    </>
}
