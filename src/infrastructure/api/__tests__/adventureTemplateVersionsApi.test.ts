import { testUser } from '@/test-utils/authSession'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { authSession } from '@/infrastructure/api/authSession'
import { setAllTestFeatureFlags, setTestFeatureFlags } from '@/shared/hooks/testing/featureFlagTestUtils'
import { apiService } from '../index'

const WS_A = '0f1e2d3c-4b5a-4978-8a6b-5c4d3e2f1a0b'

const fetchMock = vi.fn()

function jsonResponse(body: unknown, status = 200): Response {
    return new Response(JSON.stringify(body), { status, headers: { 'Content-Type': 'application/json' } })
}

function call(index: number): { path: string; method: string; headers: Record<string, string>; body: unknown } {
    const [url, init] = fetchMock.mock.calls[index] as [string, RequestInit]
    return {
        path: new URL(String(url), 'http://localhost').pathname,
        method: init.method ?? 'GET',
        headers: (init.headers ?? {}) as Record<string, string>,
        body: typeof init.body === 'string' ? JSON.parse(init.body) : undefined,
    }
}

describe('adventure template versions', () => {
    beforeEach(() => {
        vi.clearAllMocks()
        localStorage.clear()
        authSession.authenticate('u1', 'token-1', testUser('u1', 'nyra'))
        setAllTestFeatureFlags(true)
        vi.stubGlobal('fetch', fetchMock)
        vi.spyOn(console, 'error').mockImplementation(() => undefined)
        vi.spyOn(console, 'warn').mockImplementation(() => undefined)
    })

    afterEach(() => {
        vi.unstubAllGlobals()
        vi.restoreAllMocks()
        localStorage.clear()
    })

    it('edits a template through its own draft, publish, version and media routes', async () => {
        fetchMock.mockImplementation(async () => jsonResponse({ id: 'tpl-1' }))
        const api = apiService.withWorkspace(WS_A)
        const body = { name: 'The beacons', description: 'The beacons are lit.', persona: null, characters: [] }

        await api.getCardDraft('adventure_template', 'tpl-1')
        await api.saveCardDraft('adventure_template', 'tpl-1', body, 'stamp-1')
        await api.publishCardDraft('adventure_template', 'tpl-1', ' First cut ', 'stamp-2')
        await api.discardCardDraft('adventure_template', 'tpl-1', 'stamp-3')
        await api.listCardVersions('adventure_template', 'tpl-1')
        await api.getCardVersion('adventure_template', 'tpl-1', 2)
        await api.restoreVersionIntoDraft('adventure_template', 'tpl-1', 2, 'stamp-4')
        await api.getCardUsage('adventure_template', 'tpl-1')
        await api.setCardMedia('adventure_template', 'tpl-1', { image_url: '/images/cover.png' })
        await api.getPublishedBody('adventure_template', 'tpl-1')

        const calls = fetchMock.mock.calls.map((_, index) => call(index))
        expect(calls.map(({ method, path }) => `${method} ${path}`)).toEqual([
            'GET /adventure-templates/tpl-1/draft',
            'PUT /adventure-templates/tpl-1/draft',
            'POST /adventure-templates/tpl-1/publish',
            'DELETE /adventure-templates/tpl-1/draft',
            'GET /adventure-templates/tpl-1/versions',
            'GET /adventure-templates/tpl-1/versions/2',
            'POST /adventure-templates/tpl-1/versions/2/restore',
            'GET /adventure-templates/tpl-1/usage',
            'PATCH /adventure-templates/tpl-1/media',
            'GET /adventure-templates/tpl-1',
        ])
        // Every write names the body the editor loaded; a draft changed since is refused, not overwritten.
        expect(calls[1].headers['If-Match']).toBe('"stamp-1"')
        expect(calls[2].headers['If-Match']).toBe('"stamp-2"')
        expect(calls[3].headers['If-Match']).toBe('"stamp-3"')
        expect(calls[6].headers['If-Match']).toBe('"stamp-4"')
        expect(calls[1].body).toEqual(body)
        expect(calls[2].body).toEqual({ label: 'First cut' })
        // Media sets only the keys it was given, never the rest of the template body.
        expect(calls[8].body).toEqual({ image_url: '/images/cover.png' })
        expect(calls.every(({ headers }) => headers['X-Workspace-Id'] === WS_A)).toBe(true)
    })

    it('sends no template version request while adventures are switched off', async () => {
        setTestFeatureFlags({ adventures: false })
        const api = apiService.withWorkspace(WS_A)

        await expect(api.getCardDraft('adventure_template', 'tpl-1')).rejects.toThrow()
        await expect(api.listCardVersions('adventure_template', 'tpl-1')).rejects.toThrow()
        expect(fetchMock).not.toHaveBeenCalled()
    })
})
