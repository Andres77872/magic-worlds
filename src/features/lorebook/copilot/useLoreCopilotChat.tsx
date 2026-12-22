/**
 * What the copilot adds to the chat beside a book: how it introduces itself, its
 * shortcuts, its review, and under each reply what it did in the draft or what it
 * offers to add.
 */
import type { ReactNode } from 'react'
import { useTranslation } from 'react-i18next'
import type { Lorebook, LorebookEntry, LorebookIssue } from '@/shared'
import { AssistantBubble } from '@/features/creation/common/components/assistant/AssistantBubble'
import { StreamingDots } from '@/features/creation/common/components/assistant/AssistantMarkdown'
import type { AssistantTurn, CopilotChat } from '@/features/creation/common/components/assistant/assistantModel'
import { CopilotButton } from '@/features/creation/common/copilot/copilotParts'
import { CopilotSources } from '@/features/creation/common/copilot/CopilotSources'
import { ReviewList } from '@/features/creation/common/copilot/CopilotReview'
import { Button, Chip } from '@/ui/primitives'
import { lorebookResourcesFromMetadata } from '../lorebookResources'
import { shownTokens } from '../lorebookTransforms'
import { LoreOffers } from './LoreOffers'
import { LoreReceipt, PastLore } from './LoreReceipt'
import { loreReview, type LoreReviewActions } from './loreReview'
import { PROPOSES, type LoreCopilot, type LoreLogEntry } from './useLoreCopilot'

export interface LoreCopilotChatOptions {
    /** The studio holds something that is not saved. */
    dirty: boolean
    /** The entry open in the editor. */
    selected: LorebookEntry | undefined
    /** The book as the review reads it, with what is still being typed. */
    book: Lorebook
    /** What the studio's own rules say about it. */
    issues: readonly LorebookIssue[]
    /** How each notice is settled. Null when nothing can be written. */
    actions: LoreReviewActions | null
}

export function useLoreCopilotChat(copilot: LoreCopilot, { dirty, selected, book, issues, actions }: LoreCopilotChatOptions): CopilotChat {
    const { t } = useTranslation()
    const { draft, busy, thread, log } = copilot
    const locked = busy || !thread.ready || copilot.readOnly

    const footer = ({ message }: AssistantTurn): ReactNode => {
        const id = message.metadata?.request_id
        if (message.role !== 'assistant' || typeof id !== 'string') return null
        const turn = copilot.turns.find((item) => item.id === id)
        if (turn) return <><LoreOffers copilot={copilot} turn={turn} /><LoreReceipt copilot={copilot} turn={turn} dirty={dirty} /></>
        if (message.tool_name !== PROPOSES) return null
        if (copilot.reading === id) return <p className="mt-2 text-parchment-300">{t('copilot.lorebook.reading')}<StreamingDots /></p>
        if (copilot.unread.has(id)) {
            return (
                <div className="mt-2 flex flex-wrap items-center gap-2">
                    <p className="text-parchment-300">{t('copilot.lorebook.unread')}</p>
                    <Button variant="secondary" size="xs" disabled={busy} onClick={() => copilot.readAgain(id)}>{t('copilot.card.retry')}</Button>
                </div>
            )
        }
        const proposal = copilot.proposals.get(id)
        return proposal ? <PastLore copilot={copilot} proposal={proposal} /> : null
    }

    const entry = (item: LoreLogEntry): ReactNode => {
        switch (item.kind) {
            case 'author':
            case 'copilot':
                return <AssistantBubble from={item.kind}><span className="whitespace-pre-wrap">{item.text}</span></AssistantBubble>
            case 'about':
                return <AssistantBubble from="copilot">{t('copilot.lorebook.about.ask')}</AssistantBubble>
            case 'card':
                return (
                    <AssistantBubble from="copilot">
                        <p>{t('copilot.lorebook.card.ask')}</p>
                        {!item.done && (
                            <div className="mt-2.5">
                                <CopilotButton disabled={locked} aria-haspopup="dialog" onClick={() => copilot.sources.pick('start')}>
                                    {t('copilot.lorebook.card.choose')}
                                </CopilotButton>
                            </div>
                        )}
                    </AssistantBubble>
                )
            case 'review':
                return (
                    <AssistantBubble from="copilot" wide>
                        <h4 className="mb-2 font-semibold text-parchment-50">
                            {t('copilot.lorebook.review.title', {
                                entries: t('lorebookStudio.shell.summary.entries', { count: draft.entries.length }),
                                tokens: t('loreStudio.editor.tokens', { count: draft.entries.reduce((sum, { content }) => sum + shownTokens(content), 0) }),
                            })}
                        </h4>
                        <ReviewList items={loreReview(book, issues, t, actions)} busy={busy} />
                        <div className="mt-2.5 flex flex-wrap items-center justify-between gap-2">
                            <span className="text-caption text-parchment-300">{t('copilot.review.local')}</span>
                            <CopilotButton disabled={locked} onClick={copilot.deepReview}>{t('copilot.review.deep')}</CopilotButton>
                        </div>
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
                <p>{t('copilot.lorebook.intro.what')}</p>
                <p className="mt-1.5">
                    {t('copilot.lorebook.intro.how')}
                    {lorebookResourcesFromMetadata(draft.metadata).length > 0 && ` ${t('copilot.lorebook.intro.files')}`}
                </p>
            </AssistantBubble>
        ),
        chips: (
            <div className="flex flex-wrap gap-1.5">
                {shortcut(t('copilot.lorebook.chips.propose'), copilot.propose)}
                {selected && shortcut(t('copilot.lorebook.chips.complete'), () => copilot.complete(selected))}
                {shortcut(t('copilot.lorebook.chips.review'), copilot.review)}
                <CopilotSources
                    sources={copilot.sources}
                    locked={locked}
                    start={{
                        title: t('copilot.lorebook.card.title'),
                        hint: (limit) => t('copilot.lorebook.card.hint', { limit }),
                        apply: t('copilot.lorebook.chips.propose'),
                        onApply: copilot.proposeFrom,
                    }}
                />
            </div>
        ),
        placeholder: t(copilot.asking ? 'copilot.lorebook.about.placeholder' : 'copilot.lorebook.ask'),
        take: copilot.take,
        takesNext: false,
        entries: log.map((item) => ({ id: item.id, after: item.after, node: entry(item) })),
        footer,
        keyFeatures: ['lorebook_assistant'],
    }
}
