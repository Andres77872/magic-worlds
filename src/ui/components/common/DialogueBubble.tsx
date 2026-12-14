import type { ReactNode } from 'react'
import { cx } from '@/ui/primitives'

interface DialogueBubbleProps {
    speaker: string
    isUser?: boolean
    avatar: ReactNode
    metadata?: ReactNode
    children: ReactNode
    editing?: boolean
}

/** The same speaker and reading order for a written scene and a live turn. */
export function DialogueBubble({ speaker, isUser = false, avatar, metadata, children, editing }: DialogueBubbleProps) {
    return (
        <div className={cx('flex w-full min-w-0 items-start gap-2.5 @sm:gap-3', isUser && 'flex-row-reverse')}>
            <span aria-hidden="true" className="mt-1 inline-flex shrink-0">{avatar}</span>
            <div className={cx(
                'min-w-0 rounded-lg border px-3 py-1.5 [overflow-wrap:anywhere] @xs:py-2 @sm:px-4 @sm:py-2.5',
                isUser ? 'rounded-tr-xs border-ember-400/20 bg-ember-500/10' : 'rounded-tl-xs border-arcane-400/20 bg-arcane-500/10',
                editing && 'flex-1',
            )}>
                <div className={cx('mb-0.5 flex flex-wrap @xs:mb-1 items-center gap-x-2.5 gap-y-1 font-ui', isUser && 'flex-row-reverse')}>
                    <span className={cx('min-w-0 text-label font-bold @sm:text-sm', isUser ? 'text-ember-300' : 'text-arcane-300')}>
                        {speaker}
                    </span>
                    {metadata}
                </div>
                {children}
            </div>
        </div>
    )
}
