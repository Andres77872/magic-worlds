import type { ReactNode } from 'react'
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
}: AssistantHeaderProps) {
    const { t } = useTranslation()
    const resolvedTitle = title ?? t('creation.common.assistant.title')
    const resolvedNewChatLabel = newChatLabel ?? t('creation.common.assistant.newChat')
    const resolvedCloseLabel = closeLabel ?? t('creation.common.assistant.close')

    return (
        <header className="flex shrink-0 items-center justify-between gap-2 border-b border-parchment-50/[.08] bg-ink-700 px-3.5 py-2.5">
            <div className="flex min-w-0 items-center gap-2.5">
                <IconTile icon={MessageSquareText} tone="arcane" size="sm" className={streaming ? 'max-[360px]:hidden animate-think' : 'max-[360px]:hidden'} />
                <div className="min-w-0">
                    <h2 className="text-balance break-words font-display text-[17px] font-semibold leading-tight text-parchment-50">{resolvedTitle}</h2>
                    <p className="truncate font-ui text-[11px] text-parchment-300">{cardTitle}</p>
                </div>
            </div>
            <div className="flex shrink-0 items-center gap-1">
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
                <IconButton label={resolvedCloseLabel} size="sm" className="min-h-11 min-w-10" onClick={onClose}>
                    <X size={16} />
                </IconButton>
            </div>
        </header>
    )
}
