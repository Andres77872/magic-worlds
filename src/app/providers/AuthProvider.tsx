/**
 * Authentication provider for managing user state and auth operations
 */

import { createContext, useEffect, useMemo, useState, useCallback, useSyncExternalStore, type ReactNode } from 'react'
import type { AuthState, BrowserAuthResponse, LoginCredentials, RegisterData, User } from '../../shared'
import { apiService } from '../../infrastructure'
import { authSession, type AuthSessionPhase } from '../../infrastructure/api/authSession'
import { i18n } from '@/app/i18n'

/** Which side of the login modal opens first. */
export type LoginModalMode = 'login' | 'register'

interface AuthContextValue extends AuthState {
    sessionPhase: AuthSessionPhase
    authEpoch: number
    /** Ownership token — changes on every sign-in/out. Use to reset per-session state. */
    accountKey: string
    /** Stable per-user id, unchanged across reloads. Use to key persisted state. */
    userHash: string | null
    login: (credentials: LoginCredentials) => Promise<boolean>
    register: (data: RegisterData) => Promise<boolean>
    loginWithGoogle: (rememberMe?: boolean) => Promise<void>
    completeGoogleLogin: (code: string) => Promise<boolean>
    logout: () => Promise<void>
    continueSignedOut: () => void
    /** Merge a partial update into the signed-in user and persist it. No-op when signed out. */
    updateUser: (patch: Partial<User>) => void
    clearError: () => void
    isLoginModalOpen: boolean
    /** Optional only so test doubles can omit it; the provider always sets it. */
    loginModalMode?: LoginModalMode
    /** Opens the login modal; `'register'` lands guests on "Create account". */
    openLoginModal: (mode?: LoginModalMode) => void
    closeLoginModal: () => void
}

const AuthContext = createContext<AuthContextValue | undefined>(undefined)

interface AuthProviderProps {
    children: ReactNode
}

type AuthRefreshedDetail = BrowserAuthResponse & { token?: string }

function selectAccessToken(data: BrowserAuthResponse | AuthRefreshedDetail): string {
    return (data as AuthRefreshedDetail).token || data.session_token || data.access_token || ''
}

export function AuthProvider({ children }: AuthProviderProps) {
    const session = useSyncExternalStore(authSession.subscribe, authSession.getSnapshot, authSession.getSnapshot)
    const { sessionPhase, authEpoch, accountKey, userHash, user, projects } = session
    const isAuthenticated = sessionPhase === 'authenticated' && user !== null
    const token = session.token || null
    const [isLoading, setIsLoading] = useState(false)
    const [error, setError] = useState<string | null>(null)
    const [isLoginModalOpen, setIsLoginModalOpen] = useState(false)
    const [loginModalMode, setLoginModalMode] = useState<LoginModalMode>('login')
    // Listen for terminal auth expiry events. The API layer emits this only after
    // refresh itself is denied, not for every protected endpoint 401.
    useEffect(() => {
        const handleAuthExpired = () => {
            // Public-link pages provide their own sign-in action. Let their receipt remain readable.
            const page = window.location.hash.split('?')[0]
            if (page === '#/verify-email' || page === '#/password-reset') return
            setError(i18n.t('auth.errors.sessionExpired'))
            setLoginModalMode('login')
            setIsLoginModalOpen(true)
        }

        window.addEventListener('auth:expired', handleAuthExpired)
        return () => window.removeEventListener('auth:expired', handleAuthExpired)
    }, [])

    // Refresh succeeds outside React (API/WebSocket layer), then publishes the
    // new short-lived access token. Keep React state in sync without ever
    // touching the HttpOnly refresh cookie.
    useEffect(() => {
        const handleAuthRefreshed = (event: Event) => {
            const detail = (event as CustomEvent<AuthRefreshedDetail>).detail
            const nextToken = detail ? selectAccessToken(detail) : ''
            if (!nextToken) return
            const current = authSession.getSnapshot()
            if (current.token !== nextToken || current.sessionPhase !== 'authenticated') return
            setError(null)
        }

        window.addEventListener('auth:refreshed', handleAuthRefreshed)
        return () => window.removeEventListener('auth:refreshed', handleAuthRefreshed)
    }, [])

    // When a newly registered user's avatar is generating in the background (or an
    // existing localStorage session predates avatar_url), gently check /user/me once
    // on mount and once after ~18s to hydrate avatar_url as soon as variant_A is ready.
    useEffect(() => {
        if (!isAuthenticated || !user?.user_hash || user.avatar_url) return
        let cancelled = false
        const owner = authSession.getSnapshot()

        const syncProfileAvatar = async () => {
            try {
                const profile = await apiService.getUserProfile()
                if (cancelled || !profile?.avatar_url) return
                if (profile.user_hash === owner.userHash) authSession.updateUser(owner, {
                    display_name: profile.display_name ?? authSession.getSnapshot().user?.display_name ?? null,
                    avatar_url: profile.avatar_url,
                })
            } catch {
                // Silent fallback: initial+gradient avatar remains active.
            }
        }

        void syncProfileAvatar()
        const timer = window.setTimeout(() => {
            void syncProfileAvatar()
        }, 18_000)

        return () => {
            cancelled = true
            window.clearTimeout(timer)
        }
    }, [isAuthenticated, user?.user_hash, user?.avatar_url])

    const applyAuthenticatedResponse = useCallback((data: BrowserAuthResponse): boolean => {
        const nextToken = selectAccessToken(data)
        if (!data.success || !nextToken || !data.user) return false

        authSession.authenticate(data.user.user_hash, nextToken, data.user, data.accessible_projects)
        return true
    }, [])

    const login = useCallback(async (credentials: LoginCredentials): Promise<boolean> => {
        setIsLoading(true)
        setError(null)

        try {
            const data = await apiService.login(credentials)
            if (applyAuthenticatedResponse(data)) {
                return true
            } else {
                setError(data.message || i18n.t('auth.errors.loginFailed'))
                return false
            }
        } catch (error) {
            if (error instanceof TypeError && error.message === 'Failed to fetch') {
                setError(i18n.t('auth.errors.authUnavailable'))
            } else {
                const errorMessage = error instanceof Error ? error.message : i18n.t('auth.errors.unexpected')
                setError(errorMessage)
            }
            return false
        } finally {
            setIsLoading(false)
        }
    }, [applyAuthenticatedResponse])

    const register = useCallback(async (data: RegisterData): Promise<boolean> => {
        setIsLoading(true)
        setError(null)

        try {
            const response = await apiService.register(data)

            // Some providers return a session_token on register; most (incl.
            // api.auth) do not. If we got one, use it; otherwise auto-login with
            // the same credentials so the user ends up authenticated with a
            // valid Bearer token instead of a tokenless "authenticated" state.
            if (applyAuthenticatedResponse(response)) {
                return true
            }

            // No token on register → log in to obtain one.
            return await login({ username: data.username, password: data.password })
        } catch (error) {
            if (error instanceof TypeError && error.message === 'Failed to fetch') {
                setError(i18n.t('auth.errors.registrationUnavailable'))
            } else {
                const errorMessage = error instanceof Error ? error.message : i18n.t('auth.errors.unexpected')
                // Check for 409 conflict
                if (errorMessage.includes('409') || errorMessage.includes('already exists')) {
                    setError(i18n.t('auth.errors.usernameExists'))
                } else {
                    setError(errorMessage)
                }
            }
            return false
        } finally {
            setIsLoading(false)
        }
    }, [applyAuthenticatedResponse, login])

    // Step 1 of "Continue with Google": mint a provider-init token, then navigate
    // the browser top-level to the BFF start-shim (→ Google). This call ends by
    // leaving the page, so the success path does not reset isLoading.
    const loginWithGoogle = useCallback(async (rememberMe = false): Promise<void> => {
        setIsLoading(true)
        setError(null)
        try {
            const origin = window.location.origin
            const init = await apiService.createGoogleProviderInit(origin)
            if (!init.provider_init_token) {
                throw new Error('missing provider_init_token')
            }
            window.location.assign(apiService.buildGoogleStartUrl(init.provider_init_token, rememberMe, origin))
        } catch (error) {
            if (error instanceof TypeError && error.message === 'Failed to fetch') {
                setError(i18n.t('auth.errors.authUnavailable'))
            } else {
                setError(i18n.t('auth.errors.unexpected'))
            }
            setIsLoading(false)
        }
    }, [])

    // Final step: the BFF redirected back with a one-time delivery code (the
    // GoogleCallbackPage calls this). Exchange it for the session, mirroring the
    // password-login success path, and notify the WS/API layers via auth:refreshed.
    const completeGoogleLogin = useCallback(async (code: string): Promise<boolean> => {
        setIsLoading(true)
        setError(null)
        try {
            const data = await apiService.exchangeGoogleReturn(code)
            const nextToken = selectAccessToken(data)
            if (applyAuthenticatedResponse(data)) {
                window.dispatchEvent(new CustomEvent<AuthRefreshedDetail>('auth:refreshed', { detail: { ...data, token: nextToken } }))
                return true
            }
            setError(data.message || i18n.t('auth.errors.loginFailed'))
            return false
        } catch (error) {
            if (error instanceof TypeError && error.message === 'Failed to fetch') {
                setError(i18n.t('auth.errors.authUnavailable'))
            } else {
                const errorMessage = error instanceof Error ? error.message : i18n.t('auth.errors.unexpected')
                setError(errorMessage)
            }
            return false
        } finally {
            setIsLoading(false)
        }
    }, [applyAuthenticatedResponse])

    const logout = useCallback(async (): Promise<void> => {
        const request = apiService.logout()
        // beginLogout happens synchronously inside apiService.logout, before its
        // first await, so stale work is already invalid when local UI is cleared.
        setError(null)
        setIsLoginModalOpen(false)
        try {
            await request
        } catch (err) {
            // Local logout remains authoritative when the server is unavailable.
            console.warn('Logout API call failed (non-critical):', err)
        }
    }, [])

    const continueSignedOut = useCallback(() => {
        authSession.continueSignedOut()
        setError(null)
        setIsLoginModalOpen(false)
    }, [])

    const updateUser = useCallback((patch: Partial<User>) => {
        authSession.updateUser(session, patch)
    }, [session])

    const clearError = useCallback(() => {
        setError(null)
    }, [])

    const openLoginModal = useCallback((mode?: LoginModalMode) => {
        // Narrowed at runtime too: callers sometimes pass this straight to onClick.
        setLoginModalMode(mode === 'register' ? 'register' : 'login')
        setIsLoginModalOpen(true)
    }, [])

    const closeLoginModal = useCallback(() => {
        setIsLoginModalOpen(false)
        setError(null)
    }, [])

    // Memoized so the many `useAuth` consumers don't re-render when AuthProvider
    // re-renders without an auth-state change (e.g. an ancestor provider updates).
    const value: AuthContextValue = useMemo(() => ({
        isAuthenticated,
        user,
        token,
        projects,
        isLoading,
        error,
        sessionPhase,
        authEpoch,
        accountKey,
        userHash,
        isLoginModalOpen,
        loginModalMode,
        login,
        register,
        loginWithGoogle,
        completeGoogleLogin,
        logout,
        continueSignedOut,
        updateUser,
        clearError,
        openLoginModal,
        closeLoginModal,
    }), [
        isAuthenticated,
        user,
        token,
        projects,
        isLoading,
        error,
        sessionPhase,
        authEpoch,
        accountKey,
        userHash,
        isLoginModalOpen,
        loginModalMode,
        login,
        register,
        loginWithGoogle,
        completeGoogleLogin,
        logout,
        continueSignedOut,
        updateUser,
        clearError,
        openLoginModal,
        closeLoginModal,
    ])

    return (
        <AuthContext.Provider value={value}>
            {children}
        </AuthContext.Provider>
    )
}

// Export the context for use in hooks
export { AuthContext }
