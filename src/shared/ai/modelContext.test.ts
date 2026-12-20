import { describe, expect, it, vi } from 'vitest'
import { ApiError } from '@/infrastructure/api'
import { parseAiContext } from '@/infrastructure/api/aiContext'
import memberWire from '@/test/fixtures/aiContext.member.json'
import type { AiContext, AiPick } from '@/shared/types/aiContext.types'
import type { LlmFeature } from '@/shared/types/llm.types'
import { MODEL_CONTEXT_FRESH_MS, ModelContextUnavailableError, PickNotSavedError, createModelContextStore, isRefusal, toPick, withPendingPicks, type ContextApi } from './modelContext'
import { readGroupChoice, readHeldModelChoice, readModelChoice } from './useModelChoice'

const member = parseAiContext(JSON.parse(JSON.stringify(memberWire)))
const named = (name: string) => member.models.find(model => model.name === name)!
const activityOf = (context: AiContext, feature: LlmFeature) => context.activities.find(item => item.feature === feature)!
const version = (digit: string) => `ctx-${digit.repeat(32)}`
const network = () => new TypeError('Failed to fetch')
const refusal = (code = 'PROFILE_INCOMPATIBLE') => new ApiError(422, code, { code })

/** A store on a controllable clock, account and server. `wake()` is the tab regaining focus. */
function harness() {
    const api = {
        getAiContext: vi.fn<(held?: AiContext) => Promise<AiContext>>(async () => member),
        pickAiModel: vi.fn<(feature: LlmFeature, profileId: string | null) => Promise<AiContext>>(),
        pickAiModelFor: vi.fn<(features: readonly LlmFeature[], profileId: string | null) => Promise<AiContext>>(),
        pickAiRecommended: vi.fn<(features: readonly LlmFeature[]) => Promise<AiContext>>(),
        pickAiDefault: vi.fn<(profileId: string | null) => Promise<AiContext>>(),
        getLlmPreferences: vi.fn<ContextApi['getLlmPreferences']>(async () => ({ default_profile_id: null, feature_profiles: {}, row_version: 4 })),
        saveLlmPreferences: vi.fn<ContextApi['saveLlmPreferences']>(async () => ({})),
    }
    const session = { accountKey: 'user:alice:1', authEpoch: 1, sessionPhase: 'authenticated', listeners: new Set<() => void>() }
    const clock = { now: 1_000 }
    const waits: number[] = []
    const wakers = new Set<() => void>()
    const changes = new Set<() => void>()
    const store = createModelContextStore({
        api, now: () => clock.now,
        session: { getSnapshot: () => session, subscribe: listener => { session.listeners.add(listener); return () => session.listeners.delete(listener) } },
        wait: async ms => { waits.push(ms) },
        onWake: listener => { wakers.add(listener); return () => wakers.delete(listener) },
        onChanged: listener => { changes.add(listener) },
    })
    const seen: string[] = []
    const settle = async () => { for (let turn = 0; turn < 12; turn += 1) await Promise.resolve() }
    return {
        api, store, clock, waits, seen, settle, wakers,
        mount: () => store.subscribe(() => seen.push(store.getSnapshot().status)),
        wake: () => wakers.forEach(listener => listener()),
        changedElsewhere: () => changes.forEach(listener => listener()),
        switchAccount: (accountKey: string) => { session.accountKey = accountKey; session.listeners.forEach(listener => listener()) },
        signOut: () => { session.sessionPhase = 'signed_out' },
    }
}

/** A promise the test resolves by hand, to hold a request open. */
function held<T>() {
    let resolve!: (value: T) => void
    let reject!: (reason: unknown) => void
    const promise = new Promise<T>((yes, no) => { resolve = yes; reject = no })
    return { promise, resolve, reject }
}

describe('reading', () => {
    it('reads once for any number of controls and shares the document', async () => {
        const { api, store, mount, settle } = harness()
        expect(store.getSnapshot()).toMatchObject({ status: 'loading', context: null, offline: false })
        const stop = [mount(), mount(), mount()]
        await settle()
        expect(api.getAiContext).toHaveBeenCalledTimes(1)
        expect(api.getAiContext).toHaveBeenCalledWith(undefined)
        expect(store.getSnapshot()).toMatchObject({ status: 'ready', offline: false })
        expect(store.getSnapshot().context).toBe(member)
        stop.forEach(off => off())
    })

    it('reuses a fresh document, then revalidates the one it holds', async () => {
        const { api, store, mount, clock, settle, wake } = harness()
        mount(); await settle()
        mount(); wake(); await settle()
        expect(api.getAiContext).toHaveBeenCalledTimes(1)

        clock.now += MODEL_CONTEXT_FRESH_MS
        wake(); await settle()
        expect(api.getAiContext).toHaveBeenCalledTimes(2)
        // The document held goes along, so an unchanged one costs a 304.
        expect(api.getAiContext).toHaveBeenLastCalledWith(member)
        expect(store.getSnapshot().context).toBe(member)

        // A retry button asks at once.
        await store.refresh()
        expect(api.getAiContext).toHaveBeenCalledTimes(3)
    })

    it('stops listening for focus when the last control is gone', async () => {
        const { mount, wakers, settle } = harness()
        const first = mount(); const second = mount(); await settle()
        expect(wakers.size).toBe(1)
        first(); expect(wakers.size).toBe(1)
        second(); expect(wakers.size).toBe(0)
    })

    it('asks again after 1, 2 and 4 seconds when the server does not answer, then says so', async () => {
        const { api, store, mount, waits, settle, wake } = harness()
        api.getAiContext.mockRejectedValue(network())
        mount(); await settle()
        expect(api.getAiContext).toHaveBeenCalledTimes(4)
        expect(waits).toEqual([1_000, 2_000, 4_000])
        expect(store.getSnapshot()).toMatchObject({ status: 'unavailable', offline: true, context: null })

        // The connection is back.
        api.getAiContext.mockResolvedValue(member)
        wake(); await settle()
        expect(store.getSnapshot()).toMatchObject({ status: 'ready', offline: false })
    })

    it('keeps the last document when a later read is not answered', async () => {
        const { api, store, mount, clock, settle, wake } = harness()
        mount(); await settle()
        api.getAiContext.mockRejectedValue(new ApiError(503, 'down', {}))
        clock.now += MODEL_CONTEXT_FRESH_MS
        wake(); await settle()
        expect(store.getSnapshot()).toMatchObject({ status: 'ready', offline: true })
        expect(store.getSnapshot().context).toBe(member)
    })

    it('does not repeat a read the server refused', async () => {
        const { api, store, mount, waits, settle } = harness()
        api.getAiContext.mockRejectedValue(new ApiError(403, 'no', { code: 'FEATURE_UNAVAILABLE' }))
        mount(); await settle()
        expect(api.getAiContext).toHaveBeenCalledTimes(1)
        expect(waits).toEqual([])
        expect(store.getSnapshot()).toMatchObject({ status: 'unavailable', offline: false })
    })

    it('reads nothing while signed out', async () => {
        const { api, mount, signOut, settle } = harness()
        signOut()
        mount(); await settle()
        expect(api.getAiContext).not.toHaveBeenCalled()
    })

    it('tells a refusal from a request that reached no decision', () => {
        expect(isRefusal(refusal())).toBe(true)
        expect(isRefusal(new ApiError(404, 'gone', { code: 'PROFILE_UNAVAILABLE' }))).toBe(true)
        for (const error of [network(), new ApiError(503, 'down', { code: 'CATALOG_UNAVAILABLE' }), new ApiError(429, 'slow', { code: 'RATE' }),
            new ApiError(408, 'late', { code: 'TIMEOUT' }), new ApiError(422, 'no code', {})]) expect(isRefusal(error)).toBe(false)
    })
})

describe('picking', () => {
    const target = named('App writer')

    it('shows a pick at once and replaces it with the document the server answers with', async () => {
        const { api, store, mount, settle } = harness()
        mount(); await settle()
        const answer = held<AiContext>()
        api.pickAiModel.mockReturnValueOnce(answer.promise)

        const saved = store.pick('novel', target.profile_id)
        const shown = store.getSnapshot()
        expect(activityOf(shown.context!, 'novel')).toMatchObject({
            pick: { kind: 'profile', profile_id: target.profile_id }, problem: null,
            effective: { profile_id: target.profile_id, revision_id: target.revision_id, source: 'user_feature' } })
        expect([...shown.saving]).toEqual(['novel'])
        // Nothing else moved.
        expect(activityOf(shown.context!, 'chat_group')).toBe(activityOf(member, 'chat_group'))
        await settle()
        expect(api.pickAiModel).toHaveBeenCalledWith('novel', target.profile_id)

        const next = { ...member, version: version('1') }
        answer.resolve(next)
        await saved
        expect(store.getSnapshot().context).toBe(next)
        expect(store.getSnapshot().saving.size).toBe(0)
    })

    it('goes back and gives the reason when the server refuses', async () => {
        const { api, store, mount, waits, settle } = harness()
        mount(); await settle()
        api.pickAiModel.mockRejectedValueOnce(refusal('MODEL_CONTEXT_INSUFFICIENT'))
        await expect(store.pick('novel', target.profile_id)).rejects.toMatchObject({ code: 'MODEL_CONTEXT_INSUFFICIENT' })
        expect(waits).toEqual([])
        expect(store.getSnapshot()).toMatchObject({ offline: false })
        expect(store.getSnapshot().context).toBe(member)
        expect(store.getSnapshot().saving.size).toBe(0)
    })

    it('keeps trying a pick the server did not answer, and says it was not saved when it gives up', async () => {
        const { api, store, mount, waits, settle } = harness()
        mount(); await settle()
        const next = { ...member, version: version('2') }
        api.pickAiModel.mockRejectedValueOnce(network()).mockRejectedValueOnce(network()).mockResolvedValueOnce(next)
        await store.pick('novel', target.profile_id)
        expect(waits).toEqual([1_000, 2_000])
        expect(store.getSnapshot().context).toBe(next)

        api.pickAiModel.mockRejectedValue(network())
        await expect(store.pick('novel', null)).rejects.toBeInstanceOf(PickNotSavedError)
        expect(store.getSnapshot()).toMatchObject({ offline: true })
        // The choice that is still in force is the one shown.
        expect(store.getSnapshot().context).toBe(next)
    })

    it('sends picks one after another and lets the last one for an activity own what is shown', async () => {
        const { api, store, mount, settle } = harness()
        mount(); await settle()
        const first = held<AiContext>(); const second = held<AiContext>()
        api.pickAiModel.mockReturnValueOnce(first.promise).mockReturnValueOnce(second.promise)
        const other = named('App novelist')

        const one = store.pick('novel', target.profile_id)
        const two = store.pick('novel', other.profile_id)
        await settle()
        // The second waits for the first answer.
        expect(api.pickAiModel).toHaveBeenCalledTimes(1)
        expect(activityOf(store.getSnapshot().context!, 'novel').pick).toEqual({ kind: 'profile', profile_id: other.profile_id })

        first.resolve({ ...member, version: version('3') })
        await one; await settle()
        expect(api.pickAiModel).toHaveBeenCalledTimes(2)
        // The first answer does not put the first pick back on screen.
        expect(activityOf(store.getSnapshot().context!, 'novel').pick).toEqual({ kind: 'profile', profile_id: other.profile_id })
        expect(store.getSnapshot().saving.has('novel')).toBe(true)

        const last = { ...member, version: version('4') }
        second.resolve(last)
        await two
        expect(store.getSnapshot().context).toBe(last)
        expect(store.getSnapshot().saving.size).toBe(0)
    })

    it('lets a send wait for the pick that is being saved, whatever its outcome', async () => {
        const { api, store, mount, settle } = harness()
        mount(); await settle()
        await expect(store.settled('novel')).resolves.toBeUndefined()
        const answer = held<AiContext>()
        api.pickAiModel.mockReturnValueOnce(answer.promise)
        const saved = store.pick('novel', target.profile_id).catch(() => 'refused')
        let waited = false
        const waiting = store.settled('novel').then(() => { waited = true })
        await settle()
        expect(waited).toBe(false)
        answer.reject(refusal())
        await waiting
        expect(waited).toBe(true)
        await expect(saved).resolves.toBe('refused')
        // Another activity never waited.
        await expect(store.settled('chat_group')).resolves.toBeUndefined()
    })

    it('does not let a read that began before a pick put the older document back', async () => {
        const { api, store, mount, clock, settle, wake } = harness()
        mount(); await settle()
        const slowRead = held<AiContext>()
        api.getAiContext.mockReturnValueOnce(slowRead.promise)
        clock.now += MODEL_CONTEXT_FRESH_MS
        wake(); await settle()
        const next = { ...member, version: version('5') }
        api.pickAiModel.mockResolvedValueOnce(next)
        await store.pick('novel', target.profile_id)
        slowRead.resolve(member)
        await settle()
        expect(store.getSnapshot().context).toBe(next)
    })

    it('stores the default, moving only the activities that follow it', async () => {
        const { api, store, mount, settle } = harness()
        mount(); await settle()
        const answer = held<AiContext>()
        api.pickAiDefault.mockReturnValueOnce(answer.promise)
        const saved = store.pickDefault(target.profile_id)
        const shown = store.getSnapshot().context!
        expect(shown.preferences.default_profile_id).toBe(target.profile_id)
        expect([...store.getSnapshot().saving]).toEqual(['default'])
        // It could not write a card on the old default; it can on this one.
        expect(activityOf(member, 'card_generation').effective).toBeNull()
        expect(activityOf(shown, 'card_generation')).toMatchObject({ problem: null, effective: { profile_id: target.profile_id, source: 'user_default' } })
        // Its own pick, an activity that never follows a default, and one the app assigns: all untouched.
        for (const feature of ['chat_adventure', 'callbot', 'image_prompt'] as const) expect(activityOf(shown, feature)).toBe(activityOf(member, feature))
        answer.resolve(member)
        await saved
        expect(store.getSnapshot().context).toBe(member)
    })

    it('refuses a pick before any document is held', async () => {
        const { store } = harness()
        await expect(store.pick('novel', target.profile_id)).rejects.toBeInstanceOf(PickNotSavedError)
    })
})

describe('picking for several activities at once', () => {
    const target = named('App writer')

    it('shows the pick on every one of them at once and stores them in one write', async () => {
        const { api, store, mount, settle } = harness()
        mount(); await settle()
        const answer = held<AiContext>()
        api.pickAiModelFor.mockReturnValueOnce(answer.promise)

        const saved = store.pickFor(['chat_adventure', 'chat_character', 'chat_group'], target.profile_id)
        const shown = store.getSnapshot()
        for (const feature of ['chat_adventure', 'chat_character', 'chat_group'] as const) {
            expect(activityOf(shown.context!, feature)).toMatchObject({ pick: { kind: 'profile', profile_id: target.profile_id },
                effective: { profile_id: target.profile_id, source: 'user_feature' } })
        }
        expect([...shown.saving].sort()).toEqual(['chat_adventure', 'chat_character', 'chat_group'])
        await settle()
        expect(api.pickAiModelFor).toHaveBeenCalledTimes(1)
        expect(api.pickAiModelFor).toHaveBeenCalledWith(['chat_adventure', 'chat_character', 'chat_group'], target.profile_id)
        expect(api.pickAiModel).not.toHaveBeenCalled()

        const next = { ...member, version: version('2') }
        answer.resolve(next)
        await saved
        expect(store.getSnapshot().context).toBe(next)
        expect(store.getSnapshot().saving.size).toBe(0)
    })

    it('puts every one of them back when the server refuses', async () => {
        const { api, store, mount, settle } = harness()
        mount(); await settle()
        api.pickAiModelFor.mockRejectedValueOnce(refusal('FEATURE_BYOK_DISABLED'))
        await expect(store.pickFor(['novel', 'novel_assistant'], target.profile_id)).rejects.toMatchObject({ code: 'FEATURE_BYOK_DISABLED' })
        expect(store.getSnapshot().context).toBe(member)
        expect(store.getSnapshot().saving.size).toBe(0)
    })

    it('lets a send for any of them wait for the write', async () => {
        const { api, store, mount, settle } = harness()
        mount(); await settle()
        const answer = held<AiContext>()
        api.pickAiModelFor.mockReturnValueOnce(answer.promise)
        const saved = store.pickFor(['novel', 'novel_assistant'], null)
        let waited = false
        void store.settled('novel_assistant').then(() => { waited = true })
        await settle()
        expect(waited).toBe(false)
        answer.resolve(member)
        await saved; await settle()
        expect(waited).toBe(true)
    })

    it('uses the single-activity route for one activity, and refuses an empty list', async () => {
        const { api, store, mount, settle } = harness()
        mount(); await settle()
        api.pickAiModel.mockResolvedValueOnce(member)
        await store.pickFor(['novel'], target.profile_id)
        expect(api.pickAiModel).toHaveBeenCalledWith('novel', target.profile_id)
        expect(api.pickAiModelFor).not.toHaveBeenCalled()
        await expect(store.pickFor([], target.profile_id)).rejects.toBeInstanceOf(PickNotSavedError)
    })
})

describe('setting activities to the app\'s choice', () => {
    it('shows it at once, sends one write, and takes the document the server answers with', async () => {
        const { api, store, mount, settle } = harness()
        mount(); await settle()
        const answer = held<AiContext>()
        api.pickAiRecommended.mockReturnValueOnce(answer.promise)

        const saved = store.pickRecommended(['novel', 'card_generation'])
        const shown = store.getSnapshot()
        // Both followed the default; now each runs on what the app assigns to it.
        for (const feature of ['novel', 'card_generation'] as const) {
            const activity = activityOf(shown.context!, feature)
            expect(activity.pick).toEqual({ kind: 'recommended' })
            expect(activity.effective?.profile_id).toBe(activityOf(member, feature).recommended_profile_id)
            expect(activity.effective?.source.startsWith('system_')).toBe(true)
        }
        expect([...shown.saving].sort()).toEqual(['card_generation', 'novel'])
        expect(activityOf(shown.context!, 'chat_character')).toBe(activityOf(member, 'chat_character'))
        await settle()
        expect(api.pickAiRecommended).toHaveBeenCalledTimes(1)
        expect(api.pickAiRecommended).toHaveBeenCalledWith(['novel', 'card_generation'])
        expect(api.pickAiModel).not.toHaveBeenCalled()

        const next = { ...member, version: version('8') }
        answer.resolve(next)
        await saved
        expect(store.getSnapshot().context).toBe(next)
        expect(store.getSnapshot().saving.size).toBe(0)
    })

    it('goes back when the server refuses, and asks for at least one activity', async () => {
        const { api, store, mount, settle } = harness()
        mount(); await settle()
        api.pickAiRecommended.mockRejectedValueOnce(refusal('FEATURE_SELECTION_DISABLED'))
        await expect(store.pickRecommended(['novel'])).rejects.toMatchObject({ code: 'FEATURE_SELECTION_DISABLED' })
        expect(store.getSnapshot().context).toBe(member)
        await expect(store.pickRecommended([])).rejects.toBeInstanceOf(PickNotSavedError)
    })
})

describe('another account', () => {
    it('drops everything of the previous one, including answers still on their way', async () => {
        const { api, store, mount, switchAccount, settle } = harness()
        mount(); await settle()
        const answer = held<AiContext>()
        api.pickAiModel.mockReturnValueOnce(answer.promise)
        const saved = store.pick('novel', named('App writer').profile_id)
        await settle()

        const theirs = { ...member, version: version('6') }
        api.getAiContext.mockResolvedValueOnce(theirs)
        switchAccount('user:bob:2')
        expect(store.getSnapshot()).toMatchObject({ accountKey: 'user:bob:2', status: 'loading', context: null })
        expect(store.getSnapshot().saving.size).toBe(0)
        // The new account's first read holds no document of the old one.
        expect(api.getAiContext).toHaveBeenLastCalledWith(undefined)
        await settle()
        expect(store.getSnapshot().context).toBe(theirs)

        answer.resolve({ ...member, version: version('7') })
        await saved; await settle()
        expect(store.getSnapshot().context).toBe(theirs)
    })
})

describe('the prediction between a click and the answer', () => {
    it('follows the document for a pick it lists as unfit, a model it does not list, and going back', () => {
        const plain = named('App plain')
        const unfit = withPendingPicks(member, new Map([['card_generation', toPick(plain.profile_id)]]))
        expect(activityOf(unfit, 'card_generation')).toMatchObject({ effective: null,
            problem: { code: 'PROFILE_INCOMPATIBLE', role: 'primary', missing: ['json'], profile_id: plain.profile_id, source: 'user_feature' } })
        const gone = '99999999-9999-4999-8999-999999999999'
        expect(activityOf(withPendingPicks(member, new Map([['novel', toPick(gone)]])), 'novel').problem)
            .toEqual({ code: 'PROFILE_UNAVAILABLE', profile_id: gone, source: 'user_feature' })

        // Giving up the pick for adventures falls to the default, which runs them.
        const followed = activityOf(withPendingPicks(member, new Map([['chat_adventure', toPick(null)]])), 'chat_adventure')
        expect(followed.pick).toEqual({ kind: 'inherit' })
        expect(followed).toMatchObject({ problem: null, effective: { profile_id: member.preferences.default_profile_id, source: 'user_default' } })
        // Giving up a pick for card generation falls to the same default, which cannot run it.
        const picked = withPendingPicks(member, new Map([['card_generation', toPick(named('App writer').profile_id)]]))
        expect(activityOf(picked, 'card_generation')).toMatchObject({ problem: null, effective: { source: 'user_feature' } })
        const back = activityOf(withPendingPicks(picked, new Map([['card_generation', toPick(null)]])), 'card_generation')
        expect(back.pick).toEqual({ kind: 'inherit' })
        expect(back.effective).toBeNull()
        expect(back.problem).toMatchObject({ profile_id: member.preferences.default_profile_id, source: 'user_default' })
        // A call never follows the default: it falls to the app's choice.
        const call = activityOf(withPendingPicks(member, new Map([['callbot', toPick(null)]])), 'callbot')
        expect(call.effective).toMatchObject({ profile_id: activityOf(member, 'callbot').recommended_profile_id })
        expect(call.effective?.source.startsWith('system_')).toBe(true)
        // Clearing the default sends its followers to the app's choice.
        const cleared = withPendingPicks(member, new Map(), null)
        expect(activityOf(cleared, 'card_generation').effective?.profile_id).toBe(activityOf(member, 'card_generation').recommended_profile_id)
        expect(withPendingPicks(member, new Map())).toBe(member)
    })

    it('sets an activity to the app\'s choice where it follows a default, and stores nothing where it does not', () => {
        const app = (feature: LlmFeature) => new Map<LlmFeature, AiPick>([[feature, { kind: 'recommended' }]])
        // Card generation follows the default, which cannot run it. Set to the app's choice it runs on the app's model.
        const cards = activityOf(withPendingPicks(member, app('card_generation')), 'card_generation')
        expect(cards.pick).toEqual({ kind: 'recommended' })
        expect(cards.problem).toBeNull()
        expect(cards.effective?.profile_id).toBe(activityOf(member, 'card_generation').recommended_profile_id)
        expect(cards.effective?.source.startsWith('system_')).toBe(true)
        // A call never follows a default: the app's choice is what no pick already means there.
        expect(activityOf(withPendingPicks(member, app('callbot')), 'callbot').pick).toEqual({ kind: 'inherit' })
        // A new default does not reach an activity set to the app's choice. It still reaches the others.
        const set = withPendingPicks(member, app('novel'))
        const mine = named('My writer')
        const moved = withPendingPicks(set, new Map(), mine.profile_id)
        expect(activityOf(moved, 'novel')).toBe(activityOf(set, 'novel'))
        expect(activityOf(moved, 'card_generation').effective).toMatchObject({ profile_id: mine.profile_id, source: 'user_default' })
    })
})

describe('what one control reads', () => {
    const snapshot = (context: AiContext | null, extra: Partial<ReturnType<ReturnType<typeof harness>['store']['getSnapshot']>> = {}) =>
        ({ accountKey: 'a', context, status: context ? 'ready' as const : 'loading' as const, offline: false, saving: new Set<LlmFeature | 'default'>(), ...extra })

    it('names the model in use and where it comes from', () => {
        const adventure = readModelChoice(snapshot(member), 'chat_adventure')
        expect(adventure).toMatchObject({ status: 'ready', name: 'Adventure chat', canChoose: true, origin: 'pick', problem: null })
        expect(adventure.pickedId).toBe(named('My writer').profile_id)
        expect(adventure.current?.name).toBe('My writer')
        const novel = readModelChoice(snapshot(member), 'novel')
        expect(novel).toMatchObject({ origin: 'default', pickedId: null })
        expect(novel.current?.name).toBe('App plain')
        expect(novel.fallback).toMatchObject({ origin: 'default', refusal: null })
        expect(readModelChoice(snapshot(member), 'image_prompt')).toMatchObject({ canChoose: false, origin: 'recommended' })
    })

    it('splits the models into those that can run the activity and those that cannot, with the reason', () => {
        const cards = readModelChoice(snapshot(member), 'card_generation')
        expect(cards.app.map(model => model.name)).toEqual(['App writer'])
        expect(cards.own.map(model => model.name)).toEqual(['My endpoint', 'My writer'])
        expect(cards.unavailable.map(item => [item.model.name, item.refusal.code])).toEqual([
            ['App novelist', 'PROFILE_INCOMPATIBLE'], ['App plain', 'PROFILE_INCOMPATIBLE'], ['App tiny', 'MODEL_CONTEXT_INSUFFICIENT']])
        // The default cannot write a card: the control names the model it stopped on, and the way back leads to the same wall.
        expect(cards.current).toBeNull()
        expect(cards.problem).toMatchObject({ code: 'PROFILE_INCOMPATIBLE', missing: ['json'], source: 'user_default' })
        expect(cards.problem?.model?.name).toBe('App plain')
        expect(cards.fallback).toMatchObject({ origin: 'default', refusal: { code: 'PROFILE_INCOMPATIBLE' } })
        expect(cards.recommendedId).toBe(named('App writer').profile_id)

        // A call takes app models only, and its way back is the app's choice, never the default.
        const call = readModelChoice(snapshot(member), 'callbot')
        expect(call.own).toEqual([])
        expect(call.unavailable.filter(item => item.model.scope === 'user').map(item => item.refusal.code))
            .toEqual(['FEATURE_BYOK_DISABLED', 'FEATURE_BYOK_DISABLED'])
        expect(call.fallback!.origin).toBe('recommended')
    })

    it('offers the app\'s choice as a row of its own only where giving up the pick leads to the default', () => {
        // Novel follows the default: the app's choice is a different thing to store.
        const novel = readModelChoice(snapshot(member), 'novel')
        expect(novel.recommend).toEqual({ model: named('App novelist'), refusal: null, chosen: false })
        // A call never follows the default, and an account with no default has none to differ from.
        expect(readModelChoice(snapshot(member), 'callbot').recommend).toBeNull()
        const noDefault = withPendingPicks(member, new Map(), null)
        expect(readModelChoice(snapshot(noDefault), 'novel').recommend).toBeNull()

        const set = withPendingPicks(member, new Map<LlmFeature, AiPick>([['novel', { kind: 'recommended' }]]))
        const followed = readModelChoice(snapshot(set), 'novel')
        expect(followed).toMatchObject({ origin: 'recommended', pickedId: null, problem: null, recommend: { chosen: true } })
        expect(followed.current?.name).toBe('App novelist')
        // Giving the choice up leads back to the default.
        expect(followed.fallback).toMatchObject({ origin: 'default', model: named('App plain') })
        // A model the host keeps itself has no such row: it is a model or nothing.
        expect(readHeldModelChoice(snapshot(member), 'novel', { mode: 'inherit' }).recommend).toBeNull()
    })

    it('reads several activities set to the app\'s choice as one line', () => {
        const features: LlmFeature[] = ['card_generation', 'card_assistant']
        const before = readGroupChoice(snapshot(member), features)
        expect(before.recommend).toEqual({ model: named('App writer'), refusal: null, chosen: false, varies: false })
        const set = withPendingPicks(member, new Map<LlmFeature, AiPick>(features.map(feature => [feature, { kind: 'recommended' }])))
        const after = readGroupChoice(snapshot(set), features)
        expect(after).toMatchObject({ several: undefined, origin: 'recommended', recommend: { chosen: true } })
        expect(after.current?.name).toBe('App writer')
        // One of them set, the other not: the line is mixed and marks no row.
        const half = withPendingPicks(member, new Map<LlmFeature, AiPick>([['card_generation', { kind: 'recommended' }]]))
        expect(readGroupChoice(snapshot(half), features)).toMatchObject({ several: 'mixed', recommend: { chosen: false } })
        // Novel's app model is another one: no one model to name for the three.
        expect(readGroupChoice(snapshot(member), [...features, 'novel']).recommend).toMatchObject({ model: null, varies: true })
    })

    it('says loading, unavailable, hidden and saving', () => {
        expect(readModelChoice(snapshot(null), 'novel')).toMatchObject({ status: 'loading', current: null })
        expect(readModelChoice(snapshot(null, { status: 'unavailable', offline: true }), 'novel')).toMatchObject({ status: 'unavailable', offline: true })
        expect(readModelChoice(snapshot(member), 'novel', false).status).toBe('hidden')
        const without = { ...member, activities: member.activities.filter(item => item.feature !== 'novel') }
        expect(readModelChoice(snapshot(without), 'novel').status).toBe('hidden')
        expect(readModelChoice(snapshot(member, { saving: new Set(['novel' as const]) }), 'novel').saving).toBe(true)
    })
})

describe('a change made somewhere else', () => {
    it('reads again at once, even inside the fresh window', async () => {
        const { api, mount, settle, changedElsewhere } = harness()
        mount(); await settle()
        changedElsewhere(); await settle()
        expect(api.getAiContext).toHaveBeenCalledTimes(2)
    })

    it('reads a new publication announced during a pick after its older answer', async () => {
        const { api, store, mount, settle, changedElsewhere } = harness()
        mount()
        await settle()
        const pending = held<AiContext>()
        api.pickAiModel.mockReturnValueOnce(pending.promise)
        const writer = named('App writer')
        const pick = store.pick('novel', writer.profile_id)
        const saved = withPendingPicks(member, new Map([['novel', toPick(writer.profile_id)]]))
        const fresh = { ...saved, version: version('b'), models: saved.models.map(model => model === writer
            ? { ...model, revision_id: '22222222-2222-4222-8222-222222222222' } : model) }
        api.getAiContext.mockResolvedValueOnce(fresh)
        changedElsewhere()
        await settle()
        expect(api.getAiContext).toHaveBeenCalledOnce()
        pending.resolve(saved)
        await pick
        await settle()
        expect(store.getSnapshot().confirmed).toBe(fresh)
        expect(readModelChoice(store.getSnapshot(), 'novel').current?.revision_id).toBe('22222222-2222-4222-8222-222222222222')
    })

    it('reads once more after a read that was already on its way', async () => {
        const { api, store, mount, settle, changedElsewhere } = harness()
        const first = held<AiContext>()
        api.getAiContext.mockReturnValueOnce(first.promise)
        mount()
        // The model was saved while the first read was in the air: that read may predate it.
        changedElsewhere()
        const newer = { ...member, version: version('b') }
        api.getAiContext.mockResolvedValueOnce(newer)
        first.resolve(member); await settle()
        expect(api.getAiContext).toHaveBeenCalledTimes(2)
        expect(store.getSnapshot().context).toBe(newer)
    })

    it('is remembered while no control is mounted: the next one reads', async () => {
        const { api, mount, settle, changedElsewhere } = harness()
        const stop = mount(); await settle(); stop()
        changedElsewhere(); await settle()
        expect(api.getAiContext).toHaveBeenCalledTimes(1)
        mount(); await settle()
        expect(api.getAiContext).toHaveBeenCalledTimes(2)
    })
})

describe('building a request', () => {
    it('hands out the document it holds without asking again, and reads when it holds none', async () => {
        const { api, store, mount, clock, settle } = harness()
        // Nothing mounted yet: the first send reads.
        await expect(store.current()).resolves.toBe(member)
        expect(api.getAiContext).toHaveBeenCalledTimes(1)
        mount(); await settle()
        // Past the fresh window a send still does not wait for a revalidation.
        clock.now += MODEL_CONTEXT_FRESH_MS * 10
        await expect(store.current()).resolves.toBe(member)
        expect(api.getAiContext).toHaveBeenCalledTimes(1)
    })

    it('says so when there is no document to read', async () => {
        const { api, store, settle } = harness()
        api.getAiContext.mockRejectedValue(refusal('FEATURE_FLAG_DISABLED'))
        const read = store.current().catch((error: unknown) => error)
        await settle()
        expect(await read).toBeInstanceOf(ModelContextUnavailableError)
    })
})

describe('root assigning the app\'s model', () => {
    const writer = named('App writer').profile_id

    it('makes it the app default when there is none', async () => {
        const { api, store, mount, settle } = harness()
        mount(); await settle()
        await store.assign('novel', writer)
        expect(api.getLlmPreferences).toHaveBeenCalledWith()
        expect(api.saveLlmPreferences).toHaveBeenCalledWith({ default_profile_id: writer, feature_profiles: {} }, 4)
        // The document is read again: the assignment changed what everyone runs on.
        expect(api.getAiContext).toHaveBeenCalledTimes(2)
    })

    it('assigns it to the one activity when a default exists, keeping the others', async () => {
        const { api, store, mount, settle } = harness()
        const plain = named('App plain').profile_id
        api.getLlmPreferences.mockResolvedValueOnce({ default_profile_id: plain, feature_profiles: { callbot: plain }, row_version: 9 })
        mount(); await settle()
        await store.assign('novel', writer)
        expect(api.saveLlmPreferences).toHaveBeenCalledWith({ default_profile_id: plain, feature_profiles: { callbot: plain, novel: writer } }, 9)
    })

    it('gives the server\'s reason and stores nothing more when it refuses', async () => {
        const { api, store, mount, settle } = harness()
        mount(); await settle()
        api.saveLlmPreferences.mockRejectedValueOnce(refusal('PROFILE_INCOMPATIBLE'))
        await expect(store.assign('novel', writer)).rejects.toMatchObject({ code: 'PROFILE_INCOMPATIBLE' })
        expect(api.getAiContext).toHaveBeenCalledTimes(1)
    })
})

describe('root changing the app\'s assignment', () => {
    const writer = named('App writer').profile_id
    const plain = named('App plain').profile_id

    it('changes one activity and keeps the rest of what is saved, read fresh', async () => {
        const { api, store, mount, settle } = harness()
        api.getLlmPreferences.mockResolvedValueOnce({ default_profile_id: plain, feature_profiles: { callbot: plain }, row_version: 9 })
        mount(); await settle()
        await store.setPolicy('novel', writer)
        expect(api.getLlmPreferences).toHaveBeenCalledWith()
        expect(api.saveLlmPreferences).toHaveBeenCalledWith({ default_profile_id: plain, feature_profiles: { callbot: plain, novel: writer } }, 9)
        expect(api.getAiContext).toHaveBeenCalledTimes(2)
    })

    it('returns an activity to the app default', async () => {
        const { api, store, mount, settle } = harness()
        api.getLlmPreferences.mockResolvedValueOnce({ default_profile_id: plain, feature_profiles: { callbot: plain, novel: writer }, row_version: 9 })
        mount(); await settle()
        await store.setPolicy('novel', null)
        expect(api.saveLlmPreferences).toHaveBeenCalledWith({ default_profile_id: plain, feature_profiles: { callbot: plain } }, 9)
    })

    it('changes the default for everyone without touching the activities', async () => {
        const { api, store, mount, settle } = harness()
        api.getLlmPreferences.mockResolvedValueOnce({ default_profile_id: plain, feature_profiles: { novel: writer }, row_version: 3 })
        mount(); await settle()
        await store.setPolicy('default', writer)
        expect(api.saveLlmPreferences).toHaveBeenCalledWith({ default_profile_id: writer, feature_profiles: { novel: writer } }, 3)
    })

    it('gives the server\'s reason and reads nothing again when it refuses', async () => {
        const { api, store, mount, settle } = harness()
        mount(); await settle()
        api.saveLlmPreferences.mockRejectedValueOnce(refusal('PROFILE_INCOMPATIBLE'))
        await expect(store.setPolicy('novel', writer)).rejects.toMatchObject({ code: 'PROFILE_INCOMPATIBLE' })
        expect(api.getAiContext).toHaveBeenCalledTimes(1)
    })
})

describe('a choice the host keeps itself', () => {
    const ready = { accountKey: 'user:alice:1', context: member, status: 'ready' as const, offline: false, saving: new Set<LlmFeature>() }

    it('follows the activity while the host holds no model', () => {
        const own = readModelChoice(ready, 'novel')
        const heldChoice = readHeldModelChoice(ready, 'novel', { mode: 'inherit' })
        expect(heldChoice.current).toBe(own.current)
        expect(heldChoice.pickedId).toBeNull()
        expect(heldChoice.fallback!.model).toBe(own.current)
    })

    it('shows the model the host holds, whatever is saved for the activity', () => {
        const plain = named('App plain')
        const heldChoice = readHeldModelChoice(ready, 'novel', { mode: 'profile', profile_id: plain.profile_id })
        expect(heldChoice).toMatchObject({ pickedId: plain.profile_id, origin: 'pick', problem: null, saving: false })
        expect(heldChoice.current).toBe(plain)
    })

    it('says why a held model cannot run, or that it is gone, and never switches', () => {
        const unfit = Object.entries(member.unfit).find(([, features]) => features.novel)!
        const stopped = readHeldModelChoice(ready, 'novel', { mode: 'profile', profile_id: unfit[0] })
        expect(stopped.current).toBeNull()
        expect(stopped.problem).toMatchObject({ code: unfit[1].novel!.code, source: 'user_feature', profile_id: unfit[0] })
        const gone = readHeldModelChoice(ready, 'novel', { mode: 'profile', profile_id: '99999999-9999-4999-8999-999999999999' })
        expect(gone.current).toBeNull()
        expect(gone.problem).toMatchObject({ code: 'PROFILE_UNAVAILABLE', model: null })
    })
})

it('drops a queued preference before dispatch after the owner changes without subscribers', async () => {
    const { api, store, settle, mount, switchAccount } = harness()
    const unmount = mount()
    await settle()
    const firstAnswer = held<AiContext>()
    api.pickAiDefault.mockReturnValueOnce(firstAnswer.promise)
    const first = store.pickDefault(member.models[0].profile_id)
    await settle()
    const second = store.pick('novel', member.models[0].profile_id)
    unmount()
    switchAccount('user:bob:2')
    firstAnswer.resolve(member)
    await Promise.all([first, second])
    expect(api.pickAiModel).not.toHaveBeenCalled()
})

describe('pending builtin preferences', () => {
    it('waits through superseded defaults for inherited activities and leaves explicit picks alone', async () => {
        const { store, mount, api, settle } = harness()
        mount()
        await settle()
        const first = held<AiContext>()
        const second = held<AiContext>()
        api.pickAiDefault.mockReturnValueOnce(first.promise).mockReturnValueOnce(second.promise)
        const writing = store.pickDefault(named('App writer').profile_id)
        const pending = readModelChoice(store.getSnapshot(), 'novel')
        expect(pending.saving).toBe(true)
        expect(pending.applied?.name).toBe('App plain')
        expect(pending.current?.name).toBe('App writer')
        expect(readModelChoice(store.getSnapshot(), 'callbot').saving).toBe(false)
        const sent = vi.fn()
        const ready = store.settled('novel').then(sent)
        await store.settled('callbot')
        const newer = store.pickDefault(null)
        first.resolve(withPendingPicks(member, new Map(), named('App writer').profile_id))
        await writing
        await settle()
        expect(sent).not.toHaveBeenCalled()
        second.resolve(withPendingPicks(member, new Map(), null))
        await Promise.all([newer, ready])
        expect(sent).toHaveBeenCalledOnce()
        expect(readModelChoice(store.getSnapshot(), 'novel').origin).toBe('recommended')
    })

    it.each(['CREDIT_TARIFF_UNAVAILABLE', 'PLATFORM_CONNECTION_UNAVAILABLE'])('does not retry %s like a transport failure', async code => {
        const { store, mount, api, settle, waits } = harness()
        mount()
        await settle()
        api.pickAiModel.mockRejectedValue(new ApiError(503, code, { code }))
        await expect(store.pick('novel', named('App writer').profile_id)).rejects.toMatchObject({ code })
        expect(waits).toEqual([])
        expect(store.getSnapshot().offline).toBe(false)
        expect(readModelChoice(store.getSnapshot(), 'novel').current?.name).toBe('App plain')
    })
})
