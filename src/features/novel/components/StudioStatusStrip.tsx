import type { ReactNode } from 'react'
import { useTranslation } from 'react-i18next'
import { Check, Cloud, CloudOff, FileClock } from 'lucide-react'
import { Icon, IconButton } from '@/ui/primitives'
import { formatSaveState, type NovelSaveState } from '../utils/novelUtils'
import { WordGoalControl } from './WordGoalControl'

export interface StudioStatusStripProps {
    words: number
    goal: number | null
    onSetGoal: (goal: number | null) => void
    saveState: NovelSaveState
    lastSavedAt: Date | null
    localSaved?: boolean
    onRetrySave: () => void
    readOnly?: boolean
    aiControl?: ReactNode
    onRevisions?: () => void
    hints?: boolean
}
export function StudioStatusStrip({
    words,
    goal,
    onSetGoal,
    saveState,
    lastSavedAt,
    localSaved,
    hints = true,
    onRetrySave,
    readOnly,
    aiControl,
    onRevisions,
}: StudioStatusStripProps) {
    const { t } = useTranslation()
    const text =
        localSaved && saveState === 'dirty'
            ? t('novelEditor.recovery.device')
            : formatSaveState(saveState, lastSavedAt, t)
    const retry = saveState === 'error' && !readOnly
    const stored = saveState === 'idle' || saveState === 'saved'
    const disabled = saveState === 'saving' || saveState === 'checking' || saveState === 'offline' || readOnly
    return (
        <footer className="writing-footer" data-testid="novel-status-strip">
            <div className="writing-footer-inner">
                <div className="flex min-w-0 items-center gap-2">
                    <WordGoalControl words={words} goal={goal} onSetGoal={onSetGoal} readOnly={readOnly} />
                    <span className="h-4 w-px bg-line" />
                    <button
                        type="button"
                        onClick={stored ? onRevisions : onRetrySave}
                        disabled={disabled && !stored}
                        title={retry ? t('novelEditor.save.retry') : text}
                        aria-label={retry ? t('novelEditor.save.retry') : text}
                        className="flex min-w-0 items-center gap-1.5 px-1 py-2 text-label enabled:cursor-pointer enabled:hover:text-fg"
                    >
                        <Icon
                            icon={stored ? Check : saveState === 'offline' ? CloudOff : Cloud}
                            size={14}
                            className={stored ? 'shrink-0 text-verdant-500' : 'shrink-0 text-ember-400'}
                        />
                        <span className="truncate" role="status" data-testid="novel-save-state">
                            {text}
                        </span>
                        {retry && <span className="shrink-0 text-ember-300">{t('novelEditor.save.retry')}</span>}
                    </button>
                </div>
                <div className="flex min-w-0 items-center justify-end gap-2">
                    {hints && !readOnly && (
                        <span
                            data-testid="novel-status-hints"
                            className="writing-shortcuts mr-3 items-center gap-2 text-label"
                        >
                            <kbd className="font-mono">/</kbd>
                            {t('novelEditor.slash.label')}
                            <span className="mx-1 h-3 w-px bg-line" />
                            <kbd className="font-mono">
                                {/Mac|iPhone|iPad|iPod/.test(navigator.platform || navigator.userAgent)
                                    ? '⌘↵'
                                    : 'Ctrl+↵'}
                            </kbd>
                            {t('novelWriting.beat.label')}
                        </span>
                    )}
                    {onRevisions && (
                        <IconButton size="sm" label={t('novelWriting.write.revisions')} onClick={onRevisions}>
                            <Icon icon={FileClock} size={16} />
                        </IconButton>
                    )}
                    {aiControl && (
                        <div className="writing-md flex min-w-0" data-testid="novel-status-ai">
                            {aiControl}
                        </div>
                    )}
                </div>
            </div>
        </footer>
    )
}
