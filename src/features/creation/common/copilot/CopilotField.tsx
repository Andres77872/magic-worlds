/**
 * The copilot in a field of the form: at the end of its label, what the field
 * says is the copilot's, how to take it back and the button that writes it; in
 * its place, the version that waits for the author.
 */
import { useRef, useState, type ReactNode } from 'react'
import { useTranslation } from 'react-i18next'
import { ChevronDown } from 'lucide-react'
import { Button, Icon, Popover } from '@/ui/primitives'
import { useFieldContext } from '@/ui/primitives/fieldContext'
import { ChangedValue } from '@/ui/components/common/ChangeComparison'
import { isBlank, type CardEdit, type CardPlace } from './cardEdits'
import { useCopilotField } from './copilotFields'
import { COPILOT_KINDS } from './copilotKinds'
import type { RewriteHow } from './copilotLedger'
import { CopilotButton, PendingBlock, TextDiff, UndoLink, WrittenMark } from './copilotParts'

const MENU_ITEM = 'flex w-full flex-col items-start px-3 py-2 text-left font-ui text-label text-parchment-100 transition-colors hover:bg-parchment-50/5'

/** Three ways to rewrite a text that is already there. */
function ImproveMenu({ place, field, sharper, busy, disabled }: { place: CardPlace; field: string; sharper: string; busy: boolean; disabled: boolean }) {
    const { t } = useTranslation()
    const found = useCopilotField(place)
    const anchor = useRef<HTMLButtonElement>(null)
    const [open, setOpen] = useState(false)
    const pick = (how: RewriteHow, hint?: string) => {
        setOpen(false)
        found?.copilot.improve(place, how, hint)
    }
    return (
        <>
            <CopilotButton
                ref={anchor}
                busy={busy}
                disabled={disabled}
                aria-label={t('copilot.field.named', { action: t('copilot.field.improve'), field })}
                aria-haspopup="dialog"
                aria-expanded={open}
                iconRight={<Icon icon={ChevronDown} size={13} />}
                onClick={() => setOpen((isOpen) => !isOpen)}
            >
                {t('copilot.field.improve')}
            </CopilotButton>
            <Popover open={open} onClose={() => setOpen(false)} anchorRef={anchor} width={300} label={t('copilot.field.named', { action: t('copilot.field.improve'), field })}>
                <div className="flex min-h-0 flex-col overflow-y-auto py-1.5">
                    <button type="button" className={MENU_ITEM} onClick={() => pick('wording')}>{t('copilot.field.wording')}</button>
                    <button type="button" className={MENU_ITEM} onClick={() => pick('shorter')}>{t('copilot.field.shorter')}</button>
                    <button type="button" className={MENU_ITEM} onClick={() => pick('sharper', sharper.charAt(0).toLowerCase() + sharper.slice(1))}>
                        {t('copilot.field.sharper')}
                        <span className="text-caption text-parchment-300">{sharper}</span>
                    </button>
                    <p className="px-3 pb-1.5 pt-2 font-ui text-caption text-parchment-300">{t('copilot.field.note')}</p>
                </div>
            </Popover>
        </>
    )
}

interface CopilotFieldEndProps {
    place: CardPlace | undefined
    /** The field's name, for the buttons to say what they write. */
    field: string
    /** `fill`: only while it is empty, for a list the author builds piece by piece. */
    offers?: 'write' | 'fill'
}

/** The end of a field's label row. */
export function CopilotFieldEnd({ place, field, offers = 'write' }: CopilotFieldEndProps) {
    const { t } = useTranslation()
    const found = useCopilotField(place)
    if (!found || !place) return null
    const { copilot, state, value } = found
    const blank = isBlank(value)
    const waiting = state.waiting?.asked === true
    const disabled = copilot.readOnly || copilot.busy
    const main = 'field' in place && place.field === 'description'
    return (
        <>
            {state.written && <WrittenMark />}
            <span className="ml-auto flex items-center gap-2">
                {state.written && !waiting && <UndoLink field={field} disabled={disabled} onClick={() => copilot.undoField(place)} />}
                {waiting ? null : blank ? (
                    <CopilotButton
                        busy={state.busy}
                        disabled={disabled}
                        aria-label={t('copilot.field.named', { action: t('copilot.field.suggest'), field })}
                        onClick={() => copilot.suggest(place)}
                    >
                        {t('copilot.field.suggest')}
                    </CopilotButton>
                ) : offers === 'fill' ? null : main ? (
                    <ImproveMenu place={place} field={field} busy={state.busy} disabled={disabled}
                        sharper={t(`copilot.kinds.${COPILOT_KINDS[copilot.form.cardType].key}.sharper`)} />
                ) : (
                    <CopilotButton
                        busy={state.busy}
                        disabled={disabled}
                        aria-label={t('copilot.field.named', { action: t('copilot.field.improve'), field })}
                        onClick={() => copilot.improve(place, 'improve')}
                    >
                        {t('copilot.field.improve')}
                    </CopilotButton>
                )}
            </span>
        </>
    )
}

/** `inPlace`: the block has taken the control's place. */
function PendingVersion({ place, turn, edit, inPlace }: { place: CardPlace; turn: string; edit: CardEdit; inPlace: boolean }) {
    const { t } = useTranslation()
    const found = useCopilotField(place)
    const fieldId = useFieldContext()?.id
    if (!found) return null
    const { copilot, value } = found
    // Another version is something to ask the copilot for, not a connected app that already left.
    const fromApp = copilot.turns.some(({ id, run }) => id === turn && run.kind === 'app')
    /** The block goes away under the focus, which returns to the field. */
    const leave = (act: () => void) => () => {
        act()
        copilot.form.show(place)
    }
    return (
        <PendingBlock
            id={inPlace ? fieldId : undefined}
            readOnly={copilot.readOnly}
            busy={copilot.busy}
            onAccept={leave(() => copilot.accept(turn, [edit]))}
            onDiscard={leave(() => copilot.discard(turn, [place]))}
            note={fromApp ? t('copilot.field.pendingApp') : undefined}
            more={!fromApp && (
                <Button variant="secondary" size="sm" disabled={copilot.readOnly || copilot.busy} onClick={() => copilot.another(turn, place)}>
                    {t(found.state.busy ? 'copilot.field.writing' : 'copilot.field.another')}
                </Button>
            )}
        >
            {typeof edit.after === 'string'
                ? <TextDiff before={typeof value === 'string' ? value : ''} after={edit.after} />
                : <div className="font-narrative text-base text-parchment-100"><ChangedValue value={copilot.form.reads(place, edit.after)} /></div>}
        </PendingBlock>
    )
}

/**
 * The field's control and the version that waits for it. One the author asked for
 * takes the control's place until they decide. One that arrived while they were
 * writing goes under it: their text is still being written.
 */
export function CopilotFieldBody({ place, children }: { place: CardPlace | undefined; children: ReactNode }) {
    const found = useCopilotField(place)
    const waiting = found?.state.waiting
    if (!waiting || !place) return <>{children}</>
    const block = <PendingVersion key={`${waiting.turn}:${String(waiting.edit.after)}`} place={place} turn={waiting.turn} edit={waiting.edit} inPlace={waiting.asked} />
    return waiting.asked ? block : <>{children}<div className="mt-2">{block}</div></>
}
