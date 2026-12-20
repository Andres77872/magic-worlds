import { setTestAccessToken } from '@/test-utils/authSession'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { apiService } from '../index'
import { TEST_WORKSPACE_ID } from '@/shared/hooks/testing/workspaceTestUtils'
import { CREDIT_POLICY } from '@/shared/types/credits.types'

function jsonResponse(body: unknown, status = 200): Response {
    return {
        ok: status >= 200 && status < 300,
        status,
        statusText: status < 300 ? 'OK' : 'Error',
        headers: new Headers({ 'Content-Type': 'application/json' }),
        clone() {
            return jsonResponse(body, status)
        },
        json: async () => body,
        text: async () => JSON.stringify(body),
    } as unknown as Response
}

const generation = { job_id: 'img-2', status: 'pending', assets: [], trigger: 'regenerate', credential_mode: 'platform' }
const visual = { revision: 2, references: [{ card_id: 'mara', asset_id: 'face', name: 'Mara', role: 'character' }] }

describe('chat message images API', () => {
    beforeEach(() => {
        localStorage.clear()
        setTestAccessToken('token-1')
        vi.spyOn(console, 'error').mockImplementation(() => undefined)
        vi.spyOn(console, 'warn').mockImplementation(() => undefined)
    })

    afterEach(() => {
        vi.unstubAllGlobals()
        vi.restoreAllMocks()
        localStorage.clear()
    })

    it('posts a regenerate and reads the 202 generation', async () => {
        const fetchMock = vi.fn(async () => jsonResponse({ generation }, 202))
        vi.stubGlobal('fetch', fetchMock)

        await expect(apiService.generateChatMessageImage('character-chats', 7, 101, { prompt: 'A lantern-lit bridge.' })).resolves.toMatchObject({ job_id: 'img-2' })

        const [url, init] = fetchMock.mock.calls[0] as unknown as [string, RequestInit]
        expect(url).toMatch(/\/character-chats\/7\/messages\/101\/images$/)
        expect(init.method).toBe('POST')
        expect(JSON.parse(String(init.body))).toEqual({ prompt: 'A lantern-lit bridge.' })
    })

    it('marks an approved image so a legacy worker cannot ignore the revision', async () => {
        const fetchMock = vi.fn(async () => jsonResponse({ generation }, 202))
        vi.stubGlobal('fetch', fetchMock)
        const approval = { profileVersion: 3, maxCredits: 2, requestId: 'scene-2', referenceCount: 0, offeringRevision: 'b'.repeat(64) }
        const payload = { image_profile_id: 'krea', source_job_id: 'old' }
        await apiService.withWorkspace(TEST_WORKSPACE_ID).generateChatMessageImage('adventure-sessions', 3, 71, payload, approval)
        const [, init] = fetchMock.mock.calls[0] as unknown as [string, RequestInit]
        const headers = new Headers(init.headers)
        expect(headers.get('X-Offering-Revision')).toBe(approval.offeringRevision)
        expect(headers.get('X-Image-Reference-Count')).toBe('0')
        expect(headers.get('X-Credit-Request')).toBe(approval.requestId)
        expect(headers.get('X-Request-Id')).toBe(approval.requestId)
        expect(headers.get('X-Image-Profile-Version')).toBe('3')
        expect(headers.get('X-Credit-Max')).toBe('2')
        expect(JSON.parse(String(init.body))).toEqual({ ...payload, selection_version: 2 })
        expect(fetchMock).toHaveBeenCalledTimes(1)
    })

    it.each([0, 2, 4])('sends a scoped, replayable approval for a reference at %i credits', async maxCredits => {
        const fetchMock = vi.fn(async () => jsonResponse({ generation }, 202))
        vi.stubGlobal('fetch', fetchMock)
        const payload = { image_profile_id: 'gpt', subject: { card_id: 'mara', revision: 2 }, source_job_id: 'blue' }
        await apiService.withWorkspace(TEST_WORKSPACE_ID).generateChatMessageImage('character-chats', 7, 101, payload, {
            maxCredits, profileVersion: 8, requestId: 'mw-scene-recover',
        })
        const [, init] = fetchMock.mock.calls[0] as unknown as [string, RequestInit]
        const headers = new Headers(init.headers)
        expect(headers.get('X-Workspace-Id')).toBe(TEST_WORKSPACE_ID)
        expect(headers.get('X-Request-Id')).toBe('mw-scene-recover')
        expect(headers.get('X-Image-Profile-Version')).toBe('8')
        expect(headers.get('X-Credit-Max')).toBe(String(maxCredits))
        expect(headers.get('X-Credit-Policy')).toBe(CREDIT_POLICY)
        expect(JSON.parse(String(init.body))).toEqual(payload)
    })

    it('refreshes only selected participants without sending raw files or card bodies', async () => {
        const fetchMock = vi.fn(async () => jsonResponse(visual))
        vi.stubGlobal('fetch', fetchMock)
        const api = apiService.withWorkspace(TEST_WORKSPACE_ID)
        await expect(api.refreshCharacterChatImages(7, 1, ['mara'])).resolves.toEqual(visual)
        const [url, init] = fetchMock.mock.calls[0] as unknown as [string, RequestInit]
        expect(url).toMatch(/\/character-chats\/7\/images\/refresh$/)
        expect(init.method).toBe('POST')
        expect(new Headers(init.headers).get('X-Workspace-Id')).toBe(TEST_WORKSPACE_ID)
        expect(JSON.parse(String(init.body))).toEqual({ expected_visual_revision: 1, card_ids: ['mara'] })
    })

    it('reads the latest selection after a Codex change without requesting older pages or refreshing other pins', async () => {
        const fetchMock = vi.fn(async () => jsonResponse({ chat_id: 7, messages: [{ sequence_no: 3 }], visual_selection: visual }))
        vi.stubGlobal('fetch', fetchMock)
        const api = apiService.withWorkspace(TEST_WORKSPACE_ID)
        expect(await api.getCharacterChatImages(7)).toEqual(visual)
        expect(fetchMock).toHaveBeenCalledOnce()
        const [url, init] = fetchMock.mock.calls[0] as unknown as [string, RequestInit]
        expect(url).toMatch(/\/character-chats\/7\/messages\?limit=1$/)
        expect(init.method).toBe('GET')
    })

    it('keeps the conversation but rejects malformed or foreign selections', async () => {
        const fetchMock = vi.fn()
        vi.stubGlobal('fetch', fetchMock)
        const api = apiService.withWorkspace(TEST_WORKSPACE_ID)
        const history = { chat_id: 7, version: 1, messages: [{ content: 'Hello' }] }
        const bad = { ...visual, references: [{ ...visual.references[0], asset_id: '../other' }] }
        fetchMock.mockResolvedValueOnce(jsonResponse({ ...history, visual_selection: visual }))
            .mockResolvedValueOnce(jsonResponse({ ...history, visual_selection: bad }))
            .mockResolvedValueOnce(jsonResponse({ ...history, chat_id: 8, visual_selection: visual }))
            .mockResolvedValueOnce(jsonResponse({ ...visual, references: [...visual.references, ...visual.references] }))
        expect((await api.getCharacterChatMessages(7)).visual_selection).toEqual(visual)
        expect(await api.getCharacterChatMessages(7)).toEqual(history)
        expect((await api.getCharacterChatMessages(7)).visual_selection).toBeUndefined()
        await expect(api.refreshCharacterChatImages(7, 1)).rejects.toMatchObject({ code: 'chat_image_contract' })
    })

    it('answers null when the job was slow to create', async () => {
        vi.stubGlobal('fetch', vi.fn(async () => jsonResponse({ generation: null }, 202)))
        await expect(apiService.generateChatMessageImage('adventure-sessions', 7, 101)).resolves.toBeNull()
    })

    it('lists a message\'s images from `items`', async () => {
        vi.stubGlobal('fetch', vi.fn(async () => jsonResponse({ assistant_message_id: 101, items: [generation, { job_id: '' }] })))
        await expect(apiService.listChatMessageImages('adventure-sessions', 7, 101)).resolves.toEqual([generation])
    })

    it('reports a missing message with its server code', async () => {
        vi.stubGlobal('fetch', vi.fn(async () => jsonResponse({ detail: { category: 'not_found', detail: 'Message not found.', code: 'CHAT_MESSAGE_NOT_FOUND' } }, 404)))
        const error = await apiService.generateChatMessageImage('adventure-sessions', 7, 101).catch((caught: unknown) => caught)
        expect(error).toMatchObject({ status: 404, code: 'CHAT_MESSAGE_NOT_FOUND' })
    })
})
