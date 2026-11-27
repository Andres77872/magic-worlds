import { act, renderHook, waitFor } from '@testing-library/react'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { MODEL_CONTEXT_CHANGED_EVENT, parseAiContext } from '@/infrastructure/api/aiContext'
import { authSession } from '@/infrastructure/api/authSession'
import memberWire from '@/test/fixtures/aiContext.member.json'
import type { AiContext } from '@/shared/types/aiContext.types'
import type { ModelContextSnapshot, ModelContextStore } from './modelContext'
import { modelFor, resolvedProfile, useResolvedProfile } from './resolvedProfile'

const mocks = vi.hoisted(() => ({ resolve: vi.fn() }))
vi.mock('@/infrastructure', () => ({ apiService: { resolveLlmProfile: mocks.resolve } }))
vi.mock('./modelContext', () => ({ modelContext: { subscribe: () => () => {}, getSnapshot: () => ({ context: null }) } }))

const member = parseAiContext(JSON.parse(JSON.stringify(memberWire)))
const REVISION = '22222222-2222-4222-8222-222222222222'
const REPUBLISHED = '33333333-3333-4333-8333-333333333333'
const profile = (revision = REVISION) => ({ profile_id: 'p', revision_id: revision })

/** A store a test moves by hand: what the controls read, and which picks are still on their way. */
function fakeStore(context: AiContext) {
    let snapshot: ModelContextSnapshot = { accountKey: 'alice', context, status: 'ready', offline: false, saving: new Set() }
    const listeners = new Set<() => void>()
    return {
        store: { subscribe: (listener: () => void) => { listeners.add(listener); return () => listeners.delete(listener) }, getSnapshot: () => snapshot } as unknown as ModelContextStore,
        set(next: Partial<ModelContextSnapshot>) { snapshot = { ...snapshot, ...next }; act(() => listeners.forEach(listener => listener())) },
    }
}

beforeEach(() => { authSession.continueSignedOut(); authSession.authenticate('alice', 'FAKE_APP_TOKEN'); mocks.resolve.mockReset() })
afterEach(() => { authSession.continueSignedOut() })

describe('the model a request runs on, as the document has it', () => {
    it('is what the activity is on, or the model the host holds', () => {
        const novel = member.activities.find(item => item.feature === 'novel')!
        expect(modelFor(member, 'novel', { mode: 'inherit' })?.profile_id).toBe(novel.effective!.profile_id)
        const other = member.models.find(model => model.profile_id !== novel.effective!.profile_id && !member.unfit[model.profile_id]?.novel)!
        expect(modelFor(member, 'novel', { mode: 'profile', profile_id: other.profile_id })).toBe(other)
    })

    it('is none for a model that cannot run the activity, one that is not listed, and an activity with nothing set', () => {
        const [unfitId] = Object.entries(member.unfit).find(([, features]) => features.novel)!
        expect(modelFor(member, 'novel', { mode: 'profile', profile_id: unfitId })).toBeNull()
        expect(modelFor(member, 'novel', { mode: 'profile', profile_id: '99999999-9999-4999-8999-999999999999' })).toBeNull()
        const unset = { ...member, activities: member.activities.map(item => item.feature === 'novel' ? { ...item, effective: null, problem: { code: 'SYSTEM_PROFILE_NOT_CONFIGURED' } } : item) }
        expect(modelFor(unset, 'novel', { mode: 'inherit' })).toBeNull()
    })
})

describe('the server\'s resolution', () => {
    it('is read once per activity, model and revision, however many ask', async () => {
        mocks.resolve.mockResolvedValue(profile())
        const [first, second] = await Promise.all([resolvedProfile('novel', { mode: 'inherit' }, REVISION), resolvedProfile('novel', { mode: 'inherit' }, REVISION)])
        await resolvedProfile('novel', { mode: 'inherit' }, REVISION)
        expect(second).toBe(first)
        expect(mocks.resolve).toHaveBeenCalledTimes(1)
        expect(mocks.resolve).toHaveBeenCalledWith('novel', { mode: 'inherit' })

        // Another activity, another model and a republished model are different reads.
        await resolvedProfile('chat_character', { mode: 'inherit' }, REVISION)
        await resolvedProfile('novel', { mode: 'profile', profile_id: 'other' }, REVISION)
        mocks.resolve.mockResolvedValue(profile(REPUBLISHED))
        await resolvedProfile('novel', { mode: 'inherit' }, REPUBLISHED)
        await resolvedProfile('novel', { mode: 'inherit' }, REPUBLISHED)
        expect(mocks.resolve).toHaveBeenCalledTimes(4)
    })

    it('hands over an answer for another revision without keeping it, and has the document read again', async () => {
        const changed = vi.fn()
        window.addEventListener(MODEL_CONTEXT_CHANGED_EVENT, changed)
        try {
            // The document says REVISION; the server already runs the republished one.
            mocks.resolve.mockResolvedValue(profile(REPUBLISHED))
            await expect(resolvedProfile('novel', { mode: 'inherit' }, REVISION)).resolves.toEqual(profile(REPUBLISHED))
            expect(changed).toHaveBeenCalledTimes(1)
            // Nothing was kept, so the next caller asks again (and the answer is still not this revision's).
            await resolvedProfile('novel', { mode: 'inherit' }, REVISION)
            expect(mocks.resolve).toHaveBeenCalledTimes(2)
            expect(changed).toHaveBeenCalledTimes(2)

            // An answer for the revision asked about is kept and announces nothing.
            mocks.resolve.mockResolvedValue(profile())
            await resolvedProfile('chat_character', { mode: 'inherit' }, REVISION)
            await resolvedProfile('chat_character', { mode: 'inherit' }, REVISION)
            expect(mocks.resolve).toHaveBeenCalledTimes(3)
            expect(changed).toHaveBeenCalledTimes(2)
        } finally {
            window.removeEventListener(MODEL_CONTEXT_CHANGED_EVENT, changed)
        }
    })

    it('does not keep a failed read', async () => {
        mocks.resolve.mockRejectedValueOnce(new TypeError('Failed to fetch')).mockResolvedValueOnce(profile())
        await expect(resolvedProfile('novel', { mode: 'inherit' }, REVISION)).rejects.toThrow('Failed to fetch')
        await expect(resolvedProfile('novel', { mode: 'inherit' }, REVISION)).resolves.toEqual(profile())
    })

    it('is not offered to the next account', async () => {
        mocks.resolve.mockResolvedValue(profile())
        await resolvedProfile('novel', { mode: 'inherit' }, REVISION)
        authSession.continueSignedOut(); authSession.authenticate('bob', 'FAKE_APP_TOKEN')
        await resolvedProfile('novel', { mode: 'inherit' }, REVISION)
        expect(mocks.resolve).toHaveBeenCalledTimes(2)
    })
})

describe('a screen reading the resolved model', () => {
    const novel = member.activities.find(item => item.feature === 'novel')!
    const current = member.models.find(model => model.profile_id === novel.effective!.profile_id)!
    const other = member.models.find(model => model.profile_id !== current.profile_id && !member.unfit[model.profile_id]?.novel)!
    const answerFor = (model: typeof current) => ({ profile_id: model.profile_id, revision_id: model.revision_id })

    it('does not ask while a pick for the activity is still being saved, then asks once', async () => {
        // The control already shows the picked model, but the server has not stored it: asking now would
        // file the previous model's answer under the new one.
        const picked = { ...member, activities: member.activities.map(item => item.feature === 'novel' ? { ...item, effective: { ...item.effective!, profile_id: other.profile_id } } : item) }
        const harness = fakeStore(picked)
        harness.set({ saving: new Set(['novel']) })
        mocks.resolve.mockResolvedValue(answerFor(other))
        const { result } = renderHook(() => useResolvedProfile('novel', undefined, true, harness.store))
        await act(async () => { await Promise.resolve() })
        expect(mocks.resolve).not.toHaveBeenCalled()
        expect(result.current).toBeNull()

        harness.set({ saving: new Set() })
        await waitFor(() => expect(result.current).toEqual(answerFor(other)))
        expect(mocks.resolve).toHaveBeenCalledTimes(1)
    })

    it('asks at once for a model the host holds itself, whatever is being saved', async () => {
        const harness = fakeStore(member)
        harness.set({ saving: new Set(['novel']) })
        mocks.resolve.mockResolvedValue(answerFor(other))
        const { result } = renderHook(() => useResolvedProfile('novel', { mode: 'profile', profile_id: other.profile_id }, true, harness.store))
        await waitFor(() => expect(result.current).toEqual(answerFor(other)))
        expect(mocks.resolve).toHaveBeenCalledWith('novel', { mode: 'profile', profile_id: other.profile_id })
    })

    it('shows nothing for an answer that belongs to another revision', async () => {
        const harness = fakeStore(member)
        mocks.resolve.mockResolvedValue({ profile_id: current.profile_id, revision_id: REPUBLISHED })
        const { result } = renderHook(() => useResolvedProfile('novel', undefined, true, harness.store))
        await waitFor(() => expect(mocks.resolve).toHaveBeenCalledTimes(1))
        await act(async () => { await Promise.resolve() })
        expect(result.current).toBeNull()
    })

    it('reads nothing when it is switched off', async () => {
        const harness = fakeStore(member)
        const { result } = renderHook(() => useResolvedProfile('novel', undefined, false, harness.store))
        await act(async () => { await Promise.resolve() })
        expect(mocks.resolve).not.toHaveBeenCalled()
        expect(result.current).toBeNull()
    })
})
