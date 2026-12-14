import { useCallback, useMemo, useState, type ReactNode } from 'react'
import { makeConsent, readConsent, writeConsent } from './cookieConsent'
import { CookieConsentContext, type CookieConsentContextValue } from './cookieConsentContext'

/** Essential storage needs no product opt-in. Keep earlier choices reviewable and revocable. */
export function CookieConsentProvider({ children }: { children: ReactNode }) {
    const [consent, setConsent] = useState(readConsent)
    const [isPreferencesOpen, setOpen] = useState(false)

    const acceptEssential = useCallback(() => {
        const next = makeConsent('essential', { essential: true, analytics: false })
        if (!writeConsent(next)) return false
        setConsent(next)
        setOpen(false)
        return true
    }, [])
    const value = useMemo<CookieConsentContextValue>(() => ({
        consent,
        isPreferencesOpen,
        acceptEssential,
        openPreferences: () => setOpen(true),
        closePreferences: () => setOpen(false),
    }), [consent, isPreferencesOpen, acceptEssential])

    return <CookieConsentContext.Provider value={value}>{children}</CookieConsentContext.Provider>
}
