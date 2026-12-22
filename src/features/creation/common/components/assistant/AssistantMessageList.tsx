import { Fragment, useLayoutEffect, useRef, useState, type ReactNode } from 'react'
import { useTranslation } from 'react-i18next'
import { ArrowDown, Sparkles, Wand2 } from 'lucide-react'
import { Chip, Eyebrow, Icon, IconButton, IconTile } from '@/ui/primitives'
import { AssistantBubble } from './AssistantBubble'
import { AssistantMessage, AssistantMessageBubble } from './AssistantMessage'
import { placeEntries } from '../../copilot/copilotLog'
import { StreamingDots } from './AssistantMarkdown'
import type { AssistantSuggestion } from './suggestions'
import type { AssistantStatus, AssistantTurn, CopilotChat } from './assistantModel'

interface AssistantMessageListProps {
    turns: AssistantTurn[]
    status: AssistantStatus
    suggestions: AssistantSuggestion[]
    onSuggestion: (prompt: string) => void
    /** Changes force the list back to the bottom (conversation switch / new chat). */
    conversationKey: number | null
    emptyTitle?: string
    emptyDescription?: string
    /** Replaces the generic thinking indicator. Pending ends with the first reply text. */
    renderActivity?: (pending: boolean) => ReactNode
    renderDetails?: (turn: AssistantTurn, next?: AssistantTurn, previous?: AssistantTurn) => ReactNode
    /** Beside an editor whose turns propose: bubbles, what the copilot offers first and the editor's own entries among the messages. */
    copilot?: Pick<CopilotChat, 'intro' | 'entries' | 'footer'>
}

function scrollToBottom(node: HTMLDivElement, behavior: ScrollBehavior = 'auto') {
    if (typeof node.scrollTo === 'function') {
        node.scrollTo({ top: node.scrollHeight, behavior })
    } else {
        node.scrollTop = node.scrollHeight
    }
}

function LoadingSkeleton() {
    return (
        <div className="space-y-3 py-2" aria-hidden>
            <div className="image-shimmer ml-auto h-4 w-1/2 rounded-lg" />
            <div className="image-shimmer h-16 w-3/4 rounded-lg" />
            <div className="image-shimmer ml-auto h-4 w-2/5 rounded-lg" />
        </div>
    )
}

function EmptyState({
    suggestions,
    onSuggestion,
    emptyTitle,
    emptyDescription,
}: Pick<AssistantMessageListProps, 'suggestions' | 'onSuggestion' | 'emptyTitle' | 'emptyDescription'>) {
    const { t } = useTranslation()
    const title = emptyTitle ?? t('creation.common.assistant.emptyTitle')
    const description = emptyDescription ?? t('creation.common.assistant.emptyDescription')
    return (
        <div className="flex flex-col items-center gap-3 px-4 py-4 text-center [@media(min-height:720px)]:py-8">
            <IconTile icon={Sparkles} tone="arcane" size="md" className="[@media(max-height:680px)]:hidden" />
            <h3 className="font-display text-h3 font-semibold text-parchment-50">{title}</h3>
            <p className="max-w-[280px] font-narrative text-label leading-relaxed text-parchment-300">
                {description}
            </p>
            <div className="mt-1 flex w-full flex-col items-stretch gap-2">
                {suggestions.map((suggestion) => (
                    <Chip
                        key={suggestion.labelKey}
                        icon={<Wand2 size={13} className="shrink-0" />}
                        className="min-h-11 justify-start whitespace-normal text-left"
                        onClick={() => onSuggestion(suggestion.prompt)}
                    >
                        <span className="min-w-0 whitespace-normal [overflow-wrap:anywhere]">{t(suggestion.labelKey)}</span>
                    </Chip>
                ))}
            </div>
        </div>
    )
}

export function AssistantMessageList({ turns, status, suggestions, onSuggestion, conversationKey, emptyTitle, emptyDescription, renderActivity, renderDetails, copilot }: AssistantMessageListProps) {
    const { t } = useTranslation()
    const scrollRef = useRef<HTMLDivElement | null>(null)
    const contentRef = useRef<HTMLDivElement | null>(null)
    const atBottomRef = useRef(true)
    const lastTopRef = useRef(0)
    const [showJump, setShowJump] = useState(false)
    // Mask stale turns while switching; on (re)open only skeleton an empty list.
    const showSkeleton = status === 'switching' || (status === 'initializing' && !turns.length)
    const showEmpty = !copilot && !showSkeleton && !turns.length && status === 'idle'
    const thinking = status === 'streaming' && !turns.some((turn) => turn.isStreaming)
    const latest = turns[turns.length - 1]
    let announcement = ''
    if (status === 'streaming') {
        if (!thinking || !renderActivity) announcement = t('streaming.generating')
    } else if (!showSkeleton && latest?.message.role === 'assistant') {
        if (latest.isInterrupted) {
            announcement = t(latest.message.status === 'failed' ? 'streaming.interrupted' : 'creation.common.assistant.stopped')
        } else if (latest.message.status === 'failed') {
            announcement = t('creation.common.assistant.notices.generic')
        } else if (latest.message.status === 'completed') {
            announcement = t('streaming.replyCompleted')
        }
    }

    const handleScroll = () => {
        const node = scrollRef.current
        if (!node) return
        const near = node.scrollHeight - node.scrollTop - node.clientHeight < 48
        // A reply can grow between a scroll and its event, so being far from the end is
        // not enough to stop following: the reader has to move up.
        if (near) atBottomRef.current = true
        else if (node.scrollTop < lastTopRef.current) atBottomRef.current = false
        lastTopRef.current = node.scrollTop
        setShowJump(!near)
    }

    const jumpToLatest = () => {
        atBottomRef.current = true
        if (scrollRef.current) scrollToBottom(scrollRef.current)
    }

    // Both the stream and the auto-growing composer can move the bottom. Let a
    // reader scroll back without pulling them down on the next chunk or resize.
    useLayoutEffect(() => {
        const node = scrollRef.current
        const content = contentRef.current
        if (!node || !content) return
        const observer = new ResizeObserver(() => {
            if (atBottomRef.current) scrollToBottom(node)
            handleScroll()
        })
        observer.observe(node)
        observer.observe(content)
        return () => observer.disconnect()
    }, [])

    // Opening a conversation or sending a new question resumes following.
    useLayoutEffect(() => {
        if (showEmpty) {
            if (scrollRef.current) scrollRef.current.scrollTop = 0
            atBottomRef.current = false
        } else jumpToLatest()
    }, [conversationKey, showEmpty])
    useLayoutEffect(() => {
        if (status === 'streaming') jumpToLatest()
    }, [status])
    // So does something the editor adds to the thread.
    const entryCount = copilot?.entries.length ?? 0
    useLayoutEffect(() => {
        if (entryCount > 0) jumpToLatest()
    }, [entryCount])
    const placed = copilot && !showSkeleton ? placeEntries(turns.map((turn) => turn.message), copilot.entries) : null

    return (
        <div className="relative flex min-h-0 flex-1 flex-col">
            <p role="status" aria-live="polite" aria-atomic="true" className="sr-only">{announcement}</p>
            {/* Native scroll anchoring can move an unchanged reader before the resize
                observer runs, making a reflow look like a manual scroll away. */}
            <div ref={scrollRef} onScroll={handleScroll} className="min-h-0 flex-1 overflow-y-auto overscroll-contain [overflow-anchor:none]">
                <div ref={contentRef} className={copilot ? 'flex flex-col gap-2.5 p-3.5' : 'space-y-4 px-3.5 py-3'}>
                    {showSkeleton && <LoadingSkeleton />}
                    {showEmpty && <EmptyState suggestions={suggestions} onSuggestion={onSuggestion} emptyTitle={emptyTitle} emptyDescription={emptyDescription} />}
                    {placed && copilot && <>
                        {copilot.intro}
                        {placed.start.map((entry) => <Fragment key={entry.id}>{entry.node}</Fragment>)}
                        {turns.map((turn, index) => (
                            <Fragment key={turn.message.message_id}>
                                <AssistantMessageBubble turn={turn} footer={copilot.footer(turn)} />
                                {renderDetails?.(turn, turns[index + 1], turns[index - 1])}
                                {placed.after.get(turn.message.message_id)?.map((entry) => <Fragment key={entry.id}>{entry.node}</Fragment>)}
                            </Fragment>
                        ))}
                    </>}
                    {!showSkeleton && !copilot && turns.map((turn, index) => (
                        <Fragment key={turn.message.message_id}>
                            <AssistantMessage turn={turn} />
                            {renderDetails?.(turn, turns[index + 1], turns[index - 1])}
                        </Fragment>
                    ))}
                    {status === 'streaming' && renderActivity?.(thinking)}
                    {thinking && copilot && (
                        <AssistantBubble from="copilot">
                            {t('creation.common.assistant.thinking')}<StreamingDots />
                        </AssistantBubble>
                    )}
                    {thinking && !copilot && !renderActivity && (
                        <div className="flex items-center gap-2">
                            <Eyebrow tone="arcane" className="text-micro">{t('creation.common.assistant.thinking')}</Eyebrow>
                            <StreamingDots />
                        </div>
                    )}
                </div>
            </div>
            {showJump && !showSkeleton && !showEmpty && (
                <div className="absolute inset-x-0 bottom-2 mx-auto w-fit rounded-md border border-line bg-surface-overlay shadow-md">
                    <IconButton label={t('creation.common.assistant.jumpToLatest')} onClick={jumpToLatest}>
                        <Icon icon={ArrowDown} />
                    </IconButton>
                </div>
            )}
        </div>
    )
}
