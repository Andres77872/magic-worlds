/** Account defaults share ordering, conflict recovery and feedback. Each
 * document owns its projection, stored intent and eligibility rules. */
import type { SelectionSync } from './mediaSelectionSync'

export const MEDIA_FRESH_MS = 30_000
type Value = string | null

export interface SelectionSession {
    getSnapshot(): { accountKey: string | null; sessionPhase: string; authEpoch?: number }
    subscribe(listener: () => void): () => void
}

export interface MediaNotice {
    id: number
    source?: string
    value: Value
    kind: 'saved' | 'failed' | 'conflict' | 'undoFailed'
    previous?: Value
    undo?: () => void
    reapply?: () => void
    dismiss: () => void
}

export interface MediaSnapshot<List> {
    accountKey: string | null
    /** Tab-local generation. A fresh login by the same account also retires a review. */
    sessionEpoch: number
    /** Display value only. Do not prepare paid work from an outstanding choice. */
    list: List | null
    confirmed: List | null
    status: 'idle' | 'loading' | 'ready' | 'failed' | 'unavailable'
    saving: boolean
    refreshFailed: boolean
    notice?: MediaNotice
}

interface Options<List> {
    session: SelectionSession
    sync?: SelectionSync
    now: () => number
    read: (held?: List) => Promise<List>
    write: (value: Value, version?: string) => Promise<List>
    preview: (list: List, value: Value) => List
    intent: (list: List) => Value | undefined
    /** Identity of the runnable target. Changes retire a pending undo/reapply. */
    destination: (list: List, value: string) => string | undefined
}

type MediaList = { selection?: { preference_version: string } }
const conflict = () => Object.assign(new Error('Preference changed.'), { code: 'PREFERENCE_CHANGED' })

export function createMediaSelectionStore<List extends MediaList>(options: Options<List>) {
    const listeners = new Set<() => void>()
    // One project (the configured API) per tab. A new login, even by the
    // same user, retires this queue. A token rotation retains the login.
    let { accountKey, authEpoch } = owner()
    let epoch = 0
    let confirmed: List | null = null
    let fetchedAt = 0
    let stale = false
    let reading: Promise<void> | null = null
    let writing: Promise<void> | null = null
    let failure: 'failed' | 'unavailable' | null = null
    let pending: Value | undefined
    let before: Value | undefined
    let returnTarget: Value | undefined
    const reconciledConflict = conflict()
    let notice: MediaNotice | undefined
    let writes = 0
    let invalidations = 0
    let snapshot = build()
    options.session.subscribe(syncAccount)
    options.sync?.listen(invalidate)

    function owner() {
        const session = options.session.getSnapshot()
        return { accountKey: session.sessionPhase === 'authenticated' ? session.accountKey : null, authEpoch: session.authEpoch }
    }

    function build(): MediaSnapshot<List> {
        return {
            accountKey, sessionEpoch: epoch, confirmed, saving: pending !== undefined, notice,
            list: confirmed && pending !== undefined ? options.preview(confirmed, pending) : confirmed,
            status: confirmed ? 'ready' : failure ?? (reading ? 'loading' : 'idle'),
            refreshFailed: !!confirmed && stale,
        }
    }

    function emit() {
        snapshot = build()
        for (const listener of listeners) listener()
    }

    function syncAccount() {
        const next = owner()
        if (next.accountKey === accountKey && next.authEpoch === authEpoch) return
        accountKey = next.accountKey
        authEpoch = next.authEpoch
        epoch += 1
        confirmed = null
        fetchedAt = 0
        stale = false
        reading = writing = null
        failure = null
        notice = undefined
        pending = before = returnTarget = undefined
        emit()
        if (listeners.size) void revalidate()
    }

    function remember(list: List) {
        // A legacy first read is supported. A mixed deployment cannot remove
        // the checks from an already negotiated document.
        if (confirmed?.selection && !list.selection) throw new Error('Selection version changed.')
        if (confirmed && (confirmed.selection?.preference_version !== list.selection?.preference_version
            || options.intent(confirmed) !== options.intent(list))) notice = undefined
        if (notice && confirmed && (destination(confirmed, notice.value) !== destination(list, notice.value)
            || destination(confirmed, notice.previous) !== destination(list, notice.previous))) notice = undefined
        confirmed = list
        fetchedAt = options.now()
        failure = null
        stale = false
    }

    function readFailed(error: unknown) {
        stale = true
        notice = undefined
        failure = (error as { status?: unknown } | null)?.status === 503 ? 'unavailable' : 'failed'
    }

    function revalidate(force = false): Promise<void> {
        syncAccount()
        if (!accountKey) return Promise.resolve()
        if (reading) return reading
        if (writing) {
            if (force) invalidations += 1
            return writing.catch(() => {})
        }
        if (!force && !stale && confirmed && options.now() - fetchedAt < MEDIA_FRESH_MS) return Promise.resolve()
        const started = epoch
        const run = options.read(confirmed ?? undefined).then(list => {
            syncAccount()
            if (epoch === started && reading === run) remember(list)
        }).catch((error: unknown) => {
            if (epoch === started && reading === run) readFailed(error)
        }).finally(() => {
            if (epoch !== started || reading !== run) return
            reading = null
            emit()
        })
        reading = run
        if (!confirmed) emit()
        return run
    }

    function invalidate() {
        syncAccount()
        if (!accountKey || (!confirmed && !reading && !writing)) return
        invalidations += 1
        stale = true
        notice = undefined
        reading = null
        emit()
        if (listeners.size && !writing) void revalidate(true)
    }

    function destination(list: List, value: Value | undefined) {
        return value == null ? value : options.destination(list, value)
    }

    function canApply(value: Value, expected: Value | undefined) {
        return !!confirmed && !stale && expected !== undefined && destination(confirmed, value) === expected
    }

    function feedback(id: number, value: Value, kind: MediaNotice['kind'], requested: Value | undefined, source?: string): MediaNotice {
        const previous = before
        const restore = returnTarget
        const active = () => {
            syncAccount()
            return notice?.id === id
        }
        const apply = (target: Value, undo: boolean) => {
            if (!active() || !canApply(target, undo ? restore : requested)) return
            void choose(target, undo, source).catch(() => { /* The current document reports the failure. */ })
        }
        return {
            id, kind, value, previous, source,
            dismiss() { if (active()) { notice = undefined; emit() } },
            undo: kind === 'saved' && previous !== undefined && previous !== value && canApply(previous, restore)
                ? () => apply(previous, true) : undefined,
            reapply: (kind === 'conflict' || kind === 'failed') && canApply(value, requested)
                && confirmed?.selection && options.intent(confirmed) !== value
                ? () => apply(value, false) : undefined,
        }
    }

    // Signals received during a PUT cannot be satisfied by its response, or
    // by a GET already in flight. Only a fresh read can verify the new base.
    async function reconcile(started: number) {
        while (started === epoch) {
            const stamp = invalidations
            try {
                const list = await options.read(confirmed ?? undefined)
                syncAccount()
                if (started !== epoch) return
                if (stamp !== invalidations) continue
                remember(list)
                return
            } catch (error) {
                if (started === epoch) readFailed(error)
                throw error
            }
        }
    }

    function choose(value: Value, undo = false, source?: string): Promise<void> {
        syncAccount()
        if (!accountKey || !confirmed) return Promise.reject(new Error('Load the account selection first.'))
        const started = epoch
        const serial = ++writes
        const previous = writing
        const stamp = invalidations
        const requested = destination(confirmed, value)
        if (!previous) {
            before = options.intent(confirmed)
            returnTarget = destination(confirmed, before)
        }
        reading = null
        pending = value
        notice = undefined
        // A validation refusal did not write anything. The next distinct
        // edit can still use its original base. An uncertain outcome or a
        // conflict stops the chain until the user explicitly reapplies it.
        const send = async () => {
            if (previous) {
                try { await previous } catch (error) {
                    if ((error as { status?: unknown } | null)?.status !== 422) throw error
                }
            }
            syncAccount()
            if (started !== epoch || !confirmed) return
            // An earlier acknowledgement can change the catalog underneath
            // a queued choice. Never apply it to a different destination.
            if (confirmed.selection && (stale || destination(confirmed, value) !== requested)) throw conflict()
            const base = confirmed
            const answer = await options.write(value, base.selection?.preference_version)
            syncAccount()
            if (started !== epoch) return
            if (answer.selection && (options.intent(answer) !== value || destination(answer, value) !== requested)) throw conflict()
            remember(answer)
            options.sync?.publish()
            if (stamp !== invalidations) {
                await reconcile(started)
                if (started !== epoch) return
                if (answer.selection?.preference_version !== confirmed.selection?.preference_version) throw reconciledConflict
            }
            if (serial !== writes) emit() // Keep the later projection over the new base.
        }
        const run = send().then(() => {
            if (started !== epoch || serial !== writes) return
            pending = undefined
            writing = null
            if (!undo) notice = feedback(serial, value, 'saved', requested, source)
            emit()
        }, async (error: unknown) => {
            if (started === epoch && serial === writes) {
                const base = confirmed?.selection?.preference_version
                let changed = (error as { code?: unknown } | null)?.code === 'PREFERENCE_CHANGED'
                if (error !== reconciledConflict || stale) {
                    stale = true
                    try {
                        await reconcile(started)
                        if (base && base !== confirmed?.selection?.preference_version) changed = true
                    } catch { /* Keep the last confirmation visible, but block spending. */ }
                }
                if (started === epoch && serial === writes) {
                    pending = undefined
                    writing = null
                    notice = feedback(serial, value, changed ? 'conflict' : undo ? 'undoFailed' : 'failed', requested, source)
                    emit()
                }
            }
            throw error
        })
        writing = run
        emit()
        return run
    }

    /** Only the originating control of the final intent can announce a result. */
    async function pick(value: Value, options: {
        source?: string
        onSaved?: (value: Value, previous?: Value) => void
        onNotSaved?: () => void
    } = {}) {
        const run = choose(value, false, options.source)
        const serial = writes
        await run.catch(() => {})
        syncAccount()
        const result = snapshot.notice
        if (!result || result.id !== serial || result.kind === 'conflict') return undefined
        if (result.kind === 'saved') {
            options.onSaved?.(value, result.previous)
            return true
        }
        options.onNotSaved?.()
        return result.reapply ? undefined : false
    }

    return {
        subscribe(listener: () => void) {
            listeners.add(listener)
            return () => { listeners.delete(listener) }
        },
        getSnapshot: () => snapshot,
        load: () => revalidate(),
        refresh: () => revalidate(true),
        invalidate,
        async current(reviewed?: MediaSnapshot<List>): Promise<List | null> {
            syncAccount()
            if (reviewed && (reviewed.sessionEpoch !== epoch || reviewed.accountKey !== accountKey)) return null
            const started = epoch
            if (pending !== undefined) return null
            if (!confirmed || stale) await revalidate()
            if (started !== epoch || pending !== undefined || (stale && confirmed?.selection)) return null
            return confirmed
        },
        choose, pick,
    }
}
