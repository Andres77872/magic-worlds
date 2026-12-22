/**
 * What a turn left in the draft, entry by entry, with the way to read it and to
 * take it back. It goes under the reply that did it.
 */
import { useState } from 'react'
import { useTranslation } from 'react-i18next'
import { ArrowRight, Eye, Undo2 } from 'lucide-react'
import type { LorebookProposal } from '@/shared'
import { Button, Icon, cx } from '@/ui/primitives'
import { isBlank } from '@/features/creation/common/copilot/cardEdits'
import { listOf, quotedList } from '@/features/creation/common/copilot/copilotWords'
import type { LorebookChange } from '../lorebookChanges'
import { settleLore, type LoreTurn } from './loreLedger'
import { LoreChanges } from './LoreChanges'
import { changedEntry, changedField, changedPlace } from './loreWords'
import type { LoreCopilot } from './useLoreCopilot'

const FINE = 'mt-1.5 text-caption text-parchment-300'
const ACTIONS = 'mt-2 flex flex-wrap items-center gap-2'

interface LoreReceiptProps {
    copilot: LoreCopilot
    turn: LoreTurn
    /** The studio holds something that is not saved. */
    dirty: boolean
}

export function LoreReceipt({ copilot, turn, dirty }: LoreReceiptProps) {
    const { t } = useTranslation()
    const [reading, setReading] = useState(false)
    const { draft } = copilot
    const { run, written, undone } = turn
    const locked = copilot.readOnly || copilot.busy
    // A version of an entry's text waits beside it. The rest can only be read, and taken, in the list of changes.
    const texts = turn.waiting.filter((change) => change.field === 'content')
    const others = [...turn.waiting.filter((change) => change.field !== 'content'), ...turn.unasked]
    if (written.length + texts.length + others.length === 0) return null

    const entries = [...new Set(written.map((change) => change.id))]
    const sentence = (id: string | undefined) => {
        const changes = written.filter((change) => change.id === id)
        const fields = listOf(changes.map((change) => changedField(change, t)), t)
        if (id === undefined) return t('copilot.lorebook.receipt.book', { fields })
        return t(`copilot.lorebook.receipt.${changes.every((change) => isBlank(change.before)) ? 'added' : 'changed'}`,
            { entry: changedEntry(changes[0], draft, t), fields })
    }
    const names = (changes: readonly LorebookChange[]) => listOf(changes.map((change) => changedPlace(change, draft, t)), t)
    const kept = undone?.kept ?? []
    const quiet = written.length > 0 ? FINE : undefined
    return (
        <div className="mt-2 first-of-type:mt-0">
            {entries.map((id) => <p key={id ?? 'book'} className={cx('not-first:mt-1', undone && 'text-parchment-300 line-through')}>{sentence(id)}</p>)}
            {undone ? (
                <p className={FINE}>{kept.length > 0 ? t('copilot.receipt.undoneKept', { fields: names(kept) }) : t('copilot.lorebook.receipt.undone')}</p>
            ) : (
                <>
                    {written.length > 0 && dirty && <p className={FINE}>{t('copilot.lorebook.receipt.unsaved')}</p>}
                    {texts.length > 0 && (
                        <p className={quiet}>
                            {t(run.kind === 'shorten' ? 'copilot.receipt.waiting' : 'copilot.receipt.late',
                                { fields: quotedList(texts.map((change) => changedEntry(change, draft, t)), t) })}
                        </p>
                    )}
                    {others.length > 0 && <p className={quiet}>{t('copilot.receipt.unasked', { fields: names(others) })}</p>}
                    <div className={ACTIONS}>
                        <Button variant="secondary" size="xs" iconLeft={<Icon icon={Eye} size={14} />} onClick={() => setReading(true)}>{t('copilot.receipt.see')}</Button>
                        {written.length > 0 && (
                            <Button variant="ghost" size="xs" disabled={locked} iconLeft={<Icon icon={Undo2} size={14} />} onClick={() => copilot.undo(turn.id)}>
                                {t('copilot.receipt.undo')}
                            </Button>
                        )}
                        {texts.length > 0 && (
                            <Button variant="ghost" size="xs" iconRight={<Icon icon={ArrowRight} size={14} />} onClick={() => copilot.show(texts[0].id!, { focus: true })}>
                                {t('copilot.lorebook.receipt.go')}
                            </Button>
                        )}
                    </div>
                </>
            )}
            {reading && <LoreChanges copilot={copilot} turn={turn} onClose={() => setReading(false)} />}
        </div>
    )
}

/** A turn from before this studio knew of it: another visit, another browser. What it proposed can still be brought in. */
export function PastLore({ copilot, proposal }: { copilot: LoreCopilot; proposal: LorebookProposal }) {
    const { t } = useTranslation()
    const [reading, setReading] = useState(false)
    const left = settleLore(proposal.request_id, { kind: 'chat' }, proposal.changes, copilot.draft)
    const count = left.written.length + left.waiting.length + left.offers.length
    if (proposal.receipt || count === 0) return <p className={FINE}>{t('copilot.lorebook.receipt.there')}</p>
    const bring = () => copilot.bringIn(proposal.request_id)
    return (
        <div className="mt-2">
            <p className="text-parchment-300">{t('copilot.lorebook.receipt.past', { count })}</p>
            <div className={ACTIONS}>
                <Button variant="secondary" size="xs" iconLeft={<Icon icon={Eye} size={14} />} onClick={() => setReading(true)}>{t('copilot.receipt.see')}</Button>
                <Button variant="ghost" size="xs" disabled={copilot.readOnly || copilot.busy} onClick={bring}>{t('copilot.lorebook.receipt.bring')}</Button>
            </div>
            {reading && <LoreChanges copilot={copilot} turn={{ ...left, written: [...left.written, ...left.waiting], waiting: [] }} onClose={() => setReading(false)} onBring={bring} />}
        </div>
    )
}
