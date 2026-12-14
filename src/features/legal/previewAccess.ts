import type { PageType } from '@/shared/types'

// Local preview acknowledgement only. Account attestations remain versioned on the server.
export const APP_WARNING_ACCEPTANCE_KEY = 'magic_worlds:app-warning-accepted:v1'

export function hasAcceptedPreview(): boolean {
    try {
        return localStorage.getItem(APP_WARNING_ACCEPTANCE_KEY) === 'accepted'
    } catch {
        return false
    }
}

export function rememberPreviewAcceptance() {
    try {
        localStorage.setItem(APP_WARNING_ACCEPTANCE_KEY, 'accepted')
    } catch {
        // The shell keeps the acknowledgement in memory for this visit.
    }
}

/** Public reading and single-use return links must be reachable before entering the app. */
export function isPreviewPublicPage(page: PageType, signedIn: boolean) {
    if (page === 'landing') return !signedIn
    return page === 'about' || page === 'contact' || page === 'privacy' || page === 'disclaimer'
        || page === 'terms' || page === 'password-reset' || page === 'verify-email'
        || page === 'google-callback' || page === 'not-found'
}
