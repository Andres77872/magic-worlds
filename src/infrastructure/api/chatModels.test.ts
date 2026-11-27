import { beforeEach as beforeEachGrantedFeatures } from 'vitest'
import { setAllTestFeatureFlags as grantFixtureFeatures } from '@/shared/hooks/testing/featureFlagTestUtils'
beforeEachGrantedFeatures(() => grantFixtureFeatures(true))
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { LLM_RESOLUTION_SOURCES, isLlmResolutionSource } from '@/shared/types/llm.types'
import { ApiError, apiService } from './index'
import { authSession } from './authSession'
import { parseChatModelChoices, readChatModelChoices } from './chatModelsContract'

vi.mock('./baseUrl', () => ({ API_BASE_URL: 'https://api.test.invalid' }))
const fetchMock = vi.fn()
const TEXT = '11111111-1111-4111-8111-111111111111'
const IMAGE = '22222222-2222-4222-8222-222222222222'
const WORKSPACE = '33333333-3333-4333-8333-333333333333'
const json = (body: unknown, status = 200) => new Response(JSON.stringify(body), { status })
beforeEach(() => { fetchMock.mockReset(); vi.stubGlobal('fetch', fetchMock); authSession.continueSignedOut(); authSession.authenticate('alice', 'FAKE_APP_TOKEN'); grantFixtureFeatures(true) })
afterEach(() => { vi.unstubAllGlobals(); authSession.continueSignedOut() })

describe('the model_choices block', () => {
    it('reads the two ids, each a profile or none', () => {
        expect(readChatModelChoices({ llm_profile_id: TEXT, image_profile_id: null })).toEqual({ llm_profile_id: TEXT, image_profile_id: null })
        expect(readChatModelChoices({ llm_profile_id: null, image_profile_id: IMAGE })).toEqual({ llm_profile_id: null, image_profile_id: IMAGE })
    })

    it('carries nothing but the two ids into application state', () => {
        expect(readChatModelChoices({ llm_profile_id: TEXT, image_profile_id: null, api_key: 'FAKE' })).toEqual({ llm_profile_id: TEXT, image_profile_id: null })
    })

    it('reads a missing or malformed block as "not known", never as "no model"', () => {
        for (const value of [undefined, null, [], 'none', {}, { llm_profile_id: TEXT }, { llm_profile_id: 'gpt', image_profile_id: null },
            { llm_profile_id: null, image_profile_id: 7 }]) expect(readChatModelChoices(value)).toBeUndefined()
        expect(() => parseChatModelChoices({ llm_profile_id: TEXT })).toThrow()
    })
})

describe('a chat\'s messages', () => {
    it('hand over the models the chat keeps, from the newest page', async () => {
        fetchMock.mockResolvedValueOnce(json({ adventure_id: 7, version: 3, messages: [], model_choices: { llm_profile_id: TEXT, image_profile_id: null } }))
        await expect(apiService.getAdventureSessionMessages(7)).resolves.toEqual({ adventure_id: 7, version: 3, messages: [],
            model_choices: { llm_profile_id: TEXT, image_profile_id: null } })

        fetchMock.mockResolvedValueOnce(json({ chat_id: 9, version: 1, messages: [], model_choices: { llm_profile_id: null, image_profile_id: IMAGE } }))
        expect((await apiService.getCharacterChatMessages(9)).model_choices).toEqual({ llm_profile_id: null, image_profile_id: IMAGE })
    })

    it('leave the block out when the server sent none or something else', async () => {
        fetchMock.mockResolvedValueOnce(json({ chat_id: 9, version: 1, messages: [] }))
        expect(await apiService.getCharacterChatMessages(9)).not.toHaveProperty('model_choices')
        fetchMock.mockResolvedValueOnce(json({ chat_id: 9, version: 1, messages: [], model_choices: { llm_profile_id: 'default' } }))
        expect(await apiService.getCharacterChatMessages(9)).not.toHaveProperty('model_choices')
    })
})

describe('a chat\'s own models', () => {
    it('stores the text model with the chat, in the chat\'s workspace', async () => {
        fetchMock.mockResolvedValueOnce(json({ llm_profile_id: TEXT, image_profile_id: null }))
        await expect(apiService.withWorkspace(WORKSPACE).setChatLlmSelection('character-chats', 9, TEXT))
            .resolves.toEqual({ llm_profile_id: TEXT, image_profile_id: null })
        const [url, config] = fetchMock.mock.calls[0]
        expect(url).toBe('https://api.test.invalid/character-chats/9/llm-selection')
        expect(config.method).toBe('PUT'); expect(config.cache).toBe('no-store')
        expect(JSON.parse(config.body)).toEqual({ profile_id: TEXT })
        expect(new Headers(config.headers).get('X-Workspace-Id')).toBe(WORKSPACE)
    })

    it('gives a model up with null, and stores the image model on its own route', async () => {
        fetchMock.mockResolvedValueOnce(json({ llm_profile_id: null, image_profile_id: null }))
        await apiService.setChatLlmSelection('adventure-sessions', 7, null)
        expect(fetchMock.mock.calls[0][0]).toBe('https://api.test.invalid/adventure-sessions/7/llm-selection')
        expect(JSON.parse(fetchMock.mock.calls[0][1].body)).toEqual({ profile_id: null })

        fetchMock.mockResolvedValueOnce(json({ llm_profile_id: null, image_profile_id: IMAGE }))
        await expect(apiService.setChatImageSelection('adventure-sessions', 7, IMAGE)).resolves.toEqual({ llm_profile_id: null, image_profile_id: IMAGE })
        expect(fetchMock.mock.calls[1][0]).toBe('https://api.test.invalid/adventure-sessions/7/image-selection')
        expect(JSON.parse(fetchMock.mock.calls[1][1].body)).toEqual({ profile_id: IMAGE })
    })

    it('gives the server\'s reason for a refusal', async () => {
        fetchMock.mockResolvedValueOnce(json({ detail: { code: 'PROFILE_INCOMPATIBLE' } }, 422))
        await expect(apiService.setChatLlmSelection('character-chats', 9, TEXT)).rejects.toMatchObject({ status: 422, code: 'PROFILE_INCOMPATIBLE' })
        fetchMock.mockResolvedValueOnce(json({ detail: { code: 'IMAGE_PROFILE_UNAVAILABLE' } }, 404))
        await expect(apiService.setChatImageSelection('character-chats', 9, IMAGE)).rejects.toMatchObject({ status: 404, code: 'IMAGE_PROFILE_UNAVAILABLE' })
    })

    it('does not take an answer that is not the chat\'s models for one', async () => {
        fetchMock.mockResolvedValueOnce(json({ ok: true }))
        const failure = await apiService.setChatLlmSelection('character-chats', 9, TEXT).catch((error: unknown) => error)
        expect(failure).toBeInstanceOf(ApiError)
        expect(failure).toMatchObject({ status: 502 })
    })
})

describe('where an execution\'s model came from', () => {
    it('includes the chat\'s own model', () => {
        expect(LLM_RESOLUTION_SOURCES).toEqual(['explicit', 'session', 'user_feature', 'user_default', 'system_feature', 'system_default'])
        expect(isLlmResolutionSource('session')).toBe(true)
        for (const value of ['chat', '', null, undefined, 1]) expect(isLlmResolutionSource(value)).toBe(false)
    })
})
