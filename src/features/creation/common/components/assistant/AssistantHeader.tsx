import type { ReactNode } from 'react'
import { createPortal } from 'react-dom'
import { useTranslation } from 'react-i18next'
import { MessageSquareText, Plus, X } from 'lucide-react'
import { IconTile, IconButton } from '@/ui/primitives'

interface AssistantHeaderProps {
    title?: string
    /** Current document title shown under the panel name. */
    cardTitle: string
    streaming: boolean
    /** The conversation menu, rendered to keep its popover anchored in the header. */
    menu: ReactNode
    onNewChat?: () => void
    newChatDisabled?: boolean
    newChatLabel?: string
    onClose: () => void
    closeLabel?: string
    /**
     * In a column of the page, the column's top row already names the panel (its tabs,
     * or «Copilot»), so the header draws only its buttons, at that row's end. Null until
     * the row is on the page. A row marked `data-tab="preview"` hides the chat buttons.
     */
    actionsHost?: HTMLElement | null
}

export function AssistantHeader({
    title,
    cardTitle,
    streaming,
    menu,
    onNewChat,
    newChatDisabled,
    newChatLabel,
    onClose,
    closeLabel,
    actionsHost,
}: AssistantHeaderProps) {
    const { t } = useTranslation()
    const resolvedTitle = title ?? t('creation.common.assistant.title')
    const resolvedNewChatLabel = newChatLabel ?? t('creation.common.assistant.newChat')
    const resolvedCloseLabel = closeLabel ?? t('creation.common.assistant.close')

    const actions = (
        <div className="flex shrink-0 items-center gap-1">
            <div className="flex items-center gap-1 group-data-[tab=preview]/side:hidden">
                {onNewChat && (
                    <IconButton
                        label={resolvedNewChatLabel}
                        size="sm"
                        disabled={newChatDisabled}
                        className="min-h-11 min-w-10 disabled:cursor-not-allowed disabled:opacity-50"
                        onClick={onNewChat}
                    >
                        <Plus size={16} />
                    </IconButton>
                )}
                {menu}
            </div>
            <IconButton label={resolvedCloseLabel} size="sm" className="min-h-11 min-w-10" onClick={onClose}>
                <X size={16} />
            </IconButton>
        </div>
    )
    if (actionsHost !== undefined) return actionsHost ? createPortal(actions, actionsHost) : null

    return (
        <header className="flex shrink-0 items-center justify-between gap-2 border-b border-parchment-50/[.08] bg-ink-700 px-3.5 py-2.5">
            <div className="flex min-w-0 items-center gap-2.5">
                <IconTile icon={MessageSquareText} tone="arcane" size="sm" className={streaming ? 'max-[360px]:hidden animate-think' : 'max-[360px]:hidden'} />
                <div className="min-w-0">
                    <h2 className="text-balance break-words font-ui text-label font-semibold leading-tight text-arcane-300">{resolvedTitle}</h2>
                    <p className="truncate font-ui text-meta text-parchment-300">{cardTitle}</p>
                </div>
            </div>
            {actions}
        </header>
    )
}
