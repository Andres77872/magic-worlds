import { setTestFeatureFlags } from '@/shared/hooks/testing/featureFlagTestUtils'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import type { AssistantKind, AssistantTurnRequest } from '@/shared/types/assistant.types'
import { assistantConversationFixture, assistantTurnFixture } from '@/test/assistantFixtures'
import { verifyAssistantTurn } from './assistantContract'
import { apiService } from './index'
import { authSession } from './authSession'
import { allSourceTools, savedRun, toolCapabilities } from '@/features/appAssistant/appAssistantTools.fixtures'

vi.mock('./baseUrl', () => ({ API_BASE_URL: 'https://api.test.invalid' }))

const requestId = 'assistant-contract-1'
const fetchMock = vi.fn()
const json = (body: unknown, status = 200) => new Response(JSON.stringify(body), { status, headers: { 'Content-Type': 'application/json' } })
const sse = (body: unknown) => new Response(`event: final\ndata: ${JSON.stringify(body)}\n\n`, { headers: { 'Content-Type': 'text/event-stream' } })
const KINDS = ['card', 'lorebook', 'app'] as const

/** A mutable copy of a valid turn, so each case can break one thing. */
function turn(kind: AssistantKind): Record<string, unknown> {
    return structuredClone(assistantTurnFixture(kind, requestId)) as unknown as Record<string, unknown>
}

function turnBody(kind: Exclude<AssistantKind,'novel'>): AssistantTurnRequest {
    if (kind === 'card') return { kind, message: 'Generate it', card_type: 'world' }
    if (kind === 'lorebook') return { kind, message: 'Generate it', mode: 'ask' }
    return { kind, message: 'Generate it', locale: 'en', page: '#/gallery/worlds', tools: allSourceTools }
}

function send(kind: Exclude<AssistantKind,'novel'>, onEvent = vi.fn(), options: Parameters<typeof apiService.streamAssistantMessage>[3] = {}) {
    return apiService.streamAssistantMessage(2, turnBody(kind), onEvent, { requestId, ...options })
}

beforeEach(() => {
    vi.resetAllMocks()
    localStorage.clear(); sessionStorage.clear()
    authSession.authenticate('assistant-owner', 'FAKE_SESSION')
    vi.stubGlobal('fetch', fetchMock)
    setTestFeatureFlags({ lorebooks: true })
    setTestFeatureFlags({ appAssistant: true })
})
afterEach(() => { vi.unstubAllGlobals(); vi.unstubAllEnvs() })

it('distinguishes a confirmed app stop from a committed turn or a foreign request', async () => {
    const completed = { request_id: requestId, status: 'completed', stop_requested: false, turn: turn('app') }
    fetchMock.mockResolvedValueOnce(json({ request_id: requestId, status: 'running', stop_requested: true }))
        .mockResolvedValueOnce(json(completed))
        .mockResolvedValueOnce(json({ ...completed, request_id: 'different' }))
        .mockResolvedValueOnce(json({ ...completed, stop_requested: true }))
    await expect(apiService.stopAppAssistantTurn(2, requestId)).resolves.toBe(true)
    await expect(apiService.stopAppAssistantTurn(2, requestId)).resolves.toBe(false)
    await expect(apiService.stopAppAssistantTurn(2, requestId)).rejects.toMatchObject({ code: 'assistant_execution_contract' })
    await expect(apiService.stopAppAssistantTurn(2, requestId)).rejects.toMatchObject({ code: 'assistant_execution_contract' })
})

describe('app tool transport', () => {
    it('loads only this card’s Studio reviews and verifies the private draft receipt', async () => {
        const workspace = '11111111-1111-4111-8111-111111111111'
        const api = apiService.withWorkspace(workspace)
        const target = { kind: 'persona', id: 'mara' }
        const image = {
            preparation_id: 'prep', group: 'cards_edit', review_hash: 'a'.repeat(64), state: 'pending', target,
            changes: [{ field: 'chara_studio_draft', before: null, after: {
                width: 1600, height: 900, template: 'poses', sha256: 'b'.repeat(64), content_type: 'image/png',
            } }],
        }
        const saved = { preparation_id: 'prep', state: 'committed', receipt: {
            type: 'chara_studio_draft', basis: 'draft', ref: target, template: 'poses', visual_revision: 2,
        } }
        fetchMock.mockResolvedValueOnce(json({ operations: [image] }))
            .mockResolvedValueOnce(new Response('preview', { headers: { 'Content-Type': 'image/png' } }))
            .mockResolvedValueOnce(json(saved))
            .mockResolvedValueOnce(json({ operations: [image] }))
            .mockResolvedValueOnce(json({ ...saved, receipt: { ...saved.receipt, template: 'angles' } }))
        const { operations: [item] } = await api.listMcpOperations(undefined, 'page+2', { studioCardId: 'mara' })
        expect((await api.getMcpStudioPreview(item)).type).toBe('image/png')
        await api.saveMcpStudioDraft(item)
        expect(fetchMock.mock.calls.map(([url, init]) => {
            expect(init.headers['X-Workspace-Id']).toBe(workspace)
            expect(init.headers.Authorization).toBe('Bearer FAKE_SESSION')
            return [init.method ?? 'GET', url.replace('https://api.test.invalid', '')]
        })).toEqual([
            ['GET', '/assistant/mcp/operations?cursor=page%2B2&studio_card_id=mara'],
            ['GET', '/assistant/mcp/operations/prep/image'],
            ['POST', '/assistant/mcp/operations/prep/decision'],
        ])
        expect(JSON.parse(fetchMock.mock.calls[2][1].body)).toEqual({
            group: image.group, review_hash: image.review_hash, approve: true, save_studio_draft: true,
        })
        await expect(api.listMcpOperations(undefined, undefined, { studioCardId: 'different' })).rejects.toMatchObject({ status: 502 })
        await expect(api.saveMcpStudioDraft(item)).rejects.toMatchObject({ status: 502 })
    })

    it('manages permissions and reviews through the signed-in workspace alone', async () => {
        const workspace = '11111111-1111-4111-8111-111111111111'
        const api = apiService.withWorkspace(workspace)
        const settings = { workspace_id: workspace, groups: ['cards_read', 'cards_edit'], version: 1, novel_scope: null, mixed: false }
        const change = {
            preparation_id: 'prep', group: 'cards_edit', review_hash: 'f'.repeat(64), state: 'pending',
            target: { kind: 'world', id: 'world1' }, changes: [{ field: 'name', before: 'Sea', after: 'Ocean' }],
        }
        fetchMock.mockResolvedValueOnce(json(settings)).mockResolvedValueOnce(json({ operations: [change] }))
            .mockResolvedValueOnce(json({ preparation_id: 'prep', request_id: 'r1', group: 'cards_edit', state: 'committed',
                target: change.target, decided_by: 'author', receipt: { ref: change.target, basis: 'draft' } }))
            .mockResolvedValueOnce(json({ ...settings, groups: [], version: 2 }))
        const access = await api.getMcpAccess()
        const { operations: [operation] } = await api.listMcpOperations()
        // The author's approval saves the change: the server answers with its receipt.
        expect(await api.decideMcpOperation(operation, true, false)).toBe('saved')
        expect(await api.saveMcpAccess({ ...access, groups: [] })).toEqual({ ...settings, groups: [], version: 2 })
        expect(fetchMock.mock.calls.map(([url, init]) => {
            expect(init.headers['X-Workspace-Id']).toBe(workspace)
            return [init.method ?? 'GET', url.replace('https://api.test.invalid', '')]
        })).toEqual([
            ['GET', '/assistant/mcp/access'], ['GET', '/assistant/mcp/operations'],
            ['POST', '/assistant/mcp/operations/prep/decision'], ['PUT', '/assistant/mcp/access'],
        ])
        expect(JSON.parse(fetchMock.mock.calls[2][1].body)).toEqual({
            group: change.group, review_hash: change.review_hash, approve: true, confirm_deletions: false,
        })
        expect(JSON.parse(fetchMock.mock.calls[3][1].body)).toEqual({ groups: [], novel_scope: null, expected_version: 1 })
    })
    it('binds a pending filter, a notification and a decision to the exact review', async () => {
        const workspace = '11111111-1111-4111-8111-111111111111'
        const api = apiService.withWorkspace(workspace)
        const change = {
            preparation_id: '523f980e-bc84-4d40-a651-7cc5fc4d80d8', group: 'cards_edit', action: 'patch',
            target: { kind: 'character', id: 'lyra' }, review_hash: 'c'.repeat(64), state: 'pending',
            changes: [{ field: 'name', before: 'Lyra', after: 'Lira' }],
        }
        const approved = { ...change, state: 'approved' }
        fetchMock.mockResolvedValueOnce(json({ operations: [change] }))
            .mockResolvedValueOnce(json({ operations: [approved] }))
            .mockResolvedValueOnce(json({ operations: [{ ...change, action: 'delete' }] }))
            .mockResolvedValueOnce(json({ operations: [{ ...change, preparation_id: 'foreign' }] }))
            .mockResolvedValueOnce(json({ ...approved, review_hash: 'f'.repeat(64) }))
        const { operations: [row] } = await api.listMcpOperations(undefined, 'a+b', { pendingOnly: true })
        expect(fetchMock.mock.calls[0][0]).toContain('operations?cursor=a%2Bb&pending_only=true')
        expect(row.action).toBe('patch')
        await expect(api.listMcpOperations(undefined, undefined, { pendingOnly: true })).rejects.toMatchObject({ status: 502 })
        await expect(api.listMcpOperations()).rejects.toMatchObject({ status: 502 })
        await expect(api.listMcpOperations(undefined, undefined, { preparationId: change.preparation_id })).rejects.toMatchObject({ status: 502 })
        expect(fetchMock.mock.calls[3][0]).toContain('operations?preparation_id=' + change.preparation_id)
        expect(fetchMock.mock.calls[3][1].headers['X-Workspace-Id']).toBe(workspace)
        await expect(api.decideMcpOperation(row, true, false)).rejects.toMatchObject({ status: 502 })
    })

    it('asks for the changes of one document, and refuses an answer about any other', async () => {
        const api = apiService.withWorkspace('11111111-1111-4111-8111-111111111111')
        const change = {
            preparation_id: 'prep', group: 'cards_edit', action: 'patch', review_hash: 'c'.repeat(64), state: 'pending',
            target: { kind: 'character', id: 'lyra' }, changes: [{ field: 'name', before: 'Lyra', after: 'Lira' }],
        }
        fetchMock.mockResolvedValueOnce(json({ operations: [change] }))
            .mockResolvedValueOnce(json({ operations: [change, { ...change, preparation_id: 'other', target: { kind: 'world', id: 'sea' } }] }))
        expect((await api.listMcpOperations(undefined, undefined, { targetId: 'lyra' })).operations).toHaveLength(1)
        expect(fetchMock.mock.calls[0][0]).toContain('operations?target_id=lyra')
        await expect(api.listMcpOperations(undefined, undefined, { targetId: 'lyra' })).rejects.toMatchObject({ status: 502 })
    })

    it('names the operations to keep only when the author leaves some out', async () => {
        const api = apiService.withWorkspace('11111111-1111-4111-8111-111111111111')
        const change = {
            preparation_id: 'harbor', group: 'lorebooks_edit', action: 'propose', state: 'pending', target: { kind: 'lorebook', id: 'book' },
            review_hash: 'c'.repeat(64), changes: [{ op: 'delete', id: 'wreck', title: 'Wreck', before: {}, after: null }, { field: 'name', before: 'A', after: 'B' }],
        }
        fetchMock.mockImplementation(async () => json({ preparation_id: 'harbor', group: 'lorebooks_edit', state: 'committed', receipt: { book_id: 'book' } }))
        expect(await api.decideMcpOperation(change as never, true, false, [1])).toBe('saved')
        expect(await api.decideMcpOperation(change as never, true, true)).toBe('saved')
        const [part, whole] = fetchMock.mock.calls.map(([, init]) => JSON.parse(init.body))
        expect(part).toEqual({ group: 'lorebooks_edit', review_hash: change.review_hash, approve: true, confirm_deletions: false, operation_ids: [1] })
        expect(whole).not.toHaveProperty('operation_ids')
    })

    it('refuses contradictory deletion and image summaries before they can offer approval', async () => {
        const api = apiService.withWorkspace('11111111-1111-4111-8111-111111111111')
        const collection = {
            preparation_id: 'drop', group: 'collections_edit', action: 'delete', state: 'pending',
            target: { kind: 'collection', id: '12345678-1234-1234-1234-123456789abc' }, review_hash: 'c'.repeat(64),
            changes: [{ field: 'name', before: 'My cards', after: 'My worlds' }],
        }
        const image = { ...collection, group: 'cards_edit', action: 'stage_image', target: { kind: 'character', id: 'lyra' } }
        fetchMock.mockResolvedValueOnce(json({ operations: [collection] }))
            .mockResolvedValueOnce(json({ operations: [image] }))
        await expect(api.listMcpOperations()).rejects.toMatchObject({ status: 502 })
        await expect(api.listMcpOperations()).rejects.toMatchObject({ status: 502 })
    })

    it('requests only names for the visible preparation IDs and rejects unrelated or malformed titles', async () => {
        const workspace = '11111111-1111-4111-8111-111111111111'
        const api = apiService.withWorkspace(workspace)
        const ids = ['f0000000-1111-4111-8111-111111111111','a0000000-1111-4111-8111-111111111111']
        const signal = new AbortController().signal
        const names = { [ids[0]]: 'The library' }
        fetchMock.mockResolvedValueOnce(json(names)).mockResolvedValueOnce(json({ [workspace]: 'Unexpected' }))
            .mockResolvedValueOnce(json({ [ids[0]]: { text: 'Not a name' } }))
        expect(await api.getMcpReviewTitles(ids, signal)).toEqual(names)
        const [url, init] = fetchMock.mock.calls[0]
        expect(new URL(url).searchParams.getAll('preparation_id')).toEqual(ids)
        expect(init.headers['X-Workspace-Id']).toBe(workspace)
        await expect(api.getMcpReviewTitles(ids, signal)).rejects.toMatchObject({ status: 502 })
        await expect(api.getMcpReviewTitles(ids, signal)).rejects.toMatchObject({ status: 502 })
        await expect(api.getMcpReviewTitles(['../other'], signal)).rejects.toMatchObject({ status: 400 })
        expect(fetchMock).toHaveBeenCalledTimes(3)
    })

    it('round-trips an opaque MCP review cursor in the same workspace', async () => {
        const api = apiService.withWorkspace('11111111-1111-4111-8111-111111111111')
        fetchMock.mockResolvedValueOnce(json({ operations: [], next_cursor: 'a+/b=' }))
            .mockResolvedValueOnce(json({ operations: [] }))
        const page = await api.listMcpOperations()
        const last = await api.listMcpOperations(undefined, page.next_cursor!)
        expect(new URL(fetchMock.mock.calls[1][0]).searchParams.get('cursor')).toBe('a+/b=')
        expect(last.next_cursor).toBeNull()
    })

    it('rejects MCP settings for another workspace on both read and write', async () => {
        const api = apiService.withWorkspace('11111111-1111-4111-8111-111111111111')
        const foreign = { workspace_id: '22222222-2222-4222-8222-222222222222', groups: [], version: 1, novel_scope: null, mixed: false }
        fetchMock.mockResolvedValueOnce(json(foreign))
        await expect(api.getMcpAccess()).rejects.toMatchObject({ status: 502 })
        await expect(api.saveMcpAccess(foreign)).rejects.toMatchObject({ status: 409 })
        expect(fetchMock).toHaveBeenCalledOnce()
    })

    it('reviews collection changes and rejects a decision that drops the reviewed change', async () => {
        const api = apiService.withWorkspace('11111111-1111-4111-8111-111111111111')
        const move = {
            preparation_id: 'move', group: 'collection_members_edit', review_hash: 'a'.repeat(64), state: 'approved',
            decided_by: 'app', expires_at: '2026-12-20T10:00:00+00:00', title: 'Heroes',
            target: { kind: 'collection', id: '00000000-0000-4000-8000-0000000000c1' },
            changes: [{ op: 'move', id: 'mara', field: 'character', before: { card: 'Mara', collection: 'A' }, after: { card: 'Mara', collection: 'B' } }],
        }
        const create = { ...move, preparation_id: 'make', group: 'collections_edit', state: 'pending', decided_by: undefined,
            target: { kind: 'collection', id: null }, changes: [{ field: 'name', before: null, after: 'Heroes' }] }
        fetchMock.mockResolvedValueOnce(json({ operations: [move, create] }))
            .mockResolvedValueOnce(json({ operations: [{ ...move, target: { kind: 'collection', id: null } }] }))
            .mockResolvedValueOnce(json({ operations: [{ ...move, decided_by: 'someone' }] }))
            .mockResolvedValueOnce(json({ preparation_id: 'make', state: 'approved' }))
            .mockResolvedValueOnce(json({ preparation_id: 'make', state: 'committed', group: 'collections_edit' }))
            .mockResolvedValueOnce(json({ preparation_id: 'make', state: 'committed', group: 'cards_edit', receipt: {} }))
            .mockResolvedValueOnce(json({ ...create, state: 'approved', decided_by: 'author' }))
        expect((await api.listMcpOperations()).operations).toHaveLength(2)
        await expect(api.listMcpOperations()).rejects.toMatchObject({ status: 502 })
        await expect(api.listMcpOperations()).rejects.toMatchObject({ status: 502 })
        await expect(api.decideMcpOperation(create as never, true, false)).rejects.toMatchObject({ status: 502 })
        // A saved change needs its receipt, for the group that was reviewed.
        await expect(api.decideMcpOperation(create as never, true, false)).rejects.toMatchObject({ status: 502 })
        await expect(api.decideMcpOperation(create as never, true, false)).rejects.toMatchObject({ status: 502 })
        // An older server only records the approval: the change comes back, still waiting to be saved.
        expect(await api.decideMcpOperation(create as never, true, false)).toMatchObject({ state: 'approved', decided_by: 'author' })
    })

    it('reviews a new resource by its text, which must match the size the review names', async () => {
        const api = apiService.withWorkspace('11111111-1111-4111-8111-111111111111')
        const text = '\uFEFF# Tides\n\nThe moon pulls the sea — ñ 🌊'
        const bytes = new TextEncoder().encode(text).length
        const resource = {
            preparation_id: 'res', group: 'resources_create', action: 'create', review_hash: 'c'.repeat(64), state: 'pending',
            title: 'Tides', target: { kind: 'resource', id: null },
            changes: [
                { field: 'title', before: null, after: 'Tides' },
                { field: 'file_name', before: null, after: 'tides.md' },
                { field: 'triggers', before: null, after: ['tide', 'moon'] },
                { field: 'source', before: null, after: { type: 'url', url: 'https://example.test/tides' } },
                { field: 'content', before: null, after: { file_type: 'md', characters: Array.from(text).length, bytes, sha256: 'd'.repeat(64) } },
            ],
        }
        const withContent = (content: Record<string, unknown>) => ({ ...resource,
            changes: resource.changes.map(change => change.field === 'content' ? { ...change, after: { ...change.after as object, ...content } } : change) })
        fetchMock.mockResolvedValueOnce(json({ operations: [resource] }))
            // A resource always names a new one: never an existing resource, never an edit.
            .mockResolvedValueOnce(json({ operations: [{ ...resource, target: { kind: 'resource', id: 'r1' } }] }))
            .mockResolvedValueOnce(json({ operations: [{ ...resource, action: 'update' }] }))
            .mockResolvedValueOnce(json({ operations: [withContent({ file_type: 'txt' })] }))
            .mockResolvedValueOnce(new Response(new TextEncoder().encode(text), { headers: { 'Content-Type': 'text/plain; charset=utf-8' } }))
            .mockResolvedValueOnce(new Response(new TextEncoder().encode(text + '!'), { headers: { 'Content-Type': 'text/plain; charset=utf-8' } }))
            .mockResolvedValueOnce(json({ preparation_id: 'res', state: 'committed', group: 'resources_create',
                receipt: { type: 'resource_created', ref: { kind: 'resource', id: 'r1' } } }))

        const { operations: [item] } = await api.listMcpOperations()
        await expect(api.listMcpOperations()).rejects.toMatchObject({ status: 502 })
        await expect(api.listMcpOperations()).rejects.toMatchObject({ status: 502 })
        await expect(api.listMcpOperations()).rejects.toMatchObject({ status: 502 })
        await expect(api.getMcpResourcePreview(item)).resolves.toBe(text)
        await expect(api.getMcpResourcePreview(item)).rejects.toMatchObject({ status: 409, code: 'MCP_REVIEW_CHANGED' })
        expect(await api.decideMcpOperation(item, true, false)).toBe('saved')
        expect(fetchMock.mock.calls.slice(4).map(([url, init]) => [init.method ?? 'GET', url.replace('https://api.test.invalid', '')])).toEqual([
            ['GET', '/assistant/mcp/operations/res/resource'],
            ['GET', '/assistant/mcp/operations/res/resource'],
            ['POST', '/assistant/mcp/operations/res/decision'],
        ])
    })

    it('accepts the MCP-only groups and nothing outside the known set', async () => {
        const workspace = '11111111-1111-4111-8111-111111111111'
        const api = apiService.withWorkspace(workspace)
        const groups = ['cards_read', 'collections_read', 'collections_edit', 'collection_members_edit', 'resources_read', 'resources_create', 'changes_accept']
        const settings = { workspace_id: workspace, groups, version: 3, novel_scope: null, mixed: false }
        fetchMock.mockResolvedValueOnce(json(settings))
            .mockResolvedValueOnce(json({ ...settings, groups: [...groups, 'collections_admin'] }))
        expect(await api.getMcpAccess()).toEqual(settings)
        await expect(api.getMcpAccess()).rejects.toMatchObject({ status: 502 })
    })

    it('sends the scoped read policy and checks the returned search records', async () => {
        const hit = { ref: { kind: 'world', id: 'w1' }, title: 'Saltmarsh', description: null, revision: '1', href: '#/gallery/worlds?card=w1', match: 'record' }
        const page = { items: [hit], next_cursor: 'c1', coverage: { complete: false, returned: 1, considered: 2 } }
        fetchMock.mockResolvedValueOnce(json(page))
            .mockResolvedValueOnce(json({ items: [], next_cursor: null, coverage: { complete: true, returned: 0, considered: 2 } }))
            .mockResolvedValueOnce(json(page))
            .mockResolvedValueOnce(json({ ...page, next_cursor: 42 }))
        const workspace = '11111111-1111-4111-8111-111111111111'
        const api = apiService.withWorkspace(workspace)
        const rows = await api.searchAssistantContent('world', 'Saltmarsh', allSourceTools)
        expect(rows).toEqual(page)
        await api.searchAssistantContent('world', 'Saltmarsh', allSourceTools, undefined, rows.next_cursor!)
        expect(JSON.parse(fetchMock.mock.calls[1][1].body).arguments).toEqual({ kind: 'world', query: 'Saltmarsh', cursor: 'c1' })
        await expect(api.searchAssistantContent('world', 'Saltmarsh', allSourceTools, undefined, 'c1')).rejects.toMatchObject({ status: 502 })
        await expect(api.searchAssistantContent('world', 'Saltmarsh', allSourceTools)).rejects.toMatchObject({ status: 502 })
        const [url, init] = fetchMock.mock.calls[0]
        expect(url).toBe('https://api.test.invalid/assistant/tools/read')
        expect(init.headers['X-Workspace-Id']).toBe(workspace)
        expect(JSON.parse(init.body)).toEqual({ tool: 'mw_search_content', arguments: { kind: 'world', query: 'Saltmarsh' }, policy: allSourceTools })
    })
    it('uses server capability contracts and compare-and-set preference versions', async () => {
        const workspace = '11111111-1111-4111-8111-111111111111'
        const client = apiService.withWorkspace(workspace)
        const preferences = { version: 2, toolsets: allSourceTools.toolsets }
        const saved = { version: 3, toolsets: { ...preferences.toolsets, conversations_read: true } }
        fetchMock.mockResolvedValueOnce(json(toolCapabilities)).mockResolvedValueOnce(json(preferences)).mockResolvedValueOnce(json(saved))
        expect(await client.getAppAssistantTools()).toEqual(toolCapabilities)
        expect(await client.getAppToolPreferences()).toEqual(preferences)
        expect(await client.saveAppToolPreferences({ ...preferences, toolsets: saved.toolsets })).toEqual(saved)
        expect(fetchMock.mock.calls.map(([url]) => new URL(url).pathname + new URL(url).search)).toEqual([
            '/assistant/tools', '/assistant/tools/preferences', '/assistant/tools/preferences',
        ])
        const [, init] = fetchMock.mock.calls[2]
        expect(init.headers['X-Workspace-Id']).toBe(workspace)
        expect(JSON.parse(init.body)).toEqual({ expected_version: 2, toolsets: saved.toolsets })
    })
    it('accepts checked run details consistently in the frozen terminal history', () => {
        const result = assistantTurnFixture('app', requestId)
        const run = { ...savedRun, request_id: requestId, answer: result.assistant_message.content }
        result.assistant_message.metadata = { ...result.assistant_message.metadata, app_run: run }
        result.messages = result.messages.map(m => m.message_id === result.assistant_message.message_id ? result.assistant_message : m)
        expect(verifyAssistantTurn(result, 'app', 2, requestId)).toBe(true)
        expect(verifyAssistantTurn({ ...result, assistant_message: { ...result.assistant_message, metadata: { ...result.assistant_message.metadata, app_run: { ...run, request_id: 'forged' } } } }, 'app', 2, requestId)).toBe(false)
    })
})

describe('assistant turn organization (Workspace R1)', () => {
    const collectionId = '00000000-0000-4000-8000-0000000000c1'

    it('accepts card organization_warnings and rejects malformed or non-card warnings', () => {
        const card = { ...turn('card'), organization_warnings: [] as unknown[] }
        expect(verifyAssistantTurn(card, 'card', 2, requestId)).toBe(true)
        card.organization_warnings = [{ code: 'COLLECTION_REMOVED', collection_id: collectionId }]
        expect(verifyAssistantTurn(card, 'card', 2, requestId)).toBe(true)
        card.organization_warnings = [{ code: 'COLLECTION_REMOVED', collection_id: collectionId, name: 'x' }]
        expect(verifyAssistantTurn(card, 'card', 2, requestId)).toBe(false)
        expect(verifyAssistantTurn({ ...turn('lorebook'), organization_warnings: [] }, 'lorebook', 2, requestId)).toBe(false)
        expect(verifyAssistantTurn({ ...turn('app'), organization_warnings: [] }, 'app', 2, requestId)).toBe(false)
    })
})

describe.each(KINDS)('%s assistant turn contract', (kind) => {
    const document = kind !== 'app'
    const terminalCount = document ? 3 : 2

    it('retains a canonical system message before the terminal turn', async () => {
        const body = turn(kind)
        const messages = body.messages as Record<string, unknown>[]
        for (const message of messages) message.sequence_no = (message.sequence_no as number) + 1
        messages.unshift({ message_id: 19, conversation_id: 2, sequence_no: 1, role: 'system', status: 'completed', content: 'Conversation context.' })
        expect(verifyAssistantTurn(body, kind, 2, requestId)).toBe(true)
        fetchMock.mockResolvedValueOnce(sse(body))
        await send(kind)
        expect(fetchMock).toHaveBeenCalledOnce()
    })

    it('streams the turn body with its request id and delivers the complete frozen result', async () => {
        const body = turn(kind)
        expect(verifyAssistantTurn(body, kind, 2, requestId)).toBe(true)
        fetchMock.mockResolvedValueOnce(sse(body))
        const events = vi.fn()
        await send(kind, events)
        expect(fetchMock).toHaveBeenCalledOnce()
        const [url, init] = fetchMock.mock.calls[0]
        expect(url).toBe('https://api.test.invalid/assistant/conversations/2/messages/stream')
        expect(JSON.parse(init.body)).toEqual({ ...turnBody(kind), llm: { selection: { mode: 'inherit' } } })
        expect(init.headers['X-Request-Id']).toBe(requestId)
        expect(events).toHaveBeenCalledWith({ type: 'final', ...body })
    })

    it.each(['missing_plan', 'private_plan', 'private_root', 'different_request', 'different_conversation',
        'old_id', 'old_sequence', 'pending', 'partial_guard', 'wrong_sequence', 'missing_history',
        'history_mismatch', 'other_kind', 'missing_kind', 'shape_of_other_kind'] as const)('rejects %s before delivery', async (invalid) => {
        const body = turn(kind)
        const conversation = body.conversation as Record<string, unknown>
        const user = body.user_message as Record<string, unknown>
        if (invalid === 'missing_plan') delete body.llm_execution
        else if (invalid === 'private_plan') body.llm_execution = { ...(body.llm_execution as object), api_key: 'FAKE_PRIVATE_CANARY' }
        else if (invalid === 'private_root') body.credentials = { api_key: 'FAKE_PRIVATE_CANARY' }
        else if (invalid === 'different_request') body.request_id = 'another-request'
        else if (invalid === 'different_conversation') conversation.conversation_id = 3
        else if (invalid === 'old_id') conversation.id = 2
        else if (invalid === 'old_sequence') user.sequence = 1
        else if (invalid === 'pending') user.status = 'pending'
        else if (invalid === 'partial_guard') conversation.active_request_started_at = '2000-01-01'
        else if (invalid === 'wrong_sequence') user.sequence_no = 20
        else if (invalid === 'missing_history') delete body.messages
        else if (invalid === 'history_mismatch') body.messages = (body.messages as unknown[]).slice(0, terminalCount - 1)
        else if (invalid === 'other_kind') conversation.kind = kind === 'app' ? 'card' : 'app'
        else if (invalid === 'missing_kind') delete conversation.kind
        else if (document) delete body.tool_message
        else body.tool_message = { ...user, message_id: 22, sequence_no: 3, role: 'tool' }
        expect(verifyAssistantTurn(body, kind, 2, requestId)).toBe(false)
        fetchMock.mockResolvedValueOnce(sse(body))
        const events = vi.fn()
        await expect(send(kind, events)).rejects.toMatchObject({
            code: invalid === 'different_request' ? 'stream_contract' : 'assistant_execution_contract',
            retryable: false,
        })
        expect(events).not.toHaveBeenCalled()
        expect(fetchMock).toHaveBeenCalledOnce()
    })

    function linkedTurn() {
        const body = turn(kind)
        const user = body.user_message as Record<string, unknown>
        user.metadata = { request_id: 'original-turn' }
        const assistant = body.assistant_message as Record<string, unknown>
        assistant.sequence_no = 3
        assistant.metadata = { request_id: requestId, execution_attempt: {
            execution_id: '11111111-1111-4111-8111-111111111111',
            parent_execution_id: '44444444-4444-4444-8444-444444444444',
            user_message_id: user.message_id, origin_request_id: 'original-turn',
        } }
        const failed = { message_id: 23, conversation_id: 2, sequence_no: 2, role: 'assistant',
            status: 'failed', content: 'Failed.', metadata: { request_id: 'original-turn' } }
        if (document) {
            const tool = body.tool_message as Record<string, unknown>
            tool.sequence_no = 4
            body.messages = [user, failed, assistant, tool]
        } else {
            body.messages = [user, failed, assistant]
        }
        return body
    }

    it('accepts a linked attempt preserving the original user and failed reply', async () => {
        const body = linkedTurn()
        expect(verifyAssistantTurn(body, kind, 2, requestId)).toBe(true)
        fetchMock.mockResolvedValueOnce(sse(body))
        await send(kind)
        expect(fetchMock).toHaveBeenCalledOnce()
    })

    it.each(['parent_self', 'foreign_user', 'changed_origin', 'private_attempt', 'missing_predecessor', 'newer_user'] as const)(
        'rejects a linked result with %s', (invalid) => {
            const body = linkedTurn()
            const assistant = body.assistant_message as Record<string, unknown>
            const attempt = (assistant.metadata as Record<string, unknown>).execution_attempt as Record<string, unknown>
            if (invalid === 'parent_self') attempt.parent_execution_id = attempt.execution_id
            else if (invalid === 'foreign_user') attempt.user_message_id = 999
            else if (invalid === 'changed_origin') attempt.origin_request_id = requestId
            else if (invalid === 'private_attempt') attempt.api_key = 'FAKE_PRIVATE'
            else if (invalid === 'missing_predecessor') (body.messages as unknown[]).splice(1, 1)
            else {
                const predecessor = (body.messages as Record<string, unknown>[])[1]
                predecessor.role = 'user'; predecessor.status = 'completed'
            }
            expect(verifyAssistantTurn(body, kind, 2, requestId)).toBe(false)
        },
    )

    it('delivers a coded stream failure with its code under `error`, never a detail object', async () => {
        const failure = { detail: { code: 'ASSISTANT_TARGET_SNAPSHOT_STALE' }, status_code: 409, request_id: requestId }
        fetchMock.mockResolvedValueOnce(new Response(`event: error\ndata: ${JSON.stringify({ type: 'error', ...failure })}\n\n`, { headers: { 'Content-Type': 'text/event-stream' } }))
        const events = vi.fn()
        await send(kind, events)
        expect(events).toHaveBeenCalledWith({ type: 'error', status_code: 409, request_id: requestId, error: { code: 'ASSISTANT_TARGET_SNAPSHOT_STALE' } })
    })

    it.each([
        ['LLM_EXECUTION_UPSTREAM_FAILED', 502],
        ['TOOL_CONNECTION_UNAVAILABLE', 502],
        ['TOOL_AUTHORIZATION_FAILED', 403],
    ])('offers a linked retry for %s only after a terminal status read from the turn route', async (code, status) => {
        const failure = { detail: { code }, status_code: status }
        fetchMock.mockResolvedValueOnce(new Response(`event: error\ndata: ${JSON.stringify(failure)}\n\n`, { headers: { 'Content-Type': 'text/event-stream' } }))
            .mockResolvedValueOnce(json({ request_id: requestId, status: 'failed', recovery_required: true,
                execution_id: '44444444-4444-4444-8444-444444444444' }))
        await expect(send(kind)).rejects.toMatchObject({ code, status, llmRetry: {
            retry_of_execution_id: '44444444-4444-4444-8444-444444444444', selection: { mode: 'inherit' },
        } })
        expect(fetchMock).toHaveBeenCalledTimes(2)
        const [url, init] = fetchMock.mock.calls[1]
        expect(url).toBe(`https://api.test.invalid/assistant/conversations/2/turns/${requestId}`)
        expect(init).toMatchObject({ method: 'GET' })
        expect(init.body).toBeUndefined()
    })

    it.each(['running', 'wrong_request', 'private_status', 'unconfirmed'] as const)('does not offer a new attempt for %s', async (invalid) => {
        const status: Record<string, unknown> = { request_id: requestId, status: 'failed', recovery_required: true,
            execution_id: '44444444-4444-4444-8444-444444444444' }
        if (invalid === 'running') status.status = 'running'
        if (invalid === 'wrong_request') status.request_id = 'another-turn'
        if (invalid === 'private_status') status.api_key = 'FAKE_PRIVATE'
        if (invalid === 'unconfirmed') status.recovery_required = false
        fetchMock.mockResolvedValueOnce(json({ detail: { code: 'LLM_EXECUTION_UPSTREAM_FAILED' } }, 502))
            .mockResolvedValueOnce(json(status))
        await expect(send(kind)).rejects.toSatisfy((error: unknown) => !!error && typeof error === 'object' && !('llmRetry' in error && (error as { llmRetry?: unknown }).llmRetry))
        expect(fetchMock).toHaveBeenCalledTimes(2)
    })

    it('sends a personal selection and key only in the transient execution input', async () => {
        const body = turn(kind)
        body.llm_execution = { ...(body.llm_execution as object), credential_mode: 'user_byok' }
        fetchMock.mockResolvedValueOnce(sse(body))
        const llm = { selection: { mode: 'profile' as const, profile_id: '22222222-2222-4222-8222-222222222222' },
            expected_revision_id: '33333333-3333-4333-8333-333333333333', credentials: { api_key: 'FAKE_TRANSIENT_CANARY' } }
        await send(kind, vi.fn(), { llm })
        expect(JSON.parse(fetchMock.mock.calls[0][1].body).llm).toEqual(llm)
        expect(JSON.stringify(localStorage) + JSON.stringify(sessionStorage)).not.toContain('FAKE_TRANSIENT_CANARY')
    })

    it('reconciles the exact request by GET without another generation or key', async () => {
        const body = turn(kind)
        fetchMock.mockResolvedValueOnce(json({ request_id: requestId, status: 'pending', recovery_required: false }))
            .mockResolvedValueOnce(json({ request_id: requestId, status: 'completed', turn: body, recovery_required: false }))
        expect(await apiService.getAssistantTurn(kind, 2, requestId)).toBeNull()
        expect(await apiService.getAssistantTurn(kind, 2, requestId)).toEqual(body)
        for (const [url, init] of fetchMock.mock.calls) {
            expect(url).toBe(`https://api.test.invalid/assistant/conversations/2/turns/${requestId}`)
            expect(init.method).toBe('GET')
            expect(init.body).toBeUndefined()
        }
    })

    it('rejects reconciliation for a different request or a turn of another kind', async () => {
        const other = turn(kind)
        ;(other.conversation as Record<string, unknown>).kind = kind === 'app' ? 'lorebook' : 'app'
        fetchMock.mockResolvedValueOnce(json({ request_id: 'another', status: 'pending' }))
            .mockResolvedValueOnce(json({ request_id: requestId, status: 'completed', turn: other }))
        await expect(apiService.getAssistantTurn(kind, 2, requestId)).rejects.toThrow('different request')
        await expect(apiService.getAssistantTurn(kind, 2, requestId)).rejects.toMatchObject({ code: 'assistant_execution_contract' })
        expect(fetchMock).toHaveBeenCalledTimes(2)
    })
})

describe('assistant history roles', () => {
    function withEarlierTool(kind: AssistantKind) {
        const body = turn(kind)
        const messages = body.messages as Record<string, unknown>[]
        for (const message of messages) message.sequence_no = (message.sequence_no as number) + 1
        messages.unshift({ message_id: 19, conversation_id: 2, sequence_no: 1, role: 'tool', status: 'completed', content: '{"applied_actions":[]}' })
        return body
    }

    it('keeps an earlier tool row in a document conversation', () => {
        expect(verifyAssistantTurn(withEarlierTool('card'), 'card', 2, requestId)).toBe(true)
        expect(verifyAssistantTurn(withEarlierTool('lorebook'), 'lorebook', 2, requestId)).toBe(true)
    })

    it('refuses any tool row in an app conversation', () => {
        expect(verifyAssistantTurn(withEarlierTool('app'), 'app', 2, requestId)).toBe(false)
    })
})

describe('assistant conversation routes', () => {
    it.each([
        ['card', { kind: 'card', card_type: 'character', card_id: 'char-1', title: 'Nyra' }],
        ['lorebook', { kind: 'lorebook', lorebook_id: 'lb-1', title: 'Saltmarsh lore' }],
        ['app', { kind: 'app', title: 'How do resources work?' }],
    ] as const)('creates a %s conversation with its scope and request id', async (kind, body) => {
        fetchMock.mockResolvedValueOnce(json({ conversation: assistantConversationFixture(kind), messages: [], target: null, target_cas: null }))
            .mockResolvedValueOnce(json({ conversation: assistantConversationFixture(kind), messages: [], target: null, target_cas: null }))
        await apiService.createAssistantConversation(body, { requestId: 'conv-req' })
        await apiService.createAssistantConversation(body)
        const [url, init] = fetchMock.mock.calls[0]
        expect(url).toBe('https://api.test.invalid/assistant/conversations')
        expect(init.method).toBe('POST')
        expect(init.headers).toMatchObject({ 'X-Request-Id': 'conv-req', 'Content-Type': 'application/json' })
        expect(JSON.parse(init.body)).toEqual(body)
        expect(fetchMock.mock.calls[1][1].headers['X-Request-Id']).toMatch(/^mw-assistant-req-/)
    })

    it.each([
        [{ kind: 'card', card_type: 'world' }, '?kind=card&card_type=world'],
        [{ kind: 'card', card_type: 'world', card_id: 'world-1' }, '?kind=card&card_type=world&card_id=world-1'],
        [{ kind: 'lorebook' }, '?kind=lorebook'],
        [{ kind: 'lorebook', lorebook_id: 'lb-1' }, '?kind=lorebook&lorebook_id=lb-1'],
        [{ kind: 'app' }, '?kind=app'],
    ] as const)('lists %o', async (scope, query) => {
        fetchMock.mockResolvedValueOnce(json({ conversations: [] }))
        await expect(apiService.listAssistantConversations(scope)).resolves.toEqual({ conversations: [] })
        expect(fetchMock.mock.calls[0][0]).toBe(`https://api.test.invalid/assistant/conversations${query}`)
        expect(fetchMock.mock.calls[0][1].method).toBe('GET')
    })

    it('lists every assistant’s history without a scope', async () => {
        const history = KINDS.map((kind, index) => assistantConversationFixture(kind, { conversation_id: index + 1 }))
        fetchMock.mockResolvedValueOnce(json({ conversations: history }))
        await expect(apiService.listAssistantConversations(null)).resolves.toEqual({ conversations: history })
        expect(fetchMock.mock.calls[0][0]).toBe('https://api.test.invalid/assistant/conversations')
        expect(fetchMock.mock.calls[0][1].method).toBe('GET')
    })

    it('leaves conversations of kinds this build switched off out of the history', async () => {
        setTestFeatureFlags({ lorebooks: false })
        const history = KINDS.map((kind, index) => assistantConversationFixture(kind, { conversation_id: index + 1 }))
        fetchMock.mockResolvedValueOnce(json({ conversations: history }))
        const { conversations } = await apiService.listAssistantConversations(null)
        expect(conversations.map((conversation) => conversation.kind)).toEqual(['card', 'app'])
    })

    it.each(KINDS)('reads and deletes a %s conversation by id', async (kind) => {
        const detail = { conversation: assistantConversationFixture(kind, { conversation_id: 9 }), messages: [], target: null, target_cas: null }
        fetchMock.mockResolvedValueOnce(json(detail)).mockResolvedValueOnce(new Response(null, { status: 204 }))
        await expect(apiService.getAssistantConversation(kind, 9)).resolves.toEqual(detail)
        await expect(apiService.deleteAssistantConversation(kind, 9)).resolves.toBeUndefined()
        expect(fetchMock.mock.calls.map(([url, init]) => [url, init.method])).toEqual([
            ['https://api.test.invalid/assistant/conversations/9', 'GET'],
            ['https://api.test.invalid/assistant/conversations/9', 'DELETE'],
        ])
    })

    it('surfaces a busy delete as 409', async () => {
        fetchMock.mockResolvedValueOnce(json({ detail: 'A turn is still running.' }, 409))
        await expect(apiService.deleteAssistantConversation('card', 9)).rejects.toMatchObject({ status: 409 })
    })

    it.each(KINDS)('surfaces a switched-off %s assistant as 503 ASSISTANT_DISABLED', async (kind) => {
        const disabled = { detail: { code: 'ASSISTANT_DISABLED', message: 'This assistant is disabled.' } }
        fetchMock.mockResolvedValueOnce(json(disabled, 503)).mockResolvedValueOnce(json(disabled, 503))
        await expect(apiService.listAssistantConversations({ kind } as Parameters<typeof apiService.listAssistantConversations>[0]))
            .rejects.toMatchObject({ status: 503, code: 'ASSISTANT_DISABLED' })
        await expect(send(kind)).rejects.toMatchObject({ status: 503, code: 'ASSISTANT_DISABLED' })
    })

    it('surfaces a turn sent to a conversation of another kind as 409 ASSISTANT_KIND_MISMATCH', async () => {
        fetchMock.mockResolvedValueOnce(json({ detail: { code: 'ASSISTANT_KIND_MISMATCH', message: 'Wrong kind.' } }, 409))
        await expect(send('app')).rejects.toMatchObject({ status: 409, code: 'ASSISTANT_KIND_MISMATCH' })
    })

    it('gates lorebook and app conversations on their feature flags before any request', async () => {
        setTestFeatureFlags({ lorebooks: false })
        setTestFeatureFlags({ appAssistant: false })
        await expect(apiService.listAssistantConversations({ kind: 'lorebook' })).rejects.toThrow('Lorebooks are disabled.')
        await expect(send('lorebook')).rejects.toThrow('Lorebooks are disabled.')
        await expect(apiService.listAssistantConversations({ kind: 'app' })).rejects.toThrow('The app assistant is disabled.')
        await expect(apiService.getAssistantTurn('app', 2, requestId)).rejects.toThrow('The app assistant is disabled.')
        expect(fetchMock).not.toHaveBeenCalled()
        fetchMock.mockResolvedValueOnce(json({ conversations: [] }))
        await apiService.listAssistantConversations({ kind: 'card', card_type: 'item' })
        expect(fetchMock).toHaveBeenCalledOnce()
    })
})

describe('a card turn that proposes', () => {
    const changes = [{ field: 'description', before: '', after: 'A quiet harbour.' }]

    it('accepts a proposal only on a card turn, with each field once', () => {
        const proposing = (proposal: unknown, kind: AssistantKind = 'card') => verifyAssistantTurn({ ...turn(kind), proposal }, kind, 2, requestId)
        expect(proposing({ changes })).toBe(true)
        expect(proposing({ changes: [] })).toBe(true)
        expect(proposing({ changes }, 'lorebook')).toBe(false)
        expect(proposing({ changes: [...changes, ...changes] })).toBe(false)
        expect(proposing({ changes: [{ field: 'description', after: 'x' }] })).toBe(false)
        expect(proposing({ changes, target_id: 'card-1' })).toBe(false)
        expect(proposing(null)).toBe(false)
    })

    it('hands the proposal over with the final event', async () => {
        const saved = { ...turn('card'), proposal: { changes } }
        fetchMock.mockResolvedValueOnce(sse(saved))
        const events: { type: string }[] = []
        await send('card', vi.fn((event: { type: string }) => events.push(event)))
        expect(events[events.length - 1]).toMatchObject({ type: 'final', proposal: { changes } })
    })

    it('gives a conversation the card its document was saved as', async () => {
        const conversation = assistantConversationFixture('card', { card_id: 'card-1' })
        fetchMock.mockResolvedValueOnce(json({ conversation, target: { id: 'card-1' }, target_cas: { revision: '1', content_hash: 'a'.repeat(64) } }))
        await expect(apiService.bindAssistantConversation<'card'>(2, { kind: 'card', card_type: 'world', card_id: 'card-1' })).resolves.toMatchObject({ conversation })
        const [url, request] = fetchMock.mock.calls[0]
        expect(url).toBe('https://api.test.invalid/assistant/conversations/2/target')
        expect(request.method).toBe('PUT')
        expect(JSON.parse(request.body)).toEqual({ kind: 'card', card_type: 'world', card_id: 'card-1' })
    })
})
