import { useRef, type RefObject } from 'react'
import { useTranslation } from 'react-i18next'
import { Loader2, Pencil, RotateCcw, Trash2 } from 'lucide-react'
import { Button, IconButton, Popover } from '@/ui/primitives'
import { CopyTextButton } from '@/ui/components'

interface ChatActionsProps {
    turnId: string
    isUser: boolean
    isEditing: boolean
    isStreaming?: boolean
    actionsDisabled?: boolean
    messageContent?: string
    editButtonRef?: RefObject<HTMLButtonElement | null>
    onEditClick?: () => void
    onRegenerateClick?: (turnId: string) => void
    onDeleteClick?: (turnId: string) => void
    confirmingDelete?: boolean
    deleting?: boolean
    onConfirmDelete?: () => void
    onCancelDelete?: () => void
}

export function ChatActions({
    turnId,
    isUser,
    isEditing,
    isStreaming,
    actionsDisabled,
    messageContent,
    editButtonRef,
    onEditClick,
    onRegenerateClick,
    onDeleteClick,
    confirmingDelete = false,
    deleting = false,
    onConfirmDelete,
    onCancelDelete,
}: ChatActionsProps) {
    const { t } = useTranslation()
    const deleteButtonRef = useRef<HTMLButtonElement>(null)
    const hideMutatingActions = Boolean(isEditing || isStreaming || actionsDisabled)
    const canCopy = !isEditing && !isStreaming && messageContent !== undefined && messageContent.length > 0

    return (
        <div className="flex flex-wrap items-center gap-0.5">
            {canCopy && (
                <CopyTextButton text={messageContent} onError={(error) => console.error('Failed to copy chat message:', error)} />
            )}
            {onEditClick && !hideMutatingActions && (
                <IconButton ref={editButtonRef} label={t('interaction.actions.editMessage')} size="sm" onClick={onEditClick}>
                    <Pencil size={14} strokeWidth={1.75} />
                </IconButton>
            )}
            {!isUser && onRegenerateClick && !hideMutatingActions && (
                <IconButton label={t('interaction.actions.regenerate')} size="sm" onClick={() => onRegenerateClick(turnId)}>
                    <RotateCcw size={14} strokeWidth={1.75} />
                </IconButton>
            )}
            {onDeleteClick && !hideMutatingActions ? (
                <>
                    <IconButton
                        ref={deleteButtonRef}
                        label={t('interaction.actions.deleteMessage')}
                        size="sm"
                        tone={confirmingDelete ? 'active' : 'danger'}
                        aria-expanded={confirmingDelete}
                        aria-haspopup="dialog"
                        disabled={deleting}
                        onClick={event => {
                            if (confirmingDelete) return onCancelDelete?.()
                            // Give the sheet a return target even where a tap leaves focus on the page.
                            event.currentTarget.focus({ preventScroll: true })
                            onDeleteClick(turnId)
                        }}
                    >
                        <Trash2 size={14} strokeWidth={1.75} />
                    </IconButton>
                    {confirmingDelete && (
                        <Popover open anchorRef={deleteButtonRef} width={240}
                            label={t('interaction.actions.deleteMessageConfirm')}
                            onClose={() => { if (!deleting) onCancelDelete?.() }}>
                            <div data-testid="message-delete-popover"
                                className="overflow-y-auto p-4 pb-[max(1rem,env(safe-area-inset-bottom))] sm:p-3">
                                <p className="mb-3 font-ui text-body font-semibold text-parchment-100">
                                    {t('interaction.actions.deleteMessageConfirm')}
                                </p>
                                <div className="flex flex-wrap items-center justify-end gap-2">
                                    <Button variant="secondary" size="sm" className="min-h-11 max-sm:flex-1"
                                        onClick={onCancelDelete} disabled={deleting}>
                                        {t('common.cancel')}
                                    </Button>
                                    <Button
                                        variant="danger"
                                        size="sm"
                                        className="min-h-11 max-sm:flex-1"
                                        onClick={onConfirmDelete}
                                        disabled={deleting}
                                        iconLeft={deleting ? <Loader2 size={13} aria-hidden className="animate-spin" /> : undefined}
                                    >
                                        {t('interaction.actions.delete')}
                                    </Button>
                                </div>
                            </div>
                        </Popover>
                    )}
                </>
            ) : null}
        </div>
    )
}
