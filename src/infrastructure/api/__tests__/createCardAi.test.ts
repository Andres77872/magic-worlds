import { setTestAccessToken } from '@/test-utils/authSession'
import { beforeEach as beforeEachGrantedFeatures } from 'vitest'
import { setAllTestFeatureFlags as grantFixtureFeatures } from '@/shared/hooks/testing/featureFlagTestUtils'
beforeEachGrantedFeatures(() => {
    localStorage.clear()
    grantFixtureFeatures(true)
})
import { beforeEach, describe, expect, it, vi } from 'vitest'
import type { AiCardRequestOptions } from '@/shared/types/aiCard.types'
import { ApiError, apiService } from '../index'

const fetchMock = vi.fn()
const form = { current: { name: '', description: '' }, locale: 'en' as const }
const write = (description: string, options: AiCardRequestOptions) => apiService.writeOpenCard('character', description, form, options)
function writtenCard(requestId: string, name = 'Nyra') {
    return { name, description: 'A quiet forest.', request_id: requestId,
        llm_execution: { execution_id: '11111111-1111-4111-8111-111111111111', profile_id: '22222222-2222-4222-8222-222222222222',
            revision_id: '33333333-3333-4333-8333-333333333333', resolution_source: 'system_default',
            credential_mode: 'platform', replayed: false } }
}

/** A card stream that ends with its final event. */
function finalStream(requestId: string, card: unknown) {
    return new Response(`event: final\r\ndata: ${JSON.stringify({ request_id: requestId, card })}\r\n\r\n`, { headers: { 'Content-Type': 'text/event-stream' } })
}

function jsonResponse(body: unknown, init: ResponseInit = {}) {
    return new Response(JSON.stringify(body), {
        status: init.status ?? 200,
        headers: { 'Content-Type': 'application/json', ...(init.headers as Record<string, string> | undefined) },
    })
}

describe('writing a card with AI', () => {
    beforeEach(() => {
        vi.useRealTimers()
        vi.clearAllMocks()
        fetchMock.mockReset()
        setTestAccessToken('test-token')
        vi.stubGlobal('fetch', fetchMock)
    })

    it('streams a trimmed character description with auth, request id and idempotency key', async () => {
        fetchMock.mockResolvedValueOnce(finalStream('req-1', writtenCard('req-1')))

        await expect(write('  Create Nyra  ', { requestId: 'req-1', idempotencyKey: 'idem-1' }))
            .resolves.toMatchObject({ name: 'Nyra' })

        expect(fetchMock).toHaveBeenCalledTimes(1)
        const [url, init] = fetchMock.mock.calls[0] as [string, RequestInit]
        expect(url).toMatch(/\/characters\/ai\/stream$/)
        expect(init.method).toBe('POST')
        expect(init.headers).toMatchObject({
            Authorization: 'Bearer test-token',
            'Content-Type': 'application/json',
            Accept: 'text/event-stream',
            'X-Request-Id': 'req-1',
            'Idempotency-Key': 'idem-1',
        })
        expect(JSON.parse(String(init.body))).toEqual({ description: 'Create Nyra', llm: { selection: { mode: 'inherit' } }, save: false, ...form })
    })

    it('uses sibling endpoints for world, item, and adventure template generation', async () => {
        fetchMock
            .mockResolvedValueOnce(finalStream('req-w', writtenCard('req-w', 'Glass')))
            .mockResolvedValueOnce(finalStream('req-i', writtenCard('req-i', 'Moonlit Compass')))
            .mockResolvedValueOnce(finalStream('req-a', writtenCard('req-a', 'Gate')))

        await apiService.writeOpenCard('world', 'Create a world', form, { requestId: 'req-w', idempotencyKey: 'idem-w' })
        await apiService.writeOpenCard('item', 'Create an item', form, { requestId: 'req-i', idempotencyKey: 'idem-i' })
        await apiService.writeOpenCard('adventure_template', 'Create an adventure', form, { requestId: 'req-a', idempotencyKey: 'idem-a' })

        expect(fetchMock.mock.calls[0][0]).toMatch(/\/worlds\/ai\/stream$/)
        expect(fetchMock.mock.calls[1][0]).toMatch(/\/items\/ai\/stream$/)
        expect(fetchMock.mock.calls[2][0]).toMatch(/\/adventure-templates\/ai\/stream$/)
    })

    it('parses structured AI-card errors into ApiError metadata', async () => {
        fetchMock.mockResolvedValueOnce(jsonResponse({
            detail: 'Daily AI generation limit reached.',
            request_id: 'req-quota',
            error: {
                category: 'quota_exceeded',
                code: 'ai_card_quota_exceeded',
                message: 'Daily AI generation limit reached.',
                request_id: 'req-quota',
                retryable: false,
                retry_after_seconds: 3600,
                action: 'try_again_tomorrow',
            },
        }, { status: 429, headers: { 'X-Request-Id': 'req-quota', 'Retry-After': '3600' } }))

        await expect(write('Generate safely', { requestId: 'req-quota', idempotencyKey: 'idem-quota' }))
            .rejects.toMatchObject({
                status: 429,
                message: 'Daily AI generation limit reached.',
                category: 'quota_exceeded',
                code: 'ai_card_quota_exceeded',
                requestId: 'req-quota',
                retryable: false,
                retryAfterSeconds: 3600,
                action: 'try_again_tomorrow',
            })
    })

    it('turns a stream that outlasts its wait into a timeout ApiError', async () => {
        vi.useFakeTimers()
        fetchMock.mockImplementationOnce((_url: string, init: RequestInit) => new Promise((_resolve, reject) => {
            init.signal?.addEventListener('abort', () => reject(new DOMException('Aborted', 'AbortError')))
        }))

        const promise = write('Generate safely', {
            requestId: 'req-timeout',
            idempotencyKey: 'idem-timeout',
            timeoutMs: 10,
        })
        const caughtPromise = promise.catch((error) => error)
        await vi.advanceTimersByTimeAsync(11)

        const caught = await caughtPromise

        expect(caught).toBeInstanceOf(ApiError)
        expect(caught).toMatchObject({
            status: 0,
            category: 'timeout',
            code: 'stream_timeout',
        })
    })
})

it('exposes a secret-free retry command only after an owned terminal status is read', async () => {
    setTestAccessToken('test-token')
    const parent = '44444444-4444-4444-8444-444444444444'
    const llm = { selection: { mode: 'profile' as const, profile_id: '22222222-2222-4222-8222-222222222222' },
        expected_revision_id: '33333333-3333-4333-8333-333333333333' }
    fetchMock.mockReset()
    vi.stubGlobal('fetch', fetchMock)
    fetchMock.mockResolvedValueOnce(jsonResponse({ detail: 'Execution failed.', error: { code: 'LLM_EXECUTION_UPSTREAM_FAILED', message: 'Execution failed.' } }, { status: 502 }))
        .mockImplementation(async () => jsonResponse({ status: 'failed', request_id: 'terminal-card', execution_id: parent, recovery_required: true }))
    const error = await write('A quiet moon scout', { requestId: 'terminal-card', idempotencyKey: 'terminal-idem', llm }).catch(error => error)
    expect(error).toBeInstanceOf(ApiError)
    expect(error.llmRetry).toEqual({ ...llm, retry_of_execution_id: parent })
    expect(Object.keys(error.llmRetry).sort()).toEqual(['expected_revision_id', 'retry_of_execution_id', 'selection'])
    expect(fetchMock.mock.calls[1][0]).toMatch(/\/characters\/ai\/result$/)
})

it('keeps an uncertain execution on its original request rather than suggesting a new attempt', async () => {
    setTestAccessToken('test-token')
    fetchMock.mockReset()
    vi.stubGlobal('fetch', fetchMock)
    fetchMock.mockResolvedValueOnce(jsonResponse({ detail: 'Lost upstream response.' }, { status: 502 }))
        .mockResolvedValueOnce(jsonResponse({ status: 'running', request_id: 'uncertain-card', execution_id: '44444444-4444-4444-8444-444444444444', recovery_required: true }))
    const error = await write('A quiet moon scout', { requestId: 'uncertain-card', idempotencyKey: 'uncertain-idem' }).catch(error => error)
    expect(error).toBeInstanceOf(ApiError)
    expect(error.llmRetry).toBeUndefined()
})
