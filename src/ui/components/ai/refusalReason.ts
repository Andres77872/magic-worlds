/** Why a model cannot be used for an activity, in the user's words: the server's code, and what the model lacks. */
import { useCallback } from 'react'
import { useTranslation } from 'react-i18next'
import { assignmentIssuesFrom } from '@/features/llmProfiles/llmProfileModel'
import { llmRecoveryMessage } from '@/features/llmProfiles/llmRecovery'
import type { AiRefusal } from '@/shared/types/aiContext.types'

export function useRefusalReason(): (refusal: AiRefusal) => string {
    const { t } = useTranslation()
    return useCallback((refusal: AiRefusal) => {
        const reason = refusal.code === 'CREDIT_TARIFF_UNAVAILABLE' ? t('accountCredits.unavailable')
            : refusal.code === 'PROFILE_INCOMPATIBLE' && refusal.missing?.length
                ? t('aiModels.reason.needs', { capabilities: refusal.missing.map(capability => t(`aiModels.capability.${capability}`)).join(', ') })
                : t(`aiModels.reason.${refusal.code}`, { defaultValue: llmRecoveryMessage(refusal, t) ?? t('aiModels.reason.other') })
        return refusal.role && refusal.role !== 'primary' ? `${t(`llmProfiles.roles.${refusal.role}`)} · ${reason}` : reason
    }, [t])
}

/** A grouped write can fail for several uses. Keep their role and activity instead of just the outer code. */
export function useAssignmentRefusal() {
    const { t } = useTranslation()
    const reason = useRefusalReason()
    return useCallback((failure: unknown): string | null => {
        const issues = assignmentIssuesFrom(failure)
        if (!issues) return null
        const rows = Object.entries(issues.features).map(([feature, issue]) =>
            `${t(`llmProfiles.features.${feature}`)} · ${reason({ code: issue.code, role: issue.role ?? undefined })}`)
        if (rows.length) return rows.join(' · ')
        if (issues.general === 'PROFILE_VERSION_CONFLICT') return t('llmProfiles.errors.PROFILE_VERSION_CONFLICT')
        if (issues.default) return t('llmProfiles.recovery.SYSTEM_PROFILE_NOT_CONFIGURED')
        return null
    }, [t, reason])
}
