import { memo, useContext } from 'react'
import { Markdown } from '@/ui/components'
import { cx } from '@/ui/primitives'
import { AssistantLinkContext } from './assistantLinkContext'

interface AssistantMarkdownProps {
    content: string
    isStreaming?: boolean
    /** Inside a bubble beside an editor: the interface's text, not a page of prose. */
    compact?: boolean
}

/** Three pulsing arcane dots — the assistant is composing. */
export function StreamingDots() {
    return (
        <span aria-hidden className="ml-1 inline-flex items-center gap-1 align-middle">
            <span className="h-1.5 w-1.5 animate-pulse rounded-full bg-arcane-400" />
            <span className="h-1.5 w-1.5 animate-pulse rounded-full bg-arcane-400" style={{ animationDelay: '150ms' }} />
            <span className="h-1.5 w-1.5 animate-pulse rounded-full bg-arcane-400" style={{ animationDelay: '300ms' }} />
        </span>
    )
}

/**
 * Assistant prose on the shared `.chat-prose` styles. Unlike the interaction
 * chat's renderer, em/strong stay plain emphasis — assistant replies are
 * explanations, not roleplay, so the rp-action/rp-thought semantics would
 * mis-style text like "**name** updated". Delegates rendering to the shared
 * {@link Markdown} component, keeping only the streaming-dots wrapper.
 */
// Only reparse the reply being written as the stream updates the thread.
export const AssistantMarkdown = memo(function AssistantMarkdown({ content, isStreaming, compact = false }: AssistantMarkdownProps) {
    const linkComponent = useContext(AssistantLinkContext) ?? undefined
    return (
        <Markdown
            content={content}
            className={cx(
                'w-full wrap-anywhere text-parchment-100 [&_table]:block [&_table]:overflow-x-auto',
                compact ? 'font-ui text-sm leading-normal [&_.markdown-paragraph]:mb-1.5 [&_.markdown-paragraph:last-child]:mb-0' : 'text-body leading-relaxed',
                // Let the dots follow the last paragraph without adding a blank line.
                isStreaming && '[&>p:nth-last-child(2)]:inline',
            )}
            trailing={isStreaming ? <StreamingDots /> : null}
            linkComponent={linkComponent}
        />
    )
})
