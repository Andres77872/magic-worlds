/**
 * Email deep-link bootstrap.
 *
 * api.auth emails password-reset / email-activation links as PATH-based URLs:
 *   {base}/auth/password/reset?token=<lookup_id.secret>
 *   {base}/auth/email/verify?token=<lookup_id.secret>
 *
 * This SPA is hash-routed, so on first load we detect those two paths, lift the
 * single-use token OUT of the URL (never into localStorage), rewrite the address
 * bar to the internal hash route, and hand the token to the reset/verify page.
 * Keep the value in memory. Only a full navigation to clean a blocked
 * History API needs a temporary sessionStorage handoff.
 */

export type AuthDeepLinkKind = 'password-reset' | 'verify-email' | 'google-login'

interface AuthDeepLink {
    kind: AuthDeepLinkKind
    token: string
    error?: string
}

const PATH_TO_KIND: Record<string, AuthDeepLinkKind> = {
    '/auth/password/reset': 'password-reset',
    '/auth/email/verify': 'verify-email',
    // BFF-mediated Google return: {SPA}/auth/google/return?code=<delivery>|error=<reason>
    '/auth/google/return': 'google-login',
}

const KIND_TO_HASH: Record<AuthDeepLinkKind, string> = {
    'password-reset': '#/password-reset',
    'verify-email': '#/verify-email',
    'google-login': '#/google-callback',
}

const SESSION_KEY = 'mw:auth-deeplink'

let pending: AuthDeepLink | null = null
let redirecting = false

export function authRedirectPending(): boolean {
    return redirecting
}

function normalizePath(pathname: string): string {
    return pathname.replace(/\/+$/, '') || '/'
}

/**
 * Run once at startup, BEFORE React mounts. If the current URL is a provider
 * email link, stash the token, rewrite the URL to the internal hash route, and
 * return the kind so the router lands on the right page. Returns null otherwise.
 */
export function consumeAuthDeepLink(): AuthDeepLinkKind | null {
    if (typeof window === 'undefined') return null
    const pathKind = PATH_TO_KIND[normalizePath(window.location.pathname)]
    const [hashPath, query] = window.location.hash.split('?')
    const hashKind = query && hashPath === '#/verify-email' ? 'verify-email'
        : query && hashPath === '#/password-reset' ? 'password-reset' : null
    const kind = pathKind || hashKind
    if (!kind) return null
    clearAuthDeepLink()
    const search = new URLSearchParams(pathKind ? window.location.search : query)
    const values = search.getAll(kind === 'google-login' ? 'code' : 'token')
    const token = values.length === 1 ? values[0] : ''
    const error = kind === 'google-login' ? search.get('error') ?? undefined : undefined
    pending = { kind, token, error }
    const target = `/${KIND_TO_HASH[kind]}`
    try {
        window.history.replaceState(null, '', target)
    } catch {
        // Replacing only the fragment would leave the credential in the path query.
        redirecting = true
        try {
            window.sessionStorage.setItem(SESSION_KEY, JSON.stringify(pending))
        } catch {
            // The clean page will show the missing-link state.
        }
        pending = null
        try {
            window.location.replace(target)
        } catch {
            clearAuthDeepLink()
            redirecting = true
        }
    }
    return kind
}

/** Read (without clearing) the token captured for a given page kind. */
export function readAuthDeepLinkToken(kind: AuthDeepLinkKind): string | null {
    if (pending?.kind === kind) return pending.token || null
    if (typeof window === 'undefined') return null
    try {
        const raw = window.sessionStorage.getItem(SESSION_KEY)
        if (!raw) return null
        const parsed = JSON.parse(raw) as AuthDeepLink
        return parsed.kind === kind ? parsed.token || null : null
    } catch {
        return null
    }
}

/** Read (without clearing) the error captured for a given page kind (Google return). */
export function readAuthDeepLinkError(kind: AuthDeepLinkKind): string | null {
    if (pending?.kind === kind) return pending.error || null
    if (typeof window === 'undefined') return null
    try {
        const raw = window.sessionStorage.getItem(SESSION_KEY)
        if (!raw) return null
        const parsed = JSON.parse(raw) as AuthDeepLink
        return parsed.kind === kind ? parsed.error || null : null
    } catch {
        return null
    }
}

/** Clear the stashed token after a page has consumed it (the token is single-use). */
export function clearAuthDeepLink(): void {
    pending = null
    if (typeof window === 'undefined') return
    try {
        window.sessionStorage.removeItem(SESSION_KEY)
    } catch {
        // ignore
    }
}
