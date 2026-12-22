import { act, fireEvent, render, screen, waitFor, within } from '@testing-library/react'
import { afterEach, describe, expect, it, vi } from 'vitest'
import { ApiError } from '@/infrastructure/api'
import type { McpAccess, McpOperation } from '@/shared/types/appAssistantTools.types'
import { allSourceTools, toolCapabilities } from '../appAssistantTools.fixtures'
import { AssistantMcp, REVIEW_REFRESH_MS } from './AssistantMcp'

const access: McpAccess = { workspace_id: 'first', groups: [], version: 0, novel_scope: null, mixed: false }
const policy = { ...allSourceTools, toolsets: { ...allSourceTools.toolsets, cards_edit: true, lorebooks_edit: true } }

function service(settings: McpAccess = access, operations: McpOperation[] = []) {
    return {
        getMcpStudioPreview: vi.fn(),
        getMcpResourcePreview: vi.fn(),
        getMcpAccess: vi.fn().mockResolvedValue(settings),
        saveMcpAccess: vi.fn(async (value: McpAccess) => ({ ...value, version: value.version + 1, mixed: false })),
        listMcpOperations: vi.fn(async (_signal?: AbortSignal, _cursor?: string, options?: { pendingOnly?: boolean }) => ({
            operations: options?.pendingOnly ? operations.filter(op => op.state === 'pending') : operations,
            next_cursor: null as string | null,
        })),
        // Approving saves: the server answers with the receipt and the change leaves the queue.
        decideMcpOperation: vi.fn(async (_operation: McpOperation, approve: boolean): Promise<McpOperation | 'saved' | null> =>
            approve ? 'saved' : null),
    }
}

describe('Assistant MCP connections', () => {
    it('fetches a Studio image on demand and releases the private preview when closed', async () => {
        const image: McpOperation = {
            preparation_id: 'prep', group: 'cards_edit', review_hash: 'a'.repeat(64), state: 'pending',
            target: { kind: 'character', id: 'mara' },
            changes: [{ field: 'chara_studio_draft', before: null, after: {
                width: 1600, height: 900, template: 'poses', sha256: 'b'.repeat(64),
            } }],
        }
        const api = service({ ...access, groups: ['cards_read', 'cards_edit'] }, [image])
        api.getMcpStudioPreview.mockResolvedValue(new Blob(['review'], { type: 'image/png' }))
        const revoke = vi.fn()
        vi.stubGlobal('URL', class extends URL {
            static createObjectURL = () => 'blob:review'
            static revokeObjectURL = revoke
        })
        try {
            render(<AssistantMcp api={api} policy={policy} capabilities={toolCapabilities} />)
            fireEvent.click(screen.getByRole('button', { name: 'MCP connections' }))
            const preview = await screen.findByRole('button', { name: /Preview image.*1600 × 900/ })
            expect(api.getMcpStudioPreview).not.toHaveBeenCalled()
            fireEvent.click(preview)
            expect(await screen.findByRole('img', { name: 'Poses' })).toHaveAttribute('src', 'blob:review')
            expect(api.getMcpStudioPreview).toHaveBeenCalledWith(image)
            fireEvent.click(preview)
            expect(revoke).toHaveBeenCalledWith('blob:review')
            expect(api.decideMcpOperation).not.toHaveBeenCalled()
        } finally { vi.unstubAllGlobals() }
    })

    it('shows both Chara Studio actions inside the card tools without changing the shared selection', async () => {
        const api = service({ ...access, groups: ['cards_read'] })
        render(<AssistantMcp api={api} policy={policy} capabilities={toolCapabilities} />)
        fireEvent.click(screen.getByRole('button', { name: 'MCP connections' }))
        const dialog = within(screen.getByRole('dialog'))
        const read = await dialog.findByRole('button', { name: /Read and search cards · 5 MCP actions/ })
        const edit = dialog.getByRole('button', { name: /Create and edit cards · 11 MCP actions/ })
        expect(dialog.queryByText('mw_cards_read')).toBeNull()
        fireEvent.click(read)
        expect(dialog.getByText('mw_cards_read')).toBeVisible()
        expect(dialog.getByText('context · search · read · map · studio')).toBeVisible()
        fireEvent.click(edit)
        expect(dialog.getByText('mw_cards_edit')).toBeVisible()
        expect(dialog.getByText(/create · replace · patch · stage_image/)).toBeVisible()
        expect(dialog.getByRole('switch', { name: 'Create and edit cards' })).not.toBeChecked()
        expect(dialog.getByRole('button', { name: 'Save permissions' })).toBeDisabled()
        expect(api.saveMcpAccess).not.toHaveBeenCalled()
        expect(api.getMcpAccess).toHaveBeenCalledOnce()
    })

    it('pages the review queue, retains the current page on failure and only decides on the visible change', async () => {
        const change = (title: string): McpOperation => ({
            title, group: 'cards_edit', preparation_id: title, state: 'pending', review_hash: title.repeat(64),
            target: { kind: 'world', id: title }, changes: [{ field: 'name', before: 'Before', after: 'After' }],
        })
        const first = change('a'), second = change('b')
        const api = service({ ...access, groups: ['cards_read', 'cards_edit'] }, [first])
        api.listMcpOperations.mockResolvedValueOnce({ operations: [first], next_cursor: 'second' })
            .mockRejectedValueOnce(new Error('offline')).mockResolvedValueOnce({ operations: [second], next_cursor: null })
        render(<AssistantMcp api={api} policy={policy} capabilities={toolCapabilities} />)
        fireEvent.click(screen.getByRole('button', { name: 'MCP connections' }))
        fireEvent.click(await screen.findByRole('button', { name: 'Next' }))
        expect(await screen.findByRole('alert')).toBeVisible()
        expect(screen.getByRole('heading', { name: 'a' })).toBeVisible()
        fireEvent.click(screen.getByRole('button', { name: 'Next' }))
        await screen.findByRole('heading', { name: 'b' })
        expect(api.listMcpOperations).toHaveBeenLastCalledWith(expect.any(AbortSignal), 'second', { pendingOnly: true })
        fireEvent.click(screen.getByRole('button', { name: 'Reject' }))
        await screen.findByText('No changes left on this page.')
        expect(api.decideMcpOperation).toHaveBeenCalledExactlyOnceWith(second, false, false)
        fireEvent.click(screen.getByRole('button', { name: 'Previous' }))
        expect(await screen.findByRole('heading', { name: 'a' })).toBeVisible()
    })
    describe('while the list of changes is open', () => {
        const staged = (title: string): McpOperation => ({
            title, group: 'cards_edit', preparation_id: title, state: 'pending', review_hash: title.repeat(64),
            target: { kind: 'world', id: title }, changes: [{ field: 'name', before: 'Before', after: 'After' }],
        })
        const editing: McpAccess = { ...access, groups: ['cards_read', 'cards_edit'] }
        const comeBack = () => act(() => { window.dispatchEvent(new Event('focus')) })

        afterEach(() => {
            vi.useRealTimers()
            vi.restoreAllMocks()
        })

        it('reads the page on screen again when the author comes back and stops offering what an app already saved', async () => {
            const [a, b, c, d] = ['a', 'b', 'c', 'd'].map(staged)
            const api = service(editing)
            api.listMcpOperations.mockResolvedValueOnce({ operations: [a], next_cursor: 'second' })
                .mockResolvedValueOnce({ operations: [b, c], next_cursor: null })
                // Meanwhile the app saved b and prepared d.
                .mockResolvedValueOnce({ operations: [c, d], next_cursor: null })
            render(<AssistantMcp api={api} policy={policy} capabilities={toolCapabilities} />)
            fireEvent.click(screen.getByRole('button', { name: 'MCP connections' }))
            fireEvent.click(await screen.findByRole('button', { name: 'Next' }))
            const open = within((await screen.findByRole('heading', { name: 'b' })).closest('article')!)
            fireEvent.click(open.getByRole('button', { name: 'Review' }))
            expect(open.getByRole('button', { name: 'Reject' })).toBeEnabled()

            comeBack()

            expect(await screen.findByRole('heading', { name: 'd' })).toBeVisible()
            expect(api.listMcpOperations).toHaveBeenCalledTimes(3)
            expect(api.listMcpOperations).toHaveBeenLastCalledWith(expect.any(AbortSignal), 'second', { pendingOnly: true })
            expect(screen.queryByRole('heading', { name: 'b' })).not.toBeInTheDocument()
            expect(screen.queryByRole('button', { name: 'Reject' })).not.toBeInTheDocument()
            expect(screen.getByText(/The change you had open is no longer waiting here/)).toBeVisible()
            // Still the second page, with the rest of it.
            expect(screen.getByRole('heading', { name: 'c' })).toBeVisible()
            expect(screen.getByRole('button', { name: 'Previous' })).toBeEnabled()
            expect(api.decideMcpOperation).not.toHaveBeenCalled()
        })

        it('reads it again every minute while the tab shows, and keeps the list when that read fails', async () => {
            vi.useFakeTimers({ toFake: ['setInterval', 'clearInterval'] })
            const [a, b] = ['a', 'b'].map(staged)
            const api = service(editing)
            api.listMcpOperations.mockResolvedValueOnce({ operations: [a], next_cursor: null })
                .mockRejectedValueOnce(new Error('offline'))
                .mockResolvedValueOnce({ operations: [a, b], next_cursor: null })
            render(<AssistantMcp api={api} policy={policy} capabilities={toolCapabilities} />)
            fireEvent.click(screen.getByRole('button', { name: 'MCP connections' }))
            await screen.findByRole('heading', { name: 'a' })

            const hidden = vi.spyOn(document, 'visibilityState', 'get').mockReturnValue('hidden')
            act(() => { vi.advanceTimersByTime(REVIEW_REFRESH_MS) })
            expect(api.listMcpOperations).toHaveBeenCalledTimes(1)
            hidden.mockRestore()

            act(() => { vi.advanceTimersByTime(REVIEW_REFRESH_MS) })
            await waitFor(() => expect(api.listMcpOperations).toHaveBeenCalledTimes(2))
            expect(screen.getByRole('heading', { name: 'a' })).toBeVisible()
            expect(screen.queryByRole('alert')).not.toBeInTheDocument()

            act(() => { vi.advanceTimersByTime(REVIEW_REFRESH_MS) })
            expect(await screen.findByRole('heading', { name: 'b' })).toBeVisible()
            expect(screen.getByRole('heading', { name: 'a' })).toBeVisible()
        })

        it('keeps unsaved permission edits when the list is read again', async () => {
            const api = service(editing, [staged('a')])
            render(<AssistantMcp api={api} policy={policy} capabilities={toolCapabilities} />)
            fireEvent.click(screen.getByRole('button', { name: 'MCP connections' }))
            await screen.findByRole('heading', { name: 'a' })
            fireEvent.click(screen.getByRole('radio', { name: 'Permissions' }))
            fireEvent.click(screen.getByRole('switch', { name: 'Read and search novels' }))
            fireEvent.click(screen.getByRole('radio', { name: 'Changes' }))
            await screen.findByRole('heading', { name: 'a' })
            const reads = api.listMcpOperations.mock.calls.length

            // The list starts to listen in an effect, which can run a moment after its rows show.
            await waitFor(() => {
                comeBack()
                expect(api.listMcpOperations).toHaveBeenCalledTimes(reads + 1)
            })
            expect(screen.getByText('Save or discard your permission changes before reviewing proposals.')).toBeVisible()
            fireEvent.click(screen.getByRole('radio', { name: 'Permissions' }))
            expect(screen.getByRole('switch', { name: 'Read and search novels' })).toBeChecked()
            expect(screen.getByRole('button', { name: 'Discard edits' })).toBeEnabled()
            expect(api.getMcpAccess).toHaveBeenCalledTimes(1)
            expect(api.saveMcpAccess).not.toHaveBeenCalled()
        })

        it('says that a change is already saved when a rejection arrives too late', async () => {
            const api = service(editing, [staged('a')])
            api.decideMcpOperation.mockRejectedValueOnce(new ApiError(409, 'Conflict', { code: 'MCP_CHANGE_ALREADY_SAVED' }))
            render(<AssistantMcp api={api} policy={policy} capabilities={toolCapabilities} />)
            fireEvent.click(screen.getByRole('button', { name: 'MCP connections' }))
            fireEvent.click(await screen.findByRole('button', { name: 'Reject' }))
            expect(await screen.findByRole('alert')).toHaveTextContent(
                'This change is already saved in this workspace, from the connected app or another tab, so it can no longer be rejected.')
            expect(screen.getByRole('button', { name: 'Reject' })).toBeDisabled()
            expect(screen.queryByText(/Nothing was saved/)).not.toBeInTheDocument()
            expect(screen.queryByText('Proposal rejected. The app can no longer apply it.')).not.toBeInTheDocument()
        })
    })

    it('shows a single workspace selection and can revoke inherited access without choosing an app', async () => {
        const api = service({ ...access, groups: ['guide_read', 'cards_read'] })
        render(<AssistantMcp api={api} policy={allSourceTools} capabilities={toolCapabilities} />)
        fireEvent.click(screen.getByRole('button', { name: 'MCP connections' }))
        const dialog = within(screen.getByRole('dialog'))
        expect(await dialog.findByRole('switch', { name: 'Read and search cards' })).toBeChecked()
        expect(dialog.getByText(/all your MCP connections in this workspace/)).toBeVisible()
        expect(dialog.queryByRole('combobox')).not.toBeInTheDocument()
        expect(dialog.getByRole('button', { name: 'Save permissions' })).toBeDisabled()
        expect(api.saveMcpAccess).not.toHaveBeenCalled()
        fireEvent.click(dialog.getByRole('button', { name: 'Revoke access' }))
        await waitFor(() => expect(dialog.getByRole('button', { name: 'Revoke access' })).toBeDisabled())
        expect(api.saveMcpAccess).toHaveBeenCalledExactlyOnceWith(access)
    })

    it('shares a scene boundary only after the owner chooses it and clears it when novel access is removed', async () => {
        const api = service({ ...access, groups: ['novels_read'] })
        const scope = { story_id: 'story', anchor_scene_id: 'scene', reveal_policy: 'through_anchor' as const }
        render(<AssistantMcp api={api} policy={{ ...policy, novel_scope: scope }} capabilities={toolCapabilities} />)
        fireEvent.click(screen.getByRole('button', { name: 'MCP connections' }))
        fireEvent.click(await screen.findByRole('button', { name: 'Share only the selected novel through the chosen scene' }))
        expect(api.saveMcpAccess).not.toHaveBeenCalled()
        fireEvent.click(screen.getByRole('button', { name: 'Save permissions' }))
        await screen.findByText('Permissions saved.')
        expect(api.saveMcpAccess).toHaveBeenCalledWith({ ...access, groups: ['novels_read'], novel_scope: scope })
        fireEvent.click(screen.getByRole('switch', { name: 'Read and search novels' }))
        fireEvent.click(screen.getByRole('button', { name: 'Save permissions' }))
        await screen.findByText('Permissions saved.')
        expect(api.saveMcpAccess).toHaveBeenLastCalledWith({ ...access, version: 1 })
    })

    it('explains previous differences and lets the owner save the common selection explicitly', async () => {
        const previous: McpAccess = { ...access, mixed: true, groups: ['cards_read'] }
        const api = service(previous)
        render(<AssistantMcp api={api} policy={policy} capabilities={toolCapabilities} />)
        fireEvent.click(screen.getByRole('button', { name: 'MCP connections' }))
        await screen.findByText('No changes to review.')
        fireEvent.click(screen.getByRole('radio', { name: 'Permissions' }))
        const warning = await screen.findByText(/Your connections have different permissions/)
        expect(screen.getByRole('switch', { name: 'Read and search cards' })).toBeChecked()
        expect(screen.getByRole('switch', { name: 'Create and edit cards' })).not.toBeChecked()
        expect(api.saveMcpAccess).not.toHaveBeenCalled()
        fireEvent.click(screen.getByRole('button', { name: 'Save permissions' }))
        await screen.findByText('Permissions saved.')
        expect(api.saveMcpAccess).toHaveBeenCalledExactlyOnceWith(previous)
        expect(warning).not.toBeInTheDocument()
    })

    it('shares only the selected groups, requires reads for editing, and revokes with the latest version', async () => {
        const api = service()
        render(<AssistantMcp api={api} policy={policy} capabilities={toolCapabilities} />)
        expect(api.getMcpAccess).not.toHaveBeenCalled()
        fireEvent.click(screen.getByRole('button', { name: 'MCP connections' }))
        const dialog = within(screen.getByRole('dialog'))
        expect(await dialog.findAllByRole('switch')).toHaveLength(13)
        const edit = dialog.getByRole('switch', { name: 'Create and edit cards' })
        expect(edit).toBeDisabled()
        fireEvent.click(dialog.getByRole('switch', { name: 'Read and search cards' }))
        fireEvent.click(edit)
        fireEvent.click(dialog.getByRole('button', { name: 'Save permissions' }))
        await waitFor(() => expect(api.saveMcpAccess).toHaveBeenCalledWith({ ...access, groups: ['cards_read', 'cards_edit'] }))
        await dialog.findByText('No changes to review.')
        fireEvent.click(dialog.getByRole('radio', { name: 'Permissions' }))
        fireEvent.click(dialog.getByRole('button', { name: 'Revoke access' }))
        await waitFor(() => expect(api.saveMcpAccess).toHaveBeenLastCalledWith({ ...access, version: 1 }))
    })

    it('says after a save how a connected app gets the new tools, and that saving again does not do it', async () => {
        const api = service()
        render(<AssistantMcp api={api} policy={allSourceTools} capabilities={toolCapabilities} />)
        fireEvent.click(screen.getByRole('button', { name: 'MCP connections' }))
        const dialog = within(screen.getByRole('dialog'))
        fireEvent.click(await dialog.findByRole('switch', { name: 'Read and search cards' }))
        expect(dialog.queryByText(/keep the list of tools/)).not.toBeInTheDocument()
        fireEvent.click(dialog.getByRole('button', { name: 'Save permissions' }))
        const saved = await dialog.findByRole('status')
        expect(saved).toHaveTextContent('Permissions saved.')
        expect(saved).toHaveTextContent('refresh its tools, reconnect it or start a new session in that app')
        expect(saved).toHaveTextContent('Saving again does not update the app, and it discards the open proposals.')
        // The next edit starts a new change: the notice of the last save leaves.
        fireEvent.click(dialog.getByRole('switch', { name: 'Read and search cards' }))
        expect(dialog.queryByRole('status')).not.toBeInTheDocument()
        expect(api.saveMcpAccess).toHaveBeenCalledTimes(1)
    })

    it('shares collection tools only on top of card reading and drops what depends on a removed group', async () => {
        const api = service()
        render(<AssistantMcp api={api} policy={allSourceTools} capabilities={toolCapabilities} />)
        fireEvent.click(screen.getByRole('button', { name: 'MCP connections' }))
        const dialog = within(screen.getByRole('dialog'))
        const collections = within(await dialog.findByRole('region', { name: 'Collections' }))
        const cards = dialog.getByRole('switch', { name: 'Read and search cards' })
        const read = collections.getByRole('switch', { name: 'Read collections' })
        const edit = collections.getByRole('switch', { name: 'Create and edit collections' })
        const organize = collections.getByRole('switch', { name: 'Organize cards in collections' })
        expect(read).toBeDisabled()
        fireEvent.click(cards)
        fireEvent.click(read)
        fireEvent.click(edit)
        fireEvent.click(organize)
        fireEvent.click(cards)
        for (const group of [read, edit, organize]) expect(group).not.toBeChecked()
        fireEvent.click(cards)
        fireEvent.click(read)
        fireEvent.click(organize)
        fireEvent.click(dialog.getByRole('button', { name: 'Save permissions' }))
        await waitFor(() => expect(api.saveMcpAccess).toHaveBeenCalledWith(
            { ...access, groups: ['cards_read', 'collections_read', 'collection_members_edit'] }))
        await dialog.findByText('Permissions saved.')
        // Organizing waits for review like any other change.
        await dialog.findByText('No changes to review.')
        expect(api.listMcpOperations).toHaveBeenCalled()
    })

    it('keeps accepting off until the owner shares it with an edit permission', async () => {
        const api = service()
        render(<AssistantMcp api={api} policy={allSourceTools} capabilities={toolCapabilities} />)
        fireEvent.click(screen.getByRole('button', { name: 'MCP connections' }))
        const dialog = within(screen.getByRole('dialog'))
        const section = within(await dialog.findByRole('region', { name: 'Accept changes' }))
        const accept = section.getByRole('switch', { name: 'Accept its own changes' })
        expect(accept).not.toBeChecked()
        expect(accept).toBeDisabled()
        expect(section.getByText('Share an edit permission first.')).toBeVisible()
        expect(section.getByText(/Accepting never publishes a card/)).toBeVisible()
        fireEvent.click(dialog.getByRole('switch', { name: 'Read and search cards' }))
        fireEvent.click(dialog.getByRole('switch', { name: 'Read collections' }))
        fireEvent.click(dialog.getByRole('switch', { name: 'Create and edit collections' }))
        fireEvent.click(accept)
        // Removing the last edit permission also stops accepting.
        fireEvent.click(dialog.getByRole('switch', { name: 'Read collections' }))
        expect(accept).not.toBeChecked()
        fireEvent.click(dialog.getByRole('switch', { name: 'Read collections' }))
        fireEvent.click(dialog.getByRole('switch', { name: 'Create and edit collections' }))
        fireEvent.click(accept)
        fireEvent.click(dialog.getByRole('button', { name: 'Save permissions' }))
        await waitFor(() => expect(api.saveMcpAccess).toHaveBeenCalledWith(
            { ...access, groups: ['cards_read', 'collections_read', 'collections_edit', 'changes_accept'] }))
    })

    it('reviews collection changes and shows who accepted them and until when', async () => {
        const staged: McpOperation = {
            group: 'collection_members_edit', action: 'move', preparation_id: 'move', state: 'pending', review_hash: 'd'.repeat(64),
            title: 'Heroes', target: { kind: 'collection', id: '00000000-0000-4000-8000-000000000001' },
            expires_at: '2026-12-25T18:00:00+00:00',
            changes: [{ op: 'move', id: 'mara', field: 'character',
                before: { card: 'Mara', collection: 'Villains' }, after: { card: 'Mara', collection: 'Heroes' } }],
        }
        const byApp: McpOperation = { ...staged, preparation_id: 'app', title: 'By app', review_hash: 'e'.repeat(64),
            state: 'approved', decided_by: 'app' }
        const api = service({ ...access, groups: ['cards_read', 'collections_read', 'collection_members_edit'] }, [staged, byApp])
        render(<AssistantMcp api={api} policy={allSourceTools} capabilities={toolCapabilities} />)
        fireEvent.click(screen.getByRole('button', { name: 'MCP connections' }))
        const first = within((await screen.findByRole('heading', { name: 'Heroes' })).closest('article')!)
        expect(first.getByText('mw_collection_members_edit')).toBeVisible()
        expect(first.getByText('Move cards between collections')).toBeVisible()
        expect(first.getByText(/only reorganizes your collections/)).toBeVisible()
        expect(first.getByText(/Valid until/)).toBeVisible()
        expect(first.getByText(/Villains/)).toBeVisible()
        expect(screen.queryByRole('heading', { name: 'By app' })).toBeNull()
        expect(screen.getByText(/Approving saves this change to the workspace/)).toBeVisible()
        fireEvent.click(first.getByRole('button', { name: 'Approve and save' }))
        await screen.findByText('Approved and saved to this workspace.')
        expect(screen.queryByRole('heading', { name: 'Heroes' })).toBeNull()
        expect(api.decideMcpOperation).toHaveBeenCalledWith(staged, true, false)
        fireEvent.click(screen.getByRole('button', { name: 'All open' }))
        const second = within((await screen.findByRole('heading', { name: 'By app' })).closest('article')!)
        expect(second.getByText(/Approved · Not saved/)).toBeVisible()
        fireEvent.click(second.getByRole('button', { name: 'Review' }))
        expect(second.getByText(/Accepted by the connected app and not saved yet/)).toBeVisible()
        expect(second.queryByRole('button', { name: 'Approve and save' })).toBeNull()
        expect(second.getByRole('button', { name: 'Save now' })).toBeEnabled()
        fireEvent.click(second.getByRole('button', { name: 'Withdraw approval' }))
        await screen.findByText(/Proposal rejected/)
        expect(api.decideMcpOperation).toHaveBeenLastCalledWith(byApp, false, false)
    })

    it('shares resource creation only on top of resource reading and never offers editing or deleting', async () => {
        const reading = { ...allSourceTools, toolsets: { ...allSourceTools.toolsets, resources_read: true } }
        const api = service()
        render(<AssistantMcp api={api} policy={reading} capabilities={toolCapabilities} />)
        fireEvent.click(screen.getByRole('button', { name: 'MCP connections' }))
        const dialog = within(screen.getByRole('dialog'))
        const section = within(await dialog.findByRole('region', { name: 'Resources' }))
        const create = section.getByRole('switch', { name: 'Create resources' })
        expect(section.getByText(/Apps never edit or delete resources/)).toBeVisible()
        expect(create).toBeDisabled()
        expect(section.getByText('Share read access first.')).toBeVisible()
        fireEvent.click(section.getByRole('button', { name: /Create resources · 6 MCP actions/ }))
        expect(section.getByText('mw_resources_create')).toBeVisible()
        expect(section.getByText('context · create · list · status · apply · cancel')).toBeVisible()
        const read = dialog.getByRole('switch', { name: 'Read saved resources' })
        fireEvent.click(read)
        fireEvent.click(create)
        // Removing reading also removes creating.
        fireEvent.click(read)
        expect(create).not.toBeChecked()
        fireEvent.click(read)
        fireEvent.click(create)
        fireEvent.click(dialog.getByRole('button', { name: 'Save permissions' }))
        await waitFor(() => expect(api.saveMcpAccess).toHaveBeenCalledWith(
            { ...access, groups: ['resources_read', 'resources_create'] }))
    })

    it('explains that resource creation follows resource reading in Assistant', async () => {
        render(<AssistantMcp api={service()} policy={allSourceTools} capabilities={toolCapabilities} />)
        fireEvent.click(screen.getByRole('button', { name: 'MCP connections' }))
        const section = within(await screen.findByRole('region', { name: 'Resources' }))
        expect(section.getByRole('switch', { name: 'Create resources' })).toBeDisabled()
        expect(section.getByText('Turn on Read saved resources in Assistant first.')).toBeVisible()
    })

    it('shows a proposed resource as text, reads it only on request and saves it on approval', async () => {
        const text = '# Port Ashfall\n\n<img src="https://tracker.example/x.png"> The harbor freezes.\n'
        const staged: McpOperation = {
            group: 'resources_create', action: 'create', preparation_id: 'resource', state: 'pending',
            review_hash: 'f'.repeat(64), title: 'Port Ashfall history', target: { kind: 'resource', id: null },
            changes: [
                { field: 'title', before: null, after: 'Port Ashfall history' },
                { field: 'file_name', before: null, after: 'port-ashfall.md' },
                { field: 'triggers', before: null, after: ['Tide Guild'] },
                { field: 'source', before: null, after: { type: 'url', url: 'https://example.com/wiki' } },
                { field: 'content', before: null, after: { file_type: 'md', characters: text.length,
                    bytes: text.length, sha256: 'a'.repeat(64) } },
            ],
        }
        const api = service({ ...access, groups: ['resources_read', 'resources_create'] }, [staged])
        api.getMcpResourcePreview.mockResolvedValue(text)
        const reading = { ...allSourceTools, toolsets: { ...allSourceTools.toolsets, resources_read: true } }
        render(<AssistantMcp api={api} policy={reading} capabilities={toolCapabilities} />)
        fireEvent.click(screen.getByRole('button', { name: 'MCP connections' }))
        const card = within((await screen.findByRole('heading', { name: 'Port Ashfall history' })).closest('article')!)
        expect(card.getByText('mw_resources_create')).toBeVisible()
        expect(card.getByText('Create a resource')).toBeVisible()
        expect(card.getByText(/saves a new resource in Resources/)).toBeVisible()
        expect(card.getByText(/port-ashfall\.md/)).toBeVisible()
        expect(card.getByText('https://example.com/wiki')).toBeVisible()
        expect(card.getByText('Tide Guild')).toBeVisible()
        expect(api.getMcpResourcePreview).not.toHaveBeenCalled()
        fireEvent.click(card.getByRole('button', { name: 'Read the full text' }))
        const shown = await card.findByLabelText('Proposed resource text')
        // The app's text is shown as text: nothing in it is rendered or fetched.
        expect(shown.textContent).toBe(text)
        expect(shown.querySelector('img')).toBeNull()
        expect(api.getMcpResourcePreview).toHaveBeenCalledWith(staged)
        fireEvent.click(card.getByRole('button', { name: 'Approve and save' }))
        await screen.findByText('Approved and saved to this workspace.')
        expect(api.decideMcpOperation).toHaveBeenCalledWith(staged, true, false)
    })

    it('saves a change that was accepted and never applied, without asking for its confirmation again', async () => {
        const left: McpOperation = {
            group: 'lorebooks_edit', action: 'propose', preparation_id: 'left', state: 'approved', decided_by: 'author',
            review_hash: '9'.repeat(64), title: 'Tide records', target: { kind: 'lorebook', id: 'tide' },
            changes: [{ op: 'delete', id: 'entry', before: 'Old notes', after: null }],
        }
        const api = service({ ...access, groups: ['lorebooks_read', 'lorebooks_edit'] }, [left])
        render(<AssistantMcp api={api} policy={policy} capabilities={toolCapabilities} />)
        fireEvent.click(screen.getByRole('button', { name: 'MCP connections' }))
        await screen.findByText('No changes to review.')
        fireEvent.click(screen.getByRole('button', { name: 'All open' }))
        expect(await screen.findByText(/Approved but not saved yet/)).toBeVisible()
        expect(screen.queryByRole('switch', { name: 'I confirm the listed deletions' })).toBeNull()
        fireEvent.click(screen.getByRole('button', { name: 'Save now' }))
        await screen.findByText('Approved and saved to this workspace.')
        expect(api.decideMcpOperation).toHaveBeenCalledExactlyOnceWith(left, true, false)
        expect(screen.queryByRole('heading', { name: 'Tide records' })).toBeNull()
    })

    it('keeps a change in the queue when an older server only records the approval', async () => {
        const staged: McpOperation = {
            group: 'cards_edit', action: 'patch', preparation_id: 'old', state: 'pending', review_hash: '7'.repeat(64),
            title: 'Harbour', target: { kind: 'world', id: 'harbour' }, changes: [{ field: 'name', before: 'Port', after: 'Harbour' }],
        }
        const api = service({ ...access, groups: ['cards_read', 'cards_edit'] }, [staged])
        api.decideMcpOperation.mockResolvedValueOnce({ ...staged, state: 'approved', decided_by: 'author' })
        render(<AssistantMcp api={api} policy={policy} capabilities={toolCapabilities} />)
        fireEvent.click(screen.getByRole('button', { name: 'MCP connections' }))
        fireEvent.click(await screen.findByRole('button', { name: 'All open' }))
        fireEvent.click(await screen.findByRole('button', { name: 'Approve and save' }))
        expect(await screen.findByText(/Approved but not saved yet/)).toBeVisible()
        expect(screen.getByRole('heading', { name: 'Harbour' })).toBeVisible()
    })

    it('explains that collection tools follow card reading in Assistant', async () => {
        const off = { ...allSourceTools, toolsets: { ...allSourceTools.toolsets, cards_read: false } }
        render(<AssistantMcp api={service()} policy={off} capabilities={toolCapabilities} />)
        fireEvent.click(screen.getByRole('button', { name: 'MCP connections' }))
        const collections = within(await screen.findByRole('region', { name: 'Collections' }))
        expect(collections.getByRole('switch', { name: 'Read collections' })).toBeDisabled()
        expect(collections.getAllByText('Turn on Read and search cards in Assistant first.')).toHaveLength(3)
    })

    it('blocks a stale decision until reload and never carries deletion consent into the next review', async () => {
        const deletion: McpOperation = {
            group: 'collections_edit', action: 'delete', preparation_id: 'remove', state: 'pending', review_hash: '3'.repeat(64),
            title: 'Villains', target: { kind: 'collection', id: '00000000-0000-4000-8000-000000000001' },
            changes: [{ op: 'delete', field: 'collection', before: { name: 'Villains', card_count: 9 }, after: null }],
        }
        const api = service({ ...access, groups: ['cards_read','collections_read','collections_edit'] }, [deletion])
        api.decideMcpOperation.mockRejectedValueOnce(new ApiError(409, 'expired'))
        render(<AssistantMcp api={api} policy={policy} capabilities={toolCapabilities} />)
        fireEvent.click(screen.getByRole('button', { name: 'MCP connections' }))
        await screen.findByText(/Your cards stay in the library/)
        fireEvent.click(screen.getByRole('switch', { name: 'I confirm the listed deletions' }))
        fireEvent.click(screen.getByRole('button', { name: 'Approve and save' }))
        await screen.findByText(/Nothing was saved: this proposal expired/)
        expect(screen.getByRole('button', { name: 'Reject' })).toBeDisabled()
        expect(api.decideMcpOperation).toHaveBeenCalledExactlyOnceWith(deletion, true, true)
        fireEvent.click(screen.getByRole('button', { name: 'Collapse' }))
        fireEvent.click(screen.getByRole('button', { name: 'Review' }))
        expect(screen.getByRole('button', { name: 'Reject' })).toBeDisabled()
        expect(screen.getByRole('switch', { name: 'I confirm the listed deletions' })).toBeDisabled()
        api.listMcpOperations.mockRejectedValueOnce(new Error('offline'))
        fireEvent.click(screen.getByRole('button', { name: 'Refresh' }))
        await screen.findByText(/Could not load changes/)
        expect(screen.getByRole('heading', { name: 'Villains' })).toBeVisible()
        expect(screen.getByRole('button', { name: 'Review' })).toBeDisabled()
        expect(screen.queryByRole('button', { name: 'Approve and save' })).toBeNull()
        fireEvent.click(screen.getByRole('button', { name: 'Refresh' }))
        expect(await screen.findByRole('switch', { name: 'I confirm the listed deletions' })).not.toBeChecked()
        expect(screen.getByRole('button', { name: 'Approve and save' })).toBeDisabled()
        expect(screen.getByRole('button', { name: 'Reject' })).toBeEnabled()
    })

    it('requires separate confirmation for the exact deletion and displays untrusted content as text', async () => {
        const change: McpOperation = {
            group: 'lorebooks_edit', preparation_id: 'plan', state: 'pending', review_hash: 'c'.repeat(64),
            target: { kind: 'lorebook', id: 'book' },
            changes: [{ op: 'delete', id: 'entry', title: 'Old notes', before: { content: '<b>Old notes</b>' }, after: null }],
        }
        const api = service({ ...access, groups: ['lorebooks_read', 'lorebooks_edit'] }, [change])
        render(<AssistantMcp api={api} policy={policy} capabilities={toolCapabilities} />)
        fireEvent.click(screen.getByRole('button', { name: 'MCP connections' }))
        const approve = await screen.findByRole('button', { name: 'Approve and save' })
        expect(approve).toBeDisabled()
        expect(screen.getByText(/saved as a draft and leaves the published lorebook intact/)).toBeVisible()
        const row = within(screen.getByText('Deleted entry').closest('li')!)
        expect(row.getByText('<b>Old notes</b>')).toBeVisible()
        expect(row.getByText('No longer there')).toBeVisible()
        // One operation has no part to leave out.
        expect(row.queryByRole('switch')).toBeNull()
        fireEvent.click(screen.getByRole('button', { name: 'Exact changes (JSON)' }))
        expect(JSON.parse(screen.getByLabelText('Exact changes (JSON)').textContent!)).toEqual(change.changes)
        fireEvent.click(screen.getByRole('switch', { name: 'I confirm the listed deletions' }))
        fireEvent.click(approve)
        await screen.findByText('Approved and saved to this workspace.')
        expect(api.decideMcpOperation).toHaveBeenCalledWith(change, true, true)
    })

    it('compares a proposed card edit with what the card says now', async () => {
        const edit: McpOperation = {
            group: 'cards_edit', action: 'patch', preparation_id: 'mara', state: 'pending', review_hash: '4'.repeat(64),
            title: 'Mara', target: { kind: 'character', id: 'mara' },
            changes: [
                { field: 'category', before: [{ name: 'Personality', description: '', attributes: [{ Fear: 'Fog.' }, { Quirks: 'Counts steps.' }] }],
                    after: [{ name: 'Personality', description: '', attributes: [{ Fear: 'Silence.' }, { Quirks: 'Counts steps.' }] }] },
                { field: 'greeting', before: null, after: 'Mind the tide.' },
            ],
        }
        const api = service({ ...access, groups: ['cards_read', 'cards_edit'] }, [edit])
        render(<AssistantMcp api={api} policy={policy} capabilities={toolCapabilities} />)
        fireEvent.click(screen.getByRole('button', { name: 'MCP connections' }))
        const review = within((await screen.findByRole('heading', { name: 'Mara' })).closest('article')!)
        expect(review.getAllByRole('listitem').map(row => row.textContent)).toEqual([
            'First messageBeforeEmptyAfterMind the tide.',
            expect.stringMatching(/^Fear.*BeforeFog\.AfterSilence\.$/),
        ])
        expect(review.getByRole('button', { name: 'Approve and save' })).toBeEnabled()
    })

    it('saves only the lorebook changes the author keeps', async () => {
        const entry = (title: string) => ({ title, entryType: 'place', content: `About ${title}.`, keys: [title.toLowerCase()] })
        const book: McpOperation = {
            group: 'lorebooks_edit', action: 'propose', preparation_id: 'harbor', state: 'pending', review_hash: '5'.repeat(64),
            title: 'Harbor', target: { kind: 'lorebook', id: 'book' },
            changes: [
                { op: 'add', id: 'pier', title: 'Pier', before: null, after: entry('Pier') },
                { op: 'delete', id: 'wreck', title: 'Wreck', before: entry('Wreck'), after: null },
                { field: 'description', before: null, after: 'Everything that floats.' },
            ],
        }
        const api = service({ ...access, groups: ['lorebooks_read', 'lorebooks_edit'] }, [book])
        render(<AssistantMcp api={api} policy={policy} capabilities={toolCapabilities} />)
        fireEvent.click(screen.getByRole('button', { name: 'MCP connections' }))
        const review = within((await screen.findByRole('heading', { name: 'Harbor' })).closest('article')!)
        expect(review.getByText('About Pier.')).toBeVisible()
        // The deletion needs consent, until it is left out.
        expect(review.getByRole('button', { name: 'Approve and save' })).toBeDisabled()
        fireEvent.click(review.getByRole('switch', { name: 'Include: Wreck' }))
        expect(review.queryByRole('switch', { name: 'I confirm the listed deletions' })).toBeNull()
        for (const name of ['Include: Pier', 'Include: Description']) fireEvent.click(review.getByRole('switch', { name }))
        expect(review.getByRole('button', { name: 'Save what I kept' })).toBeDisabled()
        fireEvent.click(review.getByRole('switch', { name: 'Include: Pier' }))
        fireEvent.click(review.getByRole('button', { name: 'Save what I kept' }))
        await screen.findByText('Approved and saved to this workspace.')
        expect(api.decideMcpOperation).toHaveBeenCalledExactlyOnceWith(book, true, false, [0])
    })
})
