/**
 * TriggersField — chip editor for a card's trigger keywords.
 *
 * Triggers are the words that pull a character / world / adventure into the
 * scene when they appear in the adventure chat. Matching happens server-side
 * and is case-insensitive, so stored case is irrelevant — we only trim, drop
 * empties, and dedupe case-insensitively here.
 *
 * One box, like a text field: the words already added sit inside it as chips,
 * each with its own remove button, and the text box follows them.
 */

import { useId, useState, type ComponentPropsWithRef, type KeyboardEvent } from 'react'
import { useTranslation } from 'react-i18next'
import { X } from 'lucide-react'
import { Field, Icon, cx } from '@/ui/primitives'
import { useFieldContext } from '@/ui/primitives/fieldContext'
import type { CardPlace } from '../copilot/cardEdits'
import { CopilotFieldBody, CopilotFieldEnd } from '../copilot/CopilotField'
import { useCopilotField } from '../copilot/copilotFields'

export interface TriggersFieldProps {
    values: string[]
    onChange: (next: string[]) => void
    /** Optionally keep partial input with the owning record until blur/Enter. */
    draftValue?: string
    onDraftChange?: (value: string) => void
    label?: string
    /** Under the box. An empty string leaves it out. */
    helper?: string
    placeholder?: string
    maxValues?: number
    limitReachedText?: string
    /** The id of the text box, for a notice that sends the author back to it. */
    inputId?: string
    /** A word drawn in amber: one that works but is likely to misfire. */
    warn?: (value: string) => boolean
    /** Where the card stores them, for a list the copilot writes. */
    place?: CardPlace
}

/** The text box inside the chip box: no border of its own, wired to the Field's label and helper. */
function BoxInput({ id, ...rest }: ComponentPropsWithRef<'input'>) {
    const ctx = useFieldContext()
    return (
        <input
            id={id ?? ctx?.id}
            aria-invalid={ctx?.invalid || undefined}
            aria-describedby={ctx?.describedById}
            className="min-w-40 flex-1 bg-transparent px-1.5 py-1 font-ui text-body text-fg placeholder:text-fg-faint focus:outline-none disabled:cursor-not-allowed"
            {...rest}
        />
    )
}

export function TriggersField({
    values,
    onChange,
    draftValue,
    onDraftChange,
    label,
    helper,
    placeholder,
    maxValues,
    limitReachedText,
    inputId,
    warn,
    place,
}: TriggersFieldProps) {
    const { t } = useTranslation()
    const copilot = useCopilotField(place)
    const ownId = useId()
    const id = inputId ?? ownId
    const resolvedLabel = label ?? t('creation.common.triggers.label')
    const resolvedHelper = helper ?? t('creation.common.triggers.helper')
    const resolvedPlaceholder = placeholder ?? t('creation.common.triggers.placeholder')
    const [localDraft, setLocalDraft] = useState('')
    const draft = draftValue ?? localDraft
    const setDraft = (value: string) => {
        if (draftValue === undefined) setLocalDraft(value)
        if (value !== draft) onDraftChange?.(value)
    }
    const limitReached = typeof maxValues === 'number' && values.length >= maxValues

    const commit = (raw: string) => {
        const next = raw.trim()
        setDraft('')
        if (!next) return
        if (limitReached) return
        // Dedupe case-insensitively — the server matcher casefolds both sides.
        if (values.some((value) => value.toLowerCase() === next.toLowerCase())) return
        onChange([...values, next])
    }

    const remove = (index: number) => {
        onChange(values.filter((_, i) => i !== index))
    }

    const handleKeyDown = (e: KeyboardEvent<HTMLInputElement>) => {
        if (e.key === 'Enter' || e.key === ',') {
            e.preventDefault()
            commit(draft)
        } else if (e.key === 'Backspace' && !draft && values.length > 0) {
            remove(values.length - 1)
        }
    }

    return (
        <Field
            label={resolvedLabel}
            labelEnd={copilot ? <CopilotFieldEnd place={place} field={resolvedLabel} offers="fill" /> : undefined}
            htmlFor={id}
            helper={(limitReached && limitReachedText ? limitReachedText : resolvedHelper) || undefined}
        >
            <CopilotFieldBody place={place}>
                <div className="flex w-full flex-wrap items-center gap-1.5 rounded-md border border-line bg-surface-raised p-1.5 transition-all hover:border-line-strong focus-within:border-ember-500 focus-within:shadow-input-focus">
                    {values.map((value, index) => (
                        <span
                            key={`${value}-${index}`}
                            className={cx(
                                'inline-flex max-w-full items-center gap-1 rounded-full border bg-ink-600 py-1 pl-3 pr-1 font-ui text-caption font-medium',
                                warn?.(value) ? 'border-amber-500/55 text-amber-500' : 'border-parchment-50/[.08] text-parchment-200',
                            )}
                        >
                            <span className="min-w-0 truncate">{value}</span>
                            <button
                                type="button"
                                onClick={() => remove(index)}
                                aria-label={t('creatorAids.triggers.remove', { value })}
                                title={t('creatorAids.triggers.remove', { value })}
                                className="grid size-5 shrink-0 cursor-pointer place-items-center rounded-full text-parchment-400 transition-colors hover:bg-parchment-50/10 hover:text-parchment-50 disabled:cursor-not-allowed"
                            >
                                <Icon icon={X} size={12} />
                            </button>
                        </span>
                    ))}
                    <BoxInput
                        id={id}
                        value={draft}
                        onChange={(e) => setDraft(e.target.value)}
                        onKeyDown={handleKeyDown}
                        onBlur={() => commit(draft)}
                        placeholder={resolvedPlaceholder}
                        disabled={limitReached}
                    />
                </div>
            </CopilotFieldBody>
        </Field>
    )
}
