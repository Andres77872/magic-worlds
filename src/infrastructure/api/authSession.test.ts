import { afterEach, expect, it } from 'vitest'
import { AUTH_STORAGE_KEY, authSession } from './authSession'
import { testUser } from '@/test-utils/authSession'

afterEach(() => { authSession.continueSignedOut(); localStorage.clear() })

it('retains only the current operator’s pending grant across refresh and clears it on logout', () => {
    authSession.authenticate('alice', 'access')
    const key = 'mw:email-grant-operation:alice'
    sessionStorage.setItem(key, 'b'.repeat(32))
    authSession.rotateToken('access-2')
    expect(sessionStorage.getItem(key)).toBe('b'.repeat(32))
    authSession.authenticate('bob', 'access-3')
    expect(sessionStorage.getItem(key)).toBeNull()
    sessionStorage.setItem('mw:email-grant-operation:bob', 'a'.repeat(32))
    authSession.beginLogout()
    expect(sessionStorage.getItem('mw:email-grant-operation:bob')).toBeNull()
    authSession.finishLogout()
})

it('retires a tab before requests can use another login, even before its storage event', async () => {
    const alice = authSession.authenticate('alice', 'a', testUser('alice'))
    const bob = JSON.stringify({ loginId: 'another-login', userHash: 'bob', token: 'b', user: testUser('bob') })
    localStorage.setItem(AUTH_STORAGE_KEY, bob)

    expect(authSession.isCurrent(alice)).toBe(false)
    expect(authSession.getSnapshot()).toMatchObject({ sessionPhase: 'signed_out', token: '', userHash: null })
    expect(authSession.getSnapshot().user).toBeNull()
    expect(() => authSession.rotateToken('stale', 'alice')).toThrow()
    authSession.continueSignedOut()
    expect(localStorage.getItem(AUTH_STORAGE_KEY)).toBe(bob)
    await Promise.resolve()
})

it('follows a rotation within the same login and preserves the owner and profile', () => {
    const original = authSession.authenticate('alice', 'first', testUser('alice'))
    const rotated = { ...JSON.parse(localStorage.getItem(AUTH_STORAGE_KEY)!), token: 'rotated' }
    localStorage.setItem(AUTH_STORAGE_KEY, JSON.stringify(rotated))
    expect(authSession.isCurrent(original)).toBe(true)
    expect(authSession.getSnapshot().token).toBe('rotated')
    expect(authSession.getSnapshot().user?.username).toBe('alice')
})

it('invalidates a different login by the same user, and an external logout', () => {
    const first = authSession.authenticate('alice', 'a', testUser('alice'))
    const otherLogin = { ...JSON.parse(localStorage.getItem(AUTH_STORAGE_KEY)!), loginId: 'second-login' }
    localStorage.setItem(AUTH_STORAGE_KEY, JSON.stringify(otherLogin))
    window.dispatchEvent(new StorageEvent('storage', { key: AUTH_STORAGE_KEY }))
    expect(authSession.isCurrent(first)).toBe(false)
    const second = authSession.authenticate('alice', 'b', testUser('alice'))
    localStorage.removeItem(AUTH_STORAGE_KEY)
    expect(authSession.isCurrent(second)).toBe(false)
    expect(authSession.getSnapshot().token).toBe('')
})
