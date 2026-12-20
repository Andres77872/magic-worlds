/**
 * The music models the server offers for theme songs, its default, and the
 * caller's remembered choice (`GET /theme-songs/models`).
 *
 * One list per account, shared by every control that shows it: the media
 * section of a creator and the settings page read this store, and none of them
 * fetches. The list is read once and kept for the tab (asked again after a
 * short window, when a control that shows it mounts). A change of choice is
 * shown at once and confirmed by the server, whose answer is the new list; a
 * change that fails reads the list again, so what is shown is what the server
 * holds.
 *
 * It describes; it never authorises. The server resolves the model again when
 * a song is requested.
 */
import { useEffect, useSyncExternalStore } from 'react'
import { apiService } from '@/infrastructure/api'
import { authSession } from '@/infrastructure/api/authSession'
import type { ThemeSongModel, ThemeSongModelList } from '@/shared/types/media.types'
import { builtinSelection } from './builtinSelection'
import { musicProblem } from './mediaOffers'
import { mediaSelectionSync, type SelectionSync } from './mediaSelectionSync'
import { createMediaSelectionStore, MEDIA_FRESH_MS, type MediaSnapshot, type SelectionSession } from './mediaSelectionStore'

export const MUSIC_MODELS_FRESH_MS = MEDIA_FRESH_MS
export type MusicModelsSnapshot = MediaSnapshot<ThemeSongModelList>
export type MusicModelsStatus = MusicModelsSnapshot['status']

export interface MusicModelsDeps {
    api: Pick<typeof apiService, 'getThemeSongModels' | 'setThemeSongPreference'>
    session: SelectionSession
    sync?: SelectionSync
    now: () => number
}

/** The model a song is composed with when it names none: the remembered choice, else the default. */
export function selectedMusicModel(list: ThemeSongModelList | null): ThemeSongModel | undefined {
    return list?.models.find(model => model.alias === list.selected_alias)
}

/** Current music intent, including a retired pick and the distinct model shown in its place. */
export function builtinMusicChoice(snapshot: MusicModelsSnapshot) {
    const { list, saving, refreshFailed } = snapshot
    const model = selectedMusicModel(list)
    if (!list || !model) return null
    return builtinSelection({
        use: 'theme_song_generation', reference: { kind: 'music', alias: model.alias },
        pick: list.selection?.pick, origin: list.selection?.origin ?? null, offer: model.offer,
        problem: list.selection?.problem ?? musicProblem(model), saving, stale: refreshFailed,
    })
}

/** A harmless reread can replace the list object during a card save. Require
 * the same intent, effective offer and availability before using the quote. */
export function matchesReviewedSong(reviewed: ThemeSongModelList | null, current: ThemeSongModelList | null) {
    if (!current || !reviewed || current.selection?.problem) return false
    const model = selectedMusicModel(current)
    const before = selectedMusicModel(reviewed)
    return !!model && !musicProblem(model) && model.alias === before?.alias
        && current.selection?.preference_version === reviewed.selection?.preference_version
        && model.offer?.offering_revision === before.offer?.offering_revision
        && model.supports_instrumental === before.supports_instrumental
}

/** A v1 list only tells us the effective alias. It cannot safely be undone. */
export function musicIntent(list: ThemeSongModelList): string | null | undefined {
    const pick = list.selection?.pick
    return pick?.kind === 'inherit' ? null : pick?.alias
}

export function createMusicModelsStore(deps: MusicModelsDeps) {
    const store = createMediaSelectionStore<ThemeSongModelList>({
        session: deps.session, now: deps.now, sync: deps.sync,
        intent: musicIntent,
        destination(list, value) {
            const model = list.models.find(row => row.alias === value)
            return model && !musicProblem(model) ? model.offer?.offering_revision ?? model.alias : undefined
        },
        read: () => deps.api.getThemeSongModels(),
        write: (value, version) => version
            ? deps.api.setThemeSongPreference(value, version)
            : deps.api.setThemeSongPreference(value),
        preview(list, value) {
            const alias = value !== null && list.models.some(model => model.alias === value) ? value : null
            return { ...list, selected_alias: alias ?? list.default_alias,
                ...(list.selection && { selection: { ...list.selection, problem: undefined,
                    origin: alias ? 'user_default' : 'system_default',
                    pick: alias ? { kind: 'model', alias } : { kind: 'inherit' },
                } }) }
        },
    })
    return store
}

export type MusicModelsStore = ReturnType<typeof createMusicModelsStore>

export const musicModels = createMusicModelsStore({ api: apiService, session: authSession, now: () => Date.now(), sync: mediaSelectionSync('music') })

/**
 * The shared music model list. `enabled: false` reads nothing (a visitor, or a control that is not shown yet).
 * Any number of these on a page share one read.
 */
export function useMusicModels(enabled = true, store: MusicModelsStore = musicModels): MusicModelsSnapshot & { reload: () => void } {
    const snapshot = useSyncExternalStore(store.subscribe, store.getSnapshot, store.getSnapshot)
    useEffect(() => { if (enabled) void store.load() }, [enabled, store, snapshot.accountKey])
    return { ...snapshot, reload: () => { void store.refresh() } }
}
