/**
 * The image models a chat can use for scenes and
 * the one a turn uses when none is chosen. Read from the shared image model
 * list, so the chat adds no request of its own. `unavailable` means image
 * generation is off on this server; the composer then hides its image model
 * choice.
 */
import { useMemo } from 'react'
import type { ImageDefaultProblem, ImageProfile } from '@/shared'
import { imageModels, sceneDefaultChoice, useImageModels, type ImageModelsStore } from '@/shared/ai/imageModels'
import { chatDefaultProfileId, chatPickableProfiles } from '@/features/imageProfiles/imageProfileModel'

export interface ChatImageProfiles {
    profiles: ImageProfile[]
    /** Every profile the list names, to name a default that was passed over. */
    known: ImageProfile[]
    /** The list has been read (the profiles above are the server's). */
    loaded: boolean
    /** The profile a turn runs on when none is chosen; null when no chat profile qualifies. */
    defaultId: string | null
    saving?: boolean
    stale?: boolean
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
    const snapshot = useImageModels(active, store)
    const { list, status, reload } = snapshot
    const scene = sceneDefaultChoice(snapshot)
    const profiles = useMemo(() => (list ? chatPickableProfiles(list.items) : NO_PROFILES), [list])
    const defaultId = scene ? scene.reference.profileId : chatDefaultProfileId(list)
    const problem = useMemo((): ImageDefaultProblem | null => {
        // A valid card default can still be ineligible for a scene.
        const skipped = list?.scene_default?.skipped_profile_id
        const reason = skipped && list?.items.find(item => item.profile_id === skipped)?.offer?.uses.image_generation.reason
        return list?.default_problem ?? (skipped && reason
            ? { source: 'user_default', profile_id: skipped, code: reason } : null)
    }, [list])
    return {
        profiles,
        known: list?.items ?? NO_PROFILES,
        loaded: list !== null,
        defaultId, saving: scene?.saving ?? snapshot.saving, stale: !!list?.selection && snapshot.refreshFailed,
        follows: defaultId !== null && defaultId === list?.user_default_profile_id ? 'default' : 'recommended',
        problem,
        loading: active && !list && (status === 'idle' || status === 'loading'),
        failed: !list && status === 'failed',
        unavailable: !list && status === 'unavailable',
        reload,
    }
}
