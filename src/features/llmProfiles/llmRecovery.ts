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
    'LLM_EXECUTION_IN_PROGRESS', 'LLM_EXECUTION_RECOVERY_REQUIRED', 'LLM_EXECUTION_FINISHED', 'LLM_EXECUTION_UPSTREAM_FAILED',
    'LLM_EXECUTION_UNAVAILABLE', 'LLM_EXECUTION_INTENT_CHANGED', 'PROFILE_REVISION_CHANGED', 'BYOK_CREDENTIAL_REQUIRED', 'PLATFORM_CREDITS_EXHAUSTED',
    'BYOK_CREDENTIAL_REJECTED', 'BYOK_CREDENTIAL_INVALID', 'PROVIDER_AUTHENTICATION_REJECTED',
    'PROVIDER_PERMISSION_DENIED', 'PROVIDER_RATE_LIMITED', 'PROVIDER_QUOTA_EXCEEDED',
    'PROVIDER_UNAVAILABLE', 'BYOK_TRANSPORT_UNSUPPORTED', 'CUSTOM_PROVIDER_URL_FORBIDDEN', 'LLM_CREDENTIAL_HTTPS_REQUIRED',
    // A request over the model's context window or the profile's own budgets, and a reply that ran out of time.
    'PROVIDER_CONTEXT_EXCEEDED', 'EXECUTION_INPUT_LIMIT_EXCEEDED', 'EXECUTION_MESSAGE_LIMIT_EXCEEDED', 'PROVIDER_TIMEOUT',
    // The app's own transport bounds and a reply that did not arrive whole.
    'LLM_EXECUTION_INPUT_LIMIT', 'LLM_EXECUTION_RESPONSE_LIMIT', 'LLM_EXECUTION_UPSTREAM_REJECTED',
    'LLM_EXECUTION_STREAM_INCOMPLETE', 'LLM_EXECUTION_STREAM_INVALID',
]
const CODES = new Set(LLM_RECOVERY_CODES)

/** Only fixed, known codes may become user-facing errors. */
export function llmRecoveryCode(error: unknown): string | null {
    const code = error && typeof error === 'object' ? (error as { code?: unknown }).code : undefined
    return typeof code === 'string' && CODES.has(code) ? code : null
}

/** Copy for request-recovery outcomes and refused admissions that tells the user what another try will do; null otherwise. */
export function llmRecoveryMessage(error: unknown, t: TFunction): string | null {
    const code = llmRecoveryCode(error)
    return code ? t(`llmProfiles.recovery.${code}`) : null
}
