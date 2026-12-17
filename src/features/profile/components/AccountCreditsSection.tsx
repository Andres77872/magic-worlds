import { CreditPanel } from '@/features/credits/CreditPanels'
import { CreditCodeRedemptionCard } from './CreditCodeRedemptionCard'
import { EmailCreditGrantClaimCard } from './EmailCreditGrantClaimCard'

interface Props {
    onRedeemed?: () => void
    autoClaimEmailCreditGrants?: boolean
}

export function AccountCreditsSection({ onRedeemed, autoClaimEmailCreditGrants = false }: Props) {
    return (
        <div className="flex flex-col gap-4">
            <CreditPanel />
            <EmailCreditGrantClaimCard autoClaim={autoClaimEmailCreditGrants} onClaimed={onRedeemed} />
            <CreditCodeRedemptionCard onRedeemed={onRedeemed} />
        </div>
    )
}
