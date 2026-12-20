/**
 * What one model control shows and does, for one activity.
 *
 * A pure reading of the shared model context plus the two writes a control
 * makes. It holds no request state of its own, so any number of controls for
 * the same activity agree and none of them fetches.
 */
import { useCallback, useMemo, useState, useSyncExternalStore } from 'react'
import { isLlmFeatureEnabled } from '@/shared/featureFlags'
import { useFeatureFlags } from '@/shared/hooks/useFeatureFlags'
import type { LlmFeature, LlmSelection } from '@/shared/types/llm.types'
import type { AiActivity, AiContext, AiModel, AiPick, AiProblem, AiRefusal } from '@/shared/types/aiContext.types'
import { chatModelKey, chatModels, chatSelection, useChatModels, type ChatModels, type ChatModelsStore, type ChatRef } from './chatModels'
import { modelContext, type ModelContextSnapshot, type ModelContextStore } from './modelContext'

/** Where the model in use comes from, in the user's terms: their pick here, their default, or the app's choice. */
export type ModelOrigin = 'pick' | 'default' | 'recommended'

export interface ModelChoice {
    feature: LlmFeature
    /** An open panel and its filter belong to this login and target. */
    panelKey?: string
    /** This host keeps a selection for this use alone. */
    held?: boolean
    /** The previous confirmed model while the proposed choice is being saved. */
    applied?: AiModel | null
    appliedSeveral?: 'mixed' | 'recommended'
    /** Activities affected by a group or a default. A default can have partial coverage. */
    activities?: readonly LlmFeature[]
    coverage?: AiContext['unfit']
    /**
     * `loading`: nothing known yet. `unavailable`: the read failed and nothing is held.
     * `hidden`: this account has no such activity. `ready`: everything below is meaningful.
     */
    status: 'loading' | 'ready' | 'unavailable' | 'hidden'
    /** The server was not reached last time; what is shown is the last known state. */
    offline: boolean
    /** The activity's name as the server gives it. */
    name: string
    /** False when the app assigns this activity's model and nobody chooses it here. */
    canChoose: boolean
    /** What a request sent now runs on. Null while loading, or when `problem` says why it cannot run. */
    current: AiModel | null
    origin: ModelOrigin | null
    /** The model stored for this activity itself, when there is one. */
    pickedId: string | null
    /** Why nothing runs, with the model the choice stopped on when the document still lists it. */
    problem: (AiProblem & { model: AiModel | null }) | null
    /**
     * What giving up the own pick leads to: the default where this activity follows one, else the app's choice.
     * `varies`: it leads to a different model per activity, so there is no one model to name. Null when the pick
     * cannot be given up (the app's own default).
     */
    fallback: { origin: 'default' | 'recommended'; model: AiModel | null; refusal: AiRefusal | null; varies?: boolean } | null
    /**
     * Set when the control stands for several activities and no one model can be named for them: `mixed`, they
     * are on different models; `recommended`, each follows the app's choice and those differ.
     */
    several?: 'mixed' | 'recommended'
    /**
     * The app's choice as a stored one: "use what the app recommends here, whatever my default is". Offered where
     * giving up the pick leads to the caller's default instead, so the two differ; null elsewhere. `chosen`: it
     * is what is stored now. `varies`: the app's choice differs per activity, so there is no one model to name.
     */
    recommend: { model: AiModel | null; refusal: AiRefusal | null; chosen: boolean; varies?: boolean } | null
    /** The app's choice for this activity. */
    recommendedId: string | null
    /** Models that can run this activity. */
    app: AiModel[]
    own: AiModel[]
    /** Models that cannot, each with the server's reason. */
    unavailable: { model: AiModel; refusal: AiRefusal; feature?: LlmFeature }[]
    /** A pick for this activity is on its way to the server. */
    saving: boolean
    /** Store this model for the activity. Rejects with the server's refusal, or `PickNotSavedError`. */
    select: (profileId: string) => Promise<void>
    /** Give up the own pick. */
    reset: () => Promise<void>
    /** Store the app's choice for this activity, whatever the caller's default is. Present where `recommend` can be. */
    followApp?: () => Promise<void>
    /** Ask the server again. */
    retry: () => void
}

/** Every surface writes the same three intents. A recommendation never pins today's profile. */
export async function applyModelPick(choice: ModelChoice, pick: AiPick): Promise<void> {
    if (pick.kind === 'profile') return choice.select(pick.profile_id)
    if (pick.kind === 'inherit') return choice.reset()
    if (!choice.followApp) throw new Error('Recommendation is not available here')
    return choice.followApp()
}

export function modelPanelKey(snapshot: ModelContextSnapshot, target: string) {
    return JSON.stringify([snapshot.accountKey, snapshot.sessionEpoch, target])
}

function isSaving(snapshot: ModelContextSnapshot, feature: LlmFeature) {
    if (snapshot.saving.has(feature)) return true
    if (!snapshot.saving.has('default')) return false
    const activity = snapshot.context?.activities.find(item => item.feature === feature)
    return activity?.user_choice === 'any' && activity.pick.kind === 'inherit'
}

function appliedModel(snapshot: ModelContextSnapshot, feature: LlmFeature, held?: string | null) {
    const context = snapshot.confirmed ?? snapshot.context
    const activity = context?.activities.find(item => item.feature === feature)
    const id = held ?? activity?.effective?.profile_id ?? activity?.problem?.profile_id
    return context?.models.find(model => model.profile_id === id) ?? null
}

function originOf(activity: AiActivity): ModelOrigin | null {
    const source = activity.effective?.source ?? activity.problem?.source
    return source === 'user_feature' ? 'pick' : source === 'user_default' ? 'default' : source ? 'recommended' : null
}

const NOTHING: Pick<ModelChoice, 'name' | 'canChoose' | 'current' | 'origin' | 'pickedId' | 'problem' | 'fallback' | 'recommend'
    | 'recommendedId' | 'app' | 'own' | 'unavailable' | 'saving'> = {
    name: '', canChoose: false, current: null, origin: null, pickedId: null, problem: null,
    fallback: { origin: 'recommended', model: null, refusal: null }, recommend: null, recommendedId: null,
    app: [], own: [], unavailable: [], saving: false,
}

/** The reading itself, without React: what `useModelChoice` returns for a snapshot. */
export function readModelChoice(snapshot: ModelContextSnapshot, feature: LlmFeature, enabled = true):
    Omit<ModelChoice, 'select' | 'reset' | 'retry'> {
    const context: AiContext | null = snapshot.context
    if (!enabled) return { feature, status: 'hidden', offline: false, ...NOTHING }
    if (!context) return { feature, status: snapshot.status === 'unavailable' ? 'unavailable' : 'loading', offline: snapshot.offline, ...NOTHING }
    const activity = context.activities.find(item => item.feature === feature)
    // The server leaves out an activity this account's permissions do not include.
    if (!activity) return { feature, status: 'hidden', offline: snapshot.offline, ...NOTHING }
    const models = new Map(context.models.map(model => [model.profile_id, model]))
    const refusalOf = (profileId: string): AiRefusal | null => context.unfit[profileId]?.[feature] ?? null
    const fits = context.models.filter(model => !refusalOf(model.profile_id))
    const followsDefault = activity.user_choice === 'any' && context.preferences.default_profile_id !== null
    const fallbackId = followsDefault ? context.preferences.default_profile_id : activity.recommended_profile_id
    const effective = activity.effective
    const refusal = effective && refusalOf(effective.profile_id)
    const problem = activity.problem ?? (effective && refusal ? { ...refusal, profile_id: effective.profile_id, source: effective.source } : null)
    const problemId = problem?.profile_id
    const appId = activity.recommended_profile_id
    const saving = isSaving(snapshot, feature)
    return {
        panelKey: modelPanelKey(snapshot, feature),
        ...(saving ? { applied: appliedModel(snapshot, feature) } : {}),
        feature, status: 'ready', offline: snapshot.offline, name: activity.name,
        canChoose: activity.user_choice !== 'none',
        current: effective && !problem ? models.get(effective.profile_id) ?? null : null,
        origin: originOf(activity),
        pickedId: activity.pick.kind === 'profile' ? activity.pick.profile_id : null,
        problem: problem ? { ...problem, model: problemId ? models.get(problemId) ?? null : null } : null,
        fallback: {
            origin: followsDefault ? 'default' : 'recommended',
            model: fallbackId ? models.get(fallbackId) ?? null : null,
            refusal: fallbackId ? refusalOf(fallbackId) : null,
        },
        // A stored recommendation remains distinct from inheriting a future account default.
        recommend: followsDefault || activity.pick.kind === 'recommended' ? {
            model: appId ? models.get(appId) ?? null : null,
            refusal: appId ? refusalOf(appId) : null,
            chosen: activity.pick.kind === 'recommended',
        } : null,
        recommendedId: activity.recommended_profile_id,
        app: fits.filter(model => model.scope === 'system'),
        own: fits.filter(model => model.scope === 'user'),
        unavailable: context.models.flatMap(model => {
            const refusal = refusalOf(model.profile_id)
            return refusal ? [{ model, refusal }] : []
        }),
        saving,
    }
}

/**
 * The same reading for a choice the host keeps itself (a draft that carries its own model). `held` replaces
 * the activity's stored pick; giving it up leads to whatever the activity itself runs on.
 */
export function readHeldModelChoice(snapshot: ModelContextSnapshot, feature: LlmFeature, held: LlmSelection, enabled = true):
    Omit<ModelChoice, 'select' | 'reset' | 'retry'> {
    const base = readModelChoice(snapshot, feature, enabled)
    const context = snapshot.context
    if (base.status !== 'ready' || !context) return base
    // What "no model of its own" leads to: the activity's own choice, whoever made it.
    const fallback: NonNullable<ModelChoice['fallback']> = {
        origin: base.origin === 'recommended' || base.origin === null ? 'recommended' : 'default',
        model: base.current ?? base.problem?.model ?? null,
        refusal: base.problem ? { code: base.problem.code, role: base.problem.role, missing: base.problem.missing } : null,
    }
    // A held choice is a model or nothing: the app's choice is reached by giving it up, when the activity follows it.
    if (held.mode !== 'profile') return { ...base, pickedId: null, fallback, recommend: null }
    const model = context.models.find(item => item.profile_id === held.profile_id) ?? null
    const refusal = context.unfit[held.profile_id]?.[feature] ?? (model ? null : { code: 'PROFILE_UNAVAILABLE' })
    return {
        ...base, pickedId: held.profile_id, fallback, recommend: null, saving: false,
        current: refusal ? null : model,
        origin: refusal ? null : 'pick',
        problem: refusal ? { ...refusal, profile_id: held.profile_id, source: 'user_feature', model } : null,
    }
}

/** A model control whose choice lives in the host (`held`), not in the caller's saved choices. Nothing is stored on the server. */
export function useHeldModelChoice(feature: LlmFeature, held: LlmSelection, onChange: (selection: LlmSelection) => void,
    store: ModelContextStore = modelContext): ModelChoice {
    const snapshot = useSyncExternalStore(store.subscribe, store.getSnapshot, store.getSnapshot)
    useFeatureFlags()
    const enabled = isLlmFeatureEnabled(feature)
    const heldId = held.mode === 'profile' ? held.profile_id : null
    const reading = useMemo(() => readHeldModelChoice(snapshot, feature, heldId ? { mode: 'profile', profile_id: heldId } : { mode: 'inherit' }, enabled),
        [snapshot, feature, heldId, enabled])
    const select = useCallback(async (profileId: string) => { onChange({ mode: 'profile', profile_id: profileId }) }, [onChange])
    const reset = useCallback(async () => { onChange({ mode: 'inherit' }) }, [onChange])
    const retry = useCallback(() => { void store.refresh() }, [store])
    return useMemo(() => ({ ...reading, held: true, select, reset, retry }), [reading, select, reset, retry])
}

/**
 * The reading for one chat: the model the chat keeps for itself stands in for the activity's stored pick, and
 * giving it up leads to whatever the activity runs on. While the chat's own choice is still being read, no
 * model is named, so the control never shows the activity's model and then another one.
 */
export function readChatModelChoice(snapshot: ModelContextSnapshot, feature: LlmFeature, chat: ChatModels, enabled = true):
    Omit<ModelChoice, 'select' | 'reset' | 'retry'> {
    const { profileId, loading, saving } = chatSelection(chat, 'llm', isSaving(snapshot, feature))
    const reading = readHeldModelChoice(snapshot, feature,
        profileId ? { mode: 'profile', profile_id: profileId } : { mode: 'inherit' }, enabled)
    if (reading.status !== 'ready') return reading
    return loading ? { ...reading, status: 'loading' } : {
        ...reading, saving, ...(saving ? { applied: appliedModel(snapshot, feature, chat.appliedLlmProfileId) } : {}),
    }
}

/**
 * A model control for one chat. It reads what this chat runs on; `select` stores the chat's own model and
 * `reset` gives it up. Neither touches the caller's saved choice for the activity (that is `useModelChoice`).
 */
export function useChatModelChoice(feature: LlmFeature, chat: ChatRef, store: ModelContextStore = modelContext,
    chats: ChatModelsStore = chatModels): ModelChoice {
    const snapshot = useSyncExternalStore(store.subscribe, store.getSnapshot, store.getSnapshot)
    useFeatureFlags()
    const enabled = isLlmFeatureEnabled(feature)
    const { basePath, sessionId, draftKey, workspaceId } = chat
    const ref = useMemo((): ChatRef => ({ basePath, sessionId, draftKey, workspaceId }), [basePath, sessionId, draftKey, workspaceId])
    const kept = useChatModels(ref, chats)
    const reading = useMemo(() => ({
        ...readChatModelChoice(snapshot, feature, kept, enabled),
        panelKey: modelPanelKey(snapshot, feature + '|' + chatModelKey(ref)),
    }), [snapshot, feature, kept, enabled, ref])
    const select = useCallback((profileId: string) => chats.pick(ref, 'llm', profileId), [chats, ref])
    const reset = useCallback(() => chats.pick(ref, 'llm', null), [chats, ref])
    const retry = useCallback(() => { void store.refresh() }, [store])
    return useMemo(() => ({ ...reading, select, reset, retry }), [reading, select, reset, retry])
}

export function useModelChoice(feature: LlmFeature, store: ModelContextStore = modelContext): ModelChoice {
    const snapshot = useSyncExternalStore(store.subscribe, store.getSnapshot, store.getSnapshot)
    // Subscribes: a permission change re-renders the control, and the check below reads the new value.
    useFeatureFlags()
    const enabled = isLlmFeatureEnabled(feature)
    const reading = useMemo(() => readModelChoice(snapshot, feature, enabled), [snapshot, feature, enabled])
    const select = useCallback((profileId: string) => store.pick(feature, profileId), [store, feature])
    const reset = useCallback(() => store.pick(feature, null), [store, feature])
    const followApp = useCallback(() => store.pickRecommended([feature]), [store, feature])
    const retry = useCallback(() => { void store.refresh() }, [store])
    return useMemo(() => ({ ...reading, select, reset, followApp, retry }), [reading, select, reset, followApp, retry])
}

type Reading = Omit<ModelChoice, 'select' | 'reset' | 'retry'>
/** Whether this account's permissions include an activity. The hooks pass the live check; a plain reading includes all. */
type Enabled = (feature: LlmFeature) => boolean
const every: Enabled = () => true

/** A reading with nothing in it yet, for a control that stands for more than one activity. */
function pending(snapshot: ModelContextSnapshot, feature: LlmFeature): Reading {
    return { feature, status: snapshot.status === 'unavailable' ? 'unavailable' : 'loading', offline: snapshot.offline, ...NOTHING }
}

/**
 * The model every activity follows unless it has its own ("Everything" in the settings). With none stored, each
 * activity follows the app's choice for it; when those agree, that model is named.
 */
export function readDefaultChoice(snapshot: ModelContextSnapshot, enabled: Enabled = every): Reading {
    const context = snapshot.context
    // Named after the first activity only so the shape holds; the control that shows this carries its own label.
    const feature: LlmFeature = context?.activities[0]?.feature ?? 'novel'
    if (!context) return pending(snapshot, feature)
    const following = context.activities.filter(activity => activity.user_choice === 'any' && enabled(activity.feature))
    if (following.length === 0) return { feature, status: 'hidden', offline: snapshot.offline, ...NOTHING }
    const models = new Map(context.models.map(model => [model.profile_id, model]))
    const refusalOf = (profileId: string, activity: LlmFeature) => context.unfit[profileId]?.[activity] ?? null
    const defaultId = context.preferences.default_profile_id
    const stored = defaultId ? models.get(defaultId) ?? null : null
    const recommendedIds = new Set(following.map(activity => activity.recommended_profile_id))
    const [onlyId] = recommendedIds
    const recommended = recommendedIds.size === 1 && onlyId ? models.get(onlyId) ?? null : null
    const runsSomething = (model: AiModel) => following.some(activity => !refusalOf(model.profile_id, activity.feature))
    return {
        panelKey: modelPanelKey(snapshot, 'default'),
        activities: following.filter(item => item.pick.kind === 'inherit').map(item => item.feature),
        coverage: context.unfit,
        ...(snapshot.saving.has('default') ? {
            applied: snapshot.confirmed?.preferences.default_profile_id ? models.get(snapshot.confirmed.preferences.default_profile_id) ?? null : recommended,
            appliedSeveral: !snapshot.confirmed?.preferences.default_profile_id && recommendedIds.size > 1 ? 'recommended' as const : undefined,
        } : {}),
        feature: following[0].feature, status: 'ready', offline: snapshot.offline, name: '', canChoose: true,
        current: defaultId ? stored : recommended,
        origin: defaultId ? stored ? 'pick' : null : 'recommended',
        pickedId: defaultId,
        problem: defaultId && !stored ? { code: 'PROFILE_UNAVAILABLE', profile_id: defaultId, source: 'user_default', model: null } : null,
        fallback: { origin: 'recommended', model: recommended, refusal: null, varies: !recommended && recommendedIds.size > 1 },
        recommend: null,
        several: !defaultId && !recommended && recommendedIds.size > 1 ? 'recommended' : undefined,
        recommendedId: recommended?.profile_id ?? null,
        app: context.models.filter(model => model.scope === 'system' && runsSomething(model)),
        own: context.models.filter(model => model.scope === 'user' && runsSomething(model)),
        // Listed apart only when it can run none of the activities that would follow it.
        unavailable: context.models.flatMap(model => {
            const refusal = runsSomething(model) ? null : refusalOf(model.profile_id, following[0].feature)
            return refusal ? [{ model, refusal }] : []
        }),
        saving: snapshot.saving.has('default'),
    }
}

/**
 * Several activities read as one line (a group in the settings). When they agree, the line reads as any one of
 * them; when they do not, it says `mixed` and names no model. The list offers what can run every one of them.
 */
export function readGroupChoice(snapshot: ModelContextSnapshot, features: readonly LlmFeature[], enabled: Enabled = every): Reading {
    const readings = features.map(feature => readModelChoice(snapshot, feature, enabled(feature)))
    const present = readings.filter(reading => reading.status === 'ready')
    if (present.length === 0) return readings.find(reading => reading.status !== 'hidden') ?? readings[0] ?? pending(snapshot, 'novel')
    const [first] = present
    const same = <T,>(read: (reading: Reading) => T) => present.every(reading => read(reading) === read(first))
    const agree = same(reading => reading.current?.profile_id ?? null) && same(reading => reading.pickedId)
        && same(reading => reading.recommend?.chosen ?? false)
        && same(reading => reading.problem?.profile_id ?? null) && same(reading => reading.problem?.code ?? null)
    const inAll = (list: 'app' | 'own') => first[list].filter(model => present.every(reading => reading[list].some(item => item.profile_id === model.profile_id)))
    const fallbackAgrees = same(reading => reading.fallback?.model?.profile_id ?? null) && same(reading => reading.fallback?.origin)
    const refused = present.map(reading => reading.fallback?.refusal).find(Boolean) ?? null
    // The app's choice for each member: the row that stores it, or (a member that follows no default) what giving up its pick leads to.
    const appRows = present.map(reading => reading.recommend ?? (reading.fallback?.origin === 'recommended' ? reading.fallback : null))
    const appAgrees = appRows.every(row => (row?.model?.profile_id ?? null) === (appRows[0]?.model?.profile_id ?? null))
    const seen = new Set<string>()
    const members = present.map(item => item.feature)
    const prior = members.map(feature => appliedModel(snapshot, feature))
    const mixedBefore = prior.some(item => item?.profile_id !== prior[0]?.profile_id)
    return {
        ...first,
        panelKey: modelPanelKey(snapshot, members.join('|')),
        activities: members,
        applied: mixedBefore ? null : prior[0],
        appliedSeveral: mixedBefore ? 'mixed' : undefined,
        canChoose: present.every(reading => reading.canChoose),
        current: agree ? first.current : null,
        origin: agree ? first.origin : null,
        pickedId: agree ? first.pickedId : null,
        problem: agree ? first.problem : null,
        several: agree ? undefined : 'mixed',
        fallback: first.fallback && { origin: first.fallback.origin, model: fallbackAgrees ? first.fallback.model : null,
            refusal: fallbackAgrees ? refused : null, varies: !fallbackAgrees },
        // Offered while at least one member follows a default: for the others the same write stores nothing, which means the same.
        recommend: present.some(reading => reading.recommend) ? {
            model: appAgrees ? appRows[0]?.model ?? null : null,
            refusal: appRows.map(row => row?.refusal).find(Boolean) ?? null,
            chosen: present.every(reading => reading.recommend ? reading.recommend.chosen : reading.pickedId === null),
            varies: !appAgrees,
        } : null,
        recommendedId: same(reading => reading.recommendedId) ? first.recommendedId : null,
        app: inAll('app'), own: inAll('own'),
        // A model that cannot run one of them cannot be picked for all of them: the first reason found says why.
        unavailable: present.flatMap(reading => reading.unavailable.map(item => ({ ...item, feature: reading.feature })))
            .filter(item => !seen.has(item.model.profile_id) && !!seen.add(item.model.profile_id)),
        saving: present.some(reading => reading.saving),
    }
}

/**
 * Root: the app's own assignment for one activity, or its default for everyone (`'default'`). The same shape as
 * a personal choice, so the same control shows and edits it: the "pick" is what the app stores for the activity,
 * and giving it up leads to the app default. Only app models can be assigned.
 */
export function readPolicyChoice(snapshot: ModelContextSnapshot, target: LlmFeature | 'default', enabled: Enabled = every): Reading {
    const context = snapshot.context
    const feature: LlmFeature = target === 'default' ? context?.activities[0]?.feature ?? 'novel' : target
    if (!context) return pending(snapshot, feature)
    const policy = context.policy
    const activity = context.activities.find(item => item.feature === feature)
    if (!policy || !activity || (target !== 'default' && !enabled(target))) return { feature, status: 'hidden', offline: snapshot.offline, ...NOTHING }
    const models = new Map(context.models.map(model => [model.profile_id, model]))
    const app = context.models.filter(model => model.scope === 'system')
    const panelKey = modelPanelKey(snapshot, 'policy|' + target)
    const defaultModel = policy.default_profile_id ? models.get(policy.default_profile_id) ?? null : null
    if (target === 'default') {
        return {
            panelKey, feature, status: 'ready', offline: snapshot.offline, name: '', canChoose: true,
            activities: context.activities.filter(item => enabled(item.feature) && !policy.feature_profiles[item.feature]).map(item => item.feature),
            coverage: context.unfit,
            current: defaultModel, origin: defaultModel ? 'pick' : null, pickedId: policy.default_profile_id,
            problem: policy.default_profile_id && !defaultModel
                ? { code: 'PROFILE_UNAVAILABLE', profile_id: policy.default_profile_id, source: 'system_default', model: null }
                : !policy.default_profile_id ? { code: 'SYSTEM_PROFILE_NOT_CONFIGURED', model: null } : null,
            // The app default cannot be given up: something has to run for someone who chose nothing.
            fallback: null, recommend: null, recommendedId: null, app, own: [], unavailable: [], saving: false,
        }
    }
    const refusalOf = (profileId: string) => context.unfit[profileId]?.[target] ?? null
    const storedId = policy.feature_profiles[target] ?? null
    const usedId = storedId ?? policy.default_profile_id
    const used = usedId ? models.get(usedId) ?? null : null
    const refusal = usedId ? used ? refusalOf(usedId) : { code: 'PROFILE_UNAVAILABLE' } : { code: 'SYSTEM_PROFILE_NOT_CONFIGURED' }
    return {
        panelKey, feature, status: 'ready', offline: snapshot.offline, name: activity.name, canChoose: true,
        current: refusal ? null : used,
        origin: refusal ? null : storedId ? 'pick' : 'default',
        pickedId: storedId,
        problem: refusal ? { ...refusal, profile_id: usedId ?? undefined, source: storedId ? 'system_feature' : 'system_default', model: used } : null,
        fallback: { origin: 'default', model: defaultModel, refusal: policy.default_profile_id ? defaultModel ? refusalOf(policy.default_profile_id) : { code: 'PROFILE_UNAVAILABLE' } : null },
        recommend: null, recommendedId: null,
        app: app.filter(model => !refusalOf(model.profile_id)), own: [],
        unavailable: app.flatMap(model => { const reason = refusalOf(model.profile_id); return reason ? [{ model, refusal: reason }] : [] }),
        saving: false,
    }
}

/** The caller's default model ("Everything"), as a control shows and changes it. */
export function useDefaultChoice(store: ModelContextStore = modelContext): ModelChoice {
    const snapshot = useSyncExternalStore(store.subscribe, store.getSnapshot, store.getSnapshot)
    const flags = useFeatureFlags().generation
    // eslint-disable-next-line react-hooks/exhaustive-deps -- `flags` changes when a permission does
    const reading = useMemo(() => readDefaultChoice(snapshot, isLlmFeatureEnabled), [snapshot, flags])
    const select = useCallback((profileId: string) => store.pickDefault(profileId), [store])
    const reset = useCallback(() => store.pickDefault(null), [store])
    const retry = useCallback(() => { void store.refresh() }, [store])
    return useMemo(() => ({ ...reading, select, reset, retry }), [reading, select, reset, retry])
}

/** Several activities as one control: a pick is stored for all of them in one write. */
export function useGroupChoice(features: readonly LlmFeature[], store: ModelContextStore = modelContext): ModelChoice {
    const snapshot = useSyncExternalStore(store.subscribe, store.getSnapshot, store.getSnapshot)
    const flags = useFeatureFlags().generation
    const key = features.join('|')
    // eslint-disable-next-line react-hooks/exhaustive-deps -- `key` is the list
    const list = useMemo(() => [...features], [key])
    // eslint-disable-next-line react-hooks/exhaustive-deps -- `flags` changes when a permission does
    const reading = useMemo(() => readGroupChoice(snapshot, list, isLlmFeatureEnabled), [snapshot, list, flags])
    /** The members this account has: a pick is not sent for an activity the document leaves out. */
    const present = useCallback(() => list.filter(feature => isLlmFeatureEnabled(feature)
        && store.getSnapshot().context?.activities.some(activity => activity.feature === feature)), [list, store])
    const select = useCallback((profileId: string) => store.pickFor(present(), profileId), [store, present])
    const reset = useCallback(() => store.pickFor(present(), null), [store, present])
    const followApp = useCallback(() => store.pickRecommended(present()), [store, present])
    const retry = useCallback(() => { void store.refresh() }, [store])
    return useMemo(() => ({ ...reading, select, reset, followApp, retry }), [reading, select, reset, followApp, retry])
}

/** Root: the app's assignment for one activity or its default, as a control shows and changes it. */
export function usePolicyChoice(target: LlmFeature | 'default', store: ModelContextStore = modelContext): ModelChoice {
    const snapshot = useSyncExternalStore(store.subscribe, store.getSnapshot, store.getSnapshot)
    const flags = useFeatureFlags().generation
    const [proposal, setProposal] = useState<{ panelKey?: string; id: string | null } | null>(null)
    // eslint-disable-next-line react-hooks/exhaustive-deps -- `flags` changes when a permission does
    const reading = useMemo(() => readPolicyChoice(snapshot, target, isLlmFeatureEnabled), [snapshot, target, flags])
    const write = useCallback((profileId: string | null) => {
        const pending = { panelKey: reading.panelKey, id: profileId }
        setProposal(pending)
        return store.setPolicy(target, profileId).finally(() => setProposal(held => held === pending ? null : held))
    }, [store, target, reading.panelKey])
    const select = useCallback((profileId: string) => write(profileId), [write])
    const reset = useCallback(() => write(null), [write])
    const retry = useCallback(() => { void store.refresh() }, [store])
    return useMemo(() => {
        const choice = { ...reading, select, reset, retry }
        if (!proposal || proposal.panelKey !== reading.panelKey) return choice
        const proposed = proposal.id ? reading.app.find(model => model.profile_id === proposal.id) : reading.fallback?.model
        return { ...choice, saving: true, applied: reading.current ?? reading.problem?.model ?? null,
            current: proposed ?? null, pickedId: proposal.id, problem: null }
    }, [reading, proposal, select, reset, retry])
}
