import { useId, useLayoutEffect, useRef, useState } from 'react'
import { useTranslation } from 'react-i18next'
import { Button, Textarea } from '@/ui/primitives'

interface EditModeProps {
    initialContent: string
    isUser: boolean
    onSave: (content: string) => void
    onCancel: () => void
}

export function EditMode({ initialContent, isUser, onSave, onCancel }: EditModeProps) {
    const { t } = useTranslation()
    const [editContent, setEditContent] = useState(initialContent)

    const panelRef = useRef<HTMLDivElement>(null)
    const hintId = useId()

    useLayoutEffect(() => {
        panelRef.current?.scrollIntoView?.({ block: 'nearest' })
    }, [])

    const handleSave = () => {
        if (!editContent.trim()) return
        if (editContent.trim() !== initialContent) {
            onSave(editContent.trim())
        } else {
            onCancel()
        }
    }

    const handleKeyDown = (e: React.KeyboardEvent) => {
        if (e.nativeEvent.isComposing || e.keyCode === 229) return
        if (e.key === 'Enter' && (e.ctrlKey || e.metaKey)) {
            e.preventDefault()
            handleSave()
        } else if (e.key === 'Escape') {
            e.preventDefault()
            onCancel()
        }
    }

    return (
        <div ref={panelRef} className="flex flex-col gap-2">
            <Textarea
                aria-label={t('interaction.actions.editMessage')}
                aria-describedby={hintId}
                className="max-h-[min(14rem,25dvh)] text-base!"
                value={editContent}
                onChange={(e) => setEditContent(e.target.value)}
                onKeyDown={handleKeyDown}
                placeholder={
                    isUser
                        ? t('interaction.edit.placeholderUser')
                        : t('interaction.edit.placeholderAi')
                }
                autoFocus
                rows={isUser ? 3 : 8}
            />
            <div className="flex flex-wrap items-center gap-2">
                <Button size="sm" className="pointer-coarse:min-h-11" onClick={handleSave} disabled={!editContent.trim()}>
                    {t('common.save')}
                </Button>
                <Button variant="secondary" size="sm" className="pointer-coarse:min-h-11" onClick={onCancel}>
                    {t('common.cancel')}
                </Button>
                <span id={hintId} className="text-caption text-parchment-200 pointer-coarse:sr-only">
                    {t('interaction.edit.keyboardHint')}
                </span>
            </div>
        </div>
    )
}
