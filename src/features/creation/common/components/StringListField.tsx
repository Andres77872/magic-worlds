/**
 * StringListField — small chip editor for short string arrays.
 */

import { useState, type KeyboardEvent } from 'react'
import { X } from 'lucide-react'
import { Chip, Field, Icon, Input } from '@/ui/primitives'
import type { CardPlace } from '../copilot/cardEdits'
import { CopilotFieldBody, CopilotFieldEnd } from '../copilot/CopilotField'
import { useCopilotField } from '../copilot/copilotFields'

export interface StringListFieldProps {
    values: string[]
    onChange: (next: string[]) => void
    label: string
    helper?: string
    placeholder?: string
    removeLabel?: string
    /** Where the card stores it, for a list the copilot writes. */
    place?: CardPlace
    /** The id of the text box, for whoever takes the author to it. */
    inputId?: string
}

export function StringListField({
    values,
    onChange,
    label,
    helper,
    placeholder,
    removeLabel = 'Remove item',
    place,
    inputId,
}: StringListFieldProps) {
    const [draft, setDraft] = useState('')
    const copilot = useCopilotField(place)

    const commit = (raw: string) => {
        const next = raw.trim()
        setDraft('')
        if (!next) return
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
            label={label}
            labelEnd={copilot ? <CopilotFieldEnd place={place} field={label} offers="fill" /> : undefined}
            htmlFor={inputId}
            helper={helper}
        >
            <CopilotFieldBody place={place}>
                {values.length > 0 && (
                    <div className="mb-2 flex flex-wrap gap-2">
                        {values.map((value, index) => (
                            <Chip
                                key={`${value}-${index}`}
                                active
                                onClick={() => remove(index)}
                                title={removeLabel}
                                icon={<Icon icon={X} size={13} />}
                            >
                                {value}
                            </Chip>
                        ))}
                    </div>
                )}
                <Input
                    id={inputId}
                    value={draft}
                    onChange={(e) => setDraft(e.target.value)}
                    onKeyDown={handleKeyDown}
                    onBlur={() => commit(draft)}
                    placeholder={placeholder}
                />
            </CopilotFieldBody>
        </Field>
    )
}
