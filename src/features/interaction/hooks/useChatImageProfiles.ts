/**
 * The image models a chat's scene images can run on: the pickable fal ones and
 * the one a turn uses when none is chosen. Read from the shared image model
 * list, so the chat adds no request of its own. `unavailable` means image
 * generation is off on this server; the composer then hides its image model
 * choice.
 */
import { useMemo } from 'react'
import type { ImageDefaultProblem, ImageProfile } from '@/shared'
import { imageModels, useImageModels, type ImageModelsStore } from '@/shared/ai/imageModels'
import { chatDefaultProfileId, chatPickableProfiles } from '@/features/imageProfiles/imageProfileModel'

export interface ChatImageProfiles {
    profiles: ImageProfile[]
    /** Every profile the list names, to name a default that was passed over. */
    known: ImageProfile[]
    /** The list has been read (the profiles above are the server's). */
    loaded: boolean
    /** The profile a turn runs on when none is chosen; null when no chat profile qualifies. */
    defaultId: string | null
    /** Whether that default is the player's own or the app's choice. */
    follows: 'default' | 'recommended'
    /** A stored default that was passed over, or the absence of any. */
    problem: ImageDefaultProblem | null
    loading: boolean
    failed: boolean
    /** The server has image generation turned off. */
    unavailable: boolean
    reload: () => void
}

const NO_PROFILES: ImageProfile[] = []

export function useChatImageProfiles(active: boolean, store: ImageModelsStore = imageModels): ChatImageProfiles {
    const { list, status, reload } = useImageModels(active, store)
    const profiles = useMemo(() => (list ? chatPickableProfiles(list.items) : NO_PROFILES), [list])
    const defaultId = chatDefaultProfileId(list)
    return {
        profiles,
        known: list?.items ?? NO_PROFILES,
        loaded: list !== null,
        defaultId,
        follows: defaultId !== null && defaultId === list?.user_default_profile_id ? 'default' : 'recommended',
        problem: list?.default_problem ?? null,
        loading: active && !list && (status === 'idle' || status === 'loading'),
        failed: !list && status === 'failed',
        unavailable: !list && status === 'unavailable',
        reload,
    }
}
