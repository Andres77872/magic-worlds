import { createContext, useContext } from 'react'
import type { CreditBalance } from '@/shared/types/credits.types'

export const CREDIT_REFRESH_CHANNEL = 'mw-credits'
export const CreditsContext = createContext<{ balance: CreditBalance | null; reload: () => void; lastRead?: () => CreditBalance | null; failed: boolean }>({
    balance: null, reload: () => {}, failed: false,
})
export const useCredits = () => useContext(CreditsContext)
