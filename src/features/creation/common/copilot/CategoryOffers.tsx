/** The categories a reply suggests. Each goes in, comes out or opens from its own line. */
import { useTranslation } from 'react-i18next'
import { ArrowRight, Plus, Undo2 } from 'lucide-react'
import { Button, Icon } from '@/ui/primitives'
import { readPlace, sameValue } from './cardEdits'
import { CopilotButton } from './copilotParts'
import { COPILOT_KINDS } from './copilotKinds'
import { offeredCategories, type CopilotTurn } from './copilotLedger'
import type { CardCopilot } from './useCardCopilot'

export function CategoryOffers({ copilot, turn }: { copilot: CardCopilot; turn: CopilotTurn }) {
    const { t } = useTranslation()
    const { form, card } = copilot
    const locked = copilot.readOnly || copilot.busy
    const offers = offeredCategories(turn)
    if (offers.length === 0) {
        return <p className="mt-2 text-parchment-300">{t('copilot.categories.none', { name: form.name || t(`copilot.kinds.${COPILOT_KINDS[form.cardType].key}.this`) })}</p>
    }
    return (
        <ul data-wide className="mt-2 flex flex-col divide-y divide-line-faint border-t border-line-faint">
            {offers.map(({ name, edits }) => {
                const there = form.hasCategory(name)
                const untouched = edits.every((edit) => sameValue(readPlace(card, edit.place), edit.after))
                return (
                    <li key={name} className="flex items-center gap-2.5 py-2.5 last:pb-0">
                        <div className="min-w-0 flex-1">
                            <p className="font-semibold text-parchment-50">{name}</p>
                            <p className="text-caption text-parchment-300">{edits.map((edit) => form.label(edit.place)).join(' · ')}</p>
                        </div>
                        {!there ? (
                            <CopilotButton icon={false} disabled={locked} aria-label={`${t('copilot.categories.add')}: ${name}`} onClick={() => copilot.addCategory(turn.id, edits)}>
                                <span className="flex items-center gap-1.5"><Icon icon={Plus} size={14} />{t('copilot.categories.add')}</span>
                            </CopilotButton>
                        ) : untouched ? (
                            <Button variant="ghost" size="xs" disabled={locked} iconLeft={<Icon icon={Undo2} size={14} />}
                                aria-label={`${t('copilot.categories.remove')}: ${name}`} onClick={() => copilot.removeCategory(turn.id, name, edits)}>
                                {t('copilot.categories.remove')}
                            </Button>
                        ) : (
                            <Button variant="secondary" size="xs" iconRight={<Icon icon={ArrowRight} size={14} />}
                                aria-label={`${t('copilot.categories.open')}: ${name}`} onClick={() => form.show(edits[0].place)}>
                                {t('copilot.categories.open')}
                            </Button>
                        )}
                    </li>
                )
            })}
        </ul>
    )
}
