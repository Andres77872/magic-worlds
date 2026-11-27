/** What a failed profile request says on screen: the server's code in words, never a bare "failed" when the code is known. */
import { useCallback } from 'react'
import { useTranslation } from 'react-i18next'
import { ApiError } from '@/infrastructure/api'

const KNOWN_ERRORS = new Set(['PROFILE_IN_USE', 'PROFILE_REQUEST_INVALID', 'PROFILE_VERSION_CONFLICT', 'PROFILE_UNAVAILABLE',
    'CATALOG_UNAVAILABLE', 'PROFILE_JSON_INVALID'])

export function useProfileError(): (failure: unknown) => string {
    const { t } = useTranslation()
    return useCallback((failure: unknown) => {
        if (!(failure instanceof ApiError) || !failure.code) return t('llmProfiles.failed')
        return KNOWN_ERRORS.has(failure.code) ? t(`llmProfiles.errors.${failure.code}`) : `${t('llmProfiles.failed')} (${failure.code})`
    }, [t])
}

export function errorCode(failure: unknown): string {
    return failure instanceof ApiError ? failure.code ?? '' : ''
}
