/**
 * What a reply of the copilot carries besides its text. Every part is optional:
 * the published prompt decides which ones it writes, and a reply without them
 * still reads as text.
 */
import type { AssistantChatMessage } from '@/shared/types/assistant.types'
import type { CardPlace } from './cardEdits'

export interface CopilotFinding {
    /** Where it is. A finding about a whole category has no attribute, so it only reads. */
    place: CardPlace | null
    note: string
    /** What the copilot would write there. */
    value?: string
}

type Arguments = Record<string, unknown>

const isRecord = (value: unknown): value is Arguments => typeof value === 'object' && value !== null && !Array.isArray(value)

function replyArguments(message: AssistantChatMessage): Arguments {
    const call: unknown = Array.isArray(message.tool_calls) ? message.tool_calls[0] : undefined
    const written = isRecord(call) && isRecord(call.function) ? call.function.arguments : undefined
    if (isRecord(written)) return written
    try {
        const parsed: unknown = typeof written === 'string' ? JSON.parse(written) : null
        return isRecord(parsed) ? parsed : {}
    } catch {
        return {}
    }
}

const texts = (value: unknown): string[] =>
    (Array.isArray(value) ? value.filter((item): item is string => typeof item === 'string').map((item) => item.trim()).filter(Boolean) : [])

/** Answers the author can take with one tap. */
export const quickReplies = (message: AssistantChatMessage): string[] => texts(replyArguments(message).quick_replies)

/** A reply asked for ideas without room for them apart writes one per line. Anything else is prose, and stays as it is. */
export function ideasIn(message: AssistantChatMessage): string[] {
    const offered = quickReplies(message)
    if (offered.length > 0) return offered
    const lines = message.content.split('\n').map((line) => line.replace(/^\s*(?:[-*•]|\d+[.)])\s+/u, '').trim()).filter(Boolean)
    return lines.length >= 2 && lines.length <= 5 ? lines : []
}

/** The findings of a review, when the reply lists them. */
export function findingsIn(message: AssistantChatMessage): CopilotFinding[] {
    const review = replyArguments(message).review
    if (!Array.isArray(review)) return []
    return review.flatMap((item): CopilotFinding[] => {
        if (!isRecord(item) || typeof item.note !== 'string' || !item.note.trim()) return []
        const place = typeof item.field === 'string' ? { field: item.field }
            : typeof item.category === 'string' && typeof item.attribute === 'string' ? { category: item.category, attribute: item.attribute } : null
        return [{ place, note: item.note.trim(), ...(typeof item.value === 'string' && item.value.trim() ? { value: item.value } : {}) }]
    })
}

/**
 * The reply named the attributes one by one instead of writing the whole list
 * again, so one that is gone was taken out on purpose.
 */
export function removesOnPurpose(message: AssistantChatMessage): boolean {
    const patch = replyArguments(message).patch
    return isRecord(patch) && Array.isArray(patch.category_changes) && !('category' in patch)
}
