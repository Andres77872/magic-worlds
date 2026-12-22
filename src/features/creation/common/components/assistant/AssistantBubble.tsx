/**
 * One message of the chat beside an editor. The column is narrow and the author
 * reads it between fields, so who speaks shows in the bubble itself: the author's
 * at the right in ember, the copilot's at the left with an arcane edge. Names are
 * there for a screen reader.
 */
import type { ReactNode } from 'react'
import { useTranslation } from 'react-i18next'
import { CopyTextButton } from '@/ui/components'
import { cx } from '@/ui/primitives'

interface AssistantBubbleProps {
    from: 'author' | 'copilot'
    /** It takes the whole width, for a list to go through. What a reply carries under its text asks for it with `data-wide`. */
    wide?: boolean
    /** The text a copy button takes, on messages worth copying. */
    copyText?: string
    children: ReactNode
}

export function AssistantBubble({ from, wide = false, copyText, children }: AssistantBubbleProps) {
    const { t } = useTranslation()
    const author = from === 'author'
    return (
        <div
            className={cx(
                'group relative min-w-0 rounded-lg border px-3 py-2.5 font-ui text-sm leading-normal wrap-anywhere',
                wide ? 'w-full' : 'max-w-[94%] has-[[data-wide]]:w-full has-[[data-wide]]:max-w-full',
                author ? 'self-end border-ember-500/25 bg-ember-500/15 text-parchment-50' : 'self-start border-arcane-500/20 bg-ink-700 text-parchment-100',
            )}
        >
            <span className="sr-only">{t(author ? 'creation.common.assistant.you' : 'creatorAids.copilot')}: </span>
            {children}
            {copyText && (
                <CopyTextButton
                    text={copyText}
                    className="absolute -right-2 -top-2 border border-line bg-surface-overlay opacity-0 shadow-sm transition-opacity focus-visible:opacity-100 group-hover:opacity-100 pointer-coarse:hidden"
                    onError={(error) => console.error('Failed to copy assistant message:', error)}
                />
            )}
        </div>
    )
}
