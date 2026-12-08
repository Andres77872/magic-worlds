import { setTestAccessToken } from '@/test-utils/authSession'
import { setTestFeatureFlags } from '@/shared/hooks/testing/featureFlagTestUtils'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { apiService } from '../index'

const WS_A = '0f1e2d3c-4b5a-4978-8a6b-5c4d3e2f1a0b'

const fetchMock = vi.fn()

function jsonResponse(body: unknown, status = 200): Response {
    return new Response(JSON.stringify(body), { status, headers: { 'Content-Type': 'application/json' } })
}

function headersAt(index: number): Record<string, string> {
    return (fetchMock.mock.calls[index][1] as RequestInit).headers as Record<string, string>
}

function urlAt(index: number): URL {
    return new URL(String(fetchMock.mock.calls[index][0]), 'http://localhost')
}

const CAPABILITIES = {
    providers: [{
        provider: 'elevenlabs', profile_id: 'elevenlabs', label: 'ElevenLabs',
        surfaces: {
            narration: {
                controls: ['stability', 'similarity_boost', 'speed', 'emotion'],
                ranges: { stability: [0, 1], similarity_boost: [0, 1], speed: [0.7, 1.2] },
                defaults: { stability: 0.5, similarity_boost: 0.75, speed: 1 },
                supports_emotion: true, supports_speed: true, max_chars: 40000, max_turn_chars: 2500, healthy: false,
            },
        },
        languages: [], output_format: 'mp3_44100_128', operations: ['narration'], models: [],
    }],
    consent_version_required: 'voice-v2',
}

describe('voice catalog and capabilities API (08 §5.1)', () => {
    beforeEach(() => {
        vi.clearAllMocks()
        localStorage.clear()
        setTestAccessToken('token-1')
        vi.stubGlobal('fetch', fetchMock)
        setTestFeatureFlags({ voices: true })
        vi.spyOn(console, 'error').mockImplementation(() => undefined)
        vi.spyOn(console, 'warn').mockImplementation(() => undefined)
    })

    afterEach(() => {
        vi.unstubAllGlobals()
        vi.unstubAllEnvs()
        vi.restoreAllMocks()
    })

    it('reads the account profile unscoped, even through a workspace client (09 §2.1)', async () => {
        fetchMock.mockImplementation(async () => jsonResponse({ user_hash: 'u1', membership: {} }))

        await apiService.withWorkspace(WS_A).getUserProfile()

        expect(urlAt(0).pathname).toMatch(/\/user\/me$/)
        expect(headersAt(0)).not.toHaveProperty('X-Workspace-Id')
    })

    it('maps the capabilities in GET /voices/context to the view model, unscoped, and caches it', async () => {
        fetchMock.mockImplementation(async () => jsonResponse({ version: 'vctx-4a4d72f879cdb975ceebba72af4131b0', capabilities: CAPABILITIES }))

        const capabilities = await apiService.withWorkspace(WS_A).getVoiceCapabilities()
        await apiService.getVoiceCapabilities()

        expect(fetchMock).toHaveBeenCalledTimes(1)
        expect(urlAt(0).pathname).toMatch(/\/voices\/context$/)
        expect(headersAt(0)).not.toHaveProperty('X-Workspace-Id')
        const narration = capabilities.providers[0].surfaces[0]
        expect(narration.surface).toBe('narration')
        expect(narration.controls.map((control) => control.key)).toEqual(['stability', 'similarity_boost', 'speed'])
        expect(narration.healthy).toBe(false)
        expect(capabilities.status.auto_narration_paused).toBe(false)

        await apiService.getVoiceCapabilities({ fresh: true })
        expect(fetchMock).toHaveBeenCalledTimes(2)
    })

    it('rejects an unrecognised capabilities body and does not cache the failure', async () => {
        fetchMock.mockImplementationOnce(async () => jsonResponse({ ok: true }))
        await expect(apiService.getVoiceCapabilities()).rejects.toMatchObject({ status: 503 })

        fetchMock.mockImplementationOnce(async () => jsonResponse({ version: 'vctx-4a4d72f879cdb975ceebba72af4131b0', capabilities: CAPABILITIES }))
        await expect(apiService.getVoiceCapabilities()).resolves.toMatchObject({ consent_version_required: 'voice-v2' })
        expect(fetchMock).toHaveBeenCalledTimes(2)
    })

    it('lists a catalog page with filters and the cursor, unscoped', async () => {
        fetchMock.mockImplementation(async () => jsonResponse({
            items: [{ voice_key: 'vk_a', display_name: 'Ana', status: 'active' }, { display_name: 'broken' }],
            next_cursor: 'c2',
        }))

        const page = await apiService.withWorkspace(WS_A).listVoiceCatalog({ language: 'es', works_in_calls: true, limit: 20 }, 'c1')

        const url = urlAt(0)
        expect(url.pathname).toMatch(/\/voices\/catalog$/)
        expect(Object.fromEntries(url.searchParams)).toEqual({ language: 'es', works_in_calls: 'true', after: 'c1', limit: '20' })
        expect(headersAt(0)).not.toHaveProperty('X-Workspace-Id')
        expect(page.items.map((voice) => voice.voice_key)).toEqual(['vk_a'])
        expect(page.next_cursor).toBe('c2')
    })

    it('keeps the card workspace selector for recommended_for (08 §5.1)', async () => {
        fetchMock.mockImplementation(async () => jsonResponse({ items: [], next_cursor: null }))

        await apiService.withWorkspace(WS_A).listVoiceCatalog({ recommended_for: 'card-7' })

        expect(urlAt(0).searchParams.get('recommended_for')).toBe('card-7')
        expect(headersAt(0)['X-Workspace-Id']).toBe(WS_A)
    })

    it('tolerates a server without the catalog route (404) as an error the caller handles', async () => {
        fetchMock.mockImplementation(async () => jsonResponse({ detail: 'Not Found' }, 404))
        await expect(apiService.listVoiceCatalog()).rejects.toMatchObject({ status: 404 })
    })

    it('no longer carries the dead waitForTts and getCharacterChatCalls methods', () => {
        expect('waitForTts' in apiService).toBe(false)
        expect('getCharacterChatCalls' in apiService).toBe(false)
    })
})
