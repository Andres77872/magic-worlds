import { useEffect, useRef, useState } from 'react'
import { useTranslation } from 'react-i18next'
import { Check, History, Plus, Trash2 } from 'lucide-react'
import { cx, IconButton } from '@/ui/primitives'
import { formatApiDateTime, formatRelativeTime } from '@/utils/time'
import { conversationKey } from './assistantModel'

interface AssistantConversationMenuItem {
    id?: number
    conversation_id: number
    title?: string | null
    updated_at?: string
}

interface ConversationMenuProps {
    conversations: AssistantConversationMenuItem[]
    activeId: number | null
    disabled?: boolean
    onSelect: (id: number) => void
    onNew: () => void
    /** Omitted while the workspace is archived: the history stays browsable, nothing is deleted. */
    onDelete?: (id: number) => void
}

/** Header popover: "New chat" plus the conversation history with inline delete. */
export function ConversationMenu({ conversations, activeId, disabled, onSelect, onNew, onDelete }: ConversationMenuProps) {
    const { t } = useTranslation()
    const [open, setOpen] = useState(false)
    const [confirmId, setConfirmId] = useState<number | null>(null)
    const containerRef = useRef<HTMLDivElement | null>(null)

    useEffect(() => {
        if (!open) return
        const onPointerDown = (event: MouseEvent) => {
            if (!containerRef.current?.contains(event.target as Node)) {
                setOpen(false)
                setConfirmId(null)
            }
        }
        const onKeyDown = (event: KeyboardEvent) => {
            if (event.key !== 'Escape' || !containerRef.current?.contains(event.target as Node)) return
            event.preventDefault()
            event.stopPropagation()
            setOpen(false)
            setConfirmId(null)
            containerRef.current.querySelector('button')?.focus()
        }
        document.addEventListener('mousedown', onPointerDown)
        document.addEventListener('keydown', onKeyDown, true)
        return () => {
            document.removeEventListener('mousedown', onPointerDown)
            document.removeEventListener('keydown', onKeyDown, true)
        }
    }, [open])

    const close = () => {
        setOpen(false)
        setConfirmId(null)
    }

    return (
        <div ref={containerRef} className="relative">
            <IconButton
                label={t('creation.common.assistant.conversations')}
                size="sm"
                disabled={disabled}
                aria-haspopup="menu"
                aria-expanded={open}
                className="disabled:cursor-not-allowed disabled:opacity-50"
                onClick={() => setOpen((value) => !value)}
            >
                <History size={16} />
            </IconButton>

            {open && (
                <div
                    role="menu"
                    aria-label={t('creation.common.assistant.assistantConversations')}
                    className="absolute right-0 top-full z-10 mt-2 w-72 max-w-[calc(100vw-7rem)] rounded-lg border border-parchment-50/10 bg-ink-700 p-1.5 shadow-lg"
                >
                    <button
                        type="button"
                        role="menuitem"
                        onClick={() => {
                            onNew()
                            close()
                        }}
                        className="mb-1 flex w-full items-center gap-2 rounded-sm border-b border-parchment-50/[.08] px-2.5 py-2 pb-3 text-left font-ui text-[13px] font-semibold text-ember-300 hover:bg-parchment-50/[.06]"
                    >
                        <Plus size={14} />
                        {t('creation.common.assistant.newChat')}
                    </button>

                    <div className="max-h-64 overflow-y-auto">
                        {!conversations.length && (
                            <p className="px-2.5 py-3 text-center font-ui text-[12px] text-parchment-400">{t('creation.common.assistant.noPreviousChats')}</p>
                        )}
                        {conversations.map((conversation, index) => {
                            const id = conversationKey(conversation)
                            if (!id) return null
                            const title = conversation.title || t('creation.common.assistant.conversationFallback', { number: conversations.length - index })
                            const isActive = id === activeId
                            const updatedAt = formatApiDateTime(conversation.updated_at)
                            return (
                                <div key={id} className="group flex items-center gap-1 rounded-sm hover:bg-parchment-50/[.06]">
                                    <button
                                        type="button"
                                        role="menuitem"
                                        onClick={() => {
                                            onSelect(id)
                                            close()
                                        }}
                                        className="flex min-w-0 flex-1 items-center gap-2 px-2.5 py-2 text-left"
                                    >
                                        <span className={cx('truncate font-ui text-[13px]', isActive ? 'text-ember-300' : 'text-parchment-100')}>
                                            {title}
                                        </span>
                                        {isActive && <Check size={13} className="shrink-0 text-ember-400" />}
                                        <span
                                            className="ml-auto shrink-0 font-mono text-[11px] text-parchment-400"
                                            title={updatedAt}
                                        >
                                            {formatRelativeTime(conversation.updated_at)}
                                        </span>
                                    </button>
                                    {!onDelete ? null : confirmId === id ? (
                                        <button
                                            type="button"
                                            onClick={() => {
                                                onDelete(id)
                                                close()
                                            }}
                                            className="shrink-0 rounded-sm px-2 py-1.5 font-ui text-[11px] font-semibold text-blood-500 hover:bg-blood-500/10"
                                        >
                                            {t('creation.common.assistant.deleteConfirm')}
                                        </button>
                                    ) : (
                                        <IconButton
                                            label={t('creation.common.assistant.deleteConversation', { title })}
                                            size="sm"
                                            tone="danger"
                                            className="opacity-0 focus-visible:opacity-100 group-hover:opacity-100 pointer-coarse:opacity-100"
                                            onClick={() => setConfirmId(id)}
                                        >
                                            <Trash2 size={14} />
                                        </IconButton>
                                    )}
                                </div>
                            )
                        })}
                    </div>
                </div>
            )}
        </div>
    )
}
