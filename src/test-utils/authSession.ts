import type { ContextType } from 'react'
import type { AuthContext } from '@/app/providers/AuthProvider'
import { AUTH_STORAGE_KEY, authSession, type AuthSessionPhase } from '@/infrastructure/api/authSession'
import type { User } from '@/shared/types/auth.types'

/** Everything `useAuth()` returns: a double typed with this cannot leave a field out. */
export type TestAuthValue = NonNullable<ContextType<typeof AuthContext>>

export function testUser(user_hash: string, username = user_hash): User {
    return { user_hash, username, user_type: 'consumer', created_at: null, updated_at: null }
}

export function setTestAccessToken(token: string): void {
    const session = authSession.getSnapshot()
    if (session.sessionPhase === 'authenticated' && session.userHash) {
        authSession.rotateToken(token, session.userHash, authSession.getSnapshot().user ?? testUser(session.userHash, 'nyra'))
    } else authSession.authenticate('usr-feature-fixture', token, testUser('usr-feature-fixture', 'nyra'))
}

export function storedTestToken(): string | null {
    return JSON.parse(localStorage.getItem(AUTH_STORAGE_KEY) ?? 'null')?.token ?? null
}

export const TEST_USER_HASH = 'usr-feature-fixture'

/** A completed login. The same user signing in again keeps `accountKey` and advances `authEpoch`. */
export function signInTestUser(userHash = TEST_USER_HASH): void {
    authSession.authenticate(userHash, `token-${userHash}`, testUser(userHash))
}

/** A saved login whose profile has not arrived yet: the session is owned, `isAuthenticated` is still false. */
export function restoreTestLogin(userHash = TEST_USER_HASH): void {
    authSession.authenticate(userHash, `token-${userHash}`, null)
}

/** The profile of a restored login arrives. Ownership (`authEpoch`, `accountKey`) does not change. */
export function completeTestLogin(userHash = TEST_USER_HASH): void {
    authSession.rotateToken(`token-${userHash}`, userHash, testUser(userHash))
}

/** Refresh was denied: the API layer expires the session, then announces it. */
export function expireTestSession(): void {
    authSession.expire()
    window.dispatchEvent(new CustomEvent('auth:expired'))
}

/** The user chose Sign out. */
export function signOutTestUser(): void {
    authSession.beginLogout()
    authSession.finishLogout()
}

/** No session at all, as on a first visit. */
export function resetTestSession(): void {
    authSession.continueSignedOut()
}

const unusedAction = async (): Promise<never> => {
    throw new Error('This auth action is not part of the test double.')
}

/** The owner a test names itself when it needs two accounts or epochs side by side. */
export interface TestAuthOwner {
    userHash: string | null
    accountKey: string
    authEpoch: number
    sessionPhase?: AuthSessionPhase
}

/** A complete `useAuth()` value for one owner, derived the way `AuthProvider` derives it. */
export function testAuthValue(owner: TestAuthOwner, overrides: Partial<TestAuthValue> = {}): TestAuthValue {
    const sessionPhase = owner.sessionPhase ?? (owner.userHash ? 'authenticated' : 'signed_out')
    const user = sessionPhase === 'authenticated' && owner.userHash ? testUser(owner.userHash) : null
    return {
        isAuthenticated: user !== null,
        user,
        token: user ? `token-${user.user_hash}` : null,
        projects: [],
        isLoading: false,
        error: null,
        sessionPhase,
        authEpoch: owner.authEpoch,
        accountKey: owner.accountKey,
        userHash: owner.userHash,
        login: unusedAction,
        register: unusedAction,
        loginWithGoogle: unusedAction,
        completeGoogleLogin: unusedAction,
        logout: unusedAction,
        continueSignedOut: () => {},
        updateUser: () => {},
        clearError: () => {},
        isLoginModalOpen: false,
        loginModalMode: 'login',
        openLoginModal: () => {},
        closeLoginModal: () => {},
        ...overrides,
    }
}

/**
 * The value `AuthProvider` publishes for the coordinator's current session.
 * Tests change the session through `authSession` (the helpers above), so the
 * owner a provider sees is the one the app would give it.
 */
export function sessionAuthValue(overrides: Partial<TestAuthValue> = {}): TestAuthValue {
    const session = authSession.getSnapshot()
    return testAuthValue(session, {
        isAuthenticated: session.sessionPhase === 'authenticated' && session.user !== null,
        user: session.user,
        token: session.token || null,
        projects: session.projects,
        ...overrides,
    })
}
