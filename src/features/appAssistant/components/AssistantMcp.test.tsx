import { fireEvent, render, screen, waitFor, within } from '@testing-library/react'
import { describe, expect, it, vi } from 'vitest'
import type { McpAccess, McpOperation } from '@/shared/types/appAssistantTools.types'
import { allSourceTools, toolCapabilities } from '../appAssistantTools.fixtures'
import { AssistantMcp } from './AssistantMcp'

const access: McpAccess = { workspace_id: 'first', groups: [], version: 0, novel_scope: null, mixed: false }
const policy = { ...allSourceTools, toolsets: { ...allSourceTools.toolsets, cards_edit: true, lorebooks_edit: true } }

function service(settings: McpAccess = access, operations: McpOperation[] = []) {
    return {
        getMcpAccess: vi.fn().mockResolvedValue(settings),
        saveMcpAccess: vi.fn(async (value: McpAccess) => ({ ...value, version: value.version + 1, mixed: false })),
        listMcpOperations: vi.fn().mockResolvedValue({ operations, next_cursor: null }), decideMcpOperation: vi.fn().mockResolvedValue(undefined),
    }
}

describe('Assistant MCP connections', () => {
    it('shows the MCP name and actions without changing the shared selection', async () => {
        const api = service({ ...access, groups: ['cards_read'] })
        render(<AssistantMcp api={api} policy={policy} capabilities={toolCapabilities} />)
        fireEvent.click(screen.getByRole('button', { name: 'MCP connections' }))
        const dialog = within(screen.getByRole('dialog'))
        const read = await dialog.findByRole('button', { name: /Read and search cards · 4 MCP actions/ })
        const edit = dialog.getByRole('button', { name: /Create and edit cards · 10 MCP actions/ })
        expect(dialog.queryByText('mw_cards_read')).toBeNull()
        fireEvent.click(read)
        expect(dialog.getByText('mw_cards_read')).toBeVisible()
        expect(dialog.getByText('context · search · read · map')).toBeVisible()
        fireEvent.click(edit)
        expect(dialog.getByText('mw_cards_edit')).toBeVisible()
        expect(dialog.getByText(/create · replace · patch/)).toBeVisible()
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
        expect(api.listMcpOperations).toHaveBeenLastCalledWith(expect.any(AbortSignal), 'second')
        fireEvent.click(screen.getByRole('button', { name: 'Reject' }))
        await screen.findByText('No changes left on this page.')
        expect(api.decideMcpOperation).toHaveBeenCalledExactlyOnceWith(second, false, false)
        fireEvent.click(screen.getByRole('button', { name: 'Previous' }))
        expect(await screen.findByRole('heading', { name: 'a' })).toBeVisible()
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
        const warning = await screen.findByText(/Your connections have different permissions/)
        expect(screen.getByRole('switch', { name: 'Read and search cards' })).toBeChecked()
        expect(screen.getByRole('switch', { name: 'Create and edit cards' })).not.toBeChecked()
        await screen.findByText('No changes to review.')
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
        expect(await dialog.findAllByRole('switch')).toHaveLength(11)
        const edit = dialog.getByRole('switch', { name: 'Create and edit cards' })
        expect(edit).toBeDisabled()
        fireEvent.click(dialog.getByRole('switch', { name: 'Read and search cards' }))
        fireEvent.click(edit)
        fireEvent.click(dialog.getByRole('button', { name: 'Save permissions' }))
        await waitFor(() => expect(api.saveMcpAccess).toHaveBeenCalledWith({ ...access, groups: ['cards_read', 'cards_edit'] }))
        await dialog.findByText('No changes to review.')
        fireEvent.click(dialog.getByRole('button', { name: 'Revoke access' }))
        await waitFor(() => expect(api.saveMcpAccess).toHaveBeenLastCalledWith({ ...access, version: 1 }))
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
        // Organizing applies at once, so it leaves nothing to review.
        expect(api.listMcpOperations).not.toHaveBeenCalled()
    })

    it('explains that collection tools follow card reading in Assistant', async () => {
        const off = { ...allSourceTools, toolsets: { ...allSourceTools.toolsets, cards_read: false } }
        render(<AssistantMcp api={service()} policy={off} capabilities={toolCapabilities} />)
        fireEvent.click(screen.getByRole('button', { name: 'MCP connections' }))
        const collections = within(await screen.findByRole('region', { name: 'Collections' }))
        expect(collections.getByRole('switch', { name: 'Read collections' })).toBeDisabled()
        expect(collections.getAllByText('Turn on Read and search cards in Assistant first.')).toHaveLength(3)
    })

    it('requires separate confirmation for the exact deletion and displays untrusted content as text', async () => {
        const change: McpOperation = {
            group: 'lorebooks_edit', preparation_id: 'plan', state: 'pending', review_hash: 'c'.repeat(64),
            target: { kind: 'lorebook', id: 'book' },
            changes: [{ op: 'delete', id: 'entry', before: '<b>Old notes</b>', after: null }],
        }
        const api = service({ ...access, groups: ['lorebooks_read', 'lorebooks_edit'] }, [change])
        render(<AssistantMcp api={api} policy={policy} capabilities={toolCapabilities} />)
        fireEvent.click(screen.getByRole('button', { name: 'MCP connections' }))
        const approve = await screen.findByRole('button', { name: 'Approve changes' })
        expect(approve).toBeDisabled()
        expect(screen.getByText(/<b>Old notes<\/b>/)).toBeVisible()
        fireEvent.click(screen.getByRole('switch', { name: 'I confirm the listed deletions' }))
        fireEvent.click(approve)
        await screen.findByText(/Approved\./)
        expect(api.decideMcpOperation).toHaveBeenCalledWith(change, true, true)
    })
})
