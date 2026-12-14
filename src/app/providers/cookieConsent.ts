/**
 * v1 persists browser choices from the former banner. No analytics are active.
 * A future optional purpose needs a new version and its own informed choice.
 */
export type CookieCategory = 'essential' | 'analytics'

export type CookieDecision = 'all' | 'essential'

export interface CookieConsent {
    version: number
    decision: CookieDecision
    categories: Record<CookieCategory, boolean>
    /** ISO timestamp of when the choice was made. */
    decidedAt: string
}

export const COOKIE_CONSENT_KEY = 'magic_worlds:cookie-consent:v1'
export const COOKIE_CONSENT_VERSION = 1

/** Build a consent record. Essential is always forced on — it cannot be declined. */
export function makeConsent(decision: CookieDecision, categories: Record<CookieCategory, boolean>): CookieConsent {
    return {
        version: COOKIE_CONSENT_VERSION,
        decision,
        categories: { ...categories, essential: true },
        decidedAt: new Date().toISOString(),
    }
}

export function readConsent(): CookieConsent | null {
    try {
        const raw = localStorage.getItem(COOKIE_CONSENT_KEY)
        if (!raw) return null
        const parsed = JSON.parse(raw) as Partial<CookieConsent> | null
        // Ignore records from a previous schema so a future bump re-asks cleanly.
        if (!parsed || parsed.version !== COOKIE_CONSENT_VERSION) return null
        if (parsed.decision !== 'all' && parsed.decision !== 'essential') return null
        return {
            version: COOKIE_CONSENT_VERSION,
            decision: parsed.decision,
            categories: {
                essential: true,
                analytics: parsed.categories?.analytics === true,
            },
            decidedAt: typeof parsed.decidedAt === 'string' ? parsed.decidedAt : '',
        }
    } catch {
        return null
    }
}

export function writeConsent(consent: CookieConsent): boolean {
    try {
        localStorage.setItem(COOKIE_CONSENT_KEY, JSON.stringify(consent))
        return true
    } catch {
        return false
    }
}

export function clearConsent(): void {
    try {
        localStorage.removeItem(COOKIE_CONSENT_KEY)
    } catch {
        // ignore
    }
}
