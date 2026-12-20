import { Button } from '@/ui/primitives'
import { useTranslation } from 'react-i18next'
import { llmRecoveryMessage } from '@/features/llmProfiles/llmRecovery'
import type { MediaEstimate } from './useMediaQuote'

export function MediaCreditHint({ estimate, onRetry }: { estimate: MediaEstimate; onRetry?: () => void }) {
    const { t } = useTranslation()
    const { quote, refusal, changed } = estimate
    if (changed) return <>
        <p role="status" className="text-caption text-amber-500">{t('accountCredits.quoteChanged')}</p>
        {onRetry && <Button size="sm" variant="secondary" onClick={onRetry}>{t('common.tryAgain')}</Button>}
    </>
    if (!quote && !refusal) return null
    const message = !quote ? llmRecoveryMessage({ code: refusal }, t) ?? t('accountCredits.unavailable')
        : quote.payer === 'user_byok' ? t('accountCredits.keyUsage')
            : quote.requires_confirmation ? t('accountCredits.needsExtra')
                : t('accountCredits.afterSpend', { amount: quote.funding_options[0].remaining_after })
    return <p role="status" className="text-caption text-parchment-300">{message}</p>
}
