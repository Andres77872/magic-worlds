/**
 * The identity of a request for a whole card. Asking again for the same thing
 * goes on with the same request, so an answer that was lost on the way is not
 * paid for twice.
 */
import { ApiError } from '@/infrastructure/api'
import { isLlmRequestSpent } from '@/infrastructure/api/llmIntent'
import type { LlmRequest } from '@/shared/types/llm.types'
import { makeRequestId } from '@/utils/uuid'

export interface CardAttempt {
    /** What is asked for: the idea, and the form it is for when there is one. */
    intent: string
    requestId: string
    idempotencyKey: string
    llm?: LlmRequest
}

const newAttempt = (intent: string): CardAttempt => ({
    intent, requestId: makeRequestId('mw-ai-card-req'), idempotencyKey: makeRequestId('mw-ai-card-idem'),
})

export const attemptFor = (last: CardAttempt | null, intent: string): CardAttempt => (last?.intent === intent ? last : newAttempt(intent))

/** What the next try uses. A spent request can never finish, so it starts another. */
export function attemptAfter(attempt: CardAttempt, error: unknown): CardAttempt | null {
    if (error instanceof ApiError && error.llmRetry) return { ...newAttempt(attempt.intent), llm: error.llmRetry }
    return isLlmRequestSpent(error) ? null : attempt
}

/** The idea as the server takes it: line breaks and tabs stay, other control characters do not. */
export const plainIdea = (text: string): string => text.replace(/\r\n?/g, '\n').replace(/[^\P{Cc}\n\t]+/gu, ' ').trim()
