/** What the copilot reads beside the document on screen: a chip for each one, and the way to choose them. */
import { useTranslation } from 'react-i18next'
import { BookOpenText, Plus, X } from 'lucide-react'
import type { FocusRef } from '@/features/appAssistant/appKnowledge'
import { AssistantFocusPicker } from '@/features/appAssistant/components/AssistantFocusPicker'
import { FOCUS_ICONS } from '@/features/appAssistant/components/knowledgeIcons'
import { Chip, Icon } from '@/ui/primitives'
import { SOURCE_LIMIT, type CopilotSources as Sources } from './useCopilotSources'

export interface CopilotSourcesProps {
    sources: Sources
    locked: boolean
    /** Asks for something as soon as the cards are chosen, when the picker was opened to start from them. */
    start?: { title: string; hint: (limit: number) => string; apply: string; onApply: (refs: FocusRef[]) => void }
}

/** Goes last among the shortcuts. What was chosen has a line of its own. */
export function CopilotSources({ sources, locked, start }: CopilotSourcesProps) {
    const { t } = useTranslation()
    const { chosen, picking } = sources
    const starting = picking === 'start' ? start : undefined
    const books = chosen.filter(({ kind }) => kind === 'lorebook')
    // An author who starts from cards chooses cards: the books that were being read stay.
    const limit = starting ? SOURCE_LIMIT - books.length : SOURCE_LIMIT
    const open = () => sources.pick('read')
    return (
        <>
            {chosen.length === 0 ? (
                <Chip icon={<Icon icon={BookOpenText} size={13} />} disabled={locked} aria-haspopup="dialog" onClick={open}>{t('copilot.sources.add')}</Chip>
            ) : (
                <div className="flex basis-full flex-wrap items-center gap-1.5" role="group" aria-label={t('copilot.sources.also')}>
                    <span className="font-ui text-caption text-parchment-300">{t('copilot.sources.also')}</span>
                    {chosen.map((item) => (
                        <Chip
                            key={`${item.kind}:${item.id}`}
                            icon={<Icon icon={FOCUS_ICONS[item.kind]} size={13} />}
                            disabled={locked}
                            aria-label={t('copilot.sources.remove', { name: item.name })}
                            onClick={() => sources.remove(item)}
                        >
                            <span className="max-w-40 truncate">{item.name}</span>
                            <Icon icon={X} size={12} />
                        </Chip>
                    ))}
                    <Chip icon={<Icon icon={Plus} size={13} />} disabled={locked} aria-haspopup="dialog" aria-label={t('copilot.sources.change')} onClick={open}>
                        {t('copilot.sources.more')}
                    </Chip>
                </div>
            )}
            <AssistantFocusPicker
                open={picking !== null}
                onClose={() => sources.pick(null)}
                candidates={starting ? sources.candidates.filter(({ kind }) => kind !== 'lorebook') : sources.candidates}
                selected={starting ? chosen.filter(({ kind }) => kind !== 'lorebook') : chosen}
                limit={limit}
                copy={{
                    icon: BookOpenText,
                    eyebrow: t('creatorAids.copilot'),
                    title: starting?.title ?? t('copilot.sources.title'),
                    hint: starting?.hint(limit) ?? t('copilot.sources.hint', { limit }),
                    empty: t('copilot.sources.empty'),
                    ...(starting ? { apply: starting.apply } : {}),
                }}
                required={Boolean(starting)}
                onApply={(refs) => (starting ? starting.onApply([...books, ...refs]) : sources.choose(refs))}
            />
        </>
    )
}
