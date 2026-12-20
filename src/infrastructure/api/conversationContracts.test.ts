import { setTestAccessToken } from '@/test-utils/authSession'
import { beforeEach as beforeEachGrantedFeatures } from 'vitest'
import { setAllTestFeatureFlags as grantFixtureFeatures } from '@/shared/hooks/testing/featureFlagTestUtils'
beforeEachGrantedFeatures(() => {
    localStorage.clear()
    grantFixtureFeatures(true)
})
import { setTestFeatureFlags } from '@/shared/hooks/testing/featureFlagTestUtils'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import type { StoredConversationMessage } from '@/shared'
import { apiService } from './index'

const fetchMock = vi.fn()

function message(sequence: number): StoredConversationMessage {
    return {
        message_id: sequence,
        turn_id: `turn-${sequence}`,
        sequence_no: sequence,
        role: sequence % 2 ? 'user' : 'assistant',
        status: 'completed',
        content: `Message ${sequence}`,
        metadata: {},
        created_at: '2026-07-12T00:00:00Z',
        updated_at: '2026-07-12T00:00:00Z',
        completed_at: '2026-07-12T00:00:00Z',
    }
}

function json(body: unknown): Response {
    return new Response(JSON.stringify(body), { status: 200, headers: { 'Content-Type': 'application/json' } })
}

describe('stored API request contracts', () => {
    beforeEach(() => {
        vi.clearAllMocks()
        setTestFeatureFlags({ lorebooks: true })
        setTestAccessToken('test-token')
        vi.stubGlobal('fetch', fetchMock)
    })

    afterEach(() => {
        vi.unstubAllGlobals()
        vi.unstubAllEnvs()
        localStorage.clear()
    })

    it('saves the lorebook draft by URL identity while retaining saved entry identities', async () => {
        fetchMock.mockResolvedValueOnce(json({}))

        await apiService.saveLorebookDraft('book-1', {
            id: 'book-1',
            name: 'Mirror lore',
            entries: [{ id: 'entry-1', lorebookId: 'book-1', title: 'Mirror oath', content: 'Names bind.' }],
        }, 'a'.repeat(64))

        const [url, init] = fetchMock.mock.calls[0] as [string, RequestInit]
        expect(url).toMatch(/\/lorebooks\/book-1\/draft$/)
        expect(init.method).toBe('PUT')
        expect(new Headers(init.headers).get('If-Match')).toBe(`"${'a'.repeat(64)}"`)
        expect(new Headers(init.headers).has('X-Lorebook-Base')).toBe(false)
        const body = JSON.parse(String(init.body))
        expect(body).toMatchObject({ name: 'Mirror lore', entries: [{ id: 'entry-1', title: 'Mirror oath', content: 'Names bind.' }] })
        expect(body.entries[0]).not.toHaveProperty('lorebookId')
        expect(body.entries[0]).not.toHaveProperty('keys')
        expect(JSON.parse(String(init.body))).not.toHaveProperty('id')
        expect(JSON.parse(String(init.body))).not.toHaveProperty('lorebookId')
    })

    it('does not turn a partial book update into a replacement of entries, resources or settings', async () => {
        fetchMock.mockResolvedValueOnce(json({}))
        await apiService.saveLorebookDraft('book-1', { name: 'Renamed', settings: { scanDepth: 4 } }, 'a'.repeat(64))
        expect(JSON.parse(fetchMock.mock.calls[0][1].body)).toEqual({ name: 'Renamed', settings: { scanDepth: 4 } })
    })

    it('sends a new editor UUID as an insertion, not as an update to an existing entry', async () => {
        const newEntryId = '7c4b079f-24d2-44a3-bb00-19ac1ad4960c'
        fetchMock.mockResolvedValueOnce(json({}))
        await apiService.saveLorebookDraft('book-1', {entries:[{newEntryId,title:'Harbor',content:'Ships arrive.'}]}, 'a'.repeat(64))
        expect(JSON.parse(fetchMock.mock.calls[0][1].body).entries).toEqual([{newEntryId,title:'Harbor',content:'Ships arrive.'}])
    })

    it('rebases, discards and publishes only the draft the editor opened', async () => {
        const stamp = 'a'.repeat(64), published = 'b'.repeat(64)
        fetchMock.mockImplementation(async () => json({}))
        await apiService.saveLorebookDraft('book-1', { name: 'Merged' }, stamp, published)
        await apiService.discardLorebookDraft('book-1', stamp)
        await apiService.publishLorebookDraft('book-1', stamp)
        const calls = fetchMock.mock.calls as [string, RequestInit][]
        expect(calls.map(([url, init]) => [new URL(url).pathname.replace(/^.*\/lorebooks/, '/lorebooks'), init.method]))
            .toEqual([['/lorebooks/book-1/draft', 'PUT'], ['/lorebooks/book-1/draft', 'DELETE'], ['/lorebooks/book-1/publish', 'POST']])
        expect(new Headers(calls[0][1].headers).get('X-Lorebook-Base')).toBe(`"${published}"`)
        for (const [, init] of calls) expect(new Headers(init.headers).get('If-Match')).toBe(`"${stamp}"`)
    })

    it.each([
        ['adventure', (before: number | undefined) => ({ adventure_id: 7, version: 3, messages: before ? [message(1), message(2)] : Array.from({ length: 200 }, (_, index) => message(index + 3)) })],
        ['character', (before: number | undefined) => ({ chat_id: 9, version: 4, messages: before ? [message(1), message(2)] : Array.from({ length: 200 }, (_, index) => message(index + 3)) })],
    ] as const)('loads complete %s history through before_sequence pagination', async (kind, page) => {
        fetchMock.mockImplementation(async (input: string | URL | Request) => {
            const before = new URL(String(input)).searchParams.get('before_sequence')
            return json(page(before ? Number(before) : undefined))
        })

        const result = kind === 'adventure'
            ? await apiService.getAdventureSessionMessages(7)
            : await apiService.getCharacterChatMessages(9)

        expect(result.messages).toHaveLength(202)
        expect(result.messages[0].sequence_no).toBe(1)
        expect(result.messages[result.messages.length - 1]?.sequence_no).toBe(202)
        expect(fetchMock).toHaveBeenCalledTimes(2)
        expect(String(fetchMock.mock.calls[1][0])).toContain('before_sequence=3')
    })
})
