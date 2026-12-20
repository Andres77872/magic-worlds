import { act, fireEvent, render, screen, waitFor, within } from '@testing-library/react'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import {
    createWorkspaceTestState,
    OTHER_WORKSPACE_ID,
    TEST_WORKSPACE_ID,
    testWorkspace,
    WorkspaceTestProvider,
    type WorkspaceTestState,
} from '@/shared/hooks/testing/workspaceTestUtils'

const ARCHIVED_ID = '5e6f7a8b-9c0d-4e1f-8a2b-4c5d6e7f8a9b'

const mocks = vi.hoisted(() => ({
    navigate: vi.fn(async () => 'navigated'),
    refreshWorkspaces: vi.fn(async () => undefined),
    createWorkspace: vi.fn(),
    updateWorkspace: vi.fn(),
    archiveWorkspace: vi.fn(),
    restoreWorkspace: vi.fn(),
    deleteWorkspace: vi.fn(),
    listLibraryCards: vi.fn(),
    listCollections: vi.fn(),
}))

vi.mock('@/features/workspaces/useNavigationCoordinator', () => ({
    useNavigationCoordinator: () => ({
        navigate: mocks.navigate,
        switchingTo: null,
        switchFailure: null,
        dismissSwitchFailure: () => {},
        routeStatus: 'ready',
    }),
}))
vi.mock('@/infrastructure/api', async (importOriginal) => ({
    ...(await importOriginal<typeof import('@/infrastructure/api')>()),
    apiService: {
        createWorkspace: mocks.createWorkspace,
        updateWorkspace: mocks.updateWorkspace,
        archiveWorkspace: mocks.archiveWorkspace,
        restoreWorkspace: mocks.restoreWorkspace,
        deleteWorkspace: mocks.deleteWorkspace,
        listLibraryCards: mocks.listLibraryCards,
        listCollections: mocks.listCollections,
    },
}))

import { WorkspaceApiError } from '@/infrastructure/api'
import { NavigationProvider } from '@/app/providers/NavigationProvider'
import { WorkspaceSwitcher } from './WorkspaceSwitcher'

const main = testWorkspace(TEST_WORKSPACE_ID, 'Main library')
const novel = testWorkspace(OTHER_WORKSPACE_ID, 'Novel A', { row_version: 4 })
const old = testWorkspace(ARCHIVED_ID, 'Old campaign', { archived_at: '2026-09-01T00:00:00Z', row_version: 2 })

let state: WorkspaceTestState

function renderSwitcher() {
    return render(
        <WorkspaceTestProvider state={state}>
            <NavigationProvider>
                <WorkspaceSwitcher />
            </NavigationProvider>
        </WorkspaceTestProvider>,
    )
}

function openMenu() {
    fireEvent.click(screen.getByRole('button', { name: 'Switch workspace, current: Main library' }))
    return screen.getByRole('menu', { name: 'Workspaces' })
}

async function openManage() {
    fireEvent.click(within(openMenu()).getByRole('menuitem', { name: 'Manage workspaces' }))
    return screen.findByRole('dialog', { name: 'Workspaces' })
}

describe('WorkspaceSwitcher and workspace management', () => {
    beforeEach(() => {

        vi.clearAllMocks()
        window.history.replaceState(null, '', `#/library?workspace=${TEST_WORKSPACE_ID}`)
        mocks.listLibraryCards.mockResolvedValue({ items: [], total: 12, limit: 1, offset: 0 })
        mocks.listCollections.mockResolvedValue({ items: [{ id: 'x' }, { id: 'y' }] })
        state = createWorkspaceTestState({
            workspaces: [main, novel, old],
            overrides: { refreshWorkspaces: mocks.refreshWorkspaces },
        })
    })

    afterEach(() => vi.unstubAllEnvs())

    it('lists the workspaces in use, leaves archived ones out and switches through the coordinator', () => {
        renderSwitcher()
        const menu = openMenu()
        const active = within(menu).getAllByRole('menuitemradio')
        expect(active.map((item) => item.textContent)).toEqual(['Main libraryDefault', 'Novel A'])
        expect(within(menu).getByRole('menuitemradio', { name: /Main library/ })).toHaveAttribute('aria-checked', 'true')

        fireEvent.click(within(menu).getByRole('menuitemradio', { name: /Novel A/ }))
        expect(mocks.navigate).toHaveBeenCalledWith({
            page: 'library',
            hash: `#/library?workspace=${OTHER_WORKSPACE_ID}`,
            workspace: novel,
        })
    })

    it('keeps the archived workspace that is open in the menu, marked read-only', () => {
        state = createWorkspaceTestState({ workspaces: [main, novel, old], selectedWorkspaceId: ARCHIVED_ID })
        renderSwitcher()
        fireEvent.click(screen.getByRole('button', { name: 'Switch workspace, current: Old campaign' }))
        const rows = within(screen.getByRole('menu', { name: 'Workspaces' })).getAllByRole('menuitemradio')
        expect(rows.map((item) => item.textContent)).toEqual(['Main libraryDefault', 'Novel A', 'Old campaignRead-only'])
    })

    it('renders the workspace switcher without any temporary workspace permission', () => {
        state = createWorkspaceTestState({ workspaces: [main, novel] })
        renderSwitcher()
        expect(screen.getByRole('button', { name: /Switch workspace/ })).toBeInTheDocument()
    })

    it('explains why the default workspace cannot be archived or deleted', async () => {
        renderSwitcher()
        const dialog = await openManage()
        expect(within(dialog).getByRole('button', { name: 'Archive: Main library' })).toBeDisabled()
        expect(within(dialog).getByRole('button', { name: 'Delete: Main library' })).toBeDisabled()
        expect(within(dialog).getByText('The default workspace can’t be archived or deleted. It keeps your library available.')).toBeInTheDocument()
        expect(within(dialog).getByRole('button', { name: 'Archive: Novel A' })).toBeEnabled()
        expect(within(dialog).getByRole('button', { name: 'Delete: Novel A' })).toBeEnabled()
    })

    it('lists archived workspaces in the profile, not in the manage dialog', async () => {
        renderSwitcher()
        const dialog = await openManage()
        expect(within(dialog).queryByText('Old campaign')).not.toBeInTheDocument()
        expect(within(dialog).getByText('1 archived workspace')).toBeInTheDocument()

        fireEvent.click(within(dialog).getByRole('button', { name: 'View archived' }))
        expect(mocks.navigate).toHaveBeenCalledWith({ page: 'profile', hash: '#/profile?tab=archived' })
        expect(screen.queryByRole('dialog', { name: 'Workspaces' })).not.toBeInTheDocument()
    })

    it('deletes a workspace once the start of its name is typed, with its version', async () => {
        mocks.deleteWorkspace.mockResolvedValue(undefined)
        renderSwitcher()
        const manage = await openManage()
        fireEvent.click(within(manage).getByRole('button', { name: 'Delete: Novel A' }))

        const confirm = await screen.findByRole('dialog', { name: 'Delete Novel A?' })
        const submit = within(confirm).getByRole('button', { name: 'Delete workspace' })
        expect(submit).toBeDisabled()
        fireEvent.change(within(confirm).getByLabelText('Confirmation text'), { target: { value: 'Novel' } })
        expect(submit).toBeDisabled()
        expect(mocks.deleteWorkspace).not.toHaveBeenCalled()

        fireEvent.change(within(confirm).getByLabelText('Confirmation text'), { target: { value: 'Novel A' } })
        await act(async () => {
            fireEvent.click(submit)
        })
        expect(mocks.deleteWorkspace).toHaveBeenCalledWith(OTHER_WORKSPACE_ID, 4)
        // Another workspace was deleted: this tab stays where it is.
        expect(mocks.navigate).not.toHaveBeenCalled()
        expect(mocks.refreshWorkspaces).toHaveBeenCalled()
        const dialog = await screen.findByRole('dialog', { name: 'Workspaces' })
        expect(within(dialog).getByText('Novel A was deleted.')).toBeInTheDocument()
    })

    it('keeps the delete dialog open and says why when a call is live', async () => {
        mocks.deleteWorkspace.mockRejectedValueOnce(new WorkspaceApiError(409, 'call', { code: 'WORKSPACE_ACTIVE_CALL' }))
        renderSwitcher()
        const manage = await openManage()
        fireEvent.click(within(manage).getByRole('button', { name: 'Delete: Novel A' }))
        const confirm = await screen.findByRole('dialog', { name: 'Delete Novel A?' })
        fireEvent.change(within(confirm).getByLabelText('Confirmation text'), { target: { value: 'novel a' } })
        await act(async () => {
            fireEvent.click(within(confirm).getByRole('button', { name: 'Delete workspace' }))
        })
        expect(within(confirm).getByRole('alert')).toHaveTextContent('End the active call in this workspace before deleting it.')
    })

    it('leaves the open workspace for the default one before deleting it', async () => {
        const order: string[] = []
        mocks.navigate.mockImplementationOnce(async () => {
            order.push('navigate')
            return 'navigated'
        })
        mocks.deleteWorkspace.mockImplementationOnce(async () => {
            order.push('delete')
        })
        window.history.replaceState(null, '', `#/library?workspace=${OTHER_WORKSPACE_ID}`)
        state = createWorkspaceTestState({
            workspaces: [main, novel, old],
            selectedWorkspaceId: OTHER_WORKSPACE_ID,
            overrides: { refreshWorkspaces: mocks.refreshWorkspaces },
        })
        renderSwitcher()
        fireEvent.click(screen.getByRole('button', { name: 'Switch workspace, current: Novel A' }))
        fireEvent.click(within(screen.getByRole('menu', { name: 'Workspaces' })).getByRole('menuitem', { name: 'Manage workspaces' }))
        const manage = await screen.findByRole('dialog', { name: 'Workspaces' })
        fireEvent.click(within(manage).getByRole('button', { name: 'Delete: Novel A' }))
        const confirm = await screen.findByRole('dialog', { name: 'Delete Novel A?' })
        fireEvent.change(within(confirm).getByLabelText('Confirmation text'), { target: { value: 'Novel A' } })
        await act(async () => {
            fireEvent.click(within(confirm).getByRole('button', { name: 'Delete workspace' }))
        })
        expect(mocks.navigate).toHaveBeenCalledWith({ page: 'library', hash: `#/library?workspace=${TEST_WORKSPACE_ID}`, workspace: main })
        expect(order).toEqual(['navigate', 'delete'])
    })

    it('deletes nothing when the open workspace could not be left', async () => {
        mocks.navigate.mockResolvedValueOnce('cancelled')
        window.history.replaceState(null, '', `#/library?workspace=${OTHER_WORKSPACE_ID}`)
        state = createWorkspaceTestState({ workspaces: [main, novel], selectedWorkspaceId: OTHER_WORKSPACE_ID })
        renderSwitcher()
        fireEvent.click(screen.getByRole('button', { name: 'Switch workspace, current: Novel A' }))
        fireEvent.click(within(screen.getByRole('menu', { name: 'Workspaces' })).getByRole('menuitem', { name: 'Manage workspaces' }))
        const manage = await screen.findByRole('dialog', { name: 'Workspaces' })
        fireEvent.click(within(manage).getByRole('button', { name: 'Delete: Novel A' }))
        const confirm = await screen.findByRole('dialog', { name: 'Delete Novel A?' })
        fireEvent.change(within(confirm).getByLabelText('Confirmation text'), { target: { value: 'Novel A' } })
        await act(async () => {
            fireEvent.click(within(confirm).getByRole('button', { name: 'Delete workspace' }))
        })
        expect(mocks.deleteWorkspace).not.toHaveBeenCalled()
        expect(within(confirm).getByRole('alert')).toHaveTextContent('You’re still in this workspace, so it was not deleted.')
    })

    it('archives with the workspace version and reports an active call', async () => {
        mocks.archiveWorkspace.mockRejectedValueOnce(new WorkspaceApiError(409, 'call', { code: 'WORKSPACE_ACTIVE_CALL' }))
        renderSwitcher()
        let dialog = await openManage()
        fireEvent.click(within(dialog).getByRole('button', { name: 'Archive: Novel A' }))
        expect(await screen.findByText(/It leaves the workspace menu and becomes read-only\. Nothing is deleted\./)).toBeInTheDocument()
        await act(async () => {
            fireEvent.click(screen.getByRole('button', { name: 'Archive' }))
        })
        expect(mocks.archiveWorkspace).toHaveBeenCalledWith(OTHER_WORKSPACE_ID, 4)
        dialog = await screen.findByRole('dialog', { name: 'Workspaces' })
        expect(within(dialog).getByText('End the active call in this workspace before archiving it.')).toBeInTheDocument()
    })

    it('edits with If-Match, shows a content summary, and reloads on a version conflict', async () => {
        mocks.updateWorkspace.mockRejectedValueOnce(new WorkspaceApiError(412, 'changed', { code: 'WORKSPACE_VERSION_CONFLICT' }))
        renderSwitcher()
        const manage = await openManage()
        fireEvent.click(within(manage).getByRole('button', { name: 'Edit: Novel A' }))
        const form = await screen.findByRole('dialog', { name: 'Edit workspace' })
        await waitFor(() => expect(mocks.listLibraryCards).toHaveBeenCalledWith(OTHER_WORKSPACE_ID, { limit: 1 }))
        expect(await within(form).findByText(/12 cards/)).toBeInTheDocument()

        fireEvent.change(within(form).getByLabelText('Name'), { target: { value: 'Novel B' } })
        await act(async () => {
            fireEvent.click(within(form).getByRole('button', { name: 'Save' }))
        })
        expect(mocks.updateWorkspace).toHaveBeenCalledWith(OTHER_WORKSPACE_ID, 4, { name: 'Novel B', description: null, preferred_use: 'library' })
        expect(within(form).getByText('This workspace changed elsewhere. It was reloaded; review it and try again.')).toBeInTheDocument()
        expect(mocks.refreshWorkspaces).toHaveBeenCalled()
    })

    it('creates a workspace and opens it at its preferred landing page', async () => {
        const created = testWorkspace('6f7a8b9c-0d1e-4f2a-9b3c-5d6e7f8a9b0c', 'Novel C')
        mocks.createWorkspace.mockResolvedValue(created)
        renderSwitcher()
        fireEvent.click(within(openMenu()).getByRole('menuitem', { name: 'Create workspace' }))
        const form = await screen.findByRole('dialog', { name: 'Create workspace' })
        fireEvent.change(within(form).getByLabelText('Name'), { target: { value: 'Novel C' } })
        await act(async () => {
            fireEvent.click(within(form).getByRole('button', { name: 'Create workspace' }))
        })
        expect(mocks.createWorkspace).toHaveBeenCalledWith({ name: 'Novel C', description: null, preferred_use: 'library' })
        // The body never names an organization or workspace id.
        expect(mocks.createWorkspace.mock.calls[0][0]).not.toHaveProperty('workspace_id')
        await waitFor(() => expect(mocks.navigate).toHaveBeenCalledWith({ page: 'library', hash: undefined, workspace: created }))
    })
})
