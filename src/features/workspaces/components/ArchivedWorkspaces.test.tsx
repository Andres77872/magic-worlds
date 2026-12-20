import { act, fireEvent, render, screen, within } from '@testing-library/react'
import { beforeEach, describe, expect, it, vi } from 'vitest'
import {
    createWorkspaceTestState,
    OTHER_WORKSPACE_ID,
    TEST_WORKSPACE_ID,
    testWorkspace,
    WorkspaceTestProvider,
    type WorkspaceTestState,
} from '@/shared/hooks/testing/workspaceTestUtils'

const ARCHIVED_ID = '5e6f7a8b-9c0d-4e1f-8a2b-4c5d6e7f8a9b'
const LONG_ID = '6f7a8b9c-0d1e-4f2a-9b3c-5d6e7f8a9b0c'

const mocks = vi.hoisted(() => ({
    navigate: vi.fn(async () => 'navigated'),
    refreshWorkspaces: vi.fn(async () => undefined),
    restoreWorkspace: vi.fn(),
    deleteWorkspace: vi.fn(),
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
        restoreWorkspace: mocks.restoreWorkspace,
        deleteWorkspace: mocks.deleteWorkspace,
    },
}))

import { WorkspaceApiError } from '@/infrastructure/api'
import { NavigationProvider } from '@/app/providers/NavigationProvider'
import { ArchivedWorkspaces } from './ArchivedWorkspaces'

const main = testWorkspace(TEST_WORKSPACE_ID, 'Main library')
const novel = testWorkspace(OTHER_WORKSPACE_ID, 'Novel A')
const old = testWorkspace(ARCHIVED_ID, 'Old campaign', { archived_at: '2026-09-01T00:00:00Z', row_version: 2 })
const long = testWorkspace(LONG_ID, 'The Long Road to the Northern Citadel and Back', {
    archived_at: '2026-09-02T00:00:00Z',
    row_version: 7,
})

let state: WorkspaceTestState

function renderSection() {
    return render(
        <WorkspaceTestProvider state={state}>
            <NavigationProvider>
                <ArchivedWorkspaces />
            </NavigationProvider>
        </WorkspaceTestProvider>,
    )
}

describe('Archived workspaces in the profile', () => {
    beforeEach(() => {
        vi.clearAllMocks()
        window.history.replaceState(null, '', '#/profile?tab=archived')
        state = createWorkspaceTestState({
            workspaces: [main, novel, old, long],
            overrides: { refreshWorkspaces: mocks.refreshWorkspaces },
        })
    })

    it('lists only the archived workspaces', () => {
        renderSection()
        expect(screen.getAllByRole('listitem').map((row) => within(row).getByText(/Old campaign|The Long Road/).textContent))
            .toEqual(['Old campaign', 'The Long Road to the Northern Citadel and Back'])
        expect(screen.queryByText('Novel A')).not.toBeInTheDocument()
        expect(screen.queryByText('Main library')).not.toBeInTheDocument()
    })

    it('says so when nothing is archived', () => {
        state = createWorkspaceTestState({ workspaces: [main, novel] })
        renderSection()
        expect(screen.getByText('No archived workspaces.')).toBeInTheDocument()
    })

    it('restores a workspace with its version', async () => {
        mocks.restoreWorkspace.mockResolvedValue({ ...old, archived_at: null, row_version: 3 })
        renderSection()
        await act(async () => {
            fireEvent.click(screen.getByRole('button', { name: 'Restore: Old campaign' }))
        })
        expect(mocks.restoreWorkspace).toHaveBeenCalledWith(ARCHIVED_ID, 2)
        expect(await screen.findByText('Old campaign was restored.')).toBeInTheDocument()
        expect(mocks.refreshWorkspaces).toHaveBeenCalled()
    })

    it('opens an archived workspace read-only through the coordinator', () => {
        renderSection()
        fireEvent.click(screen.getByRole('button', { name: 'Open read-only: The Long Road to the Northern Citadel and Back' }))
        expect(mocks.navigate).toHaveBeenCalledWith({ page: 'library', workspace: long })
    })

    it('asks for the first 30 characters of a long name before deleting', async () => {
        mocks.deleteWorkspace.mockResolvedValue(undefined)
        renderSection()
        fireEvent.click(screen.getByRole('button', { name: 'Delete: The Long Road to the Northern Citadel and Back' }))
        const confirm = await screen.findByRole('dialog', { name: 'Delete The Long Road to the Northern Citadel and Back?' })
        expect(within(confirm).getByTestId('confirmation-phrase').textContent).toBe('The Long Road to the Northern')

        const submit = within(confirm).getByRole('button', { name: 'Delete workspace' })
        expect(submit).toBeDisabled()
        fireEvent.change(within(confirm).getByLabelText('Confirmation text'), { target: { value: 'The Long Road to the Northern' } })
        await act(async () => {
            fireEvent.click(submit)
        })
        expect(mocks.deleteWorkspace).toHaveBeenCalledWith(LONG_ID, 7)
        expect(await screen.findByText('The Long Road to the Northern Citadel and Back was deleted.')).toBeInTheDocument()
        expect(screen.queryByRole('dialog')).not.toBeInTheDocument()
    })

    it('treats a workspace that is already gone as deleted', async () => {
        mocks.deleteWorkspace.mockRejectedValueOnce(new WorkspaceApiError(404, 'gone', { code: 'WORKSPACE_NOT_FOUND' }))
        renderSection()
        fireEvent.click(screen.getByRole('button', { name: 'Delete: Old campaign' }))
        const confirm = await screen.findByRole('dialog', { name: 'Delete Old campaign?' })
        fireEvent.change(within(confirm).getByLabelText('Confirmation text'), { target: { value: 'Old campaign' } })
        await act(async () => {
            fireEvent.click(within(confirm).getByRole('button', { name: 'Delete workspace' }))
        })
        expect(await screen.findByText('Old campaign was deleted.')).toBeInTheDocument()
        expect(mocks.refreshWorkspaces).toHaveBeenCalled()
    })

    it('reloads the list and keeps the dialog open when the workspace changed elsewhere', async () => {
        mocks.deleteWorkspace.mockRejectedValueOnce(new WorkspaceApiError(409, 'changed', { code: 'WORKSPACE_VERSION_CONFLICT' }))
        renderSection()
        fireEvent.click(screen.getByRole('button', { name: 'Delete: Old campaign' }))
        const confirm = await screen.findByRole('dialog', { name: 'Delete Old campaign?' })
        fireEvent.change(within(confirm).getByLabelText('Confirmation text'), { target: { value: 'Old campaign' } })
        await act(async () => {
            fireEvent.click(within(confirm).getByRole('button', { name: 'Delete workspace' }))
        })
        expect(within(confirm).getByRole('alert')).toHaveTextContent('This workspace changed elsewhere. It was reloaded; try again.')
        expect(mocks.refreshWorkspaces).toHaveBeenCalled()
    })

    it('leaves the archived workspace that is open, staying on the profile, before deleting it', async () => {
        mocks.deleteWorkspace.mockResolvedValue(undefined)
        state = createWorkspaceTestState({
            workspaces: [main, novel, old],
            selectedWorkspaceId: ARCHIVED_ID,
            overrides: { refreshWorkspaces: mocks.refreshWorkspaces },
        })
        renderSection()
        expect(screen.getByText('Open now')).toBeInTheDocument()
        fireEvent.click(screen.getByRole('button', { name: 'Delete: Old campaign' }))
        const confirm = await screen.findByRole('dialog', { name: 'Delete Old campaign?' })
        fireEvent.change(within(confirm).getByLabelText('Confirmation text'), { target: { value: 'Old campaign' } })
        await act(async () => {
            fireEvent.click(within(confirm).getByRole('button', { name: 'Delete workspace' }))
        })
        expect(mocks.navigate).toHaveBeenCalledWith({ page: 'profile', hash: '#/profile?tab=archived', workspace: main })
        expect(mocks.deleteWorkspace).toHaveBeenCalledWith(ARCHIVED_ID, 2)
    })
})
