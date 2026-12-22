/**
 * Everything a turn did, field by field: what the form had and what it has now.
 * What waits for the author, and what the copilot would also change, are in the
 * same list with a button each, so nothing it proposed is out of sight.
 */
import { useTranslation } from 'react-i18next'
import { Undo2 } from 'lucide-react'
import { ChangeComparison, ChangedValue, type ComparedChange } from '@/ui/components/common/ChangeComparison'
import { Button, Icon, Modal } from '@/ui/primitives'
import { placeKey, readPlace, type CardEdit, type CardPlace } from './cardEdits'
import { startedCategory, type CopilotTurn } from './copilotLedger'
import type { CardCopilot } from './useCardCopilot'

interface CopilotChangesProps {
    copilot: CardCopilot
    turn: CopilotTurn
    onClose: () => void
    /** Takes to the form what a past turn proposed. Without it the turn is one this form knows. */
    onBring?: () => void
}

export function CopilotChanges({ copilot, turn, onClose, onBring }: CopilotChangesProps) {
    const { t } = useTranslation()
    const { form, card } = copilot
    const locked = copilot.readOnly || copilot.busy
    const row = (group: string, edit: CardEdit, before: unknown, detail?: ComparedChange['detail']): ComparedChange => ({
        id: `${group}:${placeKey(edit.place)}`,
        label: form.label(edit.place),
        detail,
        before: <ChangedValue value={form.reads(edit.place, before)} />,
        after: <ChangedValue value={form.reads(edit.place, edit.after)} empty={t('copilot.changes.removed')} />,
    })
    const note = (text: string, ...actions: { label: string; run: () => void }[]) => (
        <>
            <p className="mt-0.5 font-ui text-caption text-arcane-300">{text}</p>
            {!onBring && <div className="mt-1.5 flex flex-wrap gap-1.5">
                {actions.map(({ label, run }, index) => (
                    <Button key={label} variant={index === 0 ? 'secondary' : 'ghost'} size="xs" disabled={locked} onClick={run}>{label}</Button>
                ))}
            </div>}
        </>
    )
    const take = (edit: CardEdit) => copilot.accept(turn.id, [edit])
    const drop = (place: CardPlace) => copilot.discard(turn.id, [place])
    const now = (edit: CardEdit) => readPlace(card, edit.place)

    const changes: ComparedChange[] = [
        ...turn.written.filter((edit) => !startedCategory(turn, edit)).map((edit) => row('written', edit, edit.before)),
        ...turn.started.map((name): ComparedChange => ({
            id: `category:${name}`,
            label: t('copilot.changes.category'),
            before: <ChangedValue value={null} empty={t('copilot.changes.absent')} />,
            after: (
                <dl className="flex flex-col gap-1.5">
                    <dt className="font-ui text-label font-semibold">{name}</dt>
                    {turn.written.filter((edit) => startedCategory(turn, edit) === name).map((edit) => (
                        <dd key={placeKey(edit.place)} className="m-0">
                            <span className="font-ui text-caption">{form.label(edit.place)}: </span>
                            <ChangedValue value={edit.after} />
                        </dd>
                    ))}
                </dl>
            ),
        })),
        ...turn.waiting.map((edit) => row('waiting', edit, onBring ? edit.before : now(edit), onBring ? undefined : note(t('copilot.changes.waiting'),
            { label: t('copilot.field.accept'), run: () => take(edit) },
            { label: t('copilot.field.discard'), run: () => drop(edit.place) }))),
        ...turn.unasked.map((edit) => row('unasked', edit, now(edit),
            form.accepts(edit.place) ? note(t('copilot.changes.unasked'), { label: t('copilot.changes.take'), run: () => take(edit) }) : note(t('copilot.changes.unasked')))),
        ...turn.omitted.map((edit) => row('omitted', edit, now(edit),
            note(t('copilot.changes.omitted'), { label: t('copilot.changes.remove'), run: () => take(edit) }))),
    ]
    return (
        <Modal
            open
            onClose={onClose}
            size="xl"
            title={t('copilot.changes.title')}
            footer={
                <>
                    {onBring ? (
                        <Button variant="secondary" disabled={locked} onClick={() => { onBring(); onClose() }}>{t('copilot.receipt.bring')}</Button>
                    ) : turn.written.length > 0 && (
                        <Button variant="ghost" disabled={locked} iconLeft={<Icon icon={Undo2} size={16} />} onClick={() => { copilot.undo(turn.id); onClose() }}>
                            {t('copilot.changes.undoTurn')}
                        </Button>
                    )}
                    <Button variant="primary" onClick={onClose}>{t('common.close')}</Button>
                </>
            }
        >
            <p className="mb-3.5 font-ui text-label text-parchment-300">{t('copilot.changes.note')}</p>
            {changes.length > 0 ? <ChangeComparison changes={changes} /> : <p className="font-ui text-body text-parchment-200">{t('copilot.changes.none')}</p>}
        </Modal>
    )
}
