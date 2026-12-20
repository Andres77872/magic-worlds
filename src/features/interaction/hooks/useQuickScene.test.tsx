import { act, renderHook } from '@testing-library/react'
import { describe, expect, it, vi } from 'vitest'
import type { MediaQuote } from '@/shared/types/credits.types'
import { creditFixture } from '@/features/credits/credit.fixtures'
import { gptProfile } from '@/features/imageProfiles/imageProfileFixtures'
import { publishedResult, publishedScene } from '@/test/fixtures/builtinScene'
import { chatVisual, referenceQuote } from '@/test/fixtures/characterVisual'
import { quickSceneOptions } from '../utils/manualScene'
import { useQuickScene } from './useQuickScene'

function setup() {
    const profile = publishedScene(gptProfile)
    const balance = creditFixture()
    const next = quickSceneOptions({ profile, balance, source: publishedResult(profile), selection: chatVisual })
    if (next.action !== 'execute') throw new Error('The fixture must represent an unchanged scene.')
    let resolve!: (quote: MediaQuote) => void
    const quoteMedia = vi.fn(() => new Promise<MediaQuote>(done => { resolve = done }))
    const generate = vi.fn().mockResolvedValue('started')
    const review = vi.fn()
    const args = { api: { quoteMedia }, profile, balance, generate, review, enabled: true, workspaceId: 'one', sessionId: 1 }
    const hook = renderHook((props: typeof args) => useQuickScene(props), { initialProps: args })
    const quote = { ...referenceQuote(2), basis: { effective_model: profile.offer!.inputs!.model_id,
        offering_revision: profile.offer!.offering_revision } }
    return { ...hook, args, generate, quoteMedia, review, quote, options: next.options, resolve: (q: MediaQuote) => resolve(q) }
}

describe('one-click builtin scene', () => {
    it('quotes only once on click and dispatches the very same reviewed inputs', async () => {
        const state = setup()
        expect(state.quoteMedia).not.toHaveBeenCalled()
        const first = state.result.current(20, state.options)
        await state.result.current(20, state.options)
        expect(state.quoteMedia).toHaveBeenCalledExactlyOnceWith({
            activity: 'image_generation', profile_id: state.options.imageProfileId, expected_row_version: 1,
            expected_offering_revision: state.options.offeringRevision, reference_count: 1, with_character_reference: true,
        }, expect.any(AbortSignal))
        expect(state.generate).not.toHaveBeenCalled()
        state.resolve(state.quote)
        await first
        expect(state.generate).toHaveBeenCalledExactlyOnceWith(20, state.options)
        expect(state.review).not.toHaveBeenCalled()
    })

    it('never submits a late quote for another model, room or workspace', async () => {
        for (const change of [{ profile: publishedScene() }, { sessionId: 2 }, { workspaceId: 'two' }, { enabled: false }]) {
            const state = setup()
            const first = state.result.current(20, state.options)
            act(() => state.rerender({ ...state.args, ...change }))
            state.resolve(state.quote)
            await first
            expect(state.generate).not.toHaveBeenCalled()
            expect(state.review).not.toHaveBeenCalled()
            state.unmount()
        }
    })

    it('reopens review on a change of payer, funding, account, effective model, price or route', async () => {
        for (const change of [
            { payer: 'user_byok' as const }, { requires_confirmation: true }, { max_credits: 3 }, { policy_hash: 'new' },
            { expires_at: 1 }, { as_of: '2032-06-01T00:00:00Z', expires_at: 1_900_000_000 },
            { account_sequence: -1 }, { funding_options: [] }, { basis: { effective_model: 'other' } },
            { basis: { offering_revision: 'd'.repeat(64) } },
        ]) {
            const state = setup()
            const first = state.result.current(20, state.options)
            state.resolve({ ...state.quote, ...change })
            await first
            expect(state.review).toHaveBeenCalledExactlyOnceWith(20, state.options)
            expect(state.generate).not.toHaveBeenCalled()
            state.unmount()
        }
    })
})
