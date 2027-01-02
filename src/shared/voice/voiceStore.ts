/**
 * Voice data shared by every screen that shows voices: the voice picker,
 * Voice Studio, the call setup and the settings page.
 *
 * Two kinds of data, each read once and kept for the tab:
 *
 * - **The voice context** (`GET /voices/context`): capabilities, every saved
 *   voice with its catalog entry and whether it can be used, the voices a
 *   screen opened on, the preview lines and the previews left. One read per
 *   scope; a screen that opens while it is fresh reads nothing, and after
 *   that it is revalidated with its version (a 304 when nothing changed).
 * - **Catalog lists** (`GET /voices/catalog`): one list per set of filters,
 *   with every page loaded so far. A list stays as it was while something
 *   else is on top of it (an editor, the other side of the picker), so coming
 *   back shows the same rows; when it is no longer fresh its first page is
 *   revalidated with its version, and an unchanged list keeps all its pages.
 *
 * A **scope** is who the answers are for. The account scope serves every
 * screen but one: a call setup reads in the scope of its chat
 * (`callSessionId`), where "can this voice take a call" uses that chat's
 * language, exactly as the call start will.
 *
 * It describes; it never authorises. The server judges a voice again when it
 * is used.
 */
import { useCallback, useEffect, useSyncExternalStore } from 'react'
import { apiService } from '@/infrastructure/api'
import { authSession } from '@/infrastructure/api/authSession'
import { mediaSelectionSync, type SelectionSync } from '@/shared/ai/mediaSelectionSync'
import type { CatalogPage, CatalogQuery, CatalogVoice, SavedVoice, VoiceContext, VoiceContextQuery } from '@/shared/types'
import { CATALOG_KEYS_PER_REQUEST } from './voiceCatalog'

/**
 * How long voice data is used without asking the server whether it changed. The same window as the model context:
 * long enough that opening two screens in a row costs one read, short enough that a change made elsewhere shows soon.
 */
export const VOICE_DATA_FRESH_MS = 30_000

/**
 * Catalog lists kept per scope. What it protects is the tab's memory: each list holds every page loaded for one set
 * of filters, and typing in the search makes a new list per pause. The lists shown longest ago are dropped first and
 * are read again if they are shown again; no row of a list on screen is ever dropped.
 */
export const CATALOG_LISTS_KEPT = 12

/**
 * Call scopes kept besides the account's. Memory again: each holds its own copy of the saved voices, judged for one
 * chat. A scope that no screen is showing is dropped when this many newer ones exist, and read again on demand.
 */
export const CALL_SCOPES_KEPT = 4

/** Who the answers are for: the account, or a call that would start in one chat. */
export interface VoiceScope {
    callSessionId?: number | null
    /** The chat's workspace (a chat is read through its workspace). */
    workspaceId?: string | null
}

/** One catalog list: its filters, and the workspace a `recommended_for` card is read through. */
export interface CatalogListQuery {
    query: CatalogQuery
    workspaceId?: string | null
}

export type VoiceContextStatus = 'idle' | 'loading' | 'ready' | 'failed'

export interface VoiceContextSnapshot {
    /** Null until the first read lands. */
    context: VoiceContext | null
    status: VoiceContextStatus
    /** A read is under way (the first one, or a revalidation of what is shown). */
    reading: boolean
    /** The last read failed; with a context held, that one is still shown. */
    failed: boolean
    saved: readonly SavedVoice[]
    /** The catalog entry of a voice this scope has seen (a saved voice's, one asked for, or a catalog row). */
    voice: (voiceKey: string | null | undefined) => CatalogVoice | null
}

/** `recommendation`: the card of `recommended_for` cannot be recommended for here. */
export type CatalogListError = 'unavailable' | 'failed' | 'recommendation'

export interface CatalogListSnapshot {
    items: readonly CatalogVoice[]
    nextCursor: string | null
    /** The first page has not arrived yet. */
    loading: boolean
    loadingMore: boolean
    /** Null once a page landed; a failed "load more" keeps the rows and says so in `moreFailed`. */
    error: CatalogListError | null
    moreFailed: boolean
    /** The first page arrived at least once. */
    loaded: boolean
}

type VoiceApi = Pick<typeof apiService, 'getVoiceContext' | 'listVoiceCatalog'> & { withWorkspace?: (workspaceId: string) => VoiceApi }

export interface VoiceStoreDeps {
    api: VoiceApi
    sync?: SelectionSync
    session: { getSnapshot(): { accountKey: string | null; sessionPhase: string }; subscribe(listener: () => void): () => void }
    now: () => number
}

interface ListState {
    query: CatalogQuery
    workspaceId: string | null
    /** The first page as the server answered it: its version revalidates the list. */
    first: CatalogPage | null
    items: CatalogVoice[]
    nextCursor: string | null
    fetchedAt: number
    stale: boolean
    reading: Promise<void> | null
    readingMore: boolean
    error: CatalogListError | null
    moreFailed: boolean
    /** Bumped when the first page is replaced: a "load more" of the list before it is dropped. */
    generation: number
    used: number
    snapshot: CatalogListSnapshot | null
}

interface ScopeState {
    scope: VoiceScope
    context: VoiceContext | null
    fetchedAt: number
    /** Bumped by every invalidation: a read that began before one leaves the scope stale. */
    dirty: number
    stale: boolean
    /** `keys` null: the request has not gone out yet, and will name everything asked for by then. */
    reading: { promise: Promise<void>; keys: ReadonlySet<string> | null } | null
    failed: boolean
    items: Map<string, CatalogVoice>
    /** Keys asked for that the catalog does not have: never asked for again until something changes. */
    absent: Set<string>
    /** The voices screens opened on, with when each was last asked for. */
    asked: Map<string, number>
    lists: Map<string, ListState>
    watchers: number
    used: number
    snapshot: VoiceContextSnapshot | null
}

const NO_SAVED: readonly SavedVoice[] = Object.freeze([])
const EMPTY_LIST: CatalogListSnapshot = Object.freeze({
    items: Object.freeze([]) as readonly CatalogVoice[], nextCursor: null, loading: false, loadingMore: false, error: null, moreFailed: false, loaded: false,
})

export function voiceScopeKey(scope: VoiceScope | null | undefined): string {
    const sessionId = scope?.callSessionId
    return typeof sessionId === 'number' && Number.isInteger(sessionId) && sessionId > 0 ? `call:${scope?.workspaceId ?? ''}:${sessionId}` : ''
}

/** One list is one set of filters, whatever order they were written in. */
export function catalogListKey(list: CatalogListQuery): string {
    const entries = Object.entries(list.query)
        .filter(([, value]) => value !== undefined && value !== null && value !== '' && !(Array.isArray(value) && value.length === 0))
        .map(([key, value]) => [key, Array.isArray(value) ? [...value].sort() : value] as const)
        .sort(([a], [b]) => a.localeCompare(b))
    return JSON.stringify([list.query.recommended_for ? list.workspaceId ?? null : null, entries])
}

function statusOf(error: unknown): number | null {
    const status = (error as { status?: unknown } | null)?.status
    return typeof status === 'number' ? status : null
}

function appendUnique(current: CatalogVoice[], next: readonly CatalogVoice[]): CatalogVoice[] {
    const seen = new Set(current.map(item => item.voice_key))
    const added = next.filter((item) => {
        if (seen.has(item.voice_key)) return false
        seen.add(item.voice_key)
        return true
    })
    return added.length > 0 ? [...current, ...added] : current
}

function cleanKeys(keys: readonly (string | null | undefined)[]): string[] {
    return [...new Set(keys.map(key => (typeof key === 'string' ? key.trim() : '')).filter(Boolean))]
}

export function createVoiceStore(deps: VoiceStoreDeps) {
    const listeners = new Set<() => void>()
    /** The account the data belongs to; null while signed out. */
    let accountKey = owner()
    /** Bumped when the account changes: every answer that started before it is dropped. */
    let epoch = 0
    /** What `useSyncExternalStore` watches: bumped by every change. */
    let revision = 0
    let tick = 0
    const scopes = new Map<string, ScopeState>()
    // Followed for the life of the store, not only while a screen is mounted: data read for one account is dropped
    // the moment that account signs out, whether or not anything is showing it.
    deps.session.subscribe(syncAccount)

    function signedIn(): boolean { return deps.session.getSnapshot().sessionPhase === 'authenticated' }
    function owner(): string | null { return signedIn() ? deps.session.getSnapshot().accountKey : null }

    function emit(): void {
        revision += 1
        for (const listener of listeners) listener()
    }

    function changed(state: ScopeState, list?: ListState): void {
        state.snapshot = null
        if (list) list.snapshot = null
        emit()
    }

    function syncAccount(): void {
        const current = owner()
        if (current === accountKey) return
        accountKey = current
        epoch += 1
        // The scopes themselves stay for the screens watching them; what they held belonged to the other account.
        for (const [key, state] of scopes) {
            if (state.watchers === 0) { scopes.delete(key); continue }
            Object.assign(state, {
                context: null, fetchedAt: 0, stale: false, reading: null, failed: false, snapshot: null,
                items: new Map(), absent: new Set(), asked: new Map(), lists: new Map(),
            } satisfies Partial<ScopeState>)
        }
        emit()
    }

    function scopeState(scope: VoiceScope | null | undefined): ScopeState {
        const key = voiceScopeKey(scope)
        let state = scopes.get(key)
        if (!state) {
            state = {
                scope: key ? { callSessionId: scope?.callSessionId ?? null, workspaceId: scope?.workspaceId ?? null } : {},
                context: null, fetchedAt: 0, dirty: 0, stale: false, reading: null, failed: false,
                items: new Map(), absent: new Set(), asked: new Map(), lists: new Map(), watchers: 0, used: 0, snapshot: null,
            }
            scopes.set(key, state)
        }
        state.used = ++tick
        dropIdleScopes(key)
        return state
    }

    function dropIdleScopes(keep: string): void {
        const idle = [...scopes].filter(([key, state]) => key !== '' && key !== keep && state.watchers === 0 && !state.reading)
        idle.sort(([, a], [, b]) => a.used - b.used)
        while (idle.length > CALL_SCOPES_KEPT) scopes.delete(idle.shift()![0])
    }

    /** The client a scope reads through: a chat is read through its workspace. */
    function clientFor(scope: VoiceScope, workspaceId: string | null = null): VoiceApi {
        const workspace = (voiceScopeKey(scope) ? scope.workspaceId : null) ?? workspaceId
        return workspace && typeof deps.api.withWorkspace === 'function' ? deps.api.withWorkspace(workspace) : deps.api
    }

    function remember(state: ScopeState, voices: readonly CatalogVoice[]): void {
        for (const voice of voices) {
            state.items.set(voice.voice_key, voice)
            state.absent.delete(voice.voice_key)
        }
    }

    // --- the context --------------------------------------------------------------------------

    function contextQuery(state: ScopeState): VoiceContextQuery {
        // One request names at most this many voices (the server's bound): the ones asked for longest ago are left
        // out, and what was read of them before stays as it was.
        const asked = [...state.asked].sort(([, a], [, b]) => b - a).slice(0, CATALOG_KEYS_PER_REQUEST).map(([key]) => key)
        return { keys: asked, callSessionId: state.scope.callSessionId ?? null }
    }

    function readContext(state: ScopeState): Promise<void> {
        const started = epoch
        // The request goes out on the next microtask: every screen that mounts in the same commit (a picker and the
        // list inside it) has asked by then, so their voices travel in one request instead of one each.
        const reading: NonNullable<ScopeState['reading']> = { promise: Promise.resolve(), keys: null }
        let dirtyBefore = state.dirty
        reading.promise = Promise.resolve()
            .then(() => {
                // The account changed before the request left: nothing is asked in its name with what this one held.
                if (epoch !== started) return null
                dirtyBefore = state.dirty
                const query = contextQuery(state)
                reading.keys = new Set(query.keys ?? [])
                return clientFor(state.scope).getVoiceContext(state.context ?? undefined, query)
            })
            .then((context) => {
                if (epoch !== started || context === null) return
                state.context = context
                state.fetchedAt = deps.now()
                state.stale = state.dirty !== dirtyBefore
                state.failed = false
                for (const key of reading.keys ?? []) state.items.delete(key)
                remember(state, context.saved.flatMap(saved => (saved.voice ? [saved.voice] : [])))
                remember(state, context.voices)
                for (const key of reading.keys ?? []) if (!state.items.has(key)) state.absent.add(key)
            }, () => {
                if (epoch !== started) return
                state.failed = true
            })
            .finally(() => {
                if (epoch !== started) return
                state.reading = null
                changed(state)
            })
        state.reading = reading
        changed(state)
        return reading.promise
    }

    function loadContext(scope: VoiceScope | null | undefined, keys: readonly (string | null | undefined)[] = [], force = false): Promise<void> {
        syncAccount()
        if (!signedIn()) return Promise.resolve()
        const state = scopeState(scope)
        const wanted = cleanKeys(keys)
        for (const key of wanted) state.asked.set(key, ++tick)
        if (force) {
            state.dirty += 1
            state.stale = true
        }
        const unknown = wanted.filter(key => !state.items.has(key) && !state.absent.has(key))
        if (state.reading) {
            // The read under way answers this too, unless it started before a change or does not name these voices.
            const named = state.reading.keys
            if (!force && (named === null || unknown.every(key => named.has(key)))) return state.reading.promise
            return state.reading.promise.then(() => loadContext(scope, keys))
        }
        const fresh = state.context !== null && !state.stale && deps.now() - state.fetchedAt < VOICE_DATA_FRESH_MS
        if (fresh && unknown.length === 0) return Promise.resolve()
        return readContext(state)
    }

    function contextSnapshot(scope: VoiceScope | null | undefined): VoiceContextSnapshot {
        const state = scopes.get(voiceScopeKey(scope))
        if (!state) return IDLE_CONTEXT
        if (!state.snapshot) {
            const items = state.items
            state.snapshot = {
                context: state.context,
                status: state.context ? 'ready' : state.reading ? 'loading' : state.failed ? 'failed' : 'idle',
                reading: state.reading !== null,
                failed: state.failed,
                saved: state.context?.saved ?? NO_SAVED,
                voice: key => (key ? items.get(key) ?? null : null),
            }
        }
        return state.snapshot
    }

    // --- catalog lists ------------------------------------------------------------------------

    function listState(state: ScopeState, list: CatalogListQuery): ListState {
        const key = catalogListKey(list)
        let entry = state.lists.get(key)
        if (!entry) {
            entry = {
                query: list.query, workspaceId: list.workspaceId ?? null, first: null, items: [], nextCursor: null, fetchedAt: 0, stale: false,
                reading: null, readingMore: false, error: null, moreFailed: false, generation: 0, used: 0, snapshot: null,
            }
            state.lists.set(key, entry)
            const idle = [...state.lists].filter(([other, value]) => other !== key && !value.reading && !value.readingMore)
            idle.sort(([, a], [, b]) => a.used - b.used)
            while (state.lists.size > CATALOG_LISTS_KEPT && idle.length > 0) state.lists.delete(idle.shift()![0])
        }
        entry.used = ++tick
        return entry
    }

    function readList(state: ScopeState, entry: ListState): Promise<void> {
        const started = epoch
        const held = entry.first ?? undefined
        const promise = Promise.resolve()
            .then(() => clientFor(state.scope, entry.query.recommended_for ? entry.workspaceId : null)
                .listVoiceCatalog(entry.query, null, { callSessionId: state.scope.callSessionId ?? null, held }))
            .then((page) => {
                if (epoch !== started) return
                // The same page object means "not modified": every page loaded so far is still the list.
                if (page !== held) {
                    entry.first = page
                    entry.items = appendUnique([], page.items)
                    entry.nextCursor = page.next_cursor
                    entry.generation += 1
                    entry.readingMore = false
                    entry.moreFailed = false
                }
                entry.fetchedAt = deps.now()
                entry.stale = false
                entry.error = null
                remember(state, page.items)
            }, (error: unknown) => {
                if (epoch !== started) return
                const status = statusOf(error)
                entry.error = entry.query.recommended_for && (status === 422 || status === 404) ? 'recommendation' : status === 404 ? 'unavailable' : 'failed'
            })
            .finally(() => {
                if (epoch !== started) return
                entry.reading = null
                changed(state, entry)
            })
        entry.reading = promise
        changed(state, entry)
        return promise
    }

    function loadList(scope: VoiceScope | null | undefined, list: CatalogListQuery, force = false): Promise<void> {
        syncAccount()
        if (!signedIn()) return Promise.resolve()
        const state = scopeState(scope)
        const entry = listState(state, list)
        if (entry.reading) return entry.reading
        const fresh = entry.first !== null && !entry.stale && entry.error === null && deps.now() - entry.fetchedAt < VOICE_DATA_FRESH_MS
        if (!force && fresh) return Promise.resolve()
        return readList(state, entry)
    }

    function loadMore(scope: VoiceScope | null | undefined, list: CatalogListQuery): Promise<void> {
        syncAccount()
        const state = scopes.get(voiceScopeKey(scope))
        const entry = state?.lists.get(catalogListKey(list))
        if (!state || !entry || !signedIn()) return Promise.resolve()
        const cursor = entry.nextCursor
        if (!cursor || entry.reading || entry.readingMore) return Promise.resolve()
        const started = epoch
        const generation = entry.generation
        entry.readingMore = true
        entry.moreFailed = false
        entry.used = ++tick
        changed(state, entry)
        return Promise.resolve()
            .then(() => clientFor(state.scope, entry.query.recommended_for ? entry.workspaceId : null)
                .listVoiceCatalog(entry.query, cursor, { callSessionId: state.scope.callSessionId ?? null }))
            .then((page) => {
                if (epoch !== started || entry.generation !== generation) return
                entry.items = appendUnique(entry.items, page.items)
                entry.nextCursor = page.next_cursor
                remember(state, page.items)
            }, () => {
                if (epoch !== started || entry.generation !== generation) return
                entry.moreFailed = true
            })
            .finally(() => {
                if (epoch !== started || entry.generation !== generation) return
                entry.readingMore = false
                changed(state, entry)
            })
    }

    function listSnapshot(scope: VoiceScope | null | undefined, list: CatalogListQuery | null): CatalogListSnapshot {
        const entry = list ? scopes.get(voiceScopeKey(scope))?.lists.get(catalogListKey(list)) : undefined
        if (!entry) return EMPTY_LIST
        if (!entry.snapshot) {
            entry.snapshot = {
                items: entry.items,
                nextCursor: entry.nextCursor,
                loading: entry.first === null && entry.reading !== null,
                loadingMore: entry.readingMore,
                error: entry.first === null || entry.error === 'recommendation' ? entry.error : null,
                // A failed revalidation of a list on screen says nothing: its rows stay, and the next load asks again.
                moreFailed: entry.moreFailed,
                loaded: entry.first !== null,
            }
        }
        return entry.snapshot
    }

    // Only signal a change between tabs. Each tab reads its own authenticated context.
    function invalidateLocal(): void {
        syncAccount()
        for (const state of scopes.values()) {
            state.absent.clear()
            for (const entry of state.lists.values()) entry.stale = true
            if (state.watchers > 0 && listeners.size > 0) {
                void loadContext(state.scope, [], true)
            } else {
                state.dirty += 1
                state.stale = true
            }
        }
    }
    deps.sync?.listen(invalidateLocal)

    return {
        subscribe(listener: () => void): () => void {
            listeners.add(listener)
            return () => { listeners.delete(listener) }
        },
        getRevision(): number { return revision },
        accountKey(): string | null { return accountKey },

        /** A screen is showing this scope: it is kept, and revalidated when something changes. Returns the release. */
        watch(scope: VoiceScope | null | undefined): () => void {
            const state = scopeState(scope)
            state.watchers += 1
            let released = false
            return () => {
                if (released) return
                released = true
                state.watchers = Math.max(0, state.watchers - 1)
                // A new turn can change the language before the next call. Keep
                // one read across steps in this dialog, never a previous call’s
                // verdict. Effects switching keys resubscribe in the same commit.
                const key = voiceScopeKey(scope)
                if (key && state.watchers === 0) queueMicrotask(() => {
                    if (state.watchers === 0 && scopes.get(key) === state) scopes.delete(key)
                })
            }
        },

        context: contextSnapshot,
        /**
         * Reads the context unless the one held is fresh and already describes `keys` (the voices a screen opens on).
         * Never rejects: the snapshot says how it went.
         */
        load(scope?: VoiceScope | null, keys: readonly (string | null | undefined)[] = []): Promise<void> { return loadContext(scope, keys) },
        /** Asks the server again now (a retry). */
        refresh(scope?: VoiceScope | null, keys: readonly (string | null | undefined)[] = []): Promise<void> { return loadContext(scope, keys, true) },

        list: listSnapshot,
        /** Reads a list's first page unless it is held and fresh; a held list is revalidated, and keeps its pages if unchanged. */
        loadList(scope: VoiceScope | null | undefined, list: CatalogListQuery): Promise<void> { return loadList(scope, list) },
        retryList(scope: VoiceScope | null | undefined, list: CatalogListQuery): Promise<void> { return loadList(scope, list, true) },
        loadMore,

        /**
         * Something changed what voices there are or who can use them (a saved voice was written or removed, a plan
         * changed, root edited the catalog): nothing held is trusted until the server is asked again. Scopes on
         * screen are asked now; the others when they are next shown.
         */
        invalidate(): void {
            invalidateLocal()
            deps.sync?.publish()
        },
    }
}

const IDLE_CONTEXT: VoiceContextSnapshot = Object.freeze({
    context: null, status: 'idle' as const, reading: false, failed: false, saved: NO_SAVED, voice: () => null,
})

export type VoiceStore = ReturnType<typeof createVoiceStore>

export const voiceStore = createVoiceStore({ api: apiService, session: authSession, now: () => Date.now(), sync: mediaSelectionSync('voice') })

export interface UseVoiceContextOptions {
    /** `false` reads nothing (a picker that is closed). */
    enabled?: boolean
    /** A linked call pick may have just been edited in the separate Voice Studio tab. */
    refreshOnReturn?: boolean
    scope?: VoiceScope | null
    /** Voices this screen opens on besides the saved ones (the current voice, the one it plays as). */
    keys?: readonly (string | null | undefined)[]
    store?: VoiceStore
}

/**
 * The shared voice context of a scope. Any number of these on a page share one read; a screen that mounts while the
 * context is fresh reads nothing. Coming back to the tab revalidates it once it is no longer fresh.
 */
export function useVoiceContext({ enabled = true, refreshOnReturn = false, scope = null, keys = [], store = voiceStore }: UseVoiceContextOptions = {}): VoiceContextSnapshot & { reload: () => void } {
    useSyncExternalStore(store.subscribe, store.getRevision, store.getRevision)
    const scopeKey = voiceScopeKey(scope)
    const keySignature = cleanKeys(keys).sort().join(',')
    const account = store.accountKey()
    const callSessionId = scopeKey ? scope?.callSessionId ?? null : null
    const workspaceId = scopeKey ? scope?.workspaceId ?? null : null

    useEffect(() => {
        if (!enabled) return
        const target: VoiceScope = { callSessionId, workspaceId }
        const wanted = keySignature ? keySignature.split(',') : []
        const release = store.watch(target)
        const read = () => refreshOnReturn ? store.refresh(target, wanted) : store.load(target, wanted)
        void read()
        const revalidate = () => { if (document.visibilityState !== 'hidden') void read() }
        window.addEventListener('focus', revalidate)
        document.addEventListener('visibilitychange', revalidate)
        return () => {
            release()
            window.removeEventListener('focus', revalidate)
            document.removeEventListener('visibilitychange', revalidate)
        }
    }, [enabled, refreshOnReturn, store, account, callSessionId, workspaceId, keySignature])

    const reload = useCallback(() => {
        void store.refresh({ callSessionId, workspaceId }, keySignature ? keySignature.split(',') : [])
    }, [store, callSessionId, workspaceId, keySignature])
    return { ...store.context(scope), reload }
}

export interface UseCatalogListOptions {
    /** `false` reads nothing and keeps showing what is held (a list under an open editor). */
    enabled?: boolean
    scope?: VoiceScope | null
    store?: VoiceStore
}

/** One catalog list from the shared store. `list` null is "no list yet" (its filters are not settled). */
export function useCatalogList(list: CatalogListQuery | null, { enabled = true, scope = null, store = voiceStore }: UseCatalogListOptions = {}) {
    useSyncExternalStore(store.subscribe, store.getRevision, store.getRevision)
    const scopeKey = voiceScopeKey(scope)
    const listKey = list ? catalogListKey(list) : null
    const account = store.accountKey()
    const callSessionId = scopeKey ? scope?.callSessionId ?? null : null
    const workspaceId = scopeKey ? scope?.workspaceId ?? null : null
    const listJson = list ? JSON.stringify(list) : null

    useEffect(() => {
        if (!enabled || !listJson) return
        void store.loadList({ callSessionId, workspaceId }, JSON.parse(listJson) as CatalogListQuery)
    }, [enabled, store, account, callSessionId, workspaceId, listKey, listJson])

    const loadMore = useCallback(() => {
        if (listJson) void store.loadMore({ callSessionId, workspaceId }, JSON.parse(listJson) as CatalogListQuery)
    }, [store, callSessionId, workspaceId, listJson])
    const retry = useCallback(() => {
        if (listJson) void store.retryList({ callSessionId, workspaceId }, JSON.parse(listJson) as CatalogListQuery)
    }, [store, callSessionId, workspaceId, listJson])
    return { ...store.list(scope, list), loadMore, retry }
}
