/**
 * What the copilot adds to the chat beside a card's form: how it introduces
 * itself, its shortcuts, its own questions and review, and what each reply did
 * in the form.
 */
import type { ReactNode } from 'react'
import { useTranslation } from 'react-i18next'
import { Sparkles } from 'lucide-react'
import type { AssistantChatMessage } from '@/shared/types/assistant.types'
import { Button, Chip, Icon } from '@/ui/primitives'
import { AssistantBubble } from '../components/assistant/AssistantBubble'
import { StreamingDots } from '../components/assistant/AssistantMarkdown'
import type { AssistantTurn, CopilotChat } from '../components/assistant/assistantModel'
import type { CardReviewItem } from '../components/cardReviewItems'
import { CARD_DEPTH_MAX, type CardDepthLevel } from '../engine/cardDepth'
import { isBlank, readPlace, samePlace, sameValue } from './cardEdits'
import { CategoryOffers } from './CategoryOffers'
import { CopilotButton } from './copilotParts'
import { CopilotSources } from './CopilotSources'
import { COPILOT_KINDS } from './copilotKinds'
import { openPrompt, questionById, type CopilotLogEntry } from './copilotLog'
import { CopilotReceipt, PastProposal } from './CopilotReceipt'
import { findingsIn, ideasIn, quickReplies } from './copilotReply'
import { ReviewList } from './CopilotReview'
import type { CardCopilot } from './useCardCopilot'

export interface CopilotChatOptions {
    /** The form holds something that is not saved. */
    dirty: boolean
    /** What the app's own rules say about the card, read from the form as it is now. */
    review: readonly CardReviewItem[]
    level: CardDepthLevel
}

export function useCopilotChat(copilot: CardCopilot, { dirty, review, level }: CopilotChatOptions): CopilotChat {
    const { t } = useTranslation()
    const { form, card, busy, log, thread } = copilot
    const kind = COPILOT_KINDS[form.cardType].key
    const prompt = openPrompt(log)
    const locked = busy || !thread.ready || copilot.readOnly

    const quick = (labels: readonly string[], act: (label: string) => void) => labels.length > 0 && (
        <div className="mt-2.5 flex flex-wrap gap-2">
            {labels.map((label) => (
                <Chip key={label} disabled={locked} className="whitespace-normal text-left" onClick={() => act(label)}>{label}</Chip>
            ))}
        </div>
    )

    /** The copilot's own review: what the reply says and, for each place it names, the way to settle it. */
    const findings = (message: AssistantChatMessage): CardReviewItem[] => findingsIn(message).map((finding, index) => {
        const { place, note, value } = finding
        const item: CardReviewItem = { id: `${message.message_id}:${index}`, tone: 'todo', text: note }
        if (!place || !form.accepts(place) || copilot.readOnly) return item
        const now = readPlace(card, place)
        if (value !== undefined) {
            if (sameValue(now, value)) return { ...item, tone: 'ok' }
            return { ...item, actionLabel: t('copilot.changes.take'), onAction: () => copilot.offer(place, value) }
        }
        return isBlank(now)
            ? { ...item, ai: true, actionLabel: t('copilot.field.suggest'), onAction: () => copilot.suggest(place) }
            : { ...item, ai: true, actionLabel: t('copilot.field.improve'), onAction: () => copilot.improve(place, 'improve', note) }
    })

    /** What goes under a reply: what it did in the form, or what it offers to choose from. */
    const footer = (turn: AssistantTurn): ReactNode => {
        const { message, proposal } = turn
        if (message.role !== 'assistant') return null
        const id = message.metadata?.request_id
        const record = typeof id === 'string' ? copilot.turns.find((item) => item.id === id) : undefined
        if (!record) return typeof id === 'string' && proposal?.length ? <PastProposal copilot={copilot} requestId={id} changes={proposal} /> : null
        const { run } = record
        if (run.kind === 'categories') return <CategoryOffers copilot={copilot} turn={record} />

        const latest = thread.last?.id === message.message_id
        const found = run.kind === 'review' ? findings(message) : []
        const answers = run.kind === 'ideas' && prompt?.kind === 'question'
            && samePlace(questionById(form.cardType, prompt.question)?.place ?? { field: '' }, run.place)
        return (
            <>
                {found.length > 0 && <div className="mt-2.5"><ReviewList items={found} busy={busy} /></div>}
                <CopilotReceipt copilot={copilot} turn={record} dirty={dirty} />
                {latest && (run.kind === 'ideas' ? answers && quick(ideasIn(message), copilot.answer) : quick(quickReplies(message), copilot.ask))}
            </>
        )
    }

    const entry = (item: CopilotLogEntry): ReactNode => {
        switch (item.kind) {
            case 'author':
            case 'copilot':
                return <AssistantBubble from={item.kind}><span className="whitespace-pre-wrap">{item.text}</span></AssistantBubble>
            case 'idea':
                return (
                    <AssistantBubble from="copilot">
                        <p>{t(`copilot.kinds.${kind}.idea`)}</p>
                        {!item.done && (
                            <div className="mt-2.5">
                                <Chip disabled={locked} onClick={() => void copilot.take(t(`creatorAids.entry.example.${kind}`))}>{t('copilot.card.example')}</Chip>
                            </div>
                        )}
                    </AssistantBubble>
                )
            case 'card': {
                if (copilot.writing?.id === item.turn) return <AssistantBubble from="copilot">{t('copilot.card.writing')}<StreamingDots /></AssistantBubble>
                const turn = copilot.turns.find((record) => record.id === item.turn)
                if (!turn) return null
                const alone = kind === 'adventure' && [card.characters, card.persona, card.world].every(isBlank)
                return (
                    <>
                        <AssistantBubble from="copilot"><CopilotReceipt copilot={copilot} turn={turn} dirty={dirty} /></AssistantBubble>
                        {alone && !turn.undone && <AssistantBubble from="copilot">{t('copilot.card.cast')}</AssistantBubble>}
                    </>
                )
            }
            case 'failed':
                return (
                    <AssistantBubble from="copilot">
                        <p>{item.message}</p>
                        {!item.done && (
                            <div className="mt-2.5">
                                <Button variant="secondary" size="xs" disabled={locked} onClick={() => copilot.retry(item.id)}>{t('copilot.card.retry')}</Button>
                            </div>
                        )}
                    </AssistantBubble>
                )
            case 'review':
                return (
                    <AssistantBubble from="copilot" wide>
                        <h4 className="mb-2 font-semibold text-parchment-50">
                            {t('copilot.review.title', { level: t(`creation.common.depth.levels.${level}`), n: level, max: CARD_DEPTH_MAX })}
                        </h4>
                        <ReviewList items={review} busy={busy} />
                        <div className="mt-2.5 flex flex-wrap items-center justify-between gap-2">
                            <span className="text-caption text-parchment-300">{t('copilot.review.local')}</span>
                            <CopilotButton disabled={locked} onClick={copilot.deepReview}>{t('copilot.review.deep')}</CopilotButton>
                        </div>
                    </AssistantBubble>
                )
            case 'question':
                return (
                    <AssistantBubble from="copilot">
                        <p>{t(`copilot.kinds.${kind}.questions.${item.question}`, { who: form.name || t(`copilot.kinds.${kind}.who`) })}</p>
                        {!item.done && (
                            <div className="mt-2.5 flex flex-wrap gap-2">
                                <Chip tone="arcane" icon={<Icon icon={Sparkles} size={13} />} disabled={locked} onClick={copilot.askForIdeas}>{t('copilot.interview.ideas')}</Chip>
                                <Chip disabled={locked} onClick={copilot.answerByHand}>{t('copilot.interview.other')}</Chip>
                                <Chip disabled={locked} onClick={copilot.skipQuestion}>{t('copilot.interview.skip')}</Chip>
                            </div>
                        )}
                    </AssistantBubble>
                )
        }
    }

    const shortcut = (label: string, run: () => void) => <Chip tone="arcane" disabled={locked} onClick={run}>{label}</Chip>
    return {
        onHandle: copilot.onHandle,
        onThread: copilot.onThread,
        onProposal: copilot.onProposal,
        onNewChat: copilot.onNewChat,
        intro: (
            <AssistantBubble from="copilot">
                <p>{t('copilot.intro.what')}</p>
                <p className="mt-1.5">{t('copilot.intro.how')}</p>
            </AssistantBubble>
        ),
        chips: (
            <div className="flex flex-wrap gap-1.5">
                {copilot.blank ? (
                    <>
                        {shortcut(t('copilot.chips.card'), copilot.askForCard)}
                        {shortcut(t('copilot.chips.interview'), copilot.interview)}
                    </>
                ) : (
                    <>
                        {shortcut(t('copilot.chips.fill'), copilot.fill)}
                        {shortcut(t('copilot.chips.review'), copilot.review)}
                        {shortcut(t('copilot.chips.interview'), copilot.interview)}
                        {shortcut(t('copilot.chips.categories'), copilot.proposeCategories)}
                    </>
                )}
                <CopilotSources sources={copilot.sources} locked={locked} />
            </div>
        ),
        placeholder: prompt?.kind === 'question' ? t('copilot.answer')
            : prompt?.kind === 'idea' || copilot.blank ? t(`copilot.kinds.${kind}.placeholder`) : t('copilot.ask'),
        take: copilot.take,
        takesNext: prompt !== null || copilot.blank,
        entries: log.map((item) => ({ id: item.id, after: item.after, node: entry(item) })),
        footer,
        onStop: copilot.writing ? copilot.stop : undefined,
        keyFeatures: ['card_assistant', 'card_generation'],
    }
}
