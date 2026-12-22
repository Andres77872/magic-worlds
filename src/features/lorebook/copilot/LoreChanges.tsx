/**
 * Everything a turn did in the draft, place by place: what it said and what it
 * says now. What waits for the author, and what the copilot would also change,
 * are in the same list with a button each.
 */
import { useTranslation } from 'react-i18next'
import { Undo2 } from 'lucide-react'
import { Button, Icon, Modal } from '@/ui/primitives'
import { LorebookChangeList } from '../components/LorebookChangeList'
import type { LorebookChange } from '../lorebookChanges'
import { readLore } from './loreEdits'
import type { LoreTurn } from './loreLedger'
import { changedEntry } from './loreWords'
import type { LoreCopilot } from './useLoreCopilot'

interface LoreChangesProps {
    copilot: LoreCopilot
    turn: LoreTurn
    onClose: () => void
    /** Takes to the draft what a past turn proposed. Without it the turn is one this studio knows. */
    onBring?: () => void
}

export function LoreChanges({ copilot, turn, onClose, onBring }: LoreChangesProps) {
    const { t } = useTranslation()
    const { draft } = copilot
    const locked = copilot.readOnly || copilot.busy
    const now = (change: LorebookChange) => (change.op === 'add' || change.op === 'delete' ? change : { ...change, before: readLore(draft, change) ?? null })
    const waiting = onBring ? [] : turn.waiting
    const rows = [
        ...turn.written.map((change) => ({ change, shown: change, note: null })),
        ...waiting.map((change) => ({ change, shown: now(change), note: 'waiting' as const })),
        ...turn.unasked.map((change) => ({ change, shown: now(change), note: 'unasked' as const })),
        ...(onBring ? turn.offers.map(({ change }) => ({ change, shown: change, note: null })) : []),
    ]
    const entries = new Set(rows.map(({ change }) => change.id))
    const one = entries.size === 1 && rows[0].change.id !== undefined
    return (
        <Modal
            open
            onClose={onClose}
            size="xl"
            title={one ? t('copilot.lorebook.changes.title', { entry: changedEntry(rows[0].change, draft, t) }) : t('copilot.changes.title')}
            footer={(
                <>
                    {onBring ? (
                        <Button variant="secondary" disabled={locked} onClick={() => { onBring(); onClose() }}>{t('copilot.lorebook.receipt.bring')}</Button>
                    ) : turn.written.length > 0 && (
                        <Button variant="ghost" disabled={locked} iconLeft={<Icon icon={Undo2} size={16} />} onClick={() => { copilot.undo(turn.id); onClose() }}>
                            {t('copilot.changes.undoTurn')}
                        </Button>
                    )}
                    <Button variant="primary" onClick={onClose}>{t('common.close')}</Button>
                </>
            )}
        >
            <p className="mb-3.5 font-ui text-label text-parchment-300">{t('copilot.lorebook.changes.note')}</p>
            {rows.length > 0 ? (
                <LorebookChangeList
                    entryNamed={one}
                    changes={rows.map(({ shown }) => shown)}
                    detail={(_, index) => {
                        const { change, note } = rows[index]
                        if (!note) return null
                        return (
                            <>
                                <p className="mt-0.5 font-ui text-caption text-arcane-300">{t(`copilot.changes.${note}`)}</p>
                                <div className="mt-1.5 flex flex-wrap gap-1.5">
                                    <Button variant="secondary" size="xs" disabled={locked} onClick={() => copilot.accept(turn.id, [change])}>
                                        {t(note === 'waiting' ? 'copilot.field.accept' : 'copilot.changes.take')}
                                    </Button>
                                    {note === 'waiting' && (
                                        <Button variant="ghost" size="xs" disabled={copilot.readOnly} onClick={() => copilot.discard(turn.id, [change])}>{t('copilot.field.discard')}</Button>
                                    )}
                                </div>
                            </>
                        )
                    }}
                />
            ) : <p className="font-ui text-body text-parchment-200">{t('copilot.changes.none')}</p>}
        </Modal>
    )
}
