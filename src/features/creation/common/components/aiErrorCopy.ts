/** What a failed card generation says, wherever it was started: the entry's box or the copilot. */
import type { TFunction } from 'i18next'
import { llmRecoveryMessage } from '@/features/llmProfiles/llmRecovery'

function supportSuffix(t: TFunction, requestId?: string): string {
    return requestId ? t('creation.common.aiGenerate.errors.supportId', { requestId }) : ''
}

function quotaRetry(t: TFunction, retryAfterSeconds?: number): string {
    return retryAfterSeconds
        ? t('creation.common.aiGenerate.errors.quotaRetryHours', { count: Math.ceil(retryAfterSeconds / 3600) })
        : t('creation.common.aiGenerate.errors.quotaRetryLater')
}

export function aiErrorCopy(error: unknown, noun: string, t: TFunction): string {
    const err = error as { message?: string; category?: string; code?: string; requestId?: string; retryAfterSeconds?: number }
    const suffix = supportSuffix(t, err.requestId)
    const recovery = llmRecoveryMessage(error, t)
    if (recovery) return `${recovery}${suffix}`
    if (err.code === 'ASSISTANT_CONTENT_NOT_FOUND') return t('copilot.sources.missing')
    switch (err.category) {
        case 'description_invalid':
            return `${err.message || t('creation.common.aiGenerate.errors.descriptionInvalid')}${suffix}`
        case 'quota_exceeded':
            return `${t('creation.common.aiGenerate.errors.quotaExceeded')}${quotaRetry(t, err.retryAfterSeconds)}${suffix}`
        case 'generation_in_flight':
            return `${t('creation.common.aiGenerate.errors.inFlight')}${suffix}`
        case 'generation_in_progress':
            return `${t('creation.common.aiGenerate.errors.inProgress', { noun })}${suffix}`
        case 'idempotency_conflict':
            return `${t('creation.common.aiGenerate.errors.idempotencyConflict')}${suffix}`
        case 'timeout':
            return `${t('creation.common.aiGenerate.errors.timeout', { noun })}${suffix}`
        case 'upstream_unavailable':
            return `${t('creation.common.aiGenerate.errors.upstreamUnavailable')}${suffix}`
        case 'invalid_generated_output':
            return `${t('creation.common.aiGenerate.errors.invalidOutput', { noun })}${suffix}`
        case 'persistence_failed':
            return `${t('creation.common.aiGenerate.errors.persistenceFailed', { noun })}${suffix}`
        case 'configuration_unavailable':
            return `${t('creation.common.aiGenerate.errors.configurationUnavailable')}${suffix}`
        default:
            return err.message || t('creation.common.aiGenerate.errors.generic', { noun })
    }
}
