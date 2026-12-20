/**
 * The archived workspaces of the account, for the profile's Archived section:
 * each can be opened read-only, restored (it returns to the workspace menu) or
 * deleted with everything in it.
 *
 * `ArchivedWorkspacesView` is the pure list (stories, tests);
 * `ArchivedWorkspaces` wires it to the workspace and navigation state.
 */
import { useContext, useState } from 'react'
import { useTranslation } from 'react-i18next'
import { ArchiveRestore, ArrowRight, Layers, Trash2 } from 'lucide-react'
import { WorkspaceContext } from '@/app/providers/workspaceContext'
import type { Workspace } from '@/shared/types'
import { Badge, Button, Callout, SectionHeader } from '@/ui/primitives'
import { formatApiDateTime } from '@/utils/time'
import { useNavigationCoordinator } from '../useNavigationCoordinator'
import { useWorkspaceActions, type WorkspaceActionResult } from '../useWorkspaceActions'
import { useWorkspaceDeletion, type DeleteWorkspace } from '../useWorkspaceDeletion'
import { preferredLandingPage } from '../workspaceRouting'
import { WorkspaceDeleteDialog } from './WorkspaceDeleteDialog'

interface ArchivedWorkspacesViewProps {
    /** The archived workspaces, in the account's order. */
    workspaces: readonly Workspace[]
    /** The workspace open in this tab, when it is one of them. */
    selectedWorkspaceId: string | null
    onOpen: (workspace: Workspace) => void
    onRestore: (workspace: Workspace) => Promise<WorkspaceActionResult>
    onDelete: DeleteWorkspace
}

type Notice = { tone: 'success' | 'danger'; message: string }

export function ArchivedWorkspacesView({ workspaces, selectedWorkspaceId, onOpen, onRestore, onDelete }: ArchivedWorkspacesViewProps) {
    const { t } = useTranslation()
    const [notice, setNotice] = useState<Notice | null>(null)
    const [busyId, setBusyId] = useState<string | null>(null)
    const [pendingDelete, setPendingDelete] = useState<Workspace | null>(null)

    const restore = async (workspace: Workspace) => {
        setBusyId(workspace.id)
        setNotice(null)
        const result = await onRestore(workspace)
        setBusyId(null)
        setNotice(result.ok
            ? { tone: 'success', message: t('workspaceUi.manage.restored', { name: result.workspace.name }) }
            : { tone: 'danger', message: t(`workspaceUi.errors.${result.error}`) })
    }

    return (
        <section className="flex flex-col gap-3">
            <SectionHeader icon={Layers} title={t('workspaceUi.archivedList.title')} as="h3" />
            <div aria-live="polite">
                {notice && <Callout tone={notice.tone} role={notice.tone === 'danger' ? 'alert' : 'status'}>{notice.message}</Callout>}
            </div>
            {workspaces.length === 0 ? (
                <p className="py-2 font-ui text-sm text-fg-muted">{t('workspaceUi.archivedList.empty')}</p>
            ) : (
                <ul className="flex flex-col gap-2">
                    {workspaces.map((workspace) => {
                        const current = workspace.id === selectedWorkspaceId
                        const busy = busyId === workspace.id
                        return (
                            <li
                                key={workspace.id}
                                className="flex flex-col gap-3 rounded-lg border border-line bg-surface-raised/40 px-4 py-3 xl:flex-row xl:items-center xl:justify-between"
                            >
                                <div className="min-w-0">
                                    <div className="flex flex-wrap items-center gap-2">
                                        <span className="truncate font-ui text-sm font-semibold text-fg">{workspace.name}</span>
                                        {current && <Badge tone="ember">{t('workspaceUi.archivedList.current')}</Badge>}
                                    </div>
                                    <p className="mt-0.5 font-ui text-caption text-fg-muted">
                                        {t('workspaceUi.archivedList.archivedOn', { date: formatApiDateTime(workspace.archived_at, { dateStyle: 'medium' }) })}
                                    </p>
                                    {workspace.description && (
                                        <p className="mt-1 line-clamp-2 font-ui text-caption text-fg-faint">{workspace.description}</p>
                                    )}
                                </div>
                                <div className="flex shrink-0 flex-wrap gap-2">
                                    <Button size="sm" variant="ghost" iconRight={<ArrowRight size={14} />} onClick={() => onOpen(workspace)}
                                        aria-label={`${t('workspaceUi.archivedList.openReadOnly')}: ${workspace.name}`}>
                                        {t('workspaceUi.archivedList.openReadOnly')}
                                    </Button>
                                    <Button size="sm" variant="secondary" iconLeft={<ArchiveRestore size={14} />} disabled={busy}
                                        onClick={() => void restore(workspace)}
                                        aria-label={`${t('workspaceUi.manage.restore')}: ${workspace.name}`}>
                                        {t('workspaceUi.manage.restore')}
                                    </Button>
                                    <Button size="sm" variant="danger-ghost" iconLeft={<Trash2 size={14} />} disabled={busy}
                                        onClick={() => setPendingDelete(workspace)}
                                        aria-label={`${t('workspaceUi.manage.delete')}: ${workspace.name}`}>
                                        {t('workspaceUi.manage.delete')}
                                    </Button>
                                </div>
                            </li>
                        )
                    })}
                </ul>
            )}
            <WorkspaceDeleteDialog
                workspace={pendingDelete}
                onCancel={() => setPendingDelete(null)}
                onDelete={onDelete}
                onDeleted={(deleted) => {
                    setPendingDelete(null)
                    setNotice({ tone: 'success', message: t('workspaceUi.manage.deleted', { name: deleted.name }) })
                }}
            />
        </section>
    )
}

export function ArchivedWorkspaces() {
    const { t } = useTranslation()
    const workspace = useContext(WorkspaceContext)
    if (!workspace || workspace.status !== 'ready') {
        return (
            <section className="flex flex-col gap-3">
                <SectionHeader icon={Layers} title={t('workspaceUi.archivedList.title')} as="h3" />
                <p className="py-2 font-ui text-sm text-fg-muted">{t('workspaceUi.archivedList.unavailable')}</p>
            </section>
        )
    }
    return <ConnectedArchivedWorkspaces />
}

function ConnectedArchivedWorkspaces() {
    const workspace = useContext(WorkspaceContext)!
    const { navigate } = useNavigationCoordinator()
    const actions = useWorkspaceActions()
    const remove = useWorkspaceDeletion()
    return (
        <ArchivedWorkspacesView
            workspaces={workspace.workspaces.filter((item) => item.archived_at !== null)}
            selectedWorkspaceId={workspace.selectedWorkspaceId}
            onOpen={(target) => void navigate({ page: preferredLandingPage(target), workspace: target })}
            onRestore={actions.restore}
            onDelete={remove}
        />
    )
}
