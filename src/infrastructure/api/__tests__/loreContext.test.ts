import { describe, expect, it } from 'vitest'
import { validContinuity, validReport, validSimulation } from '../loreContext'

const row = {
    entryId: 'gate', lorebookId: 'book', title: 'Gate', matchedKeys: ['gate'], status: 'activated',
    reason: null, estimatedTokens: 3, insertionOrder: 0, priority: 0,
}
const recorded = {
    sources: [{ lorebookId: 'book', name: 'Book', revision: 'r1', budget: 200, attachments: [] }],
    results: [{ ...row, source: 'direct', pass: 1, parents: [], reasonCode: null, position: 0 }],
    tokenBudget: 200, totalEstimatedTokens: 3, factIds: [], sessionRevision: 4,
}

describe('lore context contract', () => {
    it('reads session memory as always on, with only the history and persona choices', () => {
        const state = { revision: 1, muted: [], facts: [], policy: { history: 'user', includePersona: false } }
        expect(validContinuity(state)).toBe(true)
        expect(validContinuity({ ...state, policy: { history: 'all', includePersona: false } })).toBe(false)
    })

    it('reads a reply decision with its sources, and an older reply with only its results', () => {
        expect(validReport({ state: 'recorded', total: 1, decision: recorded })).toBe(true)
        expect(validReport({ state: 'recorded', total: 1, decision: { ...recorded, sources: undefined } })).toBe(false)
        const older = { results: [row], tokenBudget: 200, totalEstimatedTokens: 3 }
        expect(validReport({ state: 'legacy', total: 1, decision: older })).toBe(true)
    })

    it('reads a comparison of the saved book and the draft', () => {
        const side = { ...recorded, promptPreview: 'A gate' }
        const comparison = { before: side, after: side, frozen: false, hypothetical: false, budget: 'books_only' }
        expect(validSimulation(comparison)).toBe(true)
        expect(validSimulation({ ...comparison, after: { ...side, promptPreview: undefined } })).toBe(false)
    })
})
