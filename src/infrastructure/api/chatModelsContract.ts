/**
 * Wire parser for the models one chat keeps for itself: the `model_choices`
 * block of its messages, and the answer of its two selection routes.
 */
import type { ChatModelChoices } from '@/shared/types/llm.types'

const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i

function profileId(value: unknown): value is string | null {
    return value === null || (typeof value === 'string' && UUID.test(value))
}

/**
 * The block as the messages carry it, or `undefined` when it is absent or not what this file names.
 * `undefined` means "not known", never "the chat keeps no model": the caller leaves what it holds alone.
 */
export function readChatModelChoices(value: unknown): ChatModelChoices | undefined {
    if (!value || typeof value !== 'object' || Array.isArray(value)) return undefined
    // Only the two ids are read: a field a newer server adds beside them never reaches application state.
    const { llm_profile_id, image_profile_id } = value as Record<string, unknown>
    if (!profileId(llm_profile_id) || !profileId(image_profile_id)) return undefined
    return { llm_profile_id, image_profile_id }
}

/** The answer of a selection route. Strict: anything else is not an answer. */
export function parseChatModelChoices(value: unknown): ChatModelChoices {
    const choices = readChatModelChoices(value)
    if (!choices) throw new Error('Invalid chat model choices.')
    return choices
}
