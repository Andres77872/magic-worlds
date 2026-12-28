import type { TFunction } from 'i18next'

/**
 * The failure codes of a model request that have their own copy
 * (llmProfiles.recovery.<CODE>, in every language). The server sends a code
 * for each kind of failure; one missing here falls back to a generic "failed"
 * that tells the user nothing, so every code the server's transport lets
 * through (PROVIDER_ERROR_STATUS) and every request-size or time limit belongs
 * in this list. llmRecovery.test.ts checks the copy exists.
 */
export const LLM_RECOVERY_CODES: readonly string[] = [
    'VISUAL_REFERENCE_LIMIT', 'VISUAL_IMAGE_TOO_LARGE', 'VISUAL_CELL_INVALID', 'VISUAL_CARD_NOT_FOUND',
    'VISUAL_ASSET_UNAVAILABLE', 'VISUAL_SUBJECT_UNAVAILABLE', 'VISUAL_CHAT_NOT_FOUND',
    'VISUAL_REVISION_CONFLICT', 'VISUAL_MODEL_UNSUPPORTED', 'VISUAL_SCENE_TOO_LONG', 'IMAGE_PROFILE_SETTINGS_INVALID',
    'CREDIT_DAY_EXHAUSTED',
    'CREDIT_CYCLE_EXHAUSTED',
    'CREDIT_QUOTE_CHANGED',
    'CREDIT_AUTH_REQUIRED',
    'CREDIT_INTENT_CONFLICT',
    'CREDIT_CONCURRENCY_LIMIT',
    'CREDIT_QUANTITY_LIMIT',
    'CREDIT_OPERATION_LIMIT',
    'CREDIT_OPERATION_DISABLED',
    'CREDIT_SOURCE_INSUFFICIENT',
    'CREDIT_TARIFF_UNAVAILABLE',
    'CREDIT_POLICY_UNAVAILABLE',
    'CREDIT_PAUSED',
    'CREDIT_QUANTITY_INVALID',
    'CREDIT_ACCOUNT_NOT_FOUND',
    'CREDIT_ADMIN_INVALID',
    'CREDIT_RECEIPT_NOT_FOUND',
    'CREDIT_RECONCILING',
    'CREDIT_CALL_LIMIT',
    'LLM_EXECUTION_IN_PROGRESS', 'LLM_EXECUTION_RECOVERY_REQUIRED', 'LLM_EXECUTION_FINISHED', 'LLM_EXECUTION_UPSTREAM_FAILED', 'OPERATION_NOT_COMPLETED',
    'TOOL_CONNECTION_UNAVAILABLE', 'TOOL_AUTHORIZATION_FAILED',
    'LLM_EXECUTION_UNAVAILABLE', 'LLM_EXECUTION_INTENT_CHANGED', 'PROFILE_REVISION_CHANGED', 'BYOK_CREDENTIAL_REQUIRED',
    'BYOK_CREDENTIAL_REJECTED', 'BYOK_CREDENTIAL_INVALID', 'PROVIDER_AUTHENTICATION_REJECTED',
    // A personal key the model service cannot attach: the model's setup does not allow it, or no model takes it.
    'BYOK_BINDING_INVALID', 'BYOK_CREDENTIAL_FORBIDDEN',
    'PROVIDER_PERMISSION_DENIED', 'PROVIDER_RATE_LIMITED', 'PROVIDER_QUOTA_EXCEEDED',
    'PROVIDER_UNAVAILABLE', 'BYOK_TRANSPORT_UNSUPPORTED', 'CUSTOM_PROVIDER_URL_FORBIDDEN', 'LLM_CREDENTIAL_HTTPS_REQUIRED',
    // A request over the model's context window or the profile's own budgets, and a reply that ran out of time.
    'PROVIDER_CONTEXT_EXCEEDED', 'EXECUTION_INPUT_LIMIT_EXCEEDED', 'EXECUTION_MESSAGE_LIMIT_EXCEEDED', 'PROVIDER_TIMEOUT',
    'STORY_CONTEXT_BUDGET_EXCEEDED', 'STORY_WRITER_PROFILE_LIMIT',
    // What is always sent (instructions and the current message) alone is over the profile's budgets.
    'COMPLETE_CONTEXT_EXCEEDS_TOKEN_LIMIT', 'COMPLETE_CONTEXT_EXCEEDS_MESSAGE_LIMIT',
    // The app's own transport bounds and a reply that did not arrive whole.
    'LLM_EXECUTION_INPUT_LIMIT', 'LLM_EXECUTION_RESPONSE_LIMIT', 'LLM_EXECUTION_UPSTREAM_REJECTED',
    'LLM_EXECUTION_STREAM_INCOMPLETE', 'LLM_EXECUTION_STREAM_INVALID',
    // Admission: concurrency and daily limits, and a request whose record changed under it.
    'LLM_EXECUTION_CAPACITY_EXHAUSTED', 'BYOK_DAILY_CAPACITY_EXHAUSTED', 'LLM_WRITER_DAILY_CAPACITY_EXHAUSTED',
    'LLM_EXECUTION_ERASED', 'LLM_EXECUTION_SCOPE_CHANGED', 'LLM_EXECUTION_LEASE_LOST', 'LLM_EXECUTION_RESULT_INVALID',
    'LLM_EXECUTION_RETRY_ALREADY_EXISTS', 'LLM_EXECUTION_REFUND_INVALID',
    // A chat's own records: saved messages it could not read, a reply it could not save as complete.
    'CHAT_RECORD_INVALID', 'CHAT_TERMINAL_INVALID', 'ADVENTURE_TITLE_INVALID',
    // A chat socket's refusals for the conversation itself: another reply running, a conversation that
    // changed, a reply the server lost or whose record it could not read, a retry that no longer fits,
    // a reply in the wrong format, and a stop whose outcome could not be confirmed.
    'CHAT_CONVERSATION_BUSY', 'CHAT_CONTEXT_STALE', 'CHAT_TURN_LEASE_LOST', 'CHAT_RETRY_CONFLICT',
    'CHAT_RESPONSE_CONTRACT_INVALID', 'CHAT_EXECUTION_RECORD_INVALID', 'CHAT_CANCEL_RECONCILIATION_FAILED',
    // Transport to the model service.
    'BYOK_SECURE_TRANSPORT_REQUIRED', 'PROVIDER_TARGET_UNAVAILABLE', 'PROVIDER_TARGET_REVISION_CHANGED',
    'LLM_EXECUTION_UPSTREAM_INVALID', 'LLM_EXECUTION_CATALOG_UNAVAILABLE', 'PROFILE_STREAMING_UNSUPPORTED',
    // The chosen model cannot run this activity.
    'PROVIDER_MODEL_UNAVAILABLE', 'MODEL_CONTEXT_INSUFFICIENT', 'PLATFORM_CONNECTION_UNAVAILABLE', 'FEATURE_BYOK_DISABLED',
    'PROFILE_INCOMPATIBLE', 'PROFILE_UNAVAILABLE', 'PROFILE_PARAMETER_UNSUPPORTED', 'CATALOG_UNAVAILABLE',
    'PROFILE_ENDPOINT_UNSUPPORTED', 'PROFILE_CONFIGURATION_INVALID', 'PROFILE_CREDENTIAL_MODE_INVALID',
    'SYSTEM_PROFILE_NOT_CONFIGURED', 'FEATURE_SELECTION_DISABLED',
    // The model service refused an option the request asks for, or the reply did not match the required format.
    'PROVIDER_FEATURE_UNSUPPORTED', 'INVALID_REQUEST_OPTIONS', 'STRUCTURED_OUTPUT_INVALID', 'LLM_JSON_OUTPUT_INVALID',
]
const CODES = new Set(LLM_RECOVERY_CODES)

/** Only fixed, known codes may become user-facing errors. */
export function llmRecoveryCode(error: unknown): string | null {
    const code = error && typeof error === 'object' ? (error as { code?: unknown }).code : undefined
    return typeof code === 'string' && CODES.has(code) ? code : null
}

/** Copy for request-recovery outcomes and refused admissions that tells the user what another try will do; null otherwise. */
export function llmRecoveryMessage(error: unknown, t: TFunction): string | null {
    // Some media jobs return lowercase codes. Normalize only the display lookup.
    const raw = error && typeof error === 'object' && 'code' in error ? error.code : undefined
    const code = typeof raw === 'string' ? raw.toUpperCase() : ''
    if (code === 'INSUFFICIENT_CREDITS') return t('llmProfiles.recovery.CREDIT_SOURCE_INSUFFICIENT')
    if (CODES.has(code)) return t(`llmProfiles.recovery.${code}`)
    return code.startsWith('CREDIT_') ? t('accountCredits.unavailable') : null
}
