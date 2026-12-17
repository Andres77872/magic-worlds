/** Why a model cannot be used for an activity, in the user's words: the server's code, and what the model lacks. */
import { useCallback } from 'react'
import { useTranslation } from 'react-i18next'
import type { AiRefusal } from '@/shared/types/aiContext.types'

export function useRefusalReason(): (refusal: Pick<AiRefusal, 'code' | 'missing'>) => string {
    const { t } = useTranslation()
    return useCallback(refusal => {
        if (refusal.code === 'CREDIT_TARIFF_UNAVAILABLE') return t('accountCredits.unavailable')
        if (refusal.code === 'PROFILE_INCOMPATIBLE' && refusal.missing?.length) {
            return t('aiModels.reason.needs', { capabilities: refusal.missing.map(capability => t(`aiModels.capability.${capability}`)).join(', ') })
        }
        return t(`aiModels.reason.${refusal.code}`, { defaultValue: t('aiModels.reason.other') })
    }, [t])
}
