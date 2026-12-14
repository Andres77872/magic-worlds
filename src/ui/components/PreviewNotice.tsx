import { useTranslation } from 'react-i18next'
import { releasedInAppCopy } from '@/features/legal/documents/consentCopy'
import { legalLanguage } from '@/features/legal/documents/legalPending'
import { isVoicesFeatureEnabled } from '@/shared/featureFlags'
import { useFeatureFlags } from '@/shared/hooks/useFeatureFlags'

/** Shared by the first sign-in, password registration and direct app entry. */
export function PreviewNotice({ includeTerms = true }: { includeTerms?: boolean }) {
    useFeatureFlags()
    const { t, i18n } = useTranslation()
    return (
        <details className="group text-label leading-relaxed text-fg-muted">
            <summary className="cursor-pointer rounded-sm font-semibold text-ember-400 hover:text-ember-300">
                {t('warning.details')}
            </summary>
            <ul className="my-2 list-disc space-y-1 pl-5">
                <li>{t('warning.ageRequirement')}</li>
                <li>{t('warning.contentSaved')}</li>
                <li>{t('warning.localOnly')}</li>
                <li>{t('warning.authRequired')}</li>
                <li>{t('warning.wipe')}</li>
                <li>{t('warning.nsfw')}</li>
                <li>{t('warning.aiContent')}</li>
                <li>{t('warning.noPersonalData')}</li>
                <li>{t('warning.credits')}</li>
                {isVoicesFeatureEnabled() && (
                    <li>{releasedInAppCopy('warningVoice', legalLanguage(i18n.language)) ?? t('warning.voice')}</li>
                )}
            </ul>
            <p className="flex flex-wrap gap-x-4 gap-y-1">
                {(['disclaimer', 'privacy', 'terms'] as const).filter(page => page !== 'terms' || includeTerms).map(page => (
                    <a key={page} href={`#/${page}`} target="_blank" rel="noopener noreferrer"
                        className="font-semibold text-ember-400 underline underline-offset-2 hover:text-ember-300">
                        {t(`legal.links.${page}`)}
                    </a>
                ))}
            </p>
        </details>
    )
}
