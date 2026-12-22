import type { AiOpenCard } from '@/shared/types/aiCard.types'
import { isLlmResolutionSource } from '@/shared/types/llm.types'

const object = (value: unknown): value is Record<string, unknown> => !!value && typeof value === 'object' && !Array.isArray(value)
const uuid = (value: unknown): value is string => typeof value === 'string' && /^[0-9a-f]{8}-[0-9a-f]{4}-[1-5][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i.test(value)
/** What a card written for a form can have. A saved one also has an id, a version and a workspace. */
const fields = new Set([
    'name', 'alias', 'description', 'role', 'is_default_persona', 'default_persona_id',
    'race', 'greeting', 'system_instructions', 'voice', 'type', 'rarity', 'effects', 'requirements',
    'limitations', 'origin', 'value', 'category', 'triggers', 'image_url', 'theme_song_url',
    'persona', 'characters', 'world', 'request_id', 'llm_execution',
])

function validExecution(plan: Record<string, unknown>): boolean {
    const keys = ['execution_id', 'profile_id', 'revision_id', 'resolution_source', 'credential_mode', 'replayed']
    return Object.keys(plan).length === keys.length && keys.every((key) => key in plan)
        && [plan.execution_id, plan.profile_id, plan.revision_id].every(uuid)
        && isLlmResolutionSource(plan.resolution_source)
        && ['platform', 'user_byok'].includes(plan.credential_mode as string) && typeof plan.replayed === 'boolean'
}

/**
 * A card written for the author's open form: nothing of it was saved, so a reply
 * that carries an id or a workspace belongs to another request.
 */
export function verifyOpenCard(value: unknown, requestId?: string): value is AiOpenCard {
    return object(value) && Object.keys(value).every((key) => fields.has(key))
        && typeof value.name === 'string' && !!value.name.trim() && typeof value.description === 'string'
        && typeof value.request_id === 'string' && /^[A-Za-z0-9._:-]{1,64}$/.test(value.request_id)
        && (requestId === undefined || value.request_id === requestId)
        && object(value.llm_execution) && validExecution(value.llm_execution)
}
