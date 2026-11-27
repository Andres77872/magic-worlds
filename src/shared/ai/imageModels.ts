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

/**
 * How long a list is used without asking the server whether it changed. The same window as the model context:
 * long enough that opening two screens in a row costs one read, short enough that another tab's change shows soon.
 */
export const IMAGE_MODELS_FRESH_MS = 30_000

/** `unavailable`: image generation is switched off on this server. */
export type ImageModelsStatus = 'idle' | 'loading' | 'ready' | 'failed' | 'unavailable'

export interface ImageModelsSnapshot {
    accountKey: string | null
    /** Null until the first read lands. With a default being saved, it already reads as it will. */
    list: ImageProfileList | null
    status: ImageModelsStatus
    /** A change of default is on its way to the server. */
    saving: boolean
}

export interface ImageModelsDeps {
    api: Pick<typeof apiService, 'getImageProfiles' | 'setImagePreference'>
    session: { getSnapshot(): { accountKey: string | null; sessionPhase: string }; subscribe(listener: () => void): () => void }
    now: () => number
}

/** Profiles that can run now. */
export function runnableImageModels(list: ImageProfileList | null): ImageProfile[] {
    return (list?.items ?? []).filter(profile => profile.status === 'active' && profile.available)
}

export function createImageModelsStore(deps: ImageModelsDeps) {
    const listeners = new Set<() => void>()
    /** The account the list belongs to; null while signed out. */
    let accountKey = owner()
    /** Bumped when the account changes: every answer that started before it is dropped. */
    let epoch = 0
    let confirmed: ImageProfileList | null = null
    let fetchedAt = 0
    let stale = false
    let reading: Promise<void> | null = null
    let failure: 'failed' | 'unavailable' | null = null
    /** The default being saved: `undefined` when none is. */
    let pendingDefault: string | null | undefined
    /** Bumped by every confirmed write: a read that started before one must not put older state back. */
    let writes = 0
    let snapshot = build()
    // Followed for the life of the store, not only while a control is mounted: a list read for one account is
    // dropped the moment that account signs out, whether or not anything is showing it.
    deps.session.subscribe(syncAccount)

    function signedIn(): boolean { return deps.session.getSnapshot().sessionPhase === 'authenticated' }
    function owner(): string | null { return signedIn() ? deps.session.getSnapshot().accountKey : null }

    function build(): ImageModelsSnapshot {
        let list = confirmed
        if (list && pendingDefault !== undefined) {
            // What the list will read once the default is saved: the server's own order, on what is listed.
            const runnable = new Set(runnableImageModels(list).map(profile => profile.profile_id))
            const effective = [pendingDefault, list.system_default_profile_id].find(id => id && runnable.has(id)) ?? null
            list = { ...list, user_default_profile_id: pendingDefault, effective_default_profile_id: effective, default_problem: null }
        }
        return {
            accountKey, list, saving: pendingDefault !== undefined,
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
        stale = false
        reading = null
        failure = null
        pendingDefault = undefined
        emit()
        if (listeners.size > 0) void revalidate()
    }

    /** Reads the list unless a read is under way or the one held is still fresh. */
    function revalidate(force = false): Promise<void> {
        syncAccount()
        if (!signedIn()) return Promise.resolve()
        if (reading) return reading
        if (!force && !stale && confirmed && deps.now() - fetchedAt < IMAGE_MODELS_FRESH_MS) return Promise.resolve()
        const started = epoch
        const writesBefore = writes
        stale = false
        const run = deps.api.getImageProfiles(confirmed ?? undefined).then(list => {
            if (epoch !== started) return
            // A default was confirmed, or is being saved, since this read began: its answer is the newer list.
            if (writes === writesBefore && pendingDefault === undefined) confirmed = list
            fetchedAt = deps.now()
            failure = null
        }, (error: unknown) => {
            if (epoch !== started) return
            // 503: image generation is off here. Anything else is a read that can be tried again.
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
        getSnapshot(): ImageModelsSnapshot { return snapshot },

        /** Reads the list if none is held or the one held is no longer fresh. Never rejects: the snapshot says how it went. */
        load(): Promise<void> { return revalidate() },

        /** Asks the server again now (a retry, or after something changed the list). */
        refresh(): Promise<void> { return revalidate(true) },

        /** Something changed the image models (one was saved or archived): the next reader asks the server. */
        invalidate(): void {
            stale = true
            if (listeners.size > 0) void revalidate()
        },

        /** The list, for code that is about to generate: the one held, or the first read. Null when it cannot be read. */
        async current(): Promise<ImageProfileList | null> {
            syncAccount()
            if (!confirmed) await revalidate()
            return snapshot.list
        },

        /** A list the server just answered with (the answer to a write made elsewhere, such as root's console). */
        accept(list: ImageProfileList): void {
            syncAccount()
            confirmed = list
            fetchedAt = deps.now()
            failure = null
            writes += 1
            emit()
        },

        /**
         * Makes `profileId` the caller's default image model (`null`: follow the app's). Shown at once; the server's
         * answer replaces it. Rejects with the server's reason, and the previous default is shown again.
         */
        async setDefault(profileId: string | null): Promise<void> {
            syncAccount()
            const started = epoch
            pendingDefault = profileId
            emit()
            try {
                const list = await deps.api.setImagePreference(profileId)
                if (epoch !== started) return
                confirmed = list
                fetchedAt = deps.now()
                failure = null
                writes += 1
            } finally {
                if (epoch === started) {
                    if (pendingDefault === profileId) pendingDefault = undefined
                    emit()
                }
            }
        },
    }
}

export type ImageModelsStore = ReturnType<typeof createImageModelsStore>

export const imageModels = createImageModelsStore({ api: apiService, session: authSession, now: () => Date.now() })

/**
 * The shared image model list. `enabled: false` reads nothing (a control that is not shown yet). Any number of
 * these on a page share one read.
 */
export function useImageModels(enabled = true, store: ImageModelsStore = imageModels): ImageModelsSnapshot & { reload: () => void } {
    const snapshot = useSyncExternalStore(store.subscribe, store.getSnapshot, store.getSnapshot)
    useEffect(() => { if (enabled) void store.load() }, [enabled, store, snapshot.accountKey])
    return { ...snapshot, reload: () => { void store.refresh() } }
}
