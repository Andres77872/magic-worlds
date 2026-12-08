import { act, renderHook, waitFor } from '@testing-library/react'
import { afterEach, beforeEach, expect, it, vi } from 'vitest'
import { authSession } from '@/infrastructure/api/authSession'
import { hasLlmKey, providerKeyVault, rememberLlmKey } from '@/infrastructure/api/providerKeyVault'
import { keyRequests } from './keyRequests'
import { useKeyGate } from './keyGate'

const mocks = vi.hoisted(() => ({ resolve: vi.fn(), baseUrl: 'https://api.test.invalid' }))
vi.mock('@/infrastructure/api/baseUrl', () => ({ get API_BASE_URL() { return mocks.baseUrl } }))
vi.mock('@/infrastructure', () => ({ apiService: { resolveLlmProfile: mocks.resolve } }))
// The shared model context: what each activity is on, and whether a pick is still being saved.
const store = vi.hoisted(() => ({ context: null as unknown, saving: new Set<string>(), settle: null as null | (() => void) }))
vi.mock('./modelContext', () => ({ modelContext: {
    subscribe: () => () => {},
    getSnapshot: () => ({ context: store.context, saving: store.saving }),
    settled: () => (store.saving.size ? new Promise<void>(done => { store.settle = () => { store.saving = new Set(); done() } }) : Promise.resolve()),
    current: async () => { if (!store.context) throw new Error('unavailable'); return store.context },
} }))

const profile = { project_hash: 'project-one', profile_id: '11111111-1111-4111-8111-111111111111', revision_id: '22222222-2222-4222-8222-222222222222',
    profile_scope: 'user', credential_mode: 'user_byok', provider_target_key: 'approved-target', platform_connection_key: null,
    resolution_source: 'user_feature', routing_revision: 'catalog-one', policy_revision: 'policy-one', roles: { primary: {} } }
const APP = '55555555-5555-4555-8555-555555555555'
const contextOn = (model: { profile_id: string; revision_id: string; credential_mode: string }) => ({
    models: [model, { profile_id: APP, revision_id: 'app-revision', credential_mode: 'platform' }], unfit: {},
    activities: [{ feature: 'chat_character', effective: { profile_id: model.profile_id, revision_id: model.revision_id, source: 'user_feature' } }],
})
const ownKey = contextOn({ profile_id: profile.profile_id, revision_id: profile.revision_id, credential_mode: 'user_byok' })
const appModel = contextOn({ profile_id: APP, revision_id: 'app-revision', credential_mode: 'platform' })
const token = `header.${btoa(JSON.stringify({ project_hash: 'project-one' }))}.signature`
const KEY = 'FAKE_GATE_CANARY'

beforeEach(() => {
    store.context = ownKey; store.saving = new Set(); store.settle = null
    providerKeyVault.clear(); authSession.continueSignedOut(); authSession.authenticate('alice', token)
    mocks.resolve.mockResolvedValue(profile)
})
afterEach(() => { keyRequests.dismissAll(); providerKeyVault.clear(); authSession.continueSignedOut(); vi.clearAllMocks() })

it('answers at once for an app model, and when the models are not known: there is nothing to ask', () => {
    store.context = appModel
    const { result } = renderHook(() => useKeyGate('chat_character'))
    expect(result.current.ensure()).toBe(true)
    store.context = null
    expect(result.current.ensure()).toBe(true)
    expect(mocks.resolve).not.toHaveBeenCalled()
    expect(result.current.waiting).toBe(false)
})

it('answers at once for a model the host holds itself when that one is an app model', () => {
    const { result } = renderHook(() => useKeyGate('chat_character', { mode: 'profile', profile_id: APP }))
    expect(result.current.ensure()).toBe(true)
})

it('waits for the key of an own-key model and goes on when it is entered', async () => {
    const { result } = renderHook(() => useKeyGate('chat_character'))
    let ready!: true | Promise<boolean>
    act(() => { ready = result.current.ensure() })
    expect(ready).not.toBe(true)
    expect(result.current.waiting).toBe(true)
    await waitFor(() => expect(keyRequests.getSnapshot()).toHaveLength(1))
    expect(keyRequests.getSnapshot()[0].features).toEqual(['chat_character'])

    act(() => { keyRequests.submit(keyRequests.getSnapshot()[0].id, KEY) })
    await expect(ready).resolves.toBe(true)
    await waitFor(() => expect(result.current.waiting).toBe(false))
    expect(hasLlmKey(profile as never)).toBe(true)
})

it('does not ask when the key is already held', async () => {
    rememberLlmKey(profile as never, KEY)
    const { result } = renderHook(() => useKeyGate('chat_character'))
    let ready!: true | Promise<boolean>
    act(() => { ready = result.current.ensure() })
    await expect(ready).resolves.toBe(true)
    expect(keyRequests.getSnapshot()).toEqual([])
})

it('answers no when the entry is dismissed: nothing is sent', async () => {
    const { result } = renderHook(() => useKeyGate('chat_character'))
    let ready!: true | Promise<boolean>
    act(() => { ready = result.current.ensure() })
    await waitFor(() => expect(keyRequests.getSnapshot()).toHaveLength(1))
    act(() => { keyRequests.dismiss(keyRequests.getSnapshot()[0].id) })
    await expect(ready).resolves.toBe(false)
    await waitFor(() => expect(result.current.waiting).toBe(false))
})

it('stops waiting when the composer leaves the page', async () => {
    const { result, unmount } = renderHook(() => useKeyGate('chat_character'))
    let ready!: true | Promise<boolean>
    act(() => { ready = result.current.ensure() })
    await waitFor(() => expect(keyRequests.getSnapshot()).toHaveLength(1))
    unmount()
    await expect(ready).resolves.toBe(false)
    expect(keyRequests.getSnapshot()).toEqual([])
})

it('waits for a pick that is still being saved before deciding', async () => {
    store.context = appModel
    store.saving = new Set(['chat_character'])
    const { result } = renderHook(() => useKeyGate('chat_character'))
    let ready!: true | Promise<boolean>
    act(() => { ready = result.current.ensure() })
    expect(ready).not.toBe(true)
    // The pick lands on an app model: nothing is asked.
    act(() => { store.settle?.() })
    await expect(ready).resolves.toBe(true)
    expect(keyRequests.getSnapshot()).toEqual([])
})

it('lets the request report what the gate cannot decide', async () => {
    mocks.resolve.mockRejectedValue(new Error('offline'))
    const { result } = renderHook(() => useKeyGate('chat_character'))
    let ready!: true | Promise<boolean>
    act(() => { ready = result.current.ensure() })
    await expect(ready).resolves.toBe(true)
})
