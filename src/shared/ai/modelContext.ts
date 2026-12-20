/**
 * The model context, held once per account and shared by every model control.
 *
 * One document says what each activity can use and what it is on
 * (`GET /llm/context`). Controls read it from here; none fetches for itself.
 * A pick is shown at once and confirmed by the server, which answers with the
 * new document. The server stays the judge: what is shown here decides what a
 * control displays, never what a request is allowed to run on.
 */
import { ApiError, apiService } from '@/infrastructure/api'
import { MODEL_CONTEXT_CHANGED_EVENT } from '@/infrastructure/api/aiContext'
import { authSession } from '@/infrastructure/api/authSession'
import type { LlmFeature } from '@/shared/types/llm.types'
import type { AiActivity, AiChoiceSource, AiContext, AiPick, AiProblem } from '@/shared/types/aiContext.types'

/**
 * How long a read is reused before the next control that mounts asks again.
 * It bounds requests, not correctness: a document past this age is still shown
 * while it is revalidated, and an unchanged one costs a 304 with no body.
 */
export const MODEL_CONTEXT_FRESH_MS = 30_000

/**
 * Waits before repeating a request the server did not answer (no connection,
 * a 5xx, 408, 429). After the last one the store stops asking until the tab
 * regains focus or the network returns, so a dead connection is not hammered.
 */
export const RETRY_DELAYS_MS = [1_000, 2_000, 4_000]

export type SavingKey = LlmFeature | 'default'

export interface ModelContextSnapshot {
    accountKey: string
    /** Changes on a new login, even when the account is the same. */
    sessionEpoch?: number
    /** Last answer, without optimistic picks. */
    confirmed?: AiContext | null
    /** What controls show: the last confirmed document, with picks still on their way applied. Null until a read lands. */
    context: AiContext | null
    /** `loading`: no document yet. `unavailable`: no document, and the read failed. */
    status: 'loading' | 'ready' | 'unavailable'
    /** The last request was not answered. What is shown is the last known state. */
    offline: boolean
    /** Activities (and the default) with a pick on its way to the server. */
    saving: ReadonlySet<SavingKey>
}

/** The app's own assignment as the settings routes read and write it (root only). */
interface AppAssignment {
    default_profile_id: string | null
    feature_profiles: Partial<Record<LlmFeature, string>>
    row_version: number
}

export interface ContextApi {
    getAiContext(held?: AiContext): Promise<AiContext>
    pickAiModel(feature: LlmFeature, profileId: string | null): Promise<AiContext>
    pickAiModelFor(features: readonly LlmFeature[], profileId: string | null): Promise<AiContext>
    pickAiRecommended(features: readonly LlmFeature[]): Promise<AiContext>
    pickAiDefault(profileId: string | null): Promise<AiContext>
    getLlmPreferences(): Promise<AppAssignment>
    saveLlmPreferences(payload: Omit<AppAssignment, 'row_version'>, version: number): Promise<unknown>
}

interface Session {
    getSnapshot(): { accountKey: string; authEpoch: number; sessionPhase: string }
    subscribe(listener: () => void): () => void
}

export interface ModelContextDeps {
    api: ContextApi
    session: Session
    now: () => number
    wait: (ms: number) => Promise<void>
    /** Calls back when the tab regains focus or the network returns; returns the unsubscribe. */
    onWake: (listener: () => void) => () => void
    /** Calls back when something other than a pick changed the models (a model saved or published, a refusal that says this view is old). */
    onChanged?: (listener: () => void) => void
}

/** There is no document and it could not be read: a request is built without one and the server decides. */
export class ModelContextUnavailableError extends Error {
    constructor() {
        super('The model context could not be read.')
        this.name = 'ModelContextUnavailableError'
    }
}

/** A coded rejection includes a missing price or platform connection, even on a 503. */
export function isRefusal(error: unknown): error is ApiError {
    return error instanceof ApiError && !!error.code && (
        (error.status >= 400 && error.status < 500 && error.status !== 408 && error.status !== 429)
        || error.code === 'CREDIT_TARIFF_UNAVAILABLE' || error.code === 'PLATFORM_CONNECTION_UNAVAILABLE'
    )
}

/** A pick that could not be saved because the server was not reached. The previous choice is still in force. */
export class PickNotSavedError extends Error {
    constructor() {
        super('The choice was not saved: the server could not be reached.')
        this.name = 'PickNotSavedError'
    }
}

/** A model as a stored choice; `null` is no choice of its own. */
export function toPick(profileId: string | null): AiPick {
    return profileId === null ? { kind: 'inherit' } : { kind: 'profile', profile_id: profileId }
}

/**
 * The document as it will read once the pending picks are saved. A prediction
 * for the moment between a click and the server's answer, which replaces it:
 * it follows the same order (own pick, then the default where the activity
 * follows one and is not set to the app's choice, then the app's choice) and
 * the fit the document already lists.
 */
export function withPendingPicks(context: AiContext, picks: ReadonlyMap<LlmFeature, AiPick>,
    pendingDefault?: string | null): AiContext {
    if (picks.size === 0 && pendingDefault === undefined) return context
    const models = new Map(context.models.map(model => [model.profile_id, model]))
    const defaultId = pendingDefault === undefined ? context.preferences.default_profile_id : pendingDefault
    const activities = context.activities.map((activity): AiActivity => {
        const own = picks.has(activity.feature)
        const asked = own ? picks.get(activity.feature) ?? toPick(null) : activity.pick
        // The app's choice is stored only where it differs from storing nothing: for an activity that follows a default.
        const pick: AiPick = asked.kind === 'recommended' && activity.user_choice !== 'any' ? toPick(null) : asked
        // A new default reaches only the activities that follow it and have no choice of their own.
        if (!own && (pendingDefault === undefined || pick.kind !== 'inherit' || activity.user_choice !== 'any')) return activity
        const systemSource: AiChoiceSource = activity.effective?.source === 'system_feature' ? 'system_feature' : 'system_default'
        const chosen: { id: string; source: AiChoiceSource } | null = pick.kind === 'profile'
            ? { id: pick.profile_id, source: 'user_feature' }
            : pick.kind === 'inherit' && activity.user_choice === 'any' && defaultId ? { id: defaultId, source: 'user_default' }
                : activity.recommended_profile_id ? { id: activity.recommended_profile_id, source: systemSource } : null
        if (!chosen) return { ...activity, pick, effective: null, problem: { code: 'SYSTEM_PROFILE_NOT_CONFIGURED' } }
        const model = models.get(chosen.id)
        const refusal = context.unfit[chosen.id]?.[activity.feature]
        const problem: AiProblem | null = !model ? { code: 'PROFILE_UNAVAILABLE', profile_id: chosen.id, source: chosen.source }
            : refusal ? { ...refusal, profile_id: chosen.id, source: chosen.source } : null
        return {
            ...activity, pick, problem,
            effective: problem || !model ? null : { profile_id: chosen.id, revision_id: model.revision_id, source: chosen.source },
        }
    })
    return { ...context, activities, preferences: { ...context.preferences, default_profile_id: defaultId } }
}

export function createModelContextStore(deps: ModelContextDeps) {
    const listeners = new Set<() => void>()
    let { accountKey, authEpoch, sessionPhase } = deps.session.getSnapshot()
    /** Bumped when the account changes: every answer that started before it is dropped. */
    let epoch = 0
    let confirmed: AiContext | null = null
    let fetchedAt = 0
    /** Something other than a pick changed the models since the document held was read: its age no longer makes it fresh. */
    let stale = false
    let reading: Promise<void> | null = null
    let readFailed = false
    let offline = false
    /** Bumped by every confirmed write: a read that started before one must not put older state back. */
    let writes = 0
    let writing = 0
    let ticket = 0
    const pendingPicks = new Map<LlmFeature, { pick: AiPick; ticket: number }>()
    let pendingDefault: { profileId: string | null; ticket: number } | null = null
    const settling = new Map<SavingKey, Promise<void>>()
    /** Writes go out one after another, so the document each one answers with is never older than the one before. */
    let queue: Promise<unknown> = Promise.resolve()
    let stopListening: (() => void) | null = null
    let snapshot = build()

    function build(): ModelContextSnapshot {
        const picks = new Map([...pendingPicks].map(([feature, pending]) => [feature, pending.pick]))
        const saving = new Set<SavingKey>(pendingPicks.keys())
        if (pendingDefault) saving.add('default')
        return {
            accountKey, sessionEpoch: epoch, confirmed,
            context: confirmed && withPendingPicks(confirmed, picks, pendingDefault ? pendingDefault.profileId : undefined),
            status: confirmed ? 'ready' : readFailed ? 'unavailable' : 'loading',
            offline, saving,
        }
    }

    function emit() {
        snapshot = build()
        listeners.forEach(listener => listener())
    }

    function signedIn() {
        return deps.session.getSnapshot().sessionPhase === 'authenticated'
    }

    /** Another account: nothing of the previous one may be shown or sent. */
    function syncAccount() {
        const next = deps.session.getSnapshot()
        if (next.accountKey === accountKey && next.authEpoch === authEpoch && next.sessionPhase === sessionPhase) return
        accountKey = next.accountKey
        authEpoch = next.authEpoch
        sessionPhase = next.sessionPhase
        epoch += 1
        confirmed = null
        fetchedAt = 0
        stale = false
        reading = null
        readFailed = false
        offline = false
        pendingPicks.clear()
        pendingDefault = null
        settling.clear()
        // A save still on its way belongs to the previous account: it neither blocks nor orders this one's requests.
        writing = 0
        queue = Promise.resolve()
        emit()
        if (listeners.size > 0) void revalidate()
    }

    function isCurrent(started: number): boolean {
        syncAccount()
        return epoch === started && sessionPhase === 'authenticated'
    }

    /** Runs `request`, repeating it after each wait while the server does not answer. */
    async function answered<T>(request: () => Promise<T>, started: number): Promise<T> {
        for (let attempt = 0; ; attempt += 1) {
            if (!isCurrent(started)) throw new DOMException('Authentication changed', 'AbortError')
            try {
                return await request()
            } catch (error) {
                if (isRefusal(error) || attempt >= RETRY_DELAYS_MS.length || !isCurrent(started)) throw error
                await deps.wait(RETRY_DELAYS_MS[attempt])
            }
        }
    }

    /** Reads the document unless a read is under way or the one held is still fresh. */
    function revalidate(force = false): Promise<void> {
        syncAccount()
        if (!signedIn()) return Promise.resolve()
        if (reading) return reading
        if (!force && !stale && confirmed && deps.now() - fetchedAt < MODEL_CONTEXT_FRESH_MS) return Promise.resolve()
        const started = epoch
        const writesBefore = writes
        const held = confirmed ?? undefined
        // This read answers every change announced so far; one announced while it is in the air marks the document stale again.
        const answering = stale
        stale = false
        const run = answered(() => deps.api.getAiContext(held), started).then(context => {
            if (!isCurrent(started)) return
            // A pick was confirmed, or is being saved, since this read began: its answer is the newer document.
            if (writes === writesBefore && writing === 0) confirmed = context
            fetchedAt = deps.now()
            readFailed = false
            offline = false
        }, error => {
            if (!isCurrent(started)) return
            readFailed = true
            offline = !isRefusal(error)
            stale = stale || answering
        }).finally(() => {
            if (!isCurrent(started)) return
            reading = null
            emit()
        })
        reading = run
        if (!confirmed) emit()
        return run
    }

    function write(keys: SavingKey | readonly SavingKey[], send: () => Promise<AiContext>, settle: (mine: number) => void, mine: number): Promise<void> {
        const saved: readonly SavingKey[] = typeof keys === 'string' ? [keys] : keys
        const started = epoch
        writing += 1
        const run = queue.then(() => answered(send, started)).then(context => {
            if (!isCurrent(started)) return
            confirmed = context
            fetchedAt = deps.now()
            writes += 1
            offline = false
        }, error => {
            if (!isCurrent(started)) return
            if (!isRefusal(error)) {
                offline = true
                throw new PickNotSavedError()
            }
            throw error
        }).finally(() => {
            if (!isCurrent(started)) return
            writing -= 1
            settle(mine)
            for (const key of saved) if (settling.get(key) === quiet) settling.delete(key)
            emit()
            // A new publication or a refusal may have arrived during this write.
            if (stale && !writing && listeners.size && !reading) void revalidate(true)
        })
        // The queue and the "is it saved yet" promise never reject: the caller of the pick gets the reason.
        const quiet = run.catch(() => undefined)
        queue = quiet
        for (const key of saved) settling.set(key, quiet)
        return run
    }

    // Listened to for the store's whole life: a change made while no control is mounted must still be seen by the next one.
    deps.onChanged?.(() => {
        stale = true
        if (listeners.size === 0) return
        // A read already on its way may have started before the change: read once more after it.
        const started = epoch
        const pending = reading
        if (pending) void pending.then(() => {
            if (isCurrent(started) && stale && !writing && listeners.size) void revalidate(true)
        })
        else if (!writing) void revalidate(true)
    })

    return {
        getSnapshot: () => snapshot,

        subscribe(listener: () => void) {
            listeners.add(listener)
            if (listeners.size === 1) {
                const offSession = deps.session.subscribe(syncAccount)
                const offWake = deps.onWake(() => { void revalidate() })
                stopListening = () => { offSession(); offWake() }
            }
            void revalidate()
            return () => {
                listeners.delete(listener)
                if (listeners.size === 0) { stopListening?.(); stopListening = null }
            }
        },

        /** Ask the server again now (a retry button, or after a request said the view is old). */
        refresh: () => revalidate(true),

        /** A multi-write undo may outlive the component that started it or even the login. */
        owns(view: ModelContextSnapshot): boolean {
            return isCurrent(view.sessionEpoch ?? 0) && view.accountKey === accountKey
        },

        /** Verify a partial write with a read started after its last answer. A failed read proves nothing. */
        async reconcile(): Promise<AiContext | null> {
            const started = epoch
            await queue
            if (reading) await reading
            if (!isCurrent(started) || writing > 0) return null
            const before = writes
            await revalidate(true)
            return isCurrent(started) && !readFailed && !writing && writes === before ? confirmed : null
        },

        /**
         * Store one activity's model, or return it to the default (`null`). Shown at once; rejects with the
         * server's refusal, or with `PickNotSavedError` when it was not reached. Either way the view goes back.
         */
        pick(feature: LlmFeature, profileId: string | null): Promise<void> {
            syncAccount()
            if (!confirmed) return Promise.reject(new PickNotSavedError())
            const mine = ticket += 1
            pendingPicks.set(feature, { pick: toPick(profileId), ticket: mine })
            emit()
            // A later pick for the same activity owns the pending state; this one only stops being shown if it is still the last.
            return write(feature, () => deps.api.pickAiModel(feature, profileId),
                done => { if (pendingPicks.get(feature)?.ticket === done) pendingPicks.delete(feature) }, mine)
        },

        /**
         * The same model for several activities (a group of them in the settings), in one write: all are stored
         * or none. `null` returns every one of them to the default.
         */
        pickFor(features: readonly LlmFeature[], profileId: string | null): Promise<void> {
            syncAccount()
            if (!confirmed || features.length === 0) return Promise.reject(new PickNotSavedError())
            const mine = ticket += 1
            for (const feature of features) pendingPicks.set(feature, { pick: toPick(profileId), ticket: mine })
            emit()
            return write(features, () => features.length === 1 ? deps.api.pickAiModel(features[0], profileId) : deps.api.pickAiModelFor(features, profileId),
                done => { for (const feature of features) if (pendingPicks.get(feature)?.ticket === done) pendingPicks.delete(feature) }, mine)
        },

        /**
         * These activities use the app's choice, whatever the caller's default is, in one write: all are
         * stored or none. Shown at once, and it rejects the way a pick does.
         */
        pickRecommended(features: readonly LlmFeature[]): Promise<void> {
            syncAccount()
            if (!confirmed || features.length === 0) return Promise.reject(new PickNotSavedError())
            const mine = ticket += 1
            for (const feature of features) pendingPicks.set(feature, { pick: { kind: 'recommended' }, ticket: mine })
            emit()
            return write(features, () => deps.api.pickAiRecommended(features),
                done => { for (const feature of features) if (pendingPicks.get(feature)?.ticket === done) pendingPicks.delete(feature) }, mine)
        },

        /** Store the model every activity follows unless it has its own; `null` clears it. */
        pickDefault(profileId: string | null): Promise<void> {
            syncAccount()
            if (!confirmed) return Promise.reject(new PickNotSavedError())
            const mine = ticket += 1
            pendingDefault = { profileId, ticket: mine }
            emit()
            return write('default', () => deps.api.pickAiDefault(profileId),
                done => { if (pendingDefault?.ticket === done) pendingDefault = null }, mine)
        },

        /** Wait for the last relevant write, including a default this activity will actually inherit. */
        async settled(key: SavingKey): Promise<void> {
            syncAccount()
            const started = epoch
            while (isCurrent(started)) {
                const activity = snapshot.context?.activities.find(item => item.feature === key)
                const inherits = activity?.user_choice === 'any' && activity.pick.kind === 'inherit'
                const pending = settling.get(key) ?? (inherits ? settling.get('default') : undefined)
                if (!pending) return
                await pending
            }
        },

        /**
         * The document, for code that is about to send a request: the one held, or the first read when none
         * has landed yet. Never waits for a revalidation. Rejects with `ModelContextUnavailableError`.
         */
        async current(): Promise<AiContext> {
            syncAccount()
            if (!confirmed) await revalidate()
            if (!snapshot.context) throw new ModelContextUnavailableError()
            return snapshot.context
        },

        /**
         * Root: make this model the app's own for the activity, for everyone. With no app default yet it
         * becomes the default; otherwise it is assigned to this activity alone. Rejects with the server's reason.
         */
        async assign(feature: LlmFeature, profileId: string): Promise<void> {
            syncAccount()
            const started = epoch
            // Read first: the version held here may be older than the one another root tab saved.
            if (!isCurrent(started)) throw new PickNotSavedError()
            const saved = await deps.api.getLlmPreferences()
            if (!isCurrent(started)) return
            await deps.api.saveLlmPreferences(saved.default_profile_id
                ? { default_profile_id: saved.default_profile_id, feature_profiles: { ...saved.feature_profiles, [feature]: profileId } }
                : { default_profile_id: profileId, feature_profiles: saved.feature_profiles }, saved.row_version)
            if (!isCurrent(started)) return
            await revalidate(true)
        },

        /**
         * Root: change the app's own assignment, for everyone. `target` is one activity or `'default'`; `null`
         * returns an activity to the app default (the default itself cannot be cleared). The latest saved
         * assignment is read first, so a change another root tab saved is kept. Rejects with the server's reason.
         */
        async setPolicy(target: SavingKey, profileId: string | null, expected?: string | null): Promise<void> {
            syncAccount()
            const started = epoch
            if (!isCurrent(started)) throw new PickNotSavedError()
            const saved = await deps.api.getLlmPreferences()
            if (!isCurrent(started)) return
            const stored = target === 'default' ? saved.default_profile_id : saved.feature_profiles[target] ?? null
            if (expected !== undefined && expected !== stored) {
                await revalidate(true)
                throw new PickNotSavedError()
            }
            const feature_profiles = { ...saved.feature_profiles }
            if (target !== 'default') {
                if (profileId) feature_profiles[target] = profileId
                else delete feature_profiles[target]
            }
            await deps.api.saveLlmPreferences({
                default_profile_id: target === 'default' ? profileId : saved.default_profile_id, feature_profiles,
            }, saved.row_version)
            if (!isCurrent(started)) return
            await revalidate(true)
        },
    }
}

export type ModelContextStore = ReturnType<typeof createModelContextStore>

function onWake(listener: () => void) {
    if (typeof window === 'undefined') return () => {}
    window.addEventListener('focus', listener)
    window.addEventListener('online', listener)
    return () => {
        window.removeEventListener('focus', listener)
        window.removeEventListener('online', listener)
    }
}

/** The app's one store. */
export const modelContext = createModelContextStore({
    api: apiService,
    session: authSession,
    now: () => Date.now(),
    wait: ms => new Promise(resolve => { setTimeout(resolve, ms) }),
    onWake,
    onChanged: listener => { if (typeof window !== 'undefined') window.addEventListener(MODEL_CONTEXT_CHANGED_EVENT, listener) },
})
