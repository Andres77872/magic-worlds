/** Account ownership shared by the UI, REST, streams and sockets. */
import type { Project, User } from '@/shared/types/auth.types'
import { generateUUID } from '@/utils/uuid'

export const AUTH_STORAGE_KEY = 'magic_worlds:token'

export function pendingGrantKey(operator: string): string {
    return `mw:email-grant-operation:${operator}`
}

interface StoredSession {
    loginId: string
    userHash: string
    token: string
    user: User | null
}

export type AuthSessionPhase = 'authenticated' | 'expired' | 'signed_out' | 'logging_out'

export interface AuthSessionSnapshot {
    sessionPhase: AuthSessionPhase
    authEpoch: number
    accountKey: string
    userHash: string | null
    token: string
}

type SessionView = AuthSessionSnapshot & { user: User | null; projects: Project[] }
type Listener = (snapshot: SessionView) => void

function readSession(raw: string | null): StoredSession | null {
    if (!raw) return null
    try {
        const session = JSON.parse(raw)
        if (typeof session?.loginId === 'string' && session.loginId
            && typeof session.token === 'string' && session.token
            && typeof session.userHash === 'string' && session.userHash
            && (session.user === null || session.user?.user_hash === session.userHash)) return session
    } catch { /* An unbound credential requires a new sign-in. */ }
    return null
}

// If storage becomes unreadable, synchronize as signed out. Never keep using a
// credential whose owner can no longer be verified against the shared record.
function readStoredLogin(): string | null {
    try {
        return localStorage.getItem(AUTH_STORAGE_KEY)
    } catch {
        return null
    }
}

let stored = readStoredLogin()
let credential = readSession(stored)
let sessionPhase: AuthSessionPhase = credential ? 'authenticated' : 'signed_out'
let authEpoch = 0
let accountSequence = 0
let userHash = credential?.userHash ?? null
let accountKey = userHash ? `user:${userHash}:0` : 'signed-out:0'
let logoutInFlight: Promise<void> | null = null
const listeners = new Set<Listener>()

let projects: Project[] = []
function buildView(): SessionView {
    return { sessionPhase, authEpoch, accountKey, userHash, token: credential?.token ?? '', user: credential?.user ?? null, projects }
}
let view = buildView()

function notify() {
    for (const listener of listeners) listener(view)
}

function publish(): SessionView {
    view = buildView()
    notify()
    return view
}

function changeOwner(owner: string | null) {
    if (userHash && userHash !== owner) {
        try {
            sessionStorage.removeItem(pendingGrantKey(userHash))
        } catch { /* The key is scoped to the previous operator even when storage is blocked. */ }
    }
    accountSequence += 1
    userHash = owner
    accountKey = owner ? `user:${owner}:${accountSequence}` : `signed-out:${accountSequence}`
}

/** A storage event can arrive after a click or retry. Check synchronously before every credential read.
 * A mounted tab can follow rotations of its own login. A different login retires that tab's UI and requests.
 */
function synchronize() {
    const raw = readStoredLogin()
    if (raw === stored) return
    stored = raw
    const next = readSession(raw)
    if (credential && next?.loginId === credential.loginId && next.userHash === credential.userHash) {
        credential = next
    } else if (credential || sessionPhase === 'expired' || sessionPhase === 'logging_out') {
        credential = null
        projects = []
        sessionPhase = 'signed_out'
        authEpoch += 1
        changeOwner(null)
    } else {
        return
    }
    // A render may have observed the storage change. Notify with the latest state after this stack.
    view = buildView()
    queueMicrotask(notify)
}

window.addEventListener('storage', event => {
    if (event.key === null || event.key === AUTH_STORAGE_KEY) synchronize()
})

function persist(next: StoredSession) {
    const raw = JSON.stringify(next)
    localStorage.setItem(AUTH_STORAGE_KEY, raw)
    stored = raw
    credential = next
}

/** Only this tab's current login may remove the shared credential. */
function clearCredential() {
    synchronize()
    projects = []
    if (credential) {
        localStorage.removeItem(AUTH_STORAGE_KEY)
        stored = null
        credential = null
    }
}

export const authSession = {
    getSnapshot(): SessionView {
        synchronize()
        return view
    },

    subscribe(listener: Listener): () => void {
        listeners.add(listener)
        return () => listeners.delete(listener)
    },

    authenticate(nextUserHash: string, token: string, user: User | null = null, accessibleProjects: Project[] = []): SessionView {
        if (!nextUserHash || !token || (user && user.user_hash !== nextUserHash)) throw new Error('Invalid login identity.')
        synchronize()
        const sameOwner = userHash === nextUserHash
        persist({ loginId: generateUUID(), userHash: nextUserHash, token, user })
        localStorage.removeItem('magic_worlds:user')
        projects = accessibleProjects
        if (!sameOwner) changeOwner(nextUserHash)
        sessionPhase = 'authenticated'
        authEpoch += 1
        return publish()
    },

    rotateToken(token: string, nextUserHash?: string | null, user?: User, accessibleProjects?: Project[]): SessionView {
        synchronize()
        if (!credential || !token || (nextUserHash && nextUserHash !== userHash) || (user && user.user_hash !== userHash)) {
            throw new Error('Authentication refresh changed account ownership.')
        }
        const previous = credential.user
        const updated = user ? { ...user, display_name: user.display_name ?? previous?.display_name ?? null,
            avatar_url: user.avatar_url ?? previous?.avatar_url ?? null } : previous
        persist({ ...credential, token, user: updated })
        if (accessibleProjects) projects = accessibleProjects
        return publish()
    },

    updateUser(owner: AuthSessionSnapshot, patch: Partial<User>): void {
        if (!this.isCurrent(owner) || !credential?.user) return
        persist({ ...credential, user: { ...credential.user, ...patch, user_hash: credential.userHash } })
        publish()
    },

    expire(): SessionView {
        synchronize()
        if (!credential) return view
        clearCredential()
        sessionPhase = 'expired'
        authEpoch += 1
        return publish()
    },

    beginLogout(): SessionView {
        clearCredential()
        sessionPhase = 'logging_out'
        authEpoch += 1
        changeOwner(null)
        return publish()
    },

    finishLogout(): SessionView {
        synchronize()
        if (sessionPhase !== 'logging_out') return view
        sessionPhase = 'signed_out'
        authEpoch += 1
        return publish()
    },

    continueSignedOut(): SessionView {
        clearCredential()
        sessionPhase = 'signed_out'
        authEpoch += 1
        changeOwner(null)
        return publish()
    },

    retainLogout<T>(promise: Promise<T>): Promise<T> {
        const tracked = promise.then(() => undefined, () => undefined).finally(() => {
            if (logoutInFlight === tracked) logoutInFlight = null
        })
        logoutInFlight = tracked
        return promise
    },

    async waitForLogout(): Promise<void> {
        if (logoutInFlight) await logoutInFlight
    },

    isCurrent(initiating: Pick<AuthSessionSnapshot, 'authEpoch' | 'accountKey' | 'userHash'>): boolean {
        synchronize()
        return authEpoch === initiating.authEpoch && accountKey === initiating.accountKey && userHash === initiating.userHash
    },
}
