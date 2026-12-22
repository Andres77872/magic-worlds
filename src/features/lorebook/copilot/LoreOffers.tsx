/**
 * The entries a reply proposes, one card each: what it is, what the AI would
 * read and the keywords that bring it. Each goes in, comes out or is dropped from
 * its own card, and so does an entry the copilot would remove.
 */
import { useTranslation } from 'react-i18next'
import { ArrowRight, Check, Undo2 } from 'lucide-react'
import type { LorebookEntry } from '@/shared'
import { BackLink } from '@/features/creation/common/copilot/copilotParts'
import { Badge, Button, Icon, cx } from '@/ui/primitives'
import { entryTypeLabelKey } from '../lorebookCopy'
import { shownTokens } from '../lorebookTransforms'
import { offerState, type LoreOffer, type LoreTurn, type OfferState } from './loreLedger'
import type { LoreCopilot } from './useLoreCopilot'

interface OfferProps {
    copilot: LoreCopilot
    turn: string
    offer: LoreOffer
    state: OfferState
}

function OfferCard({ copilot, turn, offer, state }: OfferProps) {
    const { t } = useTranslation()
    const { change } = offer
    const removal = change.op === 'delete'
    const entry = (removal ? change.before : change.after) as LorebookEntry
    const title = change.title?.trim() || t('copilot.lorebook.untitled')
    const locked = copilot.readOnly || copilot.busy
    const named = (action: string) => `${action}: ${title}`
    const words = {
        add: t('copilot.lorebook.offers.add'), remove: t('copilot.lorebook.offers.remove'), drop: t('copilot.lorebook.offers.drop'),
        undo: t('copilot.receipt.undo'), open: t('copilot.lorebook.offers.open'), restore: t('copilot.lorebook.offers.restore'),
    }
    const undo = (run: () => void) => (
        <Button variant="ghost" size="xs" disabled={locked} iconLeft={<Icon icon={Undo2} size={14} />} aria-label={named(words.undo)} onClick={run}>{words.undo}</Button>
    )
    return (
        <li className={cx('rounded-md border border-line-faint bg-ink-800 px-3 py-2.5', state === 'dropped' && 'opacity-70')}>
            <h5 className="flex flex-wrap items-center gap-2 font-semibold text-parchment-50">
                <Badge tone="neutral">{t(entryTypeLabelKey(entry.entryType))}</Badge>
                <span className={cx('min-w-0', state === 'dropped' && 'text-parchment-300 line-through')}>{title}</span>
            </h5>
            {removal ? <p className="mt-1 text-parchment-200">{t('copilot.lorebook.offers.removal')}</p> : <>
                <p className="mt-1 whitespace-pre-wrap font-narrative text-parchment-200">{entry.content}</p>
                <div className="mt-2 flex flex-wrap items-center gap-1.5">
                    {entry.keys.map((key) => <Badge key={key} tone="neutral" className="px-2 py-0.5">{key}</Badge>)}
                    <span className="font-mono text-caption text-parchment-300">{t('loreStudio.editor.tokens', { count: shownTokens(entry.content) })}</span>
                </div>
            </>}
            <div className="mt-2.5 flex flex-wrap items-center gap-2">
                {state === 'open' && <>
                    {removal ? (
                        <Button variant="secondary" size="xs" disabled={locked} aria-label={named(words.remove)} onClick={() => copilot.takeOut(turn, offer)}>{words.remove}</Button>
                    ) : (
                        <Button variant="primary" size="xs" disabled={locked} aria-label={named(words.add)} onClick={() => copilot.add(turn, [change])}>{words.add}</Button>
                    )}
                    <Button variant="ghost" size="xs" disabled={copilot.readOnly} aria-label={named(words.drop)} onClick={() => copilot.drop(turn, offer, true)}>{words.drop}</Button>
                </>}
                {(state === 'there' || state === 'edited') && (
                    <Badge tone="live" icon={<Icon icon={Check} size={12} />}>{t(removal ? 'copilot.lorebook.offers.removed' : 'copilot.lorebook.offers.in')}</Badge>
                )}
                {state === 'there' && undo(() => (removal ? copilot.putBack(turn, offer) : copilot.takeOut(turn, offer)))}
                {state === 'edited' && (
                    <Button variant="ghost" size="xs" iconRight={<Icon icon={ArrowRight} size={14} />} aria-label={named(words.open)} onClick={() => copilot.show(change.id!, { focus: true })}>
                        {words.open}
                    </Button>
                )}
                {state === 'dropped' && <>
                    <span className="text-caption text-parchment-300">{t('copilot.lorebook.offers.dropped')}</span>
                    <BackLink disabled={copilot.readOnly} aria-label={named(words.restore)} onClick={() => copilot.drop(turn, offer, false)}>{words.restore}</BackLink>
                </>}
                {state === 'gone' && <span className="text-caption text-parchment-300">{t('copilot.lorebook.offers.gone')}</span>}
            </div>
        </li>
    )
}

export function LoreOffers({ copilot, turn }: { copilot: LoreCopilot; turn: LoreTurn }) {
    const { t } = useTranslation()
    if (turn.offers.length === 0) return null
    const offers = turn.offers.map((offer) => ({ offer, state: offerState(offer, copilot.draft) }))
    const open = offers.flatMap(({ offer, state }) => (offer.change.op === 'add' && state === 'open' ? [offer.change] : []))
    return (
        <div data-wide className="mt-2">
            {open.length > 0 && <p className="text-caption text-parchment-300">{t('copilot.lorebook.offers.lead')}</p>}
            <ul className="mt-2 flex flex-col gap-2">
                {offers.map(({ offer, state }) => <OfferCard key={offer.change.id} copilot={copilot} turn={turn.id} offer={offer} state={state} />)}
            </ul>
            {open.length > 1 && (
                <Button variant="secondary" size="xs" className="mt-2.5" disabled={copilot.readOnly || copilot.busy} onClick={() => copilot.add(turn.id, open)}>
                    {t('copilot.lorebook.offers.all', { count: open.length })}
                </Button>
            )}
        </div>
    )
}
