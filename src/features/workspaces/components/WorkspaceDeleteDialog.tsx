/**
 * Confirms deleting a workspace and everything in it. The person types the
 * start of the workspace's name (it can be copied and pasted); a failure is
 * shown in the dialog, which stays open.
 *
 *     <WorkspaceDeleteDialog workspace={target} onCancel={close} onDelete={remove} onDeleted={announce} />
 *
 * `onDelete` comes from `useWorkspaceDeletion`.
 */
import { useState } from 'react'
import { useTranslation } from 'react-i18next'
import type { Workspace } from '@/shared/types'
import { TypeToConfirmDialog } from '@/ui/components/TypeToConfirmDialog'
import { confirmationPhrase } from '@/ui/components/common/confirmationPhrase'
import type { DeleteWorkspace, WorkspaceDeleteError } from '../useWorkspaceDeletion'

interface WorkspaceDeleteDialogProps {
    /** The workspace to delete; `null` keeps the dialog closed. */
    workspace: Workspace | null
    onCancel: () => void
    onDelete: DeleteWorkspace
    /** Called once the workspace is gone. Close the dialog here. */
    onDeleted: (workspace: Workspace) => void
}

export function WorkspaceDeleteDialog({ workspace, onCancel, onDelete, onDeleted }: WorkspaceDeleteDialogProps) {
    const { t } = useTranslation()
    const [processing, setProcessing] = useState(false)
    const [failure, setFailure] = useState<{ workspaceId: string; error: WorkspaceDeleteError } | null>(null)
    const error = failure && failure.workspaceId === workspace?.id ? failure.error : null

    const confirm = async () => {
        if (!workspace || processing) return
        setProcessing(true)
        setFailure(null)
        const result = await onDelete(workspace)
        setProcessing(false)
        if (result.ok) onDeleted(workspace)
        else setFailure({ workspaceId: workspace.id, error: result.error })
    }

    const cancel = () => {
        setFailure(null)
        onCancel()
    }

    return (
        <TypeToConfirmDialog
            open={workspace !== null}
            title={t('workspaceUi.delete.title', { name: workspace?.name ?? '' })}
            phrase={confirmationPhrase(workspace?.name ?? '')}
            instruction={t('workspaceUi.delete.instruction')}
            confirmLabel={t('workspaceUi.delete.confirm')}
            processingLabel={t('workspaceUi.delete.deleting')}
            isProcessing={processing}
            error={error ? t(`workspaceUi.delete.errors.${error}`) : undefined}
            onConfirm={() => void confirm()}
            onCancel={cancel}
        >
            {t('workspaceUi.delete.body')}{' '}
            <span className="font-semibold text-parchment-50">{t('workspaceUi.delete.irreversible')}</span>
        </TypeToConfirmDialog>
    )
}
