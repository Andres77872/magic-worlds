import { setTestAccessToken } from '@/test-utils/authSession'
import { setTestFeatureFlags } from '@/shared/hooks/testing/featureFlagTestUtils'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { voiceFromCatalog } from '@/features/voices/voiceFromCatalog'
import { builtinVoiceChoice } from '@/shared/ai/builtinSelection'
import { callStartBlocked, callVoiceVerdict } from '@/features/voices/voiceUsable'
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
        fetchMock.mockImplementation(async () => jsonResponse({ user_hash: 'u1' }))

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
        expect(urlAt(0).searchParams.get('selection_version')).toBe('2')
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

    it('validates both published surfaces before using an offer, including the exact origin and scope', async () => {
        const offer = { provider_id: 'elevenlabs', provider_name: 'ElevenLabs', result: 'speech', model_id: 'eleven_v4',
            offering_id: 'c'.repeat(64), offering_revision: 'd'.repeat(64), payer: 'platform', credential_mode: 'platform',
            selectable: false, executable: true, write_allowed: false, pending: false, reason: 'voice_group_locked', language: 'es' }
        const narration = { ok: false, code: 'language_unsupported', offer: { ...offer, surface: 'narration' } }
        const call = { ok: false, code: 'voice_group_locked', offer: { ...offer, surface: 'call', model_id: 'eleven_v4_turbo' } }
        const voice = { voice_key: 'vk_' + '2'.repeat(32), display_name: 'Luz', usable: { narration, call } }
        const global = { ...voice, voice, name: 'Luz', is_global: true, preset_id: 'light', schema_version: 2, provider: 'elevenlabs' }
        const context = { version: 'vctx-speech', selection_version: 2, voices: [voice], saved: [global] }
        fetchMock.mockResolvedValueOnce(jsonResponse(context))
        const loaded = await apiService.withWorkspace(WS_A).getVoiceContext(undefined, { callSessionId: 7 })
        expect(urlAt(0).searchParams.get('call_session_id')).toBe('7')
        expect(headersAt(0)['X-Workspace-Id']).toBe(WS_A)
        expect(builtinVoiceChoice(loaded.voices[0], 'narration')).toMatchObject({
            origin: 'catalog', providerName: 'ElevenLabs', selectable: false, executable: true, problem: 'voice_group_locked',
        })
        expect(builtinVoiceChoice(loaded.saved[0], 'call')).toMatchObject({
            origin: 'global', model: 'eleven_v4_turbo', reference: { globalPresetId: 'light' },
        })
        expect(callStartBlocked(loaded.saved[0].usable, true)).toBe(true)
        expect(callStartBlocked(loaded.saved[0].usable, false)).toBe(false)
        for (const mismatch of [{ payer: 'user_byok' }, { provider_id: 'openrouter' }, { surface: 'call' },
            { offering_revision: undefined }, { selectable: true }, { pending: true }, { api_key: 'invalid' }]) {
            fetchMock.mockResolvedValueOnce(jsonResponse({ selection_version: 2, items: [{ ...voice,
                usable: { call, narration: { ...narration, offer: { ...narration.offer, ...mismatch } } } }] }))
            await expect(apiService.listVoiceCatalog()).rejects.toMatchObject({ status: 502 })
        }
        for (const bad of [{ ...context, selection_version: undefined }, { ...context, selection_version: 3 },
            { ...context, saved: [{ ...global, is_global: false }] }, { ...context, saved: [{ ...global, schema_version: 3 }] }]) {
            fetchMock.mockResolvedValueOnce(jsonResponse(bad))
            await expect(apiService.getVoiceContext()).rejects.toMatchObject({ status: 502 })
        }
        fetchMock.mockResolvedValueOnce(jsonResponse({ ...context, voices: [{ ...voice, usable: undefined }] }))
        const pending = await apiService.getVoiceContext()
        expect(builtinVoiceChoice(pending.voices[0], 'call')).toMatchObject({ pending: true, executable: false })
        const speech = { ...offer, provider_id: 'fish_audio', provider_name: 'Fish Audio', model_id: 's2.1-pro',
            selectable: true, write_allowed: true, reason: null }
        const fish = { ...voice, provider: 'fish_audio', usable: {
            narration: { ok: true, offer: { ...speech, surface: 'narration' } },
            call: { ok: true, offer: { ...speech, surface: 'call' } },
        } }
        fetchMock.mockResolvedValueOnce(jsonResponse({ selection_version: 2, items: [fish] }))
        const page = await apiService.listVoiceCatalog()
        const selected = voiceFromCatalog(page.items[0])
        expect(selected).toMatchObject({ provider: 'fish_audio', schema_version: 3, model_id: 's2.1-pro' })
        expect(callVoiceVerdict(selected, [], page.items[0])?.call.offer?.executable).toBe(true)
        if (selected.provider !== 'fish_audio') throw new Error('Expected the published Fish voice')
        expect(callVoiceVerdict({ ...selected, model_id: 'drama-3' }, [], page.items[0])).toBeUndefined()
    })

    it('lists a catalog page with filters and the cursor, unscoped', async () => {
        fetchMock.mockImplementation(async () => jsonResponse({
            items: [{ voice_key: 'vk_a', display_name: 'Ana', status: 'active' }, { display_name: 'broken' }],
            next_cursor: 'c2',
        }))

        const page = await apiService.withWorkspace(WS_A).listVoiceCatalog({ language: 'es', works_in_calls: true, limit: 20 }, 'c1')

        const url = urlAt(0)
        expect(url.pathname).toMatch(/\/voices\/catalog$/)
        expect(Object.fromEntries(url.searchParams)).toEqual({ language: 'es', works_in_calls: 'true', after: 'c1', limit: '20', selection_version: '2' })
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
