/**
 * StudioStatusStrip — the footer under the manuscript, and the ONE place
 * the counters and the save state live. They used to sit in the masthead, far
 * from the words they describe; a word count belongs where a writer's eyes
 * already are.
 *
 * The right side says how the AI is reached from here: which model writes
 * (`aiControl`, the studio's profile chip) and the two bindings that summon it.
 * No AI review affordance, though. Those controls belong on the generated
 * passage itself, in the document — see aiActionRow.
 *
 * `readOnly` (the story's workspace is archived): the counter stays a readout
 * but no longer sets a goal, Retry is disabled, and the writing shortcuts —
 * which would only be refused — are not advertised.
 */

import type { ReactNode } from 'react'
import { useTranslation } from 'react-i18next'
import { RotateCcw } from 'lucide-react'
import { Button, Icon, cx } from '@/ui/primitives'
import { formatSaveState, type NovelSaveState } from '../utils/novelUtils'
import { WordGoalControl } from './WordGoalControl'

const DOT: Record<NovelSaveState, string> = {
    idle: 'bg-verdant-500',
    saved: 'bg-verdant-500',
    dirty: 'bg-ember-500',
    saving: 'bg-ember-500',
    error: 'bg-blood-500',
    conflict: 'bg-blood-500',
    offline: 'bg-amber-500',
    checking: 'bg-ember-500',
}

// The beat binding is Mod-Enter (the editor's shell handler accepts ctrlKey or
// metaKey), so the hint must not claim ⌘ on Windows.
const IS_APPLE =
    typeof navigator !== 'undefined' && /Mac|iPhone|iPad|iPod/.test(navigator.platform || navigator.userAgent || '')
const BEAT_KEY = IS_APPLE ? '⌘↵' : 'Ctrl+↵'

export interface StudioStatusStripProps {
    words: number
    goal: number | null
    onSetGoal: (goal: number | null) => void
    saveState: NovelSaveState
    lastSavedAt: Date | null
    onRetrySave: () => void
    /** The story's workspace is archived: nothing here writes. */
    readOnly?: boolean
    /** The model that writes here (the profile chip). It shrinks before the save state does. */
    aiControl?: ReactNode
    /** The writing bindings only mean something on the Write surface. */
    hints?: boolean
}

export function StudioStatusStrip({
    words,
    goal,
    onSetGoal,
    saveState,
    lastSavedAt,
    onRetrySave,
    readOnly = false,
    aiControl,
    hints = true,
}: StudioStatusStripProps) {
    const { t } = useTranslation()

    return (
        // A container, so the bindings give way by the strip's own width (it follows the
        // reading width and the panels), not the window's.
        <div
            className="@container mx-auto flex h-10 w-full max-w-[var(--width-manuscript)] shrink-0 items-center justify-between gap-3 border-t border-parchment-50/10 px-4 sm:px-7"
            data-testid="novel-status-strip"
        >
            <div className="flex min-w-0 items-center gap-2.5">
                {/* The counter IS the goal control — one readout, and clicking it
                    is how a goal gets set. */}
                <WordGoalControl words={words} goal={goal} onSetGoal={onSetGoal} readOnly={readOnly} />
                <Divider />
                <span className="flex min-w-0 items-center gap-1.5" data-testid="novel-save-state" role="status" aria-live="polite">
                    <span className={cx('h-[5px] w-[5px] shrink-0 rounded-full', DOT[saveState])} aria-hidden="true" />
                    <span className="truncate font-ui text-meta text-parchment-400">
                        {formatSaveState(saveState, lastSavedAt, t)}
                    </span>
                </span>
                {saveState === 'error' && (
                    <Button
                        variant="primary"
                        size="sm"
                        iconLeft={<Icon icon={RotateCcw} size={14} />}
                        onClick={onRetrySave}
                        disabled={readOnly}
                    >
                        {t('novelEditor.save.retry')}
                    </Button>
                )}
            </div>

            {/* Takes only what the save state leaves (basis 0, not a share of the shrink): a clipped
                model name costs less than a clipped save state, and a proportional shrink would
                still shave a sub-pixel off the save state and ellipsize it. */}
            <div className="flex min-w-[4.5rem] flex-1 items-center justify-end gap-2.5">
                {aiControl && <div className="flex min-w-0 items-center" data-testid="novel-status-ai">{aiControl}</div>}
                {!readOnly && hints && (
                    <div className="hidden shrink-0 items-center gap-2.5 font-ui text-meta text-parchment-400 @2xl:flex" data-testid="novel-status-hints">
                        <span className="flex items-center gap-1.5">
                            <kbd className="font-mono text-parchment-300">/</kbd>
                            {t('novelEditor.slash.label')}
                        </span>
                        <Divider />
                        <span className="flex items-center gap-1.5">
                            <kbd className="font-mono text-parchment-300">{BEAT_KEY}</kbd>
                            {t('novelEditor.beat.title')}
                        </span>
                    </div>
                )}
            </div>
        </div>
    )
}

function Divider() {
    return <span className="h-3 w-px shrink-0 bg-parchment-50/10" aria-hidden="true" />
}
