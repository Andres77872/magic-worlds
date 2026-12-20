/**
 * Deleting a workspace from any screen.
 *
 *     const remove = useWorkspaceDeletion()
 *     const result = await remove(workspace)   // { ok: true, workspace } | { ok: false, error }
 *
 * The workspace open in this tab is left first, for the default workspace and
 * through the navigation coordinator (unsaved-changes guards, ending a live
 * call). If that navigation does not happen, nothing is deleted.
 */
import { useCallback } from 'react'
import { useNavigation } from '@/app/hooks/useNavigation'
import { useWorkspace } from '@/app/hooks/useWorkspace'
import type { Workspace } from '@/shared/types'
import { useNavigationCoordinator } from './useNavigationCoordinator'
import { useWorkspaceActions } from './useWorkspaceActions'
import { switchDestination } from './workspaceRouting'

/** Keys under `workspaceUi.delete.errors`. */
export type WorkspaceDeleteError = 'activeCall' | 'versionConflict' | 'defaultProtected' | 'leaveFailed' | 'generic'

export type WorkspaceDeleteResult = { ok: true; workspace: Workspace } | { ok: false; error: WorkspaceDeleteError }

export type DeleteWorkspace = (workspace: Workspace) => Promise<WorkspaceDeleteResult>

export function useWorkspaceDeletion(): DeleteWorkspace {
    const { workspaces, selectedWorkspaceId, defaultWorkspaceId } = useWorkspace()
    const { currentPage, currentHash } = useNavigation()
    const { navigate } = useNavigationCoordinator()
    const { remove } = useWorkspaceActions()

    return useCallback(async (workspace) => {
        if (workspace.id === selectedWorkspaceId) {
            const home = workspaces.find((item) => item.id === defaultWorkspaceId)
            if (!home || home.id === workspace.id) return { ok: false, error: 'defaultProtected' }
            const destination = switchDestination(currentPage, home) ?? { page: currentPage, hash: currentHash }
            const outcome = await navigate({ page: destination.page, hash: destination.hash, workspace: home })
            if (outcome !== 'navigated') return { ok: false, error: 'leaveFailed' }
        }
        const result = await remove(workspace)
        if (result.ok) return result
        const { error } = result
        return { ok: false, error: error === 'activeCall' || error === 'versionConflict' || error === 'defaultProtected' ? error : 'generic' }
    }, [currentHash, currentPage, defaultWorkspaceId, navigate, remove, selectedWorkspaceId, workspaces])
}
