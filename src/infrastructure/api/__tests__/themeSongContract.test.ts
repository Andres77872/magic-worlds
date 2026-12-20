import { setTestAccessToken } from '@/test-utils/authSession'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { apiService, ApiError } from '../index'

const canary = 'FAKE_THEME_JSON_SECRET_SENTINEL'
const fetchMock = vi.fn()
const job = {
    job_id: 'song-1', target: { type: 'character', id: 'card-1', display_name: 'Sailor' },
    operation: 'theme_song', status: 'completed', model_alias: 'ace_step', instrumental: false,
    status_url: '/theme-songs/jobs/song-1', result_url: '/theme-songs/jobs/song-1/result',
    lyrics: { source: 'writer', lyrics_sha256: 'a'.repeat(64), lyrics_length_chars: 80 },
    assets: [{ asset_id: 'audio-1', url: '/theme-songs/assets/audio-1.mp3', content_type: 'audio/mpeg',
        output_format: 'mp3', file_size_bytes: 1024, duration_ms: 60000, sample_rate: 44100, channels: 2, bitrate: 192000 }],
    error: null, created_at: '2026-10-09T00:00:00', updated_at: '2026-10-09T00:01:00',
}
type Job = typeof job
const command = { target_type: 'character' as const, target_id: 'card-1', description: 'A nautical theme.' }
const endpoints = [
    { name: 'submit', call: () => apiService.generateThemeSong(command), list: false, target: false },
    { name: 'card list', call: () => apiService.listThemeSongs('character', 'card-1'), list: true, target: true },
    { name: 'user list', call: () => apiService.listUserThemeSongs(), list: true, target: false },
]

beforeEach(() => {
    setTestAccessToken('fixture-token')
    fetchMock.mockReset()
    vi.stubGlobal('fetch', fetchMock)
})
afterEach(() => {
    localStorage.clear()
    vi.unstubAllGlobals()
})

function respond(body: unknown) {
    fetchMock.mockResolvedValue(new Response(JSON.stringify(body), { status: 200, headers: { 'Content-Type': 'application/json' } }))
}

function envelope(value: Job, endpoint: typeof endpoints[number]): unknown {
    return endpoint.list ? { items: [value], limit: 20, offset: 0, next_offset: null,
        ...(endpoint.target ? { target: value.target } : {}) } : value
}

describe.each(endpoints)('$name accepts only current theme song responses', (endpoint) => {
    it('returns the current job or bounded list from a single response', async () => {
        const body = envelope(job, endpoint)
        respond(body)
        expect(await endpoint.call()).toEqual(body)
        expect(fetchMock).toHaveBeenCalledTimes(1)
    })

    // The server names the music models (a retired one is its to refuse), so any well-formed alias is a job's.
    it('accepts a model the server added since this client was built', async () => {
        const value = structuredClone(job)
        value.model_alias = 'lyra_2'
        respond(envelope(value, endpoint))
        expect(await endpoint.call()).toMatchObject(endpoint.list ? { items: [{ model_alias: 'lyra_2' }] } : { model_alias: 'lyra_2' })
    })

    it.each([
        ['malformed model', (value: Job) => { value.model_alias = canary }],
        ['empty model', (value: Job) => { value.model_alias = '' }],
        ['alias beyond the preference column', (value: Job) => { value.model_alias = 'a'.repeat(33) }],
        ['reserved object key', (value: Job) => { value.model_alias = 'constructor' }],
        ['numeric alias prefix', (value: Job) => { value.model_alias = '1_song' }],
        ['model that is not text', (value: Job) => { Object.assign(value, { model_alias: 3 }) }],
        ['removed source', (value: Job) => { value.lyrics.source = 'optimizer' }],
        ['unknown source', (value: Job) => { value.lyrics.source = canary }],
        ['missing digest', (value: Job) => { value.lyrics.lyrics_sha256 = '' }],
        ['boolean length', (value: Job) => { Object.assign(value.lyrics, { lyrics_length_chars: true }) }],
        ['contradictory instrumental', (value: Job) => { value.instrumental = true }],
        ['provider url', (value: Job) => { value.assets[0].url = `https://provider.invalid/${canary}` }],
        ['removed audio url', (value: Job) => { value.assets[0].url = `/generated-audio/${canary}.mp3` }],
        ['wrong asset identity', (value: Job) => { value.assets[0].asset_id = 'other-asset' }],
        ['extra private field', (value: Job) => { Object.assign(value, { api_key: canary }) }],
        ['private asset field', (value: Job) => { Object.assign(value.assets[0], { storage_path: canary }) }],
        ['leaked lyric text', (value: Job) => { Object.assign(value.lyrics, { text: canary }) }],
        ['failed without error', (value: Job) => { value.status = 'failed' }],
        ['completed with error', (value: Job) => { Object.assign(value, { error: { category: 'timeout', detail: canary } }) }],
        ['wrong result url', (value: Job) => { value.result_url = `/theme-songs/jobs/${canary}/result` }],
        ['malformed target', (value: Job) => { Object.assign(value.target, { id: 7 }) }],
    ])('rejects %s without returning input or retrying', async (_label, mutate) => {
        const value = structuredClone(job)
        mutate(value)
        respond(envelope(value, endpoint))
        const error = await endpoint.call().catch((error: unknown) => error)
        expect(error).toBeInstanceOf(ApiError)
        expect(error).toMatchObject({ status: 502, code: 'workflow_execution_contract', retryable: false })
        expect(String(error)).not.toContain(canary)
        expect(JSON.stringify(error)).not.toContain(canary)
        expect(fetchMock).toHaveBeenCalledTimes(1)
    })
})

it('rejects a submitted job belonging to a different target', async () => {
    respond({ ...job, target: { ...job.target, id: 'other-card' } })
    await expect(apiService.generateThemeSong(command)).rejects.toMatchObject({ status: 502 })
})

it('rejects an unexpected target on a card list', async () => {
    respond({ items: [job], target: { ...job.target, id: 'other-card' }, limit: 20, offset: 0 })
    await expect(apiService.listThemeSongs('character', 'card-1')).rejects.toMatchObject({ status: 502 })
})

describe('music models', () => {
    const models = {
        models: [
            { alias: 'ace_step', name: 'ACE-Step', description: 'A quicker, lighter take.', supports_instrumental: true },
            { alias: 'lyra_2', name: 'Lyra 2', description: 'Full songs with vocals.', supports_instrumental: false },
        ],
        default_alias: 'lyra_2',
        selected_alias: 'ace_step',
    }
    type Models = typeof models

    it('reads the list, and saves a choice with the answer as the new list', async () => {
        respond(models)
        expect(await apiService.getThemeSongModels()).toEqual(models)
        expect(fetchMock.mock.calls[0][0]).toMatch(/\/theme-songs\/models\?selection_version=2$/)

        respond(models)
        expect(await apiService.setThemeSongPreference('ace_step')).toEqual(models)
        const [url, init] = fetchMock.mock.calls[1]
        expect(url).toMatch(/\/theme-songs\/preferences$/)
        expect(init).toMatchObject({ method: 'PUT' })
        expect(JSON.parse(init.body as string)).toEqual({ model_alias: 'ace_step' })

        respond({ ...models, selected_alias: 'lyra_2' })
        expect((await apiService.setThemeSongPreference(null)).selected_alias).toBe('lyra_2')
        expect(JSON.parse(fetchMock.mock.calls[2][1].body as string)).toEqual({ model_alias: null })
    })

    it.each(['provider_unavailable', 'duration_unsupported'])('preserves a model’s %s reason', async reason => {
        const entry = { ...models.models[0], unavailable_reason: reason }
        respond({ ...models, models: [entry, models.models[1]] })
        expect((await apiService.getThemeSongModels()).models[0]).toEqual(entry)
    })

    it('rejects an answer that does not hold the choice just saved', async () => {
        respond(models)
        await expect(apiService.setThemeSongPreference('lyra_2')).rejects.toMatchObject({ status: 502 })
        respond(models)
        // Forgetting the choice reads as the default.
        await expect(apiService.setThemeSongPreference(null)).rejects.toMatchObject({ status: 502 })
    })

    it.each([
        ['no models', (value: Models) => { value.models = [] }],
        ['a model twice', (value: Models) => { value.models.push({ ...value.models[0] }) }],
        ['a default that is not listed', (value: Models) => { value.default_alias = 'retired_1' }],
        ['a choice that is not listed', (value: Models) => { value.selected_alias = 'retired_1' }],
        ['a malformed alias', (value: Models) => { value.models[0].alias = canary; value.selected_alias = canary }],
        ['a blank name', (value: Models) => { value.models[0].name = ' ' }],
        ['no description', (value: Models) => { Object.assign(value.models[0], { description: null }) }],
        ['a flag that is not a boolean', (value: Models) => { Object.assign(value.models[0], { supports_instrumental: 'yes' }) }],
        ['an unknown availability reason', (value: Models) => { Object.assign(value.models[0], { unavailable_reason: canary }) }],
        ['an extra model field', (value: Models) => { Object.assign(value.models[0], { provider_model_id: canary }) }],
        ['an extra list field', (value: Models) => { Object.assign(value, { api_key: canary }) }],
    ])('rejects %s', async (_label, mutate) => {
        const value = structuredClone(models)
        mutate(value)
        respond(value)
        const error = await apiService.getThemeSongModels().catch((error: unknown) => error)
        expect(error).toBeInstanceOf(ApiError)
        expect(error).toMatchObject({ status: 502, code: 'workflow_execution_contract' })
        expect(JSON.stringify(error)).not.toContain(canary)
    })
})

it('rejects extra list fields and coerced pagination', async () => {
    for (const body of [
        { items: [job], limit: 20, offset: 0, provider_key: canary },
        { items: [job], limit: '20', offset: 0 },
    ]) {
        respond(body)
        await expect(apiService.listUserThemeSongs()).rejects.toMatchObject({ status: 502 })
    }
})
