import { setTestAccessToken } from '@/test-utils/authSession'
import { beforeEach as beforeEachGrantedFeatures } from 'vitest'
import { setAllTestFeatureFlags as grantFixtureFeatures } from '@/shared/hooks/testing/featureFlagTestUtils'
beforeEachGrantedFeatures(() => {
    localStorage.clear()
    grantFixtureFeatures(true)
})
import { setTestFeatureFlags } from '@/shared/hooks/testing/featureFlagTestUtils'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { apiService } from '../index'

/**
 * Session scene narration and the D36 voice refresh (EP-2; R1-FE-04): exact
 * URLs, bodies and the session workspace scope (`withWorkspace`, ER-G1).
 */

const WS_A = '0f1e2d3c-4b5a-4978-8a6b-5c4d3e2f1a0b'

const fetchMock = vi.fn()

function jsonResponse(body: unknown, status = 200): Response {
    return new Response(JSON.stringify(body), { status, headers: { 'Content-Type': 'application/json' } })
}

const call = (index = 0) => fetchMock.mock.calls[index] as [string, RequestInit]
const pathOf = (index = 0) => {
    const url = new URL(call(index)[0], 'http://localhost')
    return url.pathname + url.search
}
const headersOf = (index = 0) => call(index)[1].headers as Record<string, string>
const bodyOf = (index = 0) => {
    const body = call(index)[1].body
    return typeof body === 'string' ? JSON.parse(body) : body
}

describe('session voice API (EP-2)', () => {
    beforeEach(() => {
        setTestFeatureFlags({ voices: true })
        setTestAccessToken('user-token')
        fetchMock.mockReset()
        fetchMock.mockImplementation(async () => jsonResponse({}))
        vi.stubGlobal('fetch', fetchMock)
    })

    afterEach(() => {
        vi.unstubAllGlobals()
        vi.unstubAllEnvs()
        vi.restoreAllMocks()
        localStorage.clear()
    })

    it.each(['adventure-sessions', 'character-chats'] as const)('keeps %s scene reads and explicit generation on the session workspace', async basePath => {
        const scoped = apiService.withWorkspace(WS_A)
        const turn = { assistant_message_id: 42, turn_id: 'reply-42' }
        await scoped.getSceneNarration(basePath, 12, turn)
        expect(pathOf()).toBe(`/${basePath}/12/scene-narration?assistant_message_id=42&turn_id=reply-42`)
        expect(call()[1].method).toBe('GET')
        await scoped.generateSceneNarration(basePath, 12, turn)
        expect(pathOf(1)).toBe(`/${basePath}/12/scene-narration`)
        expect(call(1)[1].method).toBe('POST')
        expect(bodyOf(1)).toEqual(turn)
        for (const index of [0, 1]) {
            expect(headersOf(index)['X-Workspace-Id']).toBe(WS_A)
            expect(headersOf(index).Authorization).toBe('Bearer user-token')
            // The server no longer reads a voice contract header.
            expect(headersOf(index)).not.toHaveProperty('X-MW-Voice-Contract')
        }
    })

    it('refreshes a 1:1 chat voice with an empty body', async () => {
        fetchMock.mockImplementationOnce(async () => jsonResponse({ id: 4, kind: 'character' }))
        expect(await apiService.withWorkspace(WS_A).refreshChatVoice(4)).toEqual({ id: 4, kind: 'character' })
        expect(pathOf()).toBe('/character-chats/4/voice/refresh')
        expect(call()[1].method).toBe('POST')
        expect(bodyOf()).toEqual({})
        expect(headersOf()['X-Workspace-Id']).toBe(WS_A)
    })

    it('refreshes adventure voices for the named cards, or every card with null (R-30)', async () => {
        const scoped = apiService.withWorkspace(WS_A)
        fetchMock.mockImplementation(async () => jsonResponse({ id: 9 }))
        await scoped.refreshAdventureVoices(9, ['card-1'])
        expect(pathOf(0)).toBe('/adventure-sessions/9/voices/refresh')
        expect(call(0)[1].method).toBe('POST')
        expect(bodyOf(0)).toEqual({ card_ids: ['card-1'] })
        expect(headersOf(0)['X-Workspace-Id']).toBe(WS_A)

        await scoped.refreshAdventureVoices(9, null)
        expect(bodyOf(1)).toEqual({ card_ids: null })
    })

    it('surfaces refusals with their code', async () => {
        vi.spyOn(console, 'error').mockImplementation(() => {})
        fetchMock.mockImplementationOnce(async () => jsonResponse({ detail: { code: 'voice_refresh_busy', message: 'busy' } }, 409))
        await expect(apiService.withWorkspace(WS_A).refreshChatVoice(4)).rejects.toMatchObject({ status: 409, code: 'voice_refresh_busy' })
    })

    it('sends nothing while voices are disabled', async () => {
        setTestFeatureFlags({ voices: false })
        await expect(apiService.withWorkspace(WS_A).refreshChatVoice(4)).rejects.toThrow()
        expect(fetchMock).not.toHaveBeenCalled()
    })
})
