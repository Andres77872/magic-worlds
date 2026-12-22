/**
 * What a turn left in the form, in one or two sentences, with the way to read it
 * and to take it back. It goes under the reply that did it.
 */
import { useState } from 'react'
import { useTranslation } from 'react-i18next'
import { ArrowRight, Eye, Undo2 } from 'lucide-react'
import type { AssistantProposalChange } from '@/shared/types/assistant.types'
import { Button, Icon, cx } from '@/ui/primitives'
import { editsOf, isBlank, type CardEdit } from './cardEdits'
import { CopilotChanges } from './CopilotChanges'
import { startedCategory, type CopilotTurn } from './copilotLedger'
import { quotedList } from './copilotWords'
import type { CardCopilot } from './useCardCopilot'

const FINE = 'mt-1.5 text-caption text-parchment-300'
const ACTIONS = 'mt-2 flex flex-wrap items-center gap-2'

const names = (copilot: CardCopilot, edits: readonly CardEdit[]) => [...new Set(edits.map((edit) => copilot.form.label(edit.place)))]

interface CopilotReceiptProps {
    copilot: CardCopilot
    turn: CopilotTurn
    /** The form holds something that is not saved. */
    dirty: boolean
}

export function CopilotReceipt({ copilot, turn, dirty }: CopilotReceiptProps) {
    const { t } = useTranslation()
    const [reading, setReading] = useState(false)
    const { run, written, undone } = turn
    const locked = copilot.readOnly || copilot.busy
    const fields = written.filter((edit) => !startedCategory(turn, edit))
    // A review's rewrites are read in the chat, not in the fields: there they are one more suggestion.
    const waiting = run.kind === 'review' ? [] : turn.waiting
    const unasked = run.kind === 'review' ? [...turn.waiting, ...turn.unasked] : turn.unasked

    const lead = run.kind === 'card' ? t(turn.partial ? 'copilot.receipt.cardPartial' : 'copilot.receipt.card')
        : run.kind === 'fill' && !run.one ? t('copilot.receipt.filled', { count: fields.length })
            : fields.length === 0 ? null
                : t(fields.every((edit) => isBlank(edit.before)) ? 'copilot.receipt.wrote'
                    : fields.every((edit) => isBlank(edit.after)) ? 'copilot.receipt.removed' : 'copilot.receipt.changed')
    const sentence = [
        lead && (fields.length > 0 ? t('copilot.receipt.with', { lead, fields: names(copilot, fields).join(', ') }) : t('copilot.receipt.bare', { lead })),
        turn.started.length > 0 && t('copilot.receipt.category', { count: turn.started.length, names: quotedList(turn.started, t) }),
    ].filter(Boolean).join(' ')
    const kept = undone?.kept ?? []
    const more = waiting.length > 0 || unasked.length > 0 || turn.omitted.length > 0
    if (written.length === 0 && !more) return null

    return (
        <div className="mt-2 first-of-type:mt-0">
            {written.length > 0 && <p className={cx(undone && 'text-parchment-300 line-through')}>{sentence}</p>}
            {undone && (
                <p className={FINE}>
                    {kept.length > 0
                        ? t('copilot.receipt.undoneKept', { fields: quotedList(kept.map((place) => copilot.form.label(place)), t) })
                        : t('copilot.receipt.undone')}
                </p>
            )}
            {!undone && written.length > 0 && dirty && <p className={FINE}>{t('copilot.receipt.unsaved')}</p>}
            {!undone && waiting.length > 0 && (
                <p className={written.length > 0 ? FINE : undefined}>
                    {t(run.kind === 'rewrite' || run.kind === 'ideas' ? 'copilot.receipt.waiting' : 'copilot.receipt.late',
                        { fields: quotedList(names(copilot, waiting), t) })}
                </p>
            )}
            {!undone && unasked.length > 0 && <p className={written.length > 0 ? FINE : undefined}>{t('copilot.receipt.unasked', { fields: quotedList(names(copilot, unasked), t) })}</p>}
            {!undone && turn.omitted.length > 0 && <p className={FINE}>{t('copilot.receipt.omitted', { fields: quotedList(names(copilot, turn.omitted), t) })}</p>}
            {!undone && (
                <div className={ACTIONS}>
                    <Button variant="secondary" size="xs" iconLeft={<Icon icon={Eye} size={14} />} onClick={() => setReading(true)}>{t('copilot.receipt.see')}</Button>
                    {written.length > 0 && (
                        <Button variant="ghost" size="xs" disabled={locked} iconLeft={<Icon icon={Undo2} size={14} />} onClick={() => copilot.undo(turn.id)}>
                            {t('copilot.receipt.undo')}
                        </Button>
                    )}
                    {waiting.length > 0 && (
                        <Button variant="ghost" size="xs" iconRight={<Icon icon={ArrowRight} size={14} />} onClick={() => copilot.form.show(waiting[0].place)}>
                            {t('copilot.receipt.go')}
                        </Button>
                    )}
                </div>
            )}
            {reading && <CopilotChanges copilot={copilot} turn={turn} onClose={() => setReading(false)} />}
        </div>
    )
}

/** A turn from before this form knew of it: another visit, another browser. What it proposed can still be brought in. */
export function PastProposal({ copilot, requestId, changes }: { copilot: CardCopilot; requestId: string; changes: readonly AssistantProposalChange[] }) {
    const { t } = useTranslation()
    const [reading, setReading] = useState(false)
    const { edits, omitted } = editsOf(changes)
    if (edits.length === 0 && omitted.length === 0) return null
    const bring = () => copilot.bringIn(requestId, changes)
    const turn: CopilotTurn = { id: requestId, run: { kind: 'chat' }, written: [], waiting: edits, omitted, unasked: [], started: [] }
    return (
        <div className="mt-2">
            <p className="text-parchment-300">{t('copilot.receipt.past', { fields: quotedList(names(copilot, edits.length > 0 ? edits : omitted), t) })}</p>
            <div className={ACTIONS}>
                <Button variant="secondary" size="xs" iconLeft={<Icon icon={Eye} size={14} />} onClick={() => setReading(true)}>{t('copilot.receipt.see')}</Button>
                <Button variant="ghost" size="xs" disabled={copilot.readOnly || copilot.busy} onClick={bring}>{t('copilot.receipt.bring')}</Button>
            </div>
            {reading && <CopilotChanges copilot={copilot} turn={turn} onClose={() => setReading(false)} onBring={bring} />}
        </div>
    )
}
