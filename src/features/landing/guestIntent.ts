/**
 * The create action a guest picked on the front door before signing up, so the
 * new account lands straight in that creator instead of back on the landing.
 *
 * Session storage, not component state: sign-in remounts the landing (AppRouter
 * keys pages on the auth epoch) and Google sign-in leaves the page entirely.
 * It expires, and the landing clears it when the login modal is dismissed, so a
 * later unrelated sign-in never replays it.
 */
import type { CreateAction } from './components/landingContent'

// A password flow stays in this document even if sessionStorage is blocked.
// A full external redirect deliberately falls back to the ordinary home then.
let inMemory: string | null = null
const STORAGE_KEY = 'magic_worlds:guest-intent:v1'
const MAX_AGE_MS = 15 * 60 * 1000
const KEYS: ReadonlySet<string> = new Set<CreateAction['key']>(['character', 'world', 'item', 'adventure', 'novel', 'lorebook'])

export function rememberGuestIntent(key: CreateAction['key'], now = Date.now()): void {
    const raw = JSON.stringify({ key, at: now })
    try {
        sessionStorage.setItem(STORAGE_KEY, raw)
        inMemory = null
    } catch {
        inMemory = raw
    }
}

export function clearGuestIntent(): void {
    inMemory = null
    try {
        sessionStorage.removeItem(STORAGE_KEY)
    } catch {
        // Nothing stored.
    }
}

function readStored(): string | null {
    if (inMemory) return inMemory
    try {
        return sessionStorage.getItem(STORAGE_KEY)
    } catch {
        return null
    }
}

/** Consume a validated, still-fresh invitation at most once. */
export function takeGuestIntent(now = Date.now()): CreateAction['key'] | null {
    const raw = readStored()
    if (!raw) return null
    clearGuestIntent()
    try {
        const parsed = JSON.parse(raw) as { key?: unknown; at?: unknown }
        if (typeof parsed.key !== 'string' || !KEYS.has(parsed.key) || typeof parsed.at !== 'number') return null
        if (now - parsed.at > MAX_AGE_MS || now < parsed.at) return null
        return parsed.key as CreateAction['key']
    } catch {
        return null
    }
}
