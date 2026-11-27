import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import type { EffectiveLlmProfile } from '@/shared/types/llmProfile.types'
import { AUTH_STORAGE_KEY, authSession } from './authSession'
import {
    forgetLlmKey, hasLlmKey, imageKeyEndpoint, llmKeyEndpoint, materializeLlmRequest, providerKeyVault, rememberLlmKey, textKeyEndpoint,
} from './providerKeyVault'

const transport = vi.hoisted(() => ({ baseUrl: 'https://api.test.invalid' }))
vi.mock('./baseUrl', () => ({ get API_BASE_URL() { return transport.baseUrl } }))

const KEY = 'FAKE_SESSION_CANARY'
const token = (project = 'project-one') => `header.${btoa(JSON.stringify({ project_hash: project }))}.signature`
const profile = { project_hash: 'project-one', profile_id: '11111111-1111-4111-8111-111111111111', revision_id: '22222222-2222-4222-8222-222222222222',
    profile_scope: 'user', credential_mode: 'user_byok', provider_target_key: 'approved-target', platform_connection_key: null,
    resolution_source: 'explicit', catalog_revision: 'catalog-one', policy_revision: 'policy-one', roles: {} } as EffectiveLlmProfile
const other = { ...profile, profile_id: '33333333-3333-4333-8333-333333333333', provider_target_key: 'other-target' } as EffectiveLlmProfile
const fal = imageKeyEndpoint('fal')
const openrouter = imageKeyEndpoint('openrouter')

function signIn(): void {
    transport.baseUrl = 'https://api.test.invalid'
    providerKeyVault.clear()
    authSession.continueSignedOut()
    authSession.authenticate('alice', token())
    providerKeyVault.claimProject('project-one', authSession.getSnapshot().accountKey)
}
const remember = (target = profile, key = KEY) => providerKeyVault.remember(llmKeyEndpoint(target), key, providerKeyVault.ownerScope())

beforeEach(signIn)
afterEach(() => { providerKeyVault.clear(); authSession.continueSignedOut(); vi.unstubAllEnvs() })

describe('a text model\'s key', () => {
    it('is allowed on loopback during development, and the transport is checked again when a request is built', () => {
        transport.baseUrl = 'http://localhost:8010'
        vi.stubEnv('DEV', true)
        remember()
        expect(materializeLlmRequest('novel', profile).credentials?.api_key).toBe(KEY)
        vi.stubEnv('DEV', false)
        expect(() => materializeLlmRequest('novel', profile)).toThrow('LLM_CREDENTIAL_HTTPS_REQUIRED')
        providerKeyVault.clear()
        expect(remember).toThrow('LLM_CREDENTIAL_HTTPS_REQUIRED')
        expect(hasLlmKey(profile)).toBe(false)
    })

    it('goes only into a request for the endpoint it was entered for, and never into browser storage', () => {
        remember()
        expect(materializeLlmRequest('novel', profile)).toEqual({ selection: { mode: 'profile', profile_id: profile.profile_id },
            expected_revision_id: profile.revision_id, credentials: { api_key: KEY } })
        expect(hasLlmKey(other)).toBe(false)
        expect(() => materializeLlmRequest('novel', other)).toThrow('BYOK_CREDENTIAL_REQUIRED')
        expect(JSON.stringify(localStorage)).not.toContain(KEY)
        expect(JSON.stringify(sessionStorage)).not.toContain(KEY)
        expect(JSON.stringify(providerKeyVault)).not.toContain(KEY)
        expect(JSON.stringify(providerKeyVault.held())).not.toContain(KEY)
    })

    it('is not asked for by an app model, and is never attached to one', () => {
        const app = { ...profile, profile_scope: 'system', credential_mode: 'platform', platform_connection_key: 'connection' } as EffectiveLlmProfile
        expect(materializeLlmRequest('novel', app)).toEqual({ selection: { mode: 'profile', profile_id: app.profile_id }, expected_revision_id: app.revision_id })
        expect(() => llmKeyEndpoint(app)).toThrow('LLM_PERSONAL_CREDENTIAL_FORBIDDEN')
        expect(() => rememberLlmKey(app, KEY)).toThrow('LLM_PERSONAL_CREDENTIAL_FORBIDDEN')
        expect(hasLlmKey(app)).toBe(false)
    })

    it('stays when the session token is renewed for the same project', () => {
        remember(); authSession.rotateToken(token(), 'alice')
        expect(hasLlmKey(profile)).toBe(true)
    })

    it('keeps provider keys when another tab renews the same login', () => {
        remember()
        providerKeyVault.remember(fal, KEY)
        const session = JSON.parse(localStorage.getItem(AUTH_STORAGE_KEY)!)
        localStorage.setItem(AUTH_STORAGE_KEY, JSON.stringify({ ...session, token: 'rotated-token' }))
        window.dispatchEvent(new StorageEvent('storage', { key: AUTH_STORAGE_KEY }))
        expect(hasLlmKey(profile)).toBe(true)
        expect(providerKeyVault.has(fal)).toBe(true)
    })

    it.each(['expiry', 'logout', 'account', 'project'] as const)('is dropped on %s', change => {
        remember()
        if (change === 'expiry') { authSession.expire(); authSession.authenticate('alice', token()) }
        else if (change === 'logout') { authSession.beginLogout(); authSession.authenticate('alice', token()) }
        else if (change === 'account') authSession.authenticate('bob', token())
        else { authSession.rotateToken(token('project-two'), 'alice'); providerKeyVault.claimProject('project-two', authSession.getSnapshot().accountKey) }
        expect(providerKeyVault.held()).toEqual([])
        expect(hasLlmKey(profile)).toBe(false)
    })

    it('is dropped when another tab changes the session', () => {
        remember()
        localStorage.removeItem(AUTH_STORAGE_KEY)
        window.dispatchEvent(new StorageEvent('storage', { key: AUTH_STORAGE_KEY }))
        expect(hasLlmKey(profile)).toBe(false)
    })

    it('is not kept when it was typed for a session that has since changed', () => {
        const owner = providerKeyVault.ownerScope(); authSession.authenticate('bob', token())
        expect(() => providerKeyVault.remember(llmKeyEndpoint(profile), KEY, owner)).toThrow('LLM_SESSION_CHANGED')
        expect(providerKeyVault.held()).toEqual([])
    })

    it('cannot be held before the model\'s project is known, and entering it claims the project', () => {
        providerKeyVault.clear(); authSession.continueSignedOut(); authSession.authenticate('carol', token())
        expect(hasLlmKey(profile)).toBe(false)
        expect(() => providerKeyVault.ownerScope()).toThrow('LLM_SESSION_SCOPE_UNAVAILABLE')
        rememberLlmKey(profile, KEY)
        expect(hasLlmKey(profile)).toBe(true)
        forgetLlmKey(profile)
        expect(hasLlmKey(profile)).toBe(false)
    })

    it('is asked for again when the same target changes its routing, and the earlier one is not kept', () => {
        remember()
        const rerouted = { ...profile, catalog_revision: 'catalog-two' } as EffectiveLlmProfile
        expect(hasLlmKey(rerouted)).toBe(false)
        expect(() => materializeLlmRequest('novel', rerouted)).toThrow('BYOK_CREDENTIAL_REQUIRED')
        remember(rerouted, 'FAKE_REROUTED_KEY')
        expect(hasLlmKey(profile)).toBe(false)
        expect(providerKeyVault.held()).toHaveLength(1)
    })
})

describe('one activity and another', () => {
    it('changing one activity\'s model never removes a key another activity uses', () => {
        remember(); remember(other, 'FAKE_OTHER_KEY')
        // Both activities send on the first model; then the novel moves to the second, and then to an app model.
        materializeLlmRequest('novel', profile)
        materializeLlmRequest('chat_character', profile)
        materializeLlmRequest('novel', other)
        providerKeyVault.forgetUse('novel')

        expect(materializeLlmRequest('chat_character', profile).credentials?.api_key).toBe(KEY)
        expect(hasLlmKey(other)).toBe(true)
    })

    it('a refused key is dropped, but not a key entered after the refused request was sent', () => {
        remember()
        materializeLlmRequest('novel', profile)
        const refuseOld = providerKeyVault.rejectionHandler('novel')
        remember(profile, 'FAKE_REPLACEMENT_KEY')
        refuseOld()
        expect(materializeLlmRequest('novel', profile).credentials?.api_key).toBe('FAKE_REPLACEMENT_KEY')
        providerKeyVault.rejectionHandler('novel')()
        expect(() => materializeLlmRequest('novel', profile)).toThrow('BYOK_CREDENTIAL_REQUIRED')
    })

    it('a refusal of a request that carried no key drops none', () => {
        remember()
        materializeLlmRequest('novel', profile)
        // The activity's next request runs on an app model.
        providerKeyVault.forgetUse('novel')
        providerKeyVault.rejectionHandler('novel')()
        providerKeyVault.rejectionHandler('chat_character')()
        expect(hasLlmKey(profile)).toBe(true)
    })
})

describe('an image provider\'s key', () => {
    it('is one per provider, in memory only', () => {
        providerKeyVault.remember(openrouter, KEY)
        expect(providerKeyVault.credentials(openrouter)).toEqual({ api_key: KEY })
        expect(providerKeyVault.credentials(fal)).toBeUndefined()
        expect(JSON.stringify(localStorage)).not.toContain(KEY)
        expect(JSON.stringify(sessionStorage)).not.toContain(KEY)
        expect(JSON.stringify(providerKeyVault)).not.toContain(KEY)
    })

    it('travels only over HTTPS, loopback included', () => {
        transport.baseUrl = 'http://localhost:8010'
        vi.stubEnv('DEV', true)
        expect(providerKeyVault.canHold(fal)).toBe(false)
        expect(() => providerKeyVault.remember(fal, KEY)).toThrow('IMAGE_CREDENTIAL_HTTPS_REQUIRED')
        expect(providerKeyVault.credentials(fal)).toBeUndefined()
    })

    it('stays when the session token is renewed', () => {
        providerKeyVault.remember(fal, KEY)
        authSession.rotateToken(token(), 'alice')
        expect(providerKeyVault.has(fal)).toBe(true)
    })

    it.each(['expiry', 'logout', 'account'] as const)('is dropped on %s', change => {
        providerKeyVault.remember(fal, KEY)
        if (change === 'expiry') { authSession.expire(); authSession.authenticate('alice', token()) }
        else if (change === 'logout') { authSession.beginLogout(); authSession.authenticate('alice', token()) }
        else authSession.authenticate('bob', token())
        expect(providerKeyVault.has(fal)).toBe(false)
    })

    it('is dropped when another tab changes the session', () => {
        providerKeyVault.remember(fal, KEY)
        localStorage.removeItem(AUTH_STORAGE_KEY)
        window.dispatchEvent(new StorageEvent('storage', { key: AUTH_STORAGE_KEY }))
        expect(providerKeyVault.has(fal)).toBe(false)
    })

    it.each(['', ' padded', 'line\nbreak', 'x'.repeat(4097)])('is refused when malformed %#', key => {
        expect(() => providerKeyVault.remember(fal, key)).toThrow('KEY_INVALID')
    })

    it('is refused while signed out', () => {
        authSession.continueSignedOut()
        expect(() => providerKeyVault.remember(fal, KEY)).toThrow('KEY_SESSION_UNAVAILABLE')
    })

    it('outlives a change of the text models\' project, which drops only text keys', () => {
        providerKeyVault.remember(fal, KEY)
        remember()
        providerKeyVault.claimProject('project-two', authSession.getSnapshot().accountKey)
        expect(providerKeyVault.has(fal)).toBe(true)
        expect(providerKeyVault.held().map(endpoint => endpoint.kind)).toEqual(['image'])
    })
})

describe('the list of keys held', () => {
    it('names text and image endpoints together, forgets one or all, and tells its listeners', () => {
        const listener = vi.fn()
        const unsubscribe = providerKeyVault.subscribe(listener)
        providerKeyVault.remember(fal, KEY)
        providerKeyVault.remember(openrouter, KEY)
        remember()
        expect(providerKeyVault.held().map(endpoint => `${endpoint.kind}:${endpoint.label}`)).toEqual(['image:fal', 'image:openrouter', 'text:approved-target'])

        providerKeyVault.forget(fal)
        expect([providerKeyVault.has(fal), providerKeyVault.has(openrouter), hasLlmKey(profile)]).toEqual([false, true, true])
        providerKeyVault.clear()
        expect(providerKeyVault.held()).toEqual([])
        expect(listener).toHaveBeenCalledTimes(5)
        unsubscribe()
    })

    it('does not confuse a text endpoint with an image provider of the same name', () => {
        providerKeyVault.remember(openrouter, KEY)
        expect(providerKeyVault.has(textKeyEndpoint({ provider_target_key: 'openrouter', routing: 'image' }))).toBe(false)
    })
})
