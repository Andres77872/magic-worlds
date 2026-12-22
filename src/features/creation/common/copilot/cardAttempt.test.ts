import { describe, expect, it } from 'vitest'
import { ApiError } from '@/infrastructure/api'
import { attemptAfter, attemptFor, plainIdea } from './cardAttempt'

describe('the identity of a request for a card', () => {
    it('is the same while the author asks for the same thing', () => {
        const first = attemptFor(null, 'a valley of forges')
        expect(attemptFor(first, 'a valley of forges')).toBe(first)
        const other = attemptFor(first, 'a valley of bells')
        expect(other.requestId).not.toBe(first.requestId)
        expect(other.idempotencyKey).not.toBe(first.idempotencyKey)
    })

    it('goes on after a lost answer, and starts again when the request can never finish', () => {
        const first = attemptFor(null, 'a valley of forges')
        expect(attemptAfter(first, new TypeError('offline'))).toBe(first)

        const spent = new ApiError(502, 'failed')
        spent.llmRetry = { selection: { mode: 'inherit' }, retry_of_execution_id: 'execution-1' }
        const next = attemptAfter(first, spent)
        expect(next).toMatchObject({ intent: 'a valley of forges', llm: { retry_of_execution_id: 'execution-1' } })
        expect(next?.requestId).not.toBe(first.requestId)
    })

    it('keeps the line breaks and tabs of an idea, and none of the other control characters', () => {
        expect(plainIdea('  A smith.\r\n\tHer forge\u0000 is out.\u0007 ')).toBe('A smith.\n\tHer forge  is out.')
    })
})
