export type LlmCredentialMode = 'platform' | 'user_byok'

/** Shared by context, compatibility and assignment responses. */
export const LLM_FEATURES = [
    'card_generation', 'card_assistant', 'novel',
    'chat_adventure', 'chat_character', 'chat_group',
    'lorebook_assistant', 'lorebook_extraction',
    'image_prompt', 'theme_song_writer', 'callbot',
    'app_assistant', 'novel_assistant', 'moderation',
] as const
export type LlmFeature = typeof LLM_FEATURES[number]

export function isLlmFeature(value: unknown): value is LlmFeature {
    return typeof value === 'string' && (LLM_FEATURES as readonly string[]).includes(value)
}

export type LlmSelection =
    | { mode: 'inherit' }
    | { mode: 'profile'; profile_id: string }

/** Transient execution input; exclude from history, drafts and preferences. */
export interface LlmRequest {
    retry_of_execution_id?: string
    selection?: LlmSelection
    expected_revision_id?: string
    credentials?: { api_key: string }
}

/**
 * Where the model of an execution came from, in the server's order: named by the request, the chat's own
 * model, the caller's pick for the activity, their default, then the app's assignment and its default.
 */
export const LLM_RESOLUTION_SOURCES = ['explicit', 'session', 'user_feature', 'user_default', 'system_feature', 'system_default'] as const
export type LlmResolutionSource = typeof LLM_RESOLUTION_SOURCES[number]

/** True for a value the server may report as an execution's `resolution_source`. */
export function isLlmResolutionSource(value: unknown): value is LlmResolutionSource {
    return typeof value === 'string' && (LLM_RESOLUTION_SOURCES as readonly string[]).includes(value)
}

/**
 * The models one chat keeps for itself (`model_choices` on its messages, and the answer of its two selection
 * routes). `null`: the chat keeps none and follows the activity's model, or the account's image default.
 */
export interface ChatModelChoices {
    llm_profile_id: string | null
    image_profile_id: string | null
}

export interface LlmExecutionProvenance {
    execution_id: string
    profile_id: string
    revision_id: string
    resolution_source: LlmResolutionSource
    credential_mode: LlmCredentialMode
    replayed: boolean
}
