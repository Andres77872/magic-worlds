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

const WS_A = '0f1e2d3c-4b5a-4978-8a6b-5c4d3e2f1a0b'

const fetchMock = vi.fn()

function jsonResponse(body: unknown, status = 200): Response {
    return new Response(JSON.stringify(body), { status, headers: { 'Content-Type': 'application/json' } })
}

function initAt(index: number): RequestInit {
    return fetchMock.mock.calls[index][1] as RequestInit
}

const EFFECTIVE = {
    voice_key: 'vk_3f0c2a9e5b7d4c1a8e6f0b2d4a6c8e1f',
    display_name: 'Eldrin',
    provider_route: 'elevenlabs',
    substitution_reason: null,
    badges: [],
}

describe('effective voice API (R1-FE-03)', () => {
    beforeEach(() => {
        vi.clearAllMocks()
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
        localStorage.clear()
    })

    describe('write boundary (D35): the projections never reach a write body', () => {
        // A stored voice with a padded name: re-sent byte-identical (D32), never normalised.
        const STORED = { schema_version: 2, provider: 'elevenlabs', voice_key: EFFECTIVE.voice_key, voice_name: ' Eldrin ', settings: { speed: 1.1 }, emotion: null, language_code: null }
        const V2 = { schema_version: 2, provider: 'elevenlabs', voice_key: EFFECTIVE.voice_key, voice_name: 'Eldrin', settings: null, emotion: null, language_code: null }
        const card = () => ({
            name: 'Mira',
            voice: STORED,
            effective_voice: EFFECTIVE,
            category: [{ id: 'stats', attributes: [{ effective_voice: EFFECTIVE, label: 'kept' }] }],
        })
        const template = () => ({
            name: 'Harbour',
            narrator_voice: V2,
            effective_narrator_voice: EFFECTIVE,
            characters: [{ name: 'Mira', voice: STORED, effective_voice: EFFECTIVE }, { name: 'Tobias', voice: null }],
            persona: { name: 'Me', voice: V2, effective_voice: EFFECTIVE },
        })
        const preset = () => ({ name: 'P', description: null, voice_key: EFFECTIVE.voice_key, settings: null, emotion: null, effective_voice: EFFECTIVE })

        const writes: Array<[string, () => Promise<unknown>, () => unknown]> = []
        const register = (name: string, input: () => unknown, call: (body: never) => Promise<unknown>) => {
            const body = input()
            writes.push([name, () => call(body as never), () => body])
        }
        register('createCharacter', card, (body) => apiService.withWorkspace(WS_A).createCharacter(body))
        register('saveCardDraft', card, (body) => apiService.withWorkspace(WS_A).saveCardDraft('character', 'card-1', body))
        register('createAdventureTemplate', template, (body) => apiService.withWorkspace(WS_A).createAdventureTemplate(body))
        register('saveCardDraft (adventure template)', template, (body) => apiService.withWorkspace(WS_A).saveCardDraft('adventure_template', 'tpl-1', body))
        register('createVoicePreset', preset, (body) => apiService.createVoicePreset(body))
        register('updateVoicePreset', preset, (body) => apiService.updateVoicePreset('p1', body))
        register(
            'updateAdventureSnapshot',
            () => ({ template: template(), narrator_voice: STORED, effective_narrator_voice: EFFECTIVE, narrate_thoughts: true }),
            (body) => apiService.withWorkspace(WS_A).updateAdventureSnapshot(5, body),
        )

        it.each(writes.map(([name, call, input]) => ({ name, call, input })))('$name strips them at any depth, keeps the stored voice bytes, mutates nothing', async ({ call, input }) => {
            fetchMock.mockImplementation(async () => jsonResponse({ ok: true }))
            const before = JSON.stringify(input())
            await call()
            const raw = String(initAt(0).body)
            expect(raw).not.toContain('effective_voice')
            expect(raw).not.toContain('effective_narrator_voice')
            if (before.includes('" Eldrin "')) expect(raw).toContain(JSON.stringify(STORED))
            // The caller's object is untouched (copy-on-write).
            expect(JSON.stringify(input())).toBe(before)
        })

        it('covers all seven write methods', () => {
            expect(writes.map(([name]) => name)).toHaveLength(7)
        })
    })

})
