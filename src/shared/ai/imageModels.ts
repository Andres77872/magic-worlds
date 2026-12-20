/**
 * The image models the caller can generate with, and the one a generation uses
 * when none is picked (`GET /images/profiles`).
 *
 * One list per account, shared by every control that shows it: the media
 * section of a creator, the chat's scene image control, the image details
 * dialog and the settings page all read this store, and none of them fetches.
 * The list is read once, kept for the tab, and revalidated with its version
 * (a 304 when nothing changed). A change of default is shown at once and
 * confirmed by the server, whose answer is the new list.
 *
 * It describes; it never authorises. The server resolves the model again when
 * a generation is requested.
 */
import { useEffect, useSyncExternalStore } from 'react'
import { apiService } from '@/infrastructure/api'
import { authSession } from '@/infrastructure/api/authSession'
import type { ImageProfile, ImageProfileList } from '@/shared/types/imageProfile.types'
import { builtinImageChoice, canUseImage } from './mediaOffers'
import { mediaSelectionSync, type SelectionSync } from './mediaSelectionSync'
import { createMediaSelectionStore, MEDIA_FRESH_MS, type MediaSnapshot, type SelectionSession } from './mediaSelectionStore'

export const IMAGE_MODELS_FRESH_MS = MEDIA_FRESH_MS
export type ImageModelsSnapshot = MediaSnapshot<ImageProfileList>
export type ImageModelsStatus = ImageModelsSnapshot['status']

export interface ImageModelsDeps {
    api: Pick<typeof apiService, 'getImageProfiles' | 'setImagePreference'>
    session: SelectionSession
    sync?: SelectionSync
    now: () => number
}

/** Profiles that can run now. */
export function runnableImageModels(list: ImageProfileList | null): ImageProfile[] {
    return (list?.items ?? []).filter(profile => canUseImage(profile, 'card_image_generation'))
}

/** A pending account preference is displayable but cannot authorize an inherited scene. */
export function sceneDefaultChoice(snapshot: ImageModelsSnapshot) {
    const { list, saving, refreshFailed } = snapshot
    if (!list?.scene_default) return null
    const scene = list.scene_default
    const model = list.items.find(row => row.profile_id === scene.effective_profile_id)
    return model ? builtinImageChoice(model, 'image_generation', {
        pick: list.user_default_profile_id, origin: scene.origin, saving, stale: refreshFailed,
    }) : null
}

export function createImageModelsStore(deps: ImageModelsDeps) {
    const store = createMediaSelectionStore<ImageProfileList>({
        session: deps.session, now: deps.now, sync: deps.sync,
        intent: list => list.user_default_profile_id,
        destination(list, value) {
            const model = runnableImageModels(list).find(row => row.profile_id === value)
            return model && JSON.stringify([model.row_version, model.offer?.offering_revision])
        },
        read: held => deps.api.getImageProfiles(held),
        write: (value, version) => version
            ? deps.api.setImagePreference(value, version)
            : deps.api.setImagePreference(value),
        preview(list, value) {
            const runnable = new Set(runnableImageModels(list).map(profile => profile.profile_id))
            const effective = [value, list.system_default_profile_id].find(id => id && runnable.has(id)) ?? null
            const scene = [value, list.system_default_profile_id].find(id => id && list.items.some(row =>
                row.profile_id === id && row.scope === 'system' && canUseImage(row, 'image_generation'))) ?? null
            return { ...list, user_default_profile_id: value, effective_default_profile_id: effective, default_problem: null,
                ...(list.scene_default && { scene_default: {
                    effective_profile_id: scene, origin: !scene ? 'unavailable' : scene === value ? 'user_default' : 'system_default',
                    skipped_profile_id: scene === value ? null : value,
                } }),
                ...(list.selection && { selection: { ...list.selection,
                    origin: !effective ? 'unavailable' : effective === value ? 'user_default' : 'system_default',
                    pick: value ? { kind: 'profile', profile_id: value } : { kind: 'inherit' },
                } }) }
        },
    })
    return { ...store, setDefault: store.choose }
}

export type ImageModelsStore = ReturnType<typeof createImageModelsStore>

export const imageModels = createImageModelsStore({ api: apiService, session: authSession, now: () => Date.now(), sync: mediaSelectionSync('image') })

/**
 * The shared image model list. `enabled: false` reads nothing (a control that is not shown yet). Any number of
 * these on a page share one read.
 */
export function useImageModels(enabled = true, store: ImageModelsStore = imageModels): ImageModelsSnapshot & { reload: () => void } {
    const snapshot = useSyncExternalStore(store.subscribe, store.getSnapshot, store.getSnapshot)
    useEffect(() => { if (enabled) void store.load() }, [enabled, store, snapshot.accountKey])
    return { ...snapshot, reload: () => { void store.refresh() } }
}
