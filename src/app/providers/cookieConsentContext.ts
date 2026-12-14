import { createContext } from 'react'
import type { CookieConsent } from './cookieConsent'

export interface CookieConsentContextValue {
    consent: CookieConsent | null
    isPreferencesOpen: boolean
    acceptEssential: () => boolean
    openPreferences: () => void
    closePreferences: () => void
}

export const CookieConsentContext = createContext<CookieConsentContextValue | undefined>(undefined)
