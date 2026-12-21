/**
 * FieldPalette — the "add a field" row of dormant recommended props. Each chip
 * activates a guided field; removed fields return here, so the palette is also
 * how an empty card grows its structure.
 */
import { useState } from 'react'
import { useTranslation } from 'react-i18next'
import { Plus } from 'lucide-react'
import { Chip, Icon } from '@/ui/primitives'
import type { CardFieldDefinition } from './types'

export interface FieldPaletteProps {
    fields: CardFieldDefinition[]
    onAdd: (fieldId: string) => void
    label?: string
}

/** The chips follow their label on one line; under them, what the chip in hand is for. */
export function FieldPalette({ fields, onAdd, label }: FieldPaletteProps) {
    const { t } = useTranslation()
    const [hinted, setHinted] = useState(0)
    if (fields.length === 0) return null
    const hint = fields[Math.min(hinted, fields.length - 1)]
    return (
        <div className="flex flex-col gap-1.5">
            <div className="flex flex-wrap items-center gap-2">
                <span className="font-ui text-caption text-parchment-300">{label ?? t('creation.common.fieldPalette.addLabel')}</span>
                {fields.map((field, index) => (
                    <Chip
                        key={field.id}
                        onClick={() => onAdd(field.id)}
                        onMouseEnter={() => setHinted(index)}
                        onFocus={() => setHinted(index)}
                        icon={<Icon icon={Plus} size={13} />}
                        aria-label={t('creation.common.fieldPalette.addTitle', { label: field.label })}
                    >
                        {field.label}
                    </Chip>
                ))}
            </div>
            {hint.helper && (
                <p className="m-0 font-ui text-caption text-parchment-300">
                    {hint.label}: {hint.helper}
                </p>
            )}
        </div>
    )
}
