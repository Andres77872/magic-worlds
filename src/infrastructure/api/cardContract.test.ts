import { beforeEach as beforeEachGrantedFeatures } from 'vitest'
import { setAllTestFeatureFlags as grantFixtureFeatures } from '@/shared/hooks/testing/featureFlagTestUtils'
beforeEachGrantedFeatures(() => grantFixtureFeatures(true))
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { verifyOpenCard } from './cardContract'
import { apiService } from './index'
import { authSession } from './authSession'

vi.mock('./baseUrl', () => ({ API_BASE_URL: 'https://api.test.invalid' }))

const id = '11111111-1111-4111-8111-111111111111'
const result = () => ({ name: 'Moonlit realm', description: 'A quiet forest.', request_id: 'card-1',
    llm_execution: { execution_id: id, profile_id: '22222222-2222-4222-8222-222222222222',
        revision_id: '33333333-3333-4333-8333-333333333333', resolution_source: 'system_default',
        credential_mode: 'platform', replayed: false } })
const fetchMock = vi.fn()
/** A card stream that ends with its final event. */
const finalStream = (card: unknown) => new Response(`event: final\r\ndata: ${JSON.stringify({ request_id: 'card-1', card })}\r\n\r\n`,
    { headers: { 'Content-Type': 'text/event-stream' } })

beforeEach(() => {
    vi.clearAllMocks()
    fetchMock.mockReset()
    authSession.authenticate('card-owner', 'FAKE_SESSION')
    vi.stubGlobal('fetch', fetchMock)

})
afterEach(() => { vi.unstubAllGlobals(); vi.unstubAllEnvs() })

describe('a whole card written for an open form', () => {
    const form = { current: { name: 'Mara', description: '' }, locale: 'es' as const }

    it('sends the form and gets back a card that is not in the library', async () => {
        fetchMock.mockResolvedValueOnce(finalStream(result()))
        const card = await apiService.writeOpenCard('character', ' Una contrabandista.\nDebe un favor. ', form, { requestId: 'card-1', idempotencyKey: 'idem-1' })
        const [url, request] = fetchMock.mock.calls[0]
        expect(url).toBe('https://api.test.invalid/characters/ai/stream')
        expect(JSON.parse(request.body)).toEqual({ description: 'Una contrabandista.\nDebe un favor.', llm: { selection: { mode: 'inherit' } }, save: false, ...form })
        expect(card).toEqual(result())
    })

    it.each([['world', '/worlds'], ['item', '/items'], ['adventure_template', '/adventure-templates']] as const)('writes a %s through its own route', async (kind, path) => {
        fetchMock.mockResolvedValueOnce(finalStream(result()))
        await apiService.writeOpenCard(kind, 'A quiet forest.', form, { requestId: 'card-1' })
        expect(fetchMock.mock.calls[0][0]).toBe(`https://api.test.invalid${path}/ai/stream`)
    })

    it('sends a key only in the transient block and never stores it', async () => {
        const body = result()
        body.llm_execution.credential_mode = 'user_byok'
        fetchMock.mockResolvedValueOnce(finalStream(body))
        const llm = { selection: { mode: 'profile' as const, profile_id: body.llm_execution.profile_id },
            expected_revision_id: body.llm_execution.revision_id, credentials: { api_key: 'FAKE_TRANSIENT_CANARY' } }
        await apiService.writeOpenCard('world', 'A quiet forest.', form, { requestId: 'card-1', llm })
        expect(JSON.parse(fetchMock.mock.calls[0][1].body).llm).toEqual(llm)
        expect(fetchMock.mock.calls[0][1].headers).not.toHaveProperty('X-Provider-Key')
        expect(JSON.stringify(localStorage)).not.toContain('FAKE_TRANSIENT_CANARY')
        expect(llm.credentials.api_key).toBe('FAKE_TRANSIENT_CANARY')
    })

    it('accepts a card with its matching frozen execution', () => {
        expect(verifyOpenCard(result(), 'card-1')).toBe(true)
    })

    it.each([
        ['a card the library already has', { id }],
        ['a card with no execution', { llm_execution: undefined }],
        ['a private field', { llm_execution: { ...result().llm_execution, api_key: 'FAKE_CANARY' } }],
        ['an unknown payer', { llm_execution: { ...result().llm_execution, credential_mode: 'old' } }],
        ['another request', { request_id: 'card-other' }],
        ['a field no card has', { status: 'pending' }],
        ['a card with no name', { name: ' ' }],
    ])('refuses %s without writing another one', async (_name, wrong) => {
        const body = { ...result(), ...wrong }
        expect(verifyOpenCard(body, 'card-1')).toBe(false)
        fetchMock.mockResolvedValueOnce(finalStream(body))
        await expect(apiService.writeOpenCard('world', 'A quiet forest.', form, { requestId: 'card-1' })).rejects.toMatchObject({ code: 'card_execution_contract' })
        expect(fetchMock.mock.calls.filter(([, init]) => init?.method === 'POST')).toHaveLength(1)
    })

    it('reads a card whose stream was cut from its result', async () => {
        const cut = new ReadableStream({ start: (stream) => stream.error(new TypeError('network')) })
        fetchMock.mockResolvedValueOnce(new Response(cut, { headers: { 'Content-Type': 'text/event-stream' } }))
            .mockResolvedValueOnce(new Response(JSON.stringify({ status: 'completed', request_id: 'card-1', card: result() }), { headers: { 'Content-Type': 'application/json' } }))
        await expect(apiService.writeOpenCard('item', 'A quiet lamp.', form, { requestId: 'card-1', idempotencyKey: 'idem-1' })).resolves.toEqual(result())
        expect(fetchMock.mock.calls[1][0]).toBe('https://api.test.invalid/items/ai/result')
    })
})
