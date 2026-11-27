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

/** How long a list is used without asking again: the image models' window, so two screens in a row cost one read. */
export const MUSIC_MODELS_FRESH_MS = 30_000

/** `unavailable`: theme songs are switched off on this server. */
export type MusicModelsStatus = 'idle' | 'loading' | 'ready' | 'failed' | 'unavailable'

export interface MusicModelsSnapshot {
    accountKey: string | null
    /** Null until the first read lands. With a choice being saved, it already reads as it will. */
    list: ThemeSongModelList | null
    status: MusicModelsStatus
    /** A change of choice is on its way to the server. */
    saving: boolean
}

export interface MusicModelsDeps {
    api: Pick<typeof apiService, 'getThemeSongModels' | 'setThemeSongPreference'>
    session: { getSnapshot(): { accountKey: string | null; sessionPhase: string }; subscribe(listener: () => void): () => void }
    now: () => number
}

/** The model a song is composed with when it names none: the remembered choice, else the default. */
export function selectedMusicModel(list: ThemeSongModelList | null): ThemeSongModel | undefined {
    return list?.models.find(model => model.alias === list.selected_alias)
}

export function createMusicModelsStore(deps: MusicModelsDeps) {
    const listeners = new Set<() => void>()
    /** The account the list belongs to; null while signed out. */
    let accountKey = owner()
    /** Bumped when the account changes: every answer that started before it is dropped. */
    let epoch = 0
    let confirmed: ThemeSongModelList | null = null
    let fetchedAt = 0
    let reading: Promise<void> | null = null
    let failure: 'failed' | 'unavailable' | null = null
    /** The choice being saved (null: follow the default): `undefined` when none is. */
    let pending: string | null | undefined
    /** Bumped by every write: only the answer to the latest one is kept, and a read that started before it is dropped. */
    let writes = 0
    let snapshot = build()
    // Followed for the life of the store: a list read for one account is dropped the moment that account signs out.
    deps.session.subscribe(syncAccount)

    function signedIn(): boolean { return deps.session.getSnapshot().sessionPhase === 'authenticated' }
    function owner(): string | null { return signedIn() ? deps.session.getSnapshot().accountKey : null }

    function build(): MusicModelsSnapshot {
        let list = confirmed
        if (list && pending !== undefined) {
            // What the list will read once the choice is saved: the server only keeps an offered model.
            const offered = pending !== null && list.models.some(model => model.alias === pending)
            list = { ...list, selected_alias: offered ? pending! : list.default_alias }
        }
        return {
            accountKey, list, saving: pending !== undefined,
            status: list ? 'ready' : failure ?? (reading ? 'loading' : 'idle'),
        }
    }

    function emit(): void {
        snapshot = build()
        for (const listener of listeners) listener()
    }

    function syncAccount(): void {
        const current = owner()
        if (current === accountKey) return
        accountKey = current
        epoch += 1
        confirmed = null
        fetchedAt = 0
        reading = null
        failure = null
        pending = undefined
        emit()
        if (listeners.size > 0) void revalidate()
    }

    /** Reads the list unless a read is under way or the one held is still fresh. Never rejects. */
    function revalidate(force = false): Promise<void> {
        syncAccount()
        if (!signedIn()) return Promise.resolve()
        if (reading) return reading
        if (!force && confirmed && deps.now() - fetchedAt < MUSIC_MODELS_FRESH_MS) return Promise.resolve()
        const started = epoch
        const writesBefore = writes
        const duringWrite = pending !== undefined
        const run = deps.api.getThemeSongModels().then(list => {
            if (epoch !== started) return
            // A choice was being written when this read began, or has been since: its answer is the newer list.
            if (!duringWrite && writes === writesBefore && pending === undefined) confirmed = list
            fetchedAt = deps.now()
            failure = null
        }, (error: unknown) => {
            if (epoch !== started) return
            // 503: theme songs are off here. Anything else is a read that can be tried again.
            failure = (error as { status?: unknown } | null)?.status === 503 ? 'unavailable' : 'failed'
        }).finally(() => {
            if (epoch !== started) return
            reading = null
            emit()
        })
        reading = run
        if (!confirmed) emit()
        return run
    }

    return {
        subscribe(listener: () => void): () => void {
            listeners.add(listener)
            return () => { listeners.delete(listener) }
        },
        getSnapshot(): MusicModelsSnapshot { return snapshot },

        /** Reads the list if none is held or the one held is no longer fresh. Never rejects: the snapshot says how it went. */
        load(): Promise<void> { return revalidate() },

        /** Asks the server again now (a retry). */
        refresh(): Promise<void> { return revalidate(true) },

        /**
         * Remembers `alias` as the caller's music model (`null`: follow the default). Shown at once; the server's
         * answer replaces it. Rejects with the server's reason, and the list is read again so the server's choice shows.
         */
        async choose(alias: string | null): Promise<void> {
            syncAccount()
            const started = epoch
            const write = ++writes
            pending = alias
            emit()
            let list: ThemeSongModelList
            try {
                list = await deps.api.setThemeSongPreference(alias)
            } catch (error) {
                if (epoch === started && write === writes) {
                    pending = undefined
                    emit()
                    void revalidate(true)
                }
                throw error
            }
            // A later choice is on its way: its answer is the one kept.
            if (epoch !== started || write !== writes) return
            confirmed = list
            fetchedAt = deps.now()
            failure = null
            pending = undefined
            emit()
        },
    }
}

export type MusicModelsStore = ReturnType<typeof createMusicModelsStore>

export const musicModels = createMusicModelsStore({ api: apiService, session: authSession, now: () => Date.now() })

/**
 * The shared music model list. `enabled: false` reads nothing (a visitor, or a control that is not shown yet).
 * Any number of these on a page share one read.
 */
export function useMusicModels(enabled = true, store: MusicModelsStore = musicModels): MusicModelsSnapshot & { reload: () => void } {
    const snapshot = useSyncExternalStore(store.subscribe, store.getSnapshot, store.getSnapshot)
    useEffect(() => { if (enabled) void store.load() }, [enabled, store, snapshot.accountKey])
    return { ...snapshot, reload: () => { void store.refresh() } }
}
