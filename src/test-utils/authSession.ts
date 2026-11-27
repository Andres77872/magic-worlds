import { AUTH_STORAGE_KEY, authSession } from '@/infrastructure/api/authSession'
import type { User } from '@/shared/types/auth.types'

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
