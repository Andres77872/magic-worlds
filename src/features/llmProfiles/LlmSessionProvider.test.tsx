import { beforeEach as beforeEachGrantedFeatures } from 'vitest'
import { setAllTestFeatureFlags as grantFixtureFeatures } from '@/shared/hooks/testing/featureFlagTestUtils'
beforeEachGrantedFeatures(() => grantFixtureFeatures(true))
import { act, fireEvent, render, screen, waitFor } from '@testing-library/react'
import { afterEach, beforeEach, expect, it, vi } from 'vitest'
import '@/app/i18n'
import { authSession } from '@/infrastructure/api/authSession'
import { builtinText } from '@/test/fixtures/builtinText'
import { prepareLlmDispatch, prepareRetainedLlmRequest } from '@/infrastructure/api/llmPreparation'
import { LlmSessionProvider } from './LlmSessionProvider'
import { hasLlmKey, providerKeyVault, rememberLlmKey } from '@/infrastructure/api/providerKeyVault'
import { keyRequests } from '@/shared/ai/keyRequests'
import type { LlmRequest } from '@/shared/types/llm.types'
import { KeyBar } from './KeyBar'

const mocks = vi.hoisted(() => ({ resolve: vi.fn(), retry: vi.fn(), recovery: vi.fn(), withWorkspace: vi.fn(), baseUrl: 'https://api.test.invalid' }))
vi.mock('@/infrastructure/api/baseUrl', () => ({ get API_BASE_URL() { return mocks.baseUrl } }))
vi.mock('@/infrastructure', () => ({ apiService: { withWorkspace: mocks.withWorkspace, resolveLlmProfile: mocks.resolve, getLlmRetryProfile: mocks.retry, getLlmRecoveryProfile: mocks.recovery } }))
vi.mock('@/app/hooks', () => ({ useAuth: () => authSession.getSnapshot() }))
// The shared model context: what each activity is on. `document.value = null` is a context that could not be read.
const document = vi.hoisted(() => {
    const state = { value: null as unknown, settled: (() => {}) as unknown as (feature: string) => Promise<void>, seen: null as unknown, snapshot: { context: null as unknown } }
    return state
})
const settled = vi.fn<(feature: string) => Promise<void>>(async () => {})
document.settled = settled
vi.mock('@/shared/ai/modelContext', async importOriginal => ({ ...await importOriginal<typeof import('@/shared/ai/modelContext')>(), modelContext: {
    settled: (feature: string) => document.settled(feature), subscribe: () => () => {},
    // The same snapshot for the same document, as the real store gives.
    getSnapshot: () => { if (document.seen !== document.value) { document.seen = document.value; document.snapshot = { context: document.value } } return document.snapshot },
    current: async () => { if (!document.value) throw new Error('unavailable'); return document.value },
} }))
const profile = { project_hash: 'project-one', profile_id: '11111111-1111-4111-8111-111111111111', revision_id: '22222222-2222-4222-8222-222222222222',
    profile_scope: 'user', credential_mode: 'user_byok', provider_target_key: 'approved-target', platform_connection_key: null,
    resolution_source: 'user_default', routing_revision: 'catalog-one', policy_revision: 'policy-one', roles: { primary: {} } }
const APP_MODEL = '55555555-5555-4555-8555-555555555555'
/** A document in which `novel` and `chat_character` run on `model`. */
const contextOn = (model: { profile_id: string; revision_id: string; credential_mode: string }) => ({
    models: [{ ...model, scope: model.credential_mode === 'platform' ? 'system' : 'user' }], unfit: {},
    activities: ['novel', 'chat_character'].map(feature => ({ feature, effective: { profile_id: model.profile_id, revision_id: model.revision_id, source: 'user_default' } })),
})
const ownKeyContext = contextOn({ profile_id: profile.profile_id, revision_id: profile.revision_id, credential_mode: 'user_byok' })
const appContext = contextOn({ profile_id: APP_MODEL, revision_id: '66666666-6666-4666-8666-666666666666', credential_mode: 'platform' })
const KEY = 'FAKE_DIALOG_CANARY'
/** The entry names the endpoint the key goes to. */
const FIELD = 'Your approved-target key'
const token = `header.${btoa(JSON.stringify({ project_hash: 'project-one' }))}.signature`
beforeEach(() => { document.value = ownKeyContext; settled.mockImplementation(async () => {}); mocks.baseUrl = 'https://api.test.invalid'; vi.stubEnv('DEV', true); providerKeyVault.clear(); authSession.continueSignedOut(); authSession.authenticate('alice', token); grantFixtureFeatures(true); providerKeyVault.claimProject('project-one', authSession.getSnapshot().accountKey); mocks.resolve.mockResolvedValue(profile) })
afterEach(() => { keyRequests.dismissAll(); providerKeyVault.clear(); authSession.continueSignedOut(); vi.clearAllMocks(); vi.unstubAllEnvs() })

it.each(['https://api.test.invalid', 'http://localhost:8010'])('confirms a key once and materializes it only at dispatch over %s', async baseUrl => {
    mocks.baseUrl = baseUrl
    render(<LlmSessionProvider><span>Fixture</span></LlmSessionProvider>)
    let prepared!: Promise<() => LlmRequest>
    act(() => { prepared = prepareLlmDispatch('novel') })
    const field = await screen.findByLabelText(FIELD)
    fireEvent.change(field, { target: { value: KEY } })
    fireEvent.click(screen.getByRole('button', { name: 'Use key and send' }))
    const materialize = await prepared
    expect(field).toHaveValue('')
    expect(screen.queryByLabelText(FIELD)).not.toBeInTheDocument()
    expect(materialize().credentials?.api_key).toBe(KEY)
    expect(JSON.stringify(localStorage)).not.toContain(KEY); expect(JSON.stringify(sessionStorage)).not.toContain(KEY)
    providerKeyVault.clear()
    expect(materialize).toThrow('BYOK_CREDENTIAL_REQUIRED')
})
it('refuses production loopback HTTP before opening the key dialog', async () => {
    mocks.baseUrl = 'http://localhost:8010'
    vi.stubEnv('DEV', false)
    render(<LlmSessionProvider><span>Fixture</span></LlmSessionProvider>)
    await act(async () => {
        await expect(prepareLlmDispatch('chat_character')).rejects.toMatchObject({ code: 'LLM_CREDENTIAL_HTTPS_REQUIRED' })
    })
    expect(screen.queryByLabelText(FIELD)).not.toBeInTheDocument()
})
it('cancels credential entry without creating a request or retaining the input', async () => {
    render(<LlmSessionProvider><span>Fixture</span></LlmSessionProvider>)
    let prepared!: Promise<unknown>
    act(() => { prepared = prepareLlmDispatch('novel') })
    const rejected = expect(prepared).rejects.toMatchObject({ name: 'AbortError' })
    const field = await screen.findByLabelText(FIELD); fireEvent.change(field, { target: { value: KEY } })
    fireEvent.click(screen.getByRole('button', { name: 'Don\'t send' })); await rejected
    expect(field).toHaveValue(''); expect(hasLlmKey(profile as never)).toBe(false)
})
it('rejects a prepared factory after account ownership changes', async () => {
    render(<LlmSessionProvider><span>Fixture</span></LlmSessionProvider>)
    act(() => { rememberLlmKey(profile as never, KEY) })
    const materialize = await prepareLlmDispatch('novel')
    authSession.authenticate('bob', token)
    expect(materialize).toThrow('LLM_SESSION_CHANGED')
})
it('cleans the dialog and rejects its pending request on terminal authentication expiry', async () => {
    const view = render(<LlmSessionProvider><span>Fixture</span></LlmSessionProvider>)
    let prepared!: Promise<unknown>
    act(() => { prepared = prepareLlmDispatch('novel') })
    const rejected = expect(prepared).rejects.toMatchObject({ name: 'AbortError' })
    const field = await screen.findByLabelText(FIELD); fireEvent.change(field, { target: { value: KEY } })
    act(() => { authSession.expire(); view.rerender(<LlmSessionProvider><span>Fixture</span></LlmSessionProvider>) })
    await rejected; await waitFor(() => expect(screen.queryByLabelText(FIELD)).not.toBeInTheDocument())
    expect(field).toHaveValue('')
})

it('uses the retained revision and demands a fresh key for each new terminal attempt', async () => {
    mocks.retry.mockResolvedValue(profile)
    render(<LlmSessionProvider><span>Fixture</span></LlmSessionProvider>)
    act(() => { rememberLlmKey(profile as never, KEY) })
    let prepared!: Promise<() => LlmRequest>
    act(() => { prepared = prepareLlmDispatch('novel', undefined, { mode: 'profile', profile_id: profile.profile_id }, 'parent-execution') })
    const field = await screen.findByLabelText(FIELD)
    expect(hasLlmKey(profile as never)).toBe(false)
    fireEvent.change(field, { target: { value: 'FRESH_RETRY_CANARY' } })
    fireEvent.click(screen.getByRole('button', { name: 'Use key and send' }))
    const request = (await prepared)()
    expect(mocks.retry).toHaveBeenCalledWith('novel', 'parent-execution')
    expect(mocks.resolve).not.toHaveBeenCalled()
    expect(request.expected_revision_id).toBe(profile.revision_id)
    expect(request.credentials?.api_key).toBe('FRESH_RETRY_CANARY')
    expect(field).toHaveValue('')
})

it('prepares a pending request from its owned frozen plan after another revision was published', async () => {
    mocks.recovery.mockResolvedValue(profile)
    mocks.resolve.mockResolvedValue({ ...profile, revision_id: '33333333-3333-4333-8333-333333333333' })
    render(<LlmSessionProvider><span>Fixture</span></LlmSessionProvider>)
    let prepared!: Promise<() => LlmRequest>
    act(() => { prepared = prepareLlmDispatch('novel', undefined, { mode: 'profile', profile_id: profile.profile_id }, undefined, 'original-request') })
    const field = await screen.findByLabelText(FIELD)
    fireEvent.change(field, { target: { value: 'FAKE_RESUME_CANARY' } })
    fireEvent.click(screen.getByRole('button', { name: 'Use key and send' }))
    const request = (await prepared)()
    expect(mocks.recovery).toHaveBeenCalledWith('novel', 'original-request', undefined)
    expect(mocks.resolve).not.toHaveBeenCalled(); expect(mocks.retry).not.toHaveBeenCalled()
    expect(request.expected_revision_id).toBe(profile.revision_id)
    expect(request.credentials?.api_key).toBe('FAKE_RESUME_CANARY')
    expect(field).toHaveValue('')
})

it('binds a known system revision without a lookup or key dialog', async () => {
    document.value = appContext
    render(<LlmSessionProvider><span>Fixture</span></LlmSessionProvider>)
    const saved = await prepareLlmDispatch('novel')
    expect(saved()).toEqual({ selection: { mode: 'inherit' }, expected_revision_id: appContext.models[0].revision_id })
    // A host that keeps its own model sends exactly that.
    const held = await prepareLlmDispatch('novel', undefined, { mode: 'profile', profile_id: APP_MODEL })
    expect(held()).toEqual({ selection: { mode: 'profile', profile_id: APP_MODEL }, expected_revision_id: appContext.models[0].revision_id })
    expect(mocks.resolve).not.toHaveBeenCalled()
    expect(screen.queryByLabelText(FIELD)).not.toBeInTheDocument()
})

it('waits for the pick that is being saved before building the request', async () => {
    document.value = appContext
    let saved!: () => void
    settled.mockImplementationOnce(() => new Promise<void>(resolve => { saved = resolve }))
    render(<LlmSessionProvider><span>Fixture</span></LlmSessionProvider>)
    let built = false
    const prepared = prepareLlmDispatch('novel').then(materialize => { built = true; return materialize })
    await act(async () => { await Promise.resolve() })
    expect(settled).toHaveBeenCalledWith('novel')
    expect(built).toBe(false)
    saved()
    expect((await prepared)()).toEqual({ selection: { mode: 'inherit' }, expected_revision_id: appContext.models[0].revision_id })
})

it('keeps all fourteen builtin selections on their confirmed revision, including internal uses and callbot', async () => {
    const context = builtinText()
    document.value = context
    render(<LlmSessionProvider><span>Fixture</span></LlmSessionProvider>)
    expect(context.activities).toHaveLength(14)
    for (const item of context.activities) {
        const send = await prepareLlmDispatch(item.feature)
        expect(send()).toEqual({ selection: { mode: 'inherit' }, expected_revision_id: item.effective!.revision_id })
    }
    const model = context.models[1]
    const selection = { mode: 'profile' as const, profile_id: model.profile_id }
    const send = await prepareLlmDispatch('callbot', undefined, selection)
    const next = '22222222-2222-4222-8222-222222222222'
    document.value = { ...context, models: context.models.map(item => item === model ? { ...item, revision_id: next } : item) }
    expect(send()).toEqual({ selection, expected_revision_id: model.revision_id })
    expect((await prepareLlmDispatch('callbot', undefined, selection))()).toEqual({ selection, expected_revision_id: next })
    expect(mocks.resolve).not.toHaveBeenCalled()
    authSession.continueSignedOut()
    authSession.authenticate('alice', token)
    expect(send).toThrow('LLM_SESSION_CHANGED')
})

it('replays the frozen builtin command in its workspace even after a new publication', async () => {
    document.value = appContext
    const recovered = { ...profile, profile_id: APP_MODEL, profile_scope: 'system', credential_mode: 'platform' }
    const origin = { getLlmRecoveryProfile: vi.fn().mockResolvedValue(recovered) }
    mocks.withWorkspace.mockReturnValue(origin)
    render(<LlmSessionProvider><span>Fixture</span></LlmSessionProvider>)
    const frozen = { selection: { mode: 'inherit' as const }, expected_revision_id: recovered.revision_id }
    expect(await prepareRetainedLlmRequest('novel', frozen, undefined, 'command', 'writer')).toEqual(frozen)
    expect(mocks.withWorkspace).toHaveBeenCalledWith('writer')
    expect(origin.getLlmRecoveryProfile).toHaveBeenCalledWith('novel', 'command', undefined)
    expect(mocks.recovery).not.toHaveBeenCalled()
    origin.getLlmRecoveryProfile.mockResolvedValue({ ...recovered, revision_id: appContext.models[0].revision_id })
    await expect(prepareRetainedLlmRequest('novel', frozen, undefined, 'command', 'writer')).rejects.toMatchObject({ code: 'LLM_EXECUTION_INTENT_CHANGED' })
})

it('still sends when the model context cannot be read: the server decides', async () => {
    document.value = null
    render(<LlmSessionProvider><span>Fixture</span></LlmSessionProvider>)
    expect((await prepareLlmDispatch('novel'))()).toEqual({ selection: { mode: 'inherit' } })
    expect(mocks.resolve).not.toHaveBeenCalled()
})

it('resolves an own-key model once per published revision, not once per send', async () => {
    render(<LlmSessionProvider><span>Fixture</span></LlmSessionProvider>)
    act(() => { rememberLlmKey(profile as never, KEY) })
    const first = (await prepareLlmDispatch('novel'))()
    const second = (await prepareLlmDispatch('novel'))()
    expect(mocks.resolve).toHaveBeenCalledTimes(1)
    expect(first).toEqual({ selection: { mode: 'profile', profile_id: profile.profile_id }, expected_revision_id: profile.revision_id, credentials: { api_key: KEY } })
    expect(second).toEqual(first)

    // The model was published again: its revision travels with the request, so it is resolved again.
    const republished = { ...profile, revision_id: '77777777-7777-4777-8777-777777777777' }
    document.value = contextOn({ profile_id: profile.profile_id, revision_id: republished.revision_id, credential_mode: 'user_byok' })
    mocks.resolve.mockResolvedValue(republished)
    expect((await prepareLlmDispatch('novel'))().expected_revision_id).toBe(republished.revision_id)
    expect(mocks.resolve).toHaveBeenCalledTimes(2)
})

it('keeps the key when an activity moves to an app model: another activity may be using it', async () => {
    render(<LlmSessionProvider><span>Fixture</span></LlmSessionProvider>)
    act(() => { rememberLlmKey(profile as never, KEY) })
    await prepareLlmDispatch('novel')
    document.value = appContext
    await prepareLlmDispatch('novel')
    expect(hasLlmKey(profile as never)).toBe(true)
    // A refusal of that app-model request is not about a key, so none is dropped.
    providerKeyVault.rejectionHandler('novel')()
    expect(hasLlmKey(profile as never)).toBe(true)
    document.value = ownKeyContext
    expect((await prepareLlmDispatch('chat_character'))().credentials?.api_key).toBe(KEY)
})

it('lets every request waiting on the same endpoint go with one entry', async () => {
    render(<LlmSessionProvider><span>Fixture</span></LlmSessionProvider>)
    let first!: Promise<() => LlmRequest>
    let second!: Promise<() => LlmRequest>
    act(() => { first = prepareLlmDispatch('novel'); second = prepareLlmDispatch('chat_character') })
    const field = await screen.findByLabelText(FIELD)
    await waitFor(() => expect(keyRequests.getSnapshot()[0]?.features).toEqual(['novel', 'chat_character']))
    expect(screen.getAllByLabelText(FIELD)).toHaveLength(1)
    fireEvent.change(field, { target: { value: KEY } })
    fireEvent.click(screen.getByRole('button', { name: 'Use key and send' }))
    expect((await first)().credentials?.api_key).toBe(KEY)
    expect((await second)().credentials?.api_key).toBe(KEY)
    expect(keyRequests.getSnapshot()).toEqual([])
})

it('asks in the bar of the composer the user is in, not in a dialog, and keeps waiting on a key that cannot be kept', async () => {
    render(<LlmSessionProvider><KeyBar features="novel" /></LlmSessionProvider>)
    let prepared!: Promise<() => LlmRequest>
    act(() => { prepared = prepareLlmDispatch('novel') })
    const field = await screen.findByLabelText(FIELD)
    expect(screen.queryByRole('dialog')).not.toBeInTheDocument()
    expect(screen.getByRole('group', { name: 'Your key is needed' })).toContainElement(field)

    fireEvent.change(field, { target: { value: ' padded' } })
    fireEvent.click(screen.getByRole('button', { name: 'Use key and send' }))
    expect(await screen.findByRole('alert')).toHaveTextContent('That doesn\'t look like a key.')
    expect(keyRequests.getSnapshot()).toHaveLength(1)

    fireEvent.change(field, { target: { value: KEY } })
    fireEvent.click(screen.getByRole('button', { name: 'Use key and send' }))
    expect((await prepared)().credentials?.api_key).toBe(KEY)
    expect(screen.queryByLabelText(FIELD)).not.toBeInTheDocument()
})

it('a key entered elsewhere (the model picker) lets a waiting request go', async () => {
    render(<LlmSessionProvider><KeyBar features="novel" /></LlmSessionProvider>)
    let prepared!: Promise<() => LlmRequest>
    act(() => { prepared = prepareLlmDispatch('novel') })
    await screen.findByLabelText(FIELD)
    act(() => { rememberLlmKey(profile as never, KEY) })
    expect((await prepared)().credentials?.api_key).toBe(KEY)
    await waitFor(() => expect(screen.queryByLabelText(FIELD)).not.toBeInTheDocument())
})
