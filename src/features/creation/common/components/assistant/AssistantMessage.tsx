import type { ReactNode } from 'react'
import { useTranslation } from 'react-i18next'
import { Check, Sparkles } from 'lucide-react'
import { CopyTextButton } from '@/ui/components'
import { Badge, Icon } from '@/ui/primitives'
import { formatApiTime } from '@/utils/time'
import { formatAppliedChange } from './appliedActions'
import { AssistantBubble } from './AssistantBubble'
import { AssistantMarkdown } from './AssistantMarkdown'
import type { AssistantTurn } from './assistantModel'

function turnTime(value?: string): string {
    return formatApiTime(value)
}

/** The same turn beside an editor: a bubble, with what the reply did in the form under its text. */
export function AssistantMessageBubble({ turn, footer }: { turn: AssistantTurn; footer?: ReactNode }) {
    const { t } = useTranslation()
    const { message, isStreaming, isInterrupted } = turn
    const copyText = !isStreaming && message.content ? message.content : undefined
    if (message.role === 'user') {
        return <AssistantBubble from="author" copyText={copyText}><span className="whitespace-pre-wrap">{message.content}</span></AssistantBubble>
    }
    const failed = message.status === 'failed'
    return (
        <AssistantBubble from="copilot" copyText={copyText}>
            <AssistantMarkdown compact content={message.content} isStreaming={isStreaming} />
            {isInterrupted && <p className="mt-1.5 text-caption italic text-parchment-300">{t(failed ? 'streaming.interrupted' : 'creation.common.assistant.stopped')}</p>}
            {!isStreaming && !isInterrupted && !failed && footer}
        </AssistantBubble>
    )
}

/** One visible chat turn: ember bubble for the user, literary prose + change chips for the assistant. */
export function AssistantMessage({ turn }: { turn: AssistantTurn }) {
    const { t } = useTranslation()
    const { message, appliedChanges, isStreaming, isInterrupted } = turn
    const time = turnTime(message.created_at)
    const canCopy = !isStreaming && message.content.length > 0

    if (message.role === 'user') {
        return (
            <div className="flex flex-col items-end gap-1">
                <div className="flex items-center gap-2">
                    {time && <span className="font-mono text-meta text-parchment-400">{time}</span>}
                    <span className="font-ui text-label font-semibold text-ember-400">{t('creation.common.assistant.you')}</span>
                    {canCopy && <CopyTextButton text={message.content} onError={(error) => console.error('Failed to copy assistant message:', error)} />}
                </div>
                <div className="max-w-[85%] rounded-xl rounded-br-xs border border-ember-500/25 bg-ember-500/10 px-4 py-2.5 font-ui text-body whitespace-pre-wrap wrap-anywhere text-parchment-50">
                    {message.content}
                </div>
            </div>
        )
    }

    const failed = message.status === 'failed'
    return (
        <div className="flex flex-col items-start gap-1 wrap-anywhere">
            <div className="flex min-h-8 items-center gap-2 pointer-coarse:min-h-11">
                <Icon icon={Sparkles} size={16} className="text-arcane-400" />
                <span className="font-ui text-label font-semibold text-arcane-300">{t('creation.common.assistant.label')}</span>
                {time && <span className="font-mono text-meta text-parchment-400">{time}</span>}
                {canCopy && <CopyTextButton text={message.content} onError={(error) => console.error('Failed to copy assistant message:', error)} />}
            </div>
            {failed && !isInterrupted ? (
                <div className="rounded-lg border border-blood-500/40 bg-blood-500/10 px-3 py-2 font-ui text-label leading-relaxed text-parchment-100">
                    {message.content}
                </div>
            ) : <AssistantMarkdown content={message.content} isStreaming={isStreaming} />}
            {isInterrupted && <span className="font-ui text-caption italic text-parchment-400">{t(failed ? 'streaming.interrupted' : 'creation.common.assistant.stopped')}</span>}
            {!failed && appliedChanges.length > 0 && (
                <div className="mt-1 flex flex-wrap gap-1.5">
                    {appliedChanges.map((change, index) => {
                        const { label, title } = formatAppliedChange(change, t)
                        return change.kind === 'replace' ? (
                            <Badge key={index} tone="arcane" icon={<Sparkles size={12} />}>{label}</Badge>
                        ) : (
                            <Badge key={index} tone="live" icon={<Check size={12} />} title={title}>{label}</Badge>
                        )
                    })}
                </div>
            )}
        </div>
    )
}
