import { afterEach, beforeEach, expect, it, vi } from 'vitest'
import { setTestAccessToken } from '@/test-utils/authSession'
import { cardOffer, operatorCatalog, publication, textOffer } from '@/features/admin/builtin/builtinAdminFixtures'
import type { ReviewRequest } from '@/shared/types/builtinAdmin.types'
import { apiService } from '../index'

const fetchMock = vi.fn()
beforeEach(() => {
    setTestAccessToken('fixture-token')
    vi.stubGlobal('fetch', fetchMock.mockReset())
})
afterEach(() => {
    localStorage.clear()
    vi.unstubAllGlobals()
})
function answer(payload: unknown) {
    fetchMock.mockResolvedValueOnce(new Response(JSON.stringify(payload), {
        status: 200, headers: { 'Content-Type': 'application/json' },
    }))
}
const request: ReviewRequest = { domain: 'text', id: 'storyteller', version: 1, payload: { action: 'publish' } }

it('validates scoped identities, executor, price coverage and public fields across the whole inventory', async () => {
    answer(operatorCatalog)
    expect(await apiService.getBuiltinCatalog()).toEqual(operatorCatalog)
    expect(fetchMock.mock.calls[0][0]).toMatch(/\/admin\/builtin\/catalog$/)
    for (const row of [textOffer, { ...textOffer, model_key: 'second', connection: 'media' },
        { ...cardOffer, provider_id: 'demo2', impact: { ...cardOffer.impact, user_id: 1 } },
        { ...cardOffer, provider_id: 'demo2', api_key: 'test' }, { ...cardOffer, provider_id: 'demo2', coverage: 'missing' }]) {
        answer({ ...operatorCatalog, rows: [...operatorCatalog.rows, row] })
        await expect(apiService.getBuiltinCatalog()).rejects.toThrow()
    }
})

it('requires the requested action, domain, version and public review before sending a guarded mutation', async () => {
    for (const mismatch of [{ action: 'rollback' }, { after: [cardOffer] }, { before: [textOffer, textOffer] },
        { after: [] }, { row_version: 0 }, { blocked: null }, { review_id: '' }, { headers: {} }]) {
        answer({ ...publication, ...mismatch })
        await expect(apiService.reviewBuiltinChange(request)).rejects.toThrow()
    }
    answer(publication)
    const { review_id } = await apiService.reviewBuiltinChange(request)
    answer({})
    await apiService.publishLlmProfile(request.id, request.version, review_id)
    const [url, init] = fetchMock.mock.calls[fetchMock.mock.calls.length - 1]
    expect(url).toMatch(/\/admin\/llm\/profiles\/storyteller\/publish\?selection_version=2$/)
    expect(new Headers(init.headers).get('X-Builtin-Review')).toBe(review_id)
    expect(new Headers(init.headers).get('If-Match')).toBe('"1"')
})

it('binds an image review to the provider and model together', async () => {
    const profile = { name: 'Iris', model_id: cardOffer.model_id, provider: cardOffer.provider_id,
        description: '', settings: {}, provider_options: {} }
    const command: ReviewRequest = { domain: 'image', version: 0, payload: { action: 'create', profile } }
    const create = { ...publication, row_version: 0, action: 'create', before: [], after: [cardOffer] }
    answer({ ...create, after: [{ ...cardOffer, provider_id: 'other' }] })
    await expect(apiService.reviewBuiltinChange(command)).rejects.toThrow()
    answer(create)
    const review = await apiService.reviewBuiltinChange(command)
    const [url, init] = fetchMock.mock.calls[1]
    expect(url).toMatch(/\/admin\/images\/profiles\/review$/)
    expect(new Headers(init.headers).get('If-Match')).toBe('"0"')
    expect(JSON.parse(init.body)).toEqual(command.payload)
    answer({})
    await apiService.createImageProfile(profile, true, review.review_id)
    const [target, options] = fetchMock.mock.calls[2]
    expect(target).toMatch(/\/admin\/images\/profiles\?selection_version=2$/)
    expect(new Headers(options.headers).get('X-Builtin-Review')).toBe(review.review_id)
    expect(JSON.parse(options.body)).toEqual(profile)
})
