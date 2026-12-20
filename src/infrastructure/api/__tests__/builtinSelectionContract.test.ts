import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { setTestAccessToken } from '@/test-utils/authSession'
import wire from '@/test/fixtures/builtinMedia.json'
import { userList } from '@/features/imageProfiles/imageProfileFixtures'
import { apiService } from '../index'
import { verifyImageCatalog, verifyImageProfileList } from '../builtinSelectionContract'
import { verifyThemeSongModelList } from '../themeSongContract'
import { imageCatalog } from '@/features/imageProfiles/imageProfileFixtures'

const fetchMock = vi.fn()
beforeEach(() => {
    setTestAccessToken('fixture-token')
    fetchMock.mockReset()
    vi.stubGlobal('fetch', fetchMock)
})
afterEach(() => {
    localStorage.clear()
    vi.unstubAllGlobals()
})
function answer(value: unknown) {
    fetchMock.mockResolvedValueOnce(new Response(JSON.stringify(value), {
        status: 200, headers: { 'Content-Type': 'application/json' },
    }))
}

describe('negotiated builtin offers from the API rehearsal', () => {
    it('reads only the local operation projection and rejects mixed executors, duplicate routes and private fields', async () => {
        const text = { operation: 'text', status: 'delegated', executor: 'api.magic_llm' }
        const cards = { operation: 'card_image_generation', status: 'configured', executor: 'magic-worlds-api' }
        const payload = (operations: unknown[]) => ({ revision: 'a'.repeat(64), providers: [
            { provider_id: 'demo_media', provider_name: 'Demo Media', operations },
        ] })
        answer(payload([text, cards]))
        expect(await apiService.getBuiltinConnections()).toEqual(payload([text, cards]))
        expect(fetchMock.mock.calls[0][0]).toMatch(/\/admin\/builtin\/connections$/)
        for (const rows of [[text, text], [{ ...cards, executor: text.executor }], [{ ...cards, destination: 'hidden' }],
            [{ ...text, status: 'configured' }], [{ ...text, api_key: 'hidden' }], [{ ...cards, operation: 'unknown' }]]) {
            answer(payload(rows))
            await expect(apiService.getBuiltinConnections()).rejects.toThrow()
        }
    })

    it('checks reference and edit capabilities on versioned studio profiles', async () => {
        const row = wire.images.items[0]
        const ok = { selectable: true, executable: true, reason: null }
        const inputs = {
            model_id: row.model_id + '/edit', price_key: row.model_id + '/edit', max_inputs: 16,
            scene_reference: ok, card_reference: ok, image_edit: ok,
            markup: { selectable: false, executable: false, reason: 'unsupported_use' },
        }
        const catalog = (value: unknown) => ({ ...wire.images, items: [{ ...row, supports_image_edit: value !== null,
            supports_character_reference: value !== null, offer: { ...row.offer, inputs: value } }] })
        answer(catalog(inputs))
        expect((await apiService.getImageProfiles()).items[0].offer?.inputs).toEqual(inputs)
        expect(verifyImageProfileList(catalog(null))).toBe(true)
        for (const delta of [{ max_inputs: 0 }, { price_key: '' }, { image_edit: {} },
            { markup: { ...ok, reason: 'unsupported_use' } }, { unknown: true }]) {
            expect(verifyImageProfileList(catalog({ ...inputs, ...delta }))).toBe(false)
        }
    })

    it('preserves a withdrawn builtin without substituting the next billable default', () => {
        const base = wire.images.items[0]
        const retired = { selectable: false, executable: false, reason: 'model_retired' }
        const ok = { selectable: true, executable: true }
        const alias = 'aabbccdd-1111-2222-3333-000000000001'
        const list = {
            ...wire.images,
            items: [
                { ...base, offer: { ...base.offer, uses: { card_image_generation: ok, image_generation: ok } } },
                { ...base, profile_id: alias, available: false,
                    offer: { ...base.offer, uses: { card_image_generation: retired, image_generation: retired } } },
            ],
            selection: { ...wire.imageSaved, origin: 'unavailable', pick: { kind: 'profile', profile_id: alias } },
            default_problem: { code: 'IMAGE_MODEL_UNAVAILABLE', source: 'user_default', profile_id: alias },
            user_default_profile_id: alias, effective_default_profile_id: null,
            scene_default: { effective_profile_id: null, origin: 'unavailable', skipped_profile_id: alias },
        }
        expect(verifyImageProfileList(list)).toBe(true)
        expect(verifyImageProfileList({ ...list, effective_default_profile_id: base.profile_id,
            selection: { ...list.selection, origin: 'system_default' } })).toBe(false)
        expect(verifyImageProfileList({ ...list, scene_default: { ...list.scene_default,
            effective_profile_id: base.profile_id, origin: 'system_default' } })).toBe(false)
    })

    it('validates the optional scene default separately from a working card model', async () => {
        const scene = { effective_profile_id: null, origin: 'unavailable', skipped_profile_id: null }
        answer({ ...wire.images, scene_default: scene })
        const list = await apiService.getImageProfiles()
        expect(list.scene_default).toEqual(scene)
        expect(list.effective_default_profile_id).toBe(wire.images.system_default_profile_id)
        expect(verifyImageProfileList({ ...list, scene_default: { ...scene, origin: 'system_default',
            effective_profile_id: list.system_default_profile_id } })).toBe(false)
        expect(verifyImageProfileList({ ...list, scene_default: { ...scene, invalid: true } })).toBe(false)
        expect(verifyImageProfileList({ ...userList, scene_default: scene })).toBe(false)
    })

    it('uses one conditional image read and a separate intent version for the write', async () => {
        answer(wire.images)
        const held = await apiService.getImageProfiles()
        expect(held.items[0].offer?.provider_id).toBe('demo_media')
        expect(fetchMock.mock.calls[0][0]).toMatch(/images\/profiles\?selection_version=2$/)
        fetchMock.mockResolvedValueOnce(new Response(null, { status: 304 }))
        expect(await apiService.getImageProfiles(held)).toBe(held)
        expect(new Headers(fetchMock.mock.calls[1][1].headers).get('if-none-match')).toBe('"' + held.version + '"')

        const id = held.items[0].profile_id
        answer({ ...wire.images, selection: wire.imageSaved, user_default_profile_id: id,
            scene_default: { ...wire.images.scene_default, skipped_profile_id: id } })
        const saved = await apiService.setImagePreference(id, held.selection?.preference_version)
        expect(saved.selection?.pick).toEqual({ kind: 'profile', profile_id: id })
        expect(JSON.parse(fetchMock.mock.calls[2][1].body)).toEqual({
            profile_id: id, expected_preference_version: wire.images.selection.preference_version,
        })
        expect(fetchMock).toHaveBeenCalledTimes(3)
    })

    it('accepts legacy reads and never treats an unversioned write as conditional', async () => {
        answer(userList)
        expect(await apiService.getImageProfiles()).toEqual(userList)
        answer(userList)
        await expect(apiService.setImagePreference(userList.user_default_profile_id,
            wire.images.selection.preference_version)).rejects.toMatchObject({ status: 502 })
        expect(fetchMock).toHaveBeenCalledTimes(2)
    })

    it('preserves the music default, a pinned alias and the destination of the command', async () => {
        answer(wire.music)
        const list = await apiService.getThemeSongModels()
        expect(list.selection?.pick.kind).toBe('inherit')
        const alias = wire.songSaved.pick.alias
        const saved = { ...wire.music, selected_alias: alias, selection: wire.songSaved }
        answer(saved)
        expect(await apiService.setThemeSongPreference(alias, list.selection?.preference_version)).toEqual(saved)
        expect(JSON.parse(fetchMock.mock.calls[1][1].body)).toEqual({
            model_alias: alias, expected_preference_version: list.selection?.preference_version,
        })
        // Same effective model as the default, but the server did not confirm pinning it.
        answer(wire.music)
        await expect(apiService.setThemeSongPreference(list.default_alias, wire.songSaved.preference_version))
            .rejects.toMatchObject({ status: 502 })
    })

    it('rejects inconsistent system and personal options and unsupported controls', () => {
        const { images, music } = wire
        const row = images.items[0]
        expect(verifyImageProfileList(images)).toBe(true)
        for (const patch of [
            { scope: 'user' }, { credential_mode: 'user_byok' }, { provider: 'fal' }, { offer: undefined },
            { offer: { ...row.offer, result: 'future' } }, { offer: { ...row.offer, offering_revision: 'bad' } },
        ]) expect(verifyImageProfileList({ ...images, items: [{ ...row, ...patch }] })).toBe(false)
        expect(verifyImageProfileList({ ...images, selection_version: 3 })).toBe(false)
        expect(verifyImageProfileList({ ...images, items: [row, row] })).toBe(false)
        expect(verifyImageProfileList({ ...images, selection: wire.imageSaved })).toBe(false)
        expect(verifyImageProfileList({ ...images, effective_default_profile_id: 'missing' })).toBe(false)
        expect(verifyThemeSongModelList(music)).toBe(true)
        for (const patch of [{ payer: 'user' }, { api_key: 'canary' }, { duration_seconds: 0 }, { duration_mode: 'guaranteed' },
            { result: 'voice' }, { uses: { unsupported: {} } }, { offering_id: null }]) {
            const entry = music.models[0]
            expect(verifyThemeSongModelList({ ...music, models: [
                { ...entry, offer: { ...entry.offer, ...patch } }, ...music.models.slice(1),
            ] })).toBe(false)
        }
        expect(verifyThemeSongModelList({ ...music, selection: wire.songSaved })).toBe(false)
        expect(verifyThemeSongModelList({ ...music, selection_version: undefined })).toBe(false)
        expect(verifyImageCatalog(imageCatalog)).toBe(true)
        expect(verifyImageCatalog({ ...imageCatalog, providers: [] })).toBe(false)
        expect(verifyImageCatalog({ ...imageCatalog, models: [{ ...imageCatalog.models[0],
            settings: { unexpected: { kind: 'script', choices: [] } } }] })).toBe(false)
    })
})
