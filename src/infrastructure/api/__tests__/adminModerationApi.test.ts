import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { exampleConfig, examplePage } from '@/features/admin/moderation/moderationFixtures'
import { apiService } from '../index'
import { authSession } from '../authSession'

const transport = vi.fn()
const response = (body: unknown, status = 200) => new Response(JSON.stringify(body), {
    status, headers: { 'Content-Type': 'application/json', 'Cache-Control': 'private, no-store' },
})

beforeEach(() => {
    transport.mockReset()
    vi.stubGlobal('fetch', transport)
    authSession.authenticate('moderator', 'fixture-token')
})
afterEach(() => vi.unstubAllGlobals())

describe('root moderation transport', () => {
    it('scopes writes to one group and revision, keeping identifiers and filters out of URLs', async () => {
        const config = exampleConfig('pilot')
        const row = config.services[0]
        const settings = {
            group_code: config.group_code, catalog_revision: config.catalog_revision,
            enabled: false, engines: row.engines, thresholds: row.thresholds, allow_profile_override: false,
        }
        const page = examplePage()
        const detection = page.items[0]
        const query = { filters: { reference: detection.reference }, cursor: 'opaque' }
        const api = apiService.withWorkspace('0f1e2d3c-4b5a-4978-8a6b-5c4d3e2f1a0b')
        transport.mockResolvedValueOnce(response(config))
            .mockResolvedValueOnce(response({ ...row, row_version: '3', enabled: false }))
            .mockResolvedValueOnce(response(page))
            .mockResolvedValueOnce(response(detection))
        await expect(api.moderationConfig('pilot')).resolves.toEqual(config)
        await expect(api.updateModeration('chat', '2', settings, config.threshold_categories)).resolves.toMatchObject({
            row_version: '3', enabled: false,
        })
        await expect(api.moderationEvents(query)).resolves.toEqual(page)
        await expect(api.moderationDetail(detection.event_id)).resolves.toEqual(detection)
        expect(transport.mock.calls.map(([url, init]) =>
            [url.split('/admin/moderation')[1], init.method])).toEqual([
            ['?group_code=pilot', 'GET'], ['/services/chat', 'PUT'], ['/events/search', 'POST'], ['/events/detail', 'POST'],
        ])
        for (const [, init] of transport.mock.calls) {
            const headers = new Headers(init.headers)
            expect(headers.get('authorization')).toBe('Bearer fixture-token')
            expect(headers.has('x-workspace-id')).toBe(false)
            expect(init.cache).toBe('no-store')
        }
        expect(new Headers(transport.mock.calls[1][1].headers).get('if-match')).toBe('"2"')
        expect(JSON.parse(transport.mock.calls[1][1].body)).toEqual(settings)
        expect(JSON.parse(transport.mock.calls[2][1].body)).toEqual({ ...query, page_size: 50 })
        expect(JSON.parse(transport.mock.calls[3][1].body)).toEqual({ event_id: detection.event_id })
    })

    it('rejects missing services, a different group, incompatible audio and private fields', async () => {
        const config = exampleConfig()
        const broken = exampleConfig()
        broken.services.find(row => row.service === 'music')!.engines.audio = 'openai'
        for (const value of [
            exampleConfig('pilot'), { ...config, services: config.services.slice(1) }, broken,
            { ...config, providers: { key: 'sensitive' } }, { ...config, engines: [config.engines[0]] },
        ]) {
            transport.mockResolvedValueOnce(response(value))
            await expect(apiService.moderationConfig('default')).rejects.toThrow('Invalid moderation response')
        }
        transport.mockResolvedValueOnce(response(exampleConfig('default', false)))
        await expect(apiService.moderationConfig('default')).resolves.toEqual(exampleConfig('default', false))
    })

    it('rejects a private payload, malformed times, duplicate rows and substituted details', async () => {
        const page = examplePage()
        const item = page.items[0]
        for (const value of [
            { ...page, items: [{ ...item, user_id: 8 }] }, { ...page, items: [{ ...item, content: 'private' }] },
            { ...page, items: [item, item] }, { ...page, items: [{ ...item, decision_ms: -2 }] },
            { ...page, to: 'yesterday' }, { ...page, from: '2025-11-01T00:00:00Z' },
        ]) {
            transport.mockResolvedValueOnce(response(value))
            await expect(apiService.moderationEvents({})).rejects.toThrow('Invalid moderation response')
        }
        transport.mockResolvedValueOnce(response(page.items[1]))
        await expect(apiService.moderationDetail(item.event_id)).rejects.toThrow('Invalid moderation response')
    })

    it('invalidates an in-flight read when the active session changes', async () => {
        let resolve!: (value: Response) => void
        transport.mockReturnValueOnce(new Promise<Response>(finish => { resolve = finish }))
        const result = apiService.moderationEvents({})
        await vi.waitFor(() => expect(transport).toHaveBeenCalledTimes(1))
        authSession.authenticate('other', 'other-token')
        resolve(response(examplePage()))
        await expect(result).rejects.toMatchObject({ code: 'auth_epoch_changed' })
    })
})
