/** A connected app's change, reviewed from the editor that has the card open. */
import { act, fireEvent, render, screen, waitFor, within } from '@testing-library/react'
import { beforeEach, describe, expect, it, vi } from 'vitest'
import { createWorkspaceTestState, TEST_WORKSPACE_ID, type WorkspaceTestState } from '@/shared/hooks/testing/workspaceTestUtils'
import { setTestFeatureFlags } from '@/shared/hooks/testing/featureFlagTestUtils'
import type { McpOperation } from '@/shared/types/appAssistantTools.types'

const mocks = vi.hoisted(() => ({
    workspace: null as unknown as WorkspaceTestState,
    withWorkspace: vi.fn(),
    listMcpOperations: vi.fn(),
    decideMcpOperation: vi.fn(),
    getCardDraft: vi.fn(),
    saveCardDraft: vi.fn(),
    editingWorld: { id: 'glass', name: 'Glass', type: '', description: 'A desert of black glass.', triggers: [], category: [] } as Record<string, unknown>,
}))
vi.mock('@/app/hooks', () => ({
    useNavigation: () => ({ setPage: vi.fn(), goBack: vi.fn(), cardEdit: null, currentHash: '', replaceHash: vi.fn(), registerNavigationInterceptor: () => () => {} }),
    useData: () => ({ editingWorld: mocks.editingWorld, setEditingWorld: vi.fn(), loadData: vi.fn() }),
    useAuth: () => ({ isAuthenticated: true, openLoginModal: vi.fn(), userHash: null }),
    useBackgroundTasks: () => ({ tasks: [], registerThemeSongJob: vi.fn() }),
}))
vi.mock('@/app/hooks/useWorkspace', () => ({ useWorkspace: () => mocks.workspace.value() }))
vi.mock('@/infrastructure/api', () => ({
    NOTIFICATIONS_CHANGED_EVENT: 'notifications:changed',
    ApiError: class ApiError extends Error { status = 0 },
    resolveMediaUrl: (url?: string | null) => url ?? undefined,
    isProtectedMediaUrl: () => false,
    isWorkspaceApiError: () => false,
    apiService: {
        withWorkspace: mocks.withWorkspace,
        listMcpOperations: mocks.listMcpOperations,
        decideMcpOperation: mocks.decideMcpOperation,
        getCardDraft: mocks.getCardDraft,
        saveCardDraft: mocks.saveCardDraft,
        listCardVersions: vi.fn().mockResolvedValue({ items: [] }),
        listThemeSongs: vi.fn().mockResolvedValue({ items: [] }),
        getThemeSongModels: vi.fn(async () => (await import('@/features/musicModels/musicModelFixtures')).musicModelList),
        getImageProfiles: vi.fn(async () => ({ items: [], system_default_profile_id: null, user_default_profile_id: null, effective_default_profile_id: null })),
    },
}))

import { apiService } from '@/infrastructure/api'
import { WorldCreator } from './WorldCreator'

const conflict = (text: string) => [{ name: 'Conflict', description: '', attributes: [{ 'Active Conflict': text }] }]
const text = 'A desert of black glass.'
const saved = { ...mocks.editingWorld, description: text, is_draft: false, latest_version_number: 1, draft_stamp: 'first' }
const after = { ...saved, is_draft: true, draft_stamp: 'second', description: 'A desert of black glass that hums at noon.', category: conflict('The hum is getting louder.') }
const change: McpOperation = {
    preparation_id: 'hum', group: 'cards_edit', action: 'patch', state: 'pending', review_hash: 'a'.repeat(64), title: 'Glass', target: { kind: 'world', id: 'glass' },
    changes: [{ field: 'description', before: text, after: after.description }, { field: 'category', before: [], after: after.category }],
}
const image: McpOperation = {
    ...change, action: 'stage_image', target: { kind: 'persona', id: 'glass' },
    changes: [{ field: 'chara_studio_draft', before: null, after: { template: 'portrait', sha256: 'b'.repeat(64), width: 1024, height: 1024 } }],
}
const description = () => screen.getByRole<HTMLTextAreaElement>('textbox', { name: /^description/i })
const review = async () => {
    fireEvent.click(await screen.findByRole('button', { name: 'Review' }))
    return within(await screen.findByRole('dialog', { name: 'Review MCP change' }))
}
/** The author approves it: the server saves it in the draft, and nothing waits any more. */
async function approve() {
    const drawer = await review()
    fireEvent.click(await drawer.findByRole('button', { name: 'Approve and save' }))
    await drawer.findByText('Approved and saved to this workspace.')
    fireEvent.click(drawer.getByRole('button', { name: /back/i }))
}

describe('a connected app changes the card that is open', () => {
    beforeEach(() => {
        vi.clearAllMocks()
        sessionStorage.clear()
        setTestFeatureFlags({ appAssistant: true })
        mocks.withWorkspace.mockImplementation((workspaceId: string) => Object.assign(Object.create(apiService), { workspaceScope: { workspaceId, initialCollectionIds: [] } }))
        mocks.workspace = createWorkspaceTestState({ api: mocks.withWorkspace(TEST_WORKSPACE_ID) })
        mocks.getCardDraft.mockResolvedValue(saved)
        mocks.listMcpOperations.mockResolvedValue({ operations: [change], next_cursor: null })
        mocks.decideMcpOperation.mockImplementation(async () => {
            mocks.getCardDraft.mockResolvedValue(after)
            mocks.listMcpOperations.mockResolvedValue({ operations: [], next_cursor: null })
            return 'saved'
        })
    })

    it('says so, and puts the change in the form once the author approves it', async () => {
        render(<WorldCreator />)
        expect(await screen.findByText('A connected app proposes a change to this card.')).toBeVisible()
        expect(mocks.listMcpOperations).toHaveBeenCalledWith(undefined, undefined, { targetId: 'glass' })
        await approve()
        await waitFor(() => expect(description()).toHaveValue(after.description))
        // Coming back to the window reads the queue again: there is nothing left to say.
        act(() => { window.dispatchEvent(new Event('focus')) })
        await waitFor(() => expect(screen.queryByText('A connected app proposes a change to this card.')).toBeNull())
    })

    it('keeps what the author has not saved, with the app’s version beside it', async () => {
        render(<WorldCreator />)
        await screen.findByText('A connected app proposes a change to this card.')
        fireEvent.change(description(), { target: { value: 'A desert I am still thinking about.' } })
        await approve()
        const waiting = within(await screen.findByRole('group', { name: /what the connected app wrote/i }))
        expect(description()).toHaveValue('A desert I am still thinking about.')
        expect(waiting.queryByRole('button', { name: 'Another version' })).toBeNull()
        // Where the author had written nothing, the change is in the form.
        mocks.saveCardDraft.mockImplementation(async (_type: string, _id: string, body: object) => ({ ...after, ...body, draft_stamp: 'third' }))
        fireEvent.click(screen.getByRole('button', { name: /save draft/i }))
        await waitFor(() => expect(mocks.saveCardDraft).toHaveBeenCalled())
        const [, , body, stamp] = mocks.saveCardDraft.mock.calls[0]
        expect(body).toMatchObject({ description: 'A desert I am still thinking about.', category: [expect.objectContaining({ attributes: [{ 'Active Conflict': 'The hum is getting louder.' }] })] })
        // The save names the draft that already has the app's change, so it is not refused.
        expect(stamp).toBe('second')
        fireEvent.click(waiting.getByRole('button', { name: 'Accept' }))
        expect(description()).toHaveValue(after.description)
    })

    it('says the form is behind when the draft cannot be read, and keeps the author’s text', async () => {
        render(<WorldCreator />)
        await screen.findByText('A connected app proposes a change to this card.')
        fireEvent.change(description(), { target: { value: 'A desert I am still thinking about.' } })
        mocks.decideMcpOperation.mockImplementation(async () => {
            mocks.getCardDraft.mockRejectedValue(new Error('offline'))
            return 'saved'
        })
        await approve()
        expect(await screen.findByText(/the form could not read it/i)).toBeVisible()
        expect(description()).toHaveValue('A desert I am still thinking about.')
    })

    it('says nothing when the queue cannot be read, or about an image, which waits in Chara Studio', async () => {
        mocks.listMcpOperations.mockRejectedValueOnce(new Error('offline'))
        render(<WorldCreator />)
        await waitFor(() => expect(mocks.listMcpOperations).toHaveBeenCalledTimes(1))
        expect(screen.queryByRole('button', { name: 'Review' })).toBeNull()
        mocks.listMcpOperations.mockResolvedValue({ operations: [image], next_cursor: null })
        act(() => { window.dispatchEvent(new Event('focus')) })
        await waitFor(() => expect(mocks.listMcpOperations).toHaveBeenCalledTimes(2))
        expect(screen.queryByRole('button', { name: 'Review' })).toBeNull()
    })
})
