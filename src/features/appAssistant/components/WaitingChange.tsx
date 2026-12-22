/** Says in an editor that a connected app has a change waiting on what is open, and reviews it right there. */
import { useState } from 'react'
import { useTranslation } from 'react-i18next'
import { Plug } from 'lucide-react'
import { useWorkspace } from '@/app/hooks/useWorkspace'
import { McpNotificationReview } from '@/features/notifications/components/McpNotificationReview'
import type { McpReviewNotice } from '@/shared/types/appAssistantTools.types'
import { Button, Callout, Icon } from '@/ui/primitives'
import { useWaitingChanges } from '../hooks/useWaitingChanges'

interface WaitingChangeProps {
    subject: 'card' | 'lorebook'
    /** The saved document; null before it exists, when nothing can wait on it. */
    id: string | null
    workspaceId: string | null | undefined
    readOnly?: boolean
    /** The change went into the document's draft: the form on screen is behind it. */
    onSaved: () => void
}

export function WaitingChange({ subject, id, workspaceId, readOnly = false, onSaved }: WaitingChangeProps) {
    const { t } = useTranslation()
    const { workspaces } = useWorkspace()
    const changes = useWaitingChanges(readOnly ? null : id, workspaceId)
    const [review, setReview] = useState<{ notice: McpReviewNotice; saved: boolean }>()
    const workspace = workspaces.find((item) => item.id === workspaceId)
    const [next] = changes
    const open = () => {
        if (!next?.action || !workspaceId) return
        setReview({ saved: false, notice: {
            workspace_id: workspaceId, preparation_id: next.preparation_id, group: next.group, action: next.action,
            target_type: next.target.kind, change_count: next.changes.length,
        } })
    }
    return (
        <>
            {next?.action && (
                <Callout role="status" icon={<Icon icon={Plug} size={16} />} action={
                    <Button size="sm" variant="secondary" onClick={open}>{t('appAssistantTools.mcp.open')}</Button>
                }>
                    {t(`appAssistantTools.mcp.waiting.${subject}`, { count: changes.length })}
                </Callout>
            )}
            {review && (
                <McpNotificationReview
                    key={review.notice.preparation_id}
                    notice={review.notice}
                    workspace={workspace?.name ?? ''}
                    backLabel={t(`appAssistantTools.mcp.waiting.back.${subject}`)}
                    onDecided={(decision) => setReview({ ...review, saved: decision === 'saved' })}
                    onClose={() => {
                        setReview(undefined)
                        if (review.saved) onSaved()
                    }}
                />
            )}
        </>
    )
}
