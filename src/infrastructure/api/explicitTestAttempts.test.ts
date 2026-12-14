import { beforeEach as beforeEachGrantedFeatures } from 'vitest'
import { setAllTestFeatureFlags as grantFixtureFeatures } from '@/shared/hooks/testing/featureFlagTestUtils'
beforeEachGrantedFeatures(() => grantFixtureFeatures(true))
import { afterEach, beforeEach, expect, it, vi } from 'vitest'
import { storyStreamFetch } from '@/test-utils/storyStreamFetch'
import { apiService } from './index'
import { authSession } from './authSession'
import { configureLlmPreparation } from './llmPreparation'
import { llmIntents } from './llmIntent'

vi.mock('./baseUrl', () => ({ API_BASE_URL: 'https://api.test.invalid' }))
const PROFILE = '11111111-1111-4111-8111-111111111111'
const REVISION = '22222222-2222-4222-8222-222222222222'
const PARENT = '44444444-4444-4444-8444-444444444444'
const CHILD = '55555555-5555-4555-8555-555555555555'
const FIRST = 'FAKE_EXPLICIT_FIRST_CANARY'
const FRESH = 'FAKE_EXPLICIT_FRESH_CANARY'
const fetchMock = vi.fn()
let clearPreparation: (() => void) | undefined
const response = (value: unknown, status = 200) => new Response(JSON.stringify(value), { status, headers: { 'Content-Type': 'application/json' } })
const state = (status = 'failed', recovery = true) => ({ execution_id: PARENT, request_id: 'original', status, recovery_required: recovery })
const selection = { mode: 'profile' as const, profile_id: PROFILE }
const story = { sceneId: 'scene-1', baseRevision: 1, command: 'continue' as const }
const storyResult = (requestId: string, platform = false) => ({
    generation: { id: CHILD, chapterId: 'chapter-1', sceneId: story.sceneId, requestId, output: 'Saved text' },
    scene: { id: story.sceneId }, stagedCardUpdates: [],
    llm_execution: { execution_id: CHILD, profile_id: PROFILE, revision_id: REVISION,
        resolution_source: platform ? 'system_default' : 'user_feature', credential_mode: platform ? 'platform' : 'user_byok', replayed: true },
})

beforeEach(() => { fetchMock.mockReset(); llmIntents.clear(); authSession.authenticate('root-fixture', 'FAKE_APP_TOKEN'); grantFixtureFeatures(true); vi.stubGlobal('fetch', storyStreamFetch(fetchMock)) })
afterEach(() => { clearPreparation?.(); clearPreparation = undefined; llmIntents.clear(); authSession.continueSignedOut(); vi.unstubAllGlobals() })

it('links a published profile retry to the owned failed attempt with a fresh key', async () => {
    fetchMock.mockResolvedValueOnce(response({ detail: { code: 'LLM_EXECUTION_UPSTREAM_FAILED' } }, 502)).mockResolvedValueOnce(response(state()))
    const target = { kind: 'published' as const, revisionId: REVISION }
    const error = await apiService.testLlmProfile(PROFILE, target, 'novel', 'original', false, { api_key: FIRST }).catch(error => error)
    expect(error.llmRetry).toEqual({ retry_of_execution_id: PARENT, selection, expected_revision_id: REVISION })
    expect(fetchMock.mock.calls[1][0]).toContain('/llm/features/novel/executions/original')
    expect(fetchMock.mock.calls[1][1]).toMatchObject({ method: 'GET', cache: 'no-store' })
    expect(JSON.stringify(fetchMock.mock.calls[1])).not.toContain(FIRST)
    fetchMock.mockResolvedValueOnce(response({ execution_id: CHILD, profile_id: PROFILE, revision_id: REVISION,
        payer_mode: 'user_byok', feature: 'novel', roles: ['primary'], target: 'published', replayed: false, output: 'OK' }))
    await apiService.testLlmProfile(PROFILE, target, 'novel', 'child', false, { api_key: FRESH }, error.llmRetry.retry_of_execution_id)
    expect(JSON.parse(fetchMock.mock.calls[2][1].body)).toEqual({ feature: 'novel', expected_revision_id: REVISION,
        retry_of_execution_id: PARENT, credentials: { api_key: FRESH } })
    expect(new Headers(fetchMock.mock.calls[2][1].headers).get('X-Request-Id')).toBe('child')
    expect(JSON.stringify(localStorage) + JSON.stringify(sessionStorage) + JSON.stringify(error.llmRetry)).not.toMatch(/FAKE_EXPLICIT_(FIRST|FRESH)_CANARY/)
})

it('refuses a different revision before dispatching a child key', async () => {
    clearPreparation = configureLlmPreparation(async () => () => ({ selection, expected_revision_id: CHILD, credentials: { api_key: FRESH } }))
    await expect(apiService.generateStory('story-1', { ...story,
        llm: { selection, expected_revision_id: REVISION, retry_of_execution_id: PARENT } }, { requestId: 'child' })).rejects.toThrow('LLM_EXECUTION_INTENT_CHANGED')
    expect(fetchMock).not.toHaveBeenCalled()
})

it('preserves inherited platform intent without adding a CAS that the original request never supplied', async () => {
    clearPreparation = configureLlmPreparation(async () => () => ({ selection: { mode: 'inherit' }, expected_revision_id: REVISION }))
    fetchMock.mockResolvedValueOnce(response(storyResult('child', true)))
    await apiService.generateStory('story-1', { ...story,
        llm: { selection: { mode: 'inherit' }, retry_of_execution_id: PARENT } }, { requestId: 'child' })
    expect(JSON.parse(fetchMock.mock.calls[0][1].body).llm).toEqual({ selection: { mode: 'inherit' }, retry_of_execution_id: PARENT })
})

it('sends a saved draft retry with its original draft version and no personal credential', async () => {
    fetchMock.mockResolvedValueOnce(response({ detail: { code: 'LLM_EXECUTION_UPSTREAM_FAILED' } }, 502)).mockResolvedValueOnce(response(state()))
    const error = await apiService.testLlmProfile(PROFILE, { kind: 'draft', draftVersion: 4 }, 'novel', 'original', true).catch(error => error)
    expect(error.llmRetry).toEqual({ selection, retry_of_execution_id: PARENT })
    fetchMock.mockResolvedValueOnce(response({ execution_id: CHILD, profile_id: PROFILE, revision_id: REVISION,
        payer_mode: 'platform', feature: 'novel', roles: ['primary'], target: 'draft', replayed: false, output: 'OK' }))
    await apiService.testLlmProfile(PROFILE, { kind: 'draft', draftVersion: 4 }, 'novel', 'child', true, undefined, PARENT)
    expect(JSON.parse(fetchMock.mock.calls[2][1].body)).toEqual({ feature: 'novel', expected_draft_version: 4, retry_of_execution_id: PARENT })
})

it.each([
    { ...state(), request_id: 'foreign' }, { ...state(), execution_id: 'invalid' }, { ...state(), status: 'paused' },
    { ...state(), recovery_required: 1 }, { ...state(), api_key: FIRST }, { ...state(), status: 'completed', recovery_required: true },
])('rejects an altered or private execution status without exposing it', async value => {
    fetchMock.mockResolvedValueOnce(response(value))
    const error = await apiService.getLlmExecutionState('novel', 'original').catch(error => error)
    expect(error.code).toBe('llm_execution_state_contract')
    expect(String(error)).not.toContain(FIRST)
})

it('recovers inherited BYOK with the same original selection after a newer revision exists', async () => {
    const prepare = vi.fn(async () => () => ({
        selection, expected_revision_id: REVISION, credentials: { api_key: FRESH },
    }))
    clearPreparation = configureLlmPreparation(prepare)
    fetchMock.mockResolvedValueOnce(response({ detail: { code: 'LLM_EXECUTION_RECOVERY_REQUIRED' } }, 409))
    const original = { ...story,
        llm: { selection: { mode: 'inherit' as const }, expected_revision_id: REVISION, credentials: { api_key: FIRST } } }
    await expect(apiService.generateStory('story-1', original, { requestId: 'original' })).rejects.toMatchObject({ code: 'LLM_EXECUTION_RECOVERY_REQUIRED' })
    fetchMock.mockResolvedValueOnce(response(storyResult('original')))
    await apiService.generateStory('story-1', story, { requestId: 'original' })
    expect(prepare).toHaveBeenCalledWith('novel', undefined, original.llm.selection, undefined, 'original')
    expect(JSON.parse(fetchMock.mock.calls[1][1].body).llm).toEqual({
        selection: { mode: 'inherit' }, expected_revision_id: REVISION, credentials: { api_key: FRESH },
    })
})
