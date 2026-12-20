import { afterEach, beforeEach, expect, it, vi } from 'vitest'
import { setAllTestFeatureFlags } from '@/shared/hooks/testing/featureFlagTestUtils'
import { assistantTurnFixture } from '@/test/assistantFixtures'
import { CREDIT_POLICY, type CreditPrompt } from '@/shared/types/credits.types'
import { apiService } from './index'
import { authSession } from './authSession'
import { llmIntents } from './llmIntent'

vi.mock('./baseUrl', () => ({ API_BASE_URL: 'https://api.test.invalid' }))
const fetchMock = vi.fn()
const id = 'credit-intent-1'
const send = (emit = vi.fn()) => apiService.streamAssistantMessage(2,
    { kind: 'card', message: 'Un bosque nevado', card_type: 'world' }, emit, { requestId: id })
const extra = (request_id = id) => ({
    request_id, type: 'error', status_code: 402, detail: {
        code: 'CREDIT_DAY_EXHAUSTED', policy_revision: CREDIT_POLICY, operation: 'ai_card_generation',
        funding_options: [{ source: 'promotional', max_credits: 3, remaining_after: 7, expires_at: Math.floor(Date.now()/1000) + 120, quote_id: 'signed-one' }],
    },
})
const stream = (...events: { type: string; credit_receipt?: unknown }[]) => new Response(
    events.map(event => `event: ${event.type}\ndata: ${JSON.stringify(event)}\n\n`).join(''),
    { headers: { 'Content-Type': 'text/event-stream' } })
const decide = vi.fn((event: Event) => {
    event.preventDefault()
    const prompt = (event as CustomEvent<CreditPrompt>).detail
    prompt.resolve(prompt.options[0].quote_id)
})

beforeEach(() => {
    llmIntents.clear()
    authSession.authenticate('account', 'FAKE_SESSION')
    setAllTestFeatureFlags(true)
    vi.stubGlobal('fetch', fetchMock)
    window.addEventListener('credits:consent', decide)
})
afterEach(() => {
    window.removeEventListener('credits:consent', decide)
    llmIntents.clear()
    authSession.continueSignedOut()
    vi.unstubAllGlobals()
    vi.clearAllMocks()
    fetchMock.mockReset()
})

it('reuses one assistant request, body and revision after consent to an in-stream refusal', async () => {
    fetchMock.mockResolvedValueOnce(stream(extra()))
        .mockResolvedValueOnce(stream({ ...assistantTurnFixture('card', id), type: 'final' }))
    const events = vi.fn()
    await send(events)
    expect(decide).toHaveBeenCalledOnce()
    expect(fetchMock).toHaveBeenCalledTimes(2)
    const [[, first], [, second]] = fetchMock.mock.calls
    expect(new Headers(first.headers).get('X-Credit-Authorization')).toBeNull()
    expect(new Headers(second.headers).get('X-Credit-Authorization')).toBe('signed-one')
    expect(new Headers(second.headers).get('X-Credit-Request')).toBe(id)
    expect(second.body).toBe(first.body)
    expect(events).toHaveBeenCalledOnce()
    expect(events.mock.calls[0][0].type).toBe('final')
})

it('returns the original refusal on cancel, without resending the order', async () => {
    decide.mockImplementationOnce(event => {
        event.preventDefault()
        ;(event as CustomEvent<CreditPrompt>).detail.resolve(null)
    })
    fetchMock.mockResolvedValueOnce(stream(extra()))
    const onEvent = vi.fn()
    await send(onEvent)
    expect(fetchMock).toHaveBeenCalledOnce()
    expect(decide).toHaveBeenCalledOnce()
    expect(onEvent).toHaveBeenCalledWith(expect.objectContaining({ type: 'error', error: expect.objectContaining({ code: 'CREDIT_DAY_EXHAUSTED' }) }))
})

it('never asks twice for the same blocked action', async () => {
    fetchMock.mockResolvedValueOnce(stream(extra())).mockResolvedValueOnce(stream(extra()))
    await send()
    expect(decide).toHaveBeenCalledOnce()
    expect(fetchMock).toHaveBeenCalledTimes(2)
})

it('keeps the ordinary request identity on HTTP profile probes', async () => {
    fetchMock.mockResolvedValueOnce(Response.json({ detail: { code: 'CREDIT_OPERATION_LIMIT' } }, { status: 429 }))
    await expect(apiService.testLlmProfile('11111111-1111-4111-8111-111111111111',
        { kind: 'published', revisionId: '22222222-2222-4222-8222-222222222222' }, 'novel', id, true))
        .rejects.toMatchObject({ status: 429 })
    const headers = new Headers(fetchMock.mock.calls[0][1].headers)
    expect(headers.get('X-Request-Id')).toBe(id)
    expect(headers.get('X-Credit-Request')).toBe(id)
})

const mediaReceipt = {
    request_id: id, action_id: '15', status: 'running', account_sequence: 2, policy_revision: CREDIT_POLICY,
    job_id: 'saved-job', variant: 'portrait/16:9', operation: 'card_image_generation', erased: false,
    sources: ['included'], held_credits: 4, net_credits: 0, released_credits: 0, refunded_credits: 0,
    settled_credits: 0, max_credits: 4, quantity: 0, unit: null, as_of: '2026-12-16T23:56:23Z',
}
it('submits a reviewed builtin portrait in its workspace with one id, no provider key and no implicit profile', async () => {
    const workspace = 'cb474887-7410-4cd1-81b7-0e5f7ab5853b'
    const client = apiService.withWorkspace(workspace)
    const options = { requestId: id, idempotencyKey: id, maxCredits: 4, imageProfileVersion: 3,
        offeringRevision: 'a'.repeat(64), referenceCount: 0 }
    const body = { card_type: 'world', name: 'Forest', aspect_ratio: '16:9', image_profile_id: 'app-model' } as const
    await expect(client.generateCardPortrait({ ...body, credentials: { api_key: 'FAKE_INVALID_KEY' } }, options)).rejects.toThrow()
    await expect(client.generateCardPortrait({ ...body, image_profile_id: null }, options)).rejects.toThrow()
    expect(fetchMock).not.toHaveBeenCalled()

    fetchMock.mockRejectedValueOnce(new TypeError('lost response')).mockResolvedValueOnce(Response.json(mediaReceipt))
        .mockResolvedValueOnce(Response.json({ job_id: 'saved-job', status: 'in_progress' }))
    expect((await client.generateCardPortrait(body, options)).job_id).toBe('saved-job')
    expect(fetchMock.mock.calls.filter(([, opts]) => opts.method === 'POST')).toHaveLength(1)
    const request = fetchMock.mock.calls[0][1]
    expect(JSON.parse(request.body)).toEqual({ ...body, selection_version: 2 })
    const headers = new Headers(request.headers)
    for (const name of ['X-Request-Id', 'X-Credit-Request', 'Idempotency-Key']) expect(headers.get(name)).toBe(id)
    expect(headers.get('X-Offering-Revision')).toBe(options.offeringRevision)
    expect(headers.get('X-Image-Reference-Count')).toBe('0')
    expect(headers.get('X-Workspace-Id')).toBe(workspace)
    expect(new Headers(fetchMock.mock.calls[2][1].headers).get('X-Workspace-Id')).toBe(workspace)
})

it('recovers a lost portrait response through its owned receipt and never resubmits the POST', async () => {
    fetchMock.mockRejectedValueOnce(new TypeError('disconnected after admission'))
        .mockResolvedValueOnce(Response.json(mediaReceipt))
        .mockResolvedValueOnce(Response.json({ job_id: 'saved-job', status: 'in_progress' }))
    const job = await apiService.generateCardPortrait({ card_type: 'world', name: 'Forest' },
        { requestId: id, maxCredits: 4, imageProfileVersion: 3 })
    expect(job.job_id).toBe('saved-job')
    expect(fetchMock.mock.calls.map(([url, opts]) => [new URL(url).pathname, opts.method || 'GET'])).toEqual([
        ['/images/card-portrait', 'POST'], ['/user/credits/operations/' + id, 'GET'], ['/images/jobs/saved-job', 'GET'],
    ])
    const headers = new Headers(fetchMock.mock.calls[0][1].headers)
    expect(headers.get('X-Credit-Max')).toBe('4')
    expect(headers.get('X-Image-Profile-Version')).toBe('3')
})

it.each([{ erased: true }, { request_id: 'unexpected' }, { held_credits: 5 }, { operation: 'theme_song_generation' }])(
    'rejects missing or inconsistent proof for a lost acknowledgement %j', async change => {
        fetchMock.mockRejectedValueOnce(new TypeError('lost response'))
            .mockResolvedValueOnce(Response.json({ ...mediaReceipt, ...change }))
        await expect(apiService.generateCardPortrait({ card_type: 'world', name: 'Forest' }, { requestId: id }))
            .rejects.toThrow('lost response')
        expect(fetchMock).toHaveBeenCalledTimes(2)
    })

it('retains the access group filter when loading later credits pages', async () => {
    fetchMock.mockResolvedValueOnce(Response.json({ items: [], total: 27, next_offset: null }))
    await apiService.listCreditAccounts({ group_code: 'team', limit: 25, offset: 25 })
    const search = new URL(fetchMock.mock.calls[0][0]).searchParams
    expect(Object.fromEntries(search)).toMatchObject({ group_code: 'team', limit: '25', offset: '25' })
})

it('delivers the final text and reports just one valid receipt to the account', async () => {
    const receipt = { action_id: '8', source: 'included', status: 'settled', held_credits: 0, net_credits: 3,
        released_credits: 0, refunded_credits: 0 }
    const received = vi.fn()
    const changes = vi.fn((event: Event) => (event as CustomEvent).detail)
    window.addEventListener('credits:changed', changes)
    try {
        fetchMock.mockResolvedValueOnce(stream({ ...assistantTurnFixture('card', id), type: 'final', credit_receipt: receipt }))
        await send(received)
        expect(received).toHaveBeenCalledWith(expect.objectContaining({ type: 'final', credit_receipt: receipt }))
        expect(changes.mock.results.filter(r => r.value)).toEqual([{ type: 'return', value: receipt }])
        fetchMock.mockResolvedValueOnce(stream({ ...assistantTurnFixture('card', id), type: 'final',
            credit_receipt: { ...receipt, net_credits: -1 } }))
        await send(received)
        expect(received.mock.calls[1][0].type).toBe('final')
        expect(received.mock.calls[1][0]).not.toHaveProperty('credit_receipt')
    } finally {
        window.removeEventListener('credits:changed', changes)
    }
})
