/**
 * A category of the author's own, as a row of a creator's category list: a
 * name and the fields they give it. A card saves its categories by name, so the
 * row never holds a blank name or one another category already saves under.
 */
import { useId, useRef, useState } from 'react'
import { flushSync } from 'react-dom'
import { useTranslation } from 'react-i18next'
import { Plus, Trash2 } from 'lucide-react'
import { AttributeList, type Attribute, type AttributeCategory } from '@/ui/components/common/AttributeList'
import { ConfirmDialog } from '@/ui/components'
import { Badge, Button, Disclosure, Field, Icon, Input } from '@/ui/primitives'
import { useWrittenRows } from '../copilot/copilotFields'
import { ReadOnlyFieldset } from './ReadOnlyFieldset'

export interface CustomCategoryRowProps {
    /** Anchor id of the row. */
    id: string
    category: AttributeCategory
    fields: Attribute[]
    open: boolean
    onOpenChange: (open: boolean) => void
    /** Called with a name that passed `nameProblem`; a blank or taken name is never sent. */
    onRename: (name: string) => void
    /** Why a name cannot be used: categories are saved by name, so a repeated name joins two of them. */
    nameProblem: (name: string) => string | undefined
    /** Shown when the card already saves this category together with another one. */
    sharedNote?: string
    onAddField: () => void
    onUpdateField: (index: number, field: 'key' | 'value', value: string) => void
    onRemoveField: (index: number) => void
    onRemove: () => void
    readOnly?: boolean
}

export function CustomCategoryRow({
    id,
    category,
    fields,
    open,
    onOpenChange,
    onRename,
    nameProblem,
    sharedNote,
    onAddField,
    onUpdateField,
    onRemoveField,
    onRemove,
    readOnly = false,
}: CustomCategoryRowProps) {
    const { t } = useTranslation()
    const nameId = useId()
    const fieldsRef = useRef<HTMLDivElement>(null)
    const [confirmRemove, setConfirmRemove] = useState(false)
    // What the name input shows. It reaches the category only while it is a name the category can take.
    const [typedName, setTypedName] = useState(category.name)

    const wanted = typedName.trim()
    const sameName = wanted.toLowerCase() === category.name.trim().toLowerCase()
    const problem = !wanted
        ? t('creation.common.categories.nameRequired')
        : sameName ? undefined : nameProblem(wanted)
    const rename = (value: string) => {
        setTypedName(value)
        const next = value.trim()
        if (!next || next === category.name) return
        if (next.toLowerCase() === category.name.trim().toLowerCase() || !nameProblem(next)) onRename(next)
    }

    // Like a recommended row, a closed one says how many of its fields hold something.
    const filledFields = fields.filter((field) => field.key.trim() && field.value.trim()).length
    const hasContent = fields.some((field) => field.key.trim() || field.value.trim())
    const writtenByCopilot = useWrittenRows(category.name, fields)

    const addField = () => {
        flushSync(onAddField)
        const rows = fieldsRef.current?.querySelectorAll<HTMLElement>('[data-attribute-row]')
        rows?.[rows.length - 1]?.querySelector('input')?.focus()
    }

    return (
        <Disclosure
            id={id}
            title={
                <span className="flex items-center gap-2">
                    <span className="min-w-0 truncate">{category.name}</span>
                    {/* The space keeps the two words apart in the row's accessible name. */}
                    {' '}
                    <Badge tone="neutral" className="px-2 py-0.5">{t('creation.common.categories.yours')}</Badge>
                </span>
            }
            summary={<span className="font-mono">{fields.length > 0
                ? t('creatorAids.rows.count', { filled: filledFields, total: fields.length })
                : t('creatorAids.rows.noFields')}</span>}
            keepSummary
            open={open}
            onOpenChange={onOpenChange}
        >
            <ReadOnlyFieldset disabled={readOnly} className="flex flex-col gap-5">
                <Field
                    label={t('creation.common.categories.name')}
                    htmlFor={nameId}
                    helper={sharedNote}
                    error={problem && `${problem} ${t('creation.common.categories.keepsName', { name: category.name })}`}
                >
                    <Input id={nameId} value={typedName} onChange={(event) => rename(event.target.value)} />
                </Field>

                <div ref={fieldsRef} className="flex flex-col gap-3">
                    {fields.length === 0 && (
                        <p className="m-0 font-ui text-label text-parchment-300">{t('creation.common.categories.emptyHint')}</p>
                    )}
                    <AttributeList
                        bare
                        valueIsTextarea
                        category={category}
                        attributes={fields}
                        onAddAttribute={onAddField}
                        onUpdateAttribute={onUpdateField}
                        onRemoveAttribute={onRemoveField}
                        keyPlaceholder={t('creation.common.categories.fieldName')}
                        valuePlaceholder={t('creation.common.categories.fieldValue')}
                        rowNote={(index) => writtenByCopilot(index) && (
                            <Badge tone="arcane" className="mt-1.5 px-2 py-0.5">
                                <span aria-hidden>{t('copilot.field.writtenShort')}</span>
                                <span className="sr-only">{t('copilot.field.written')}</span>
                            </Badge>
                        )}
                    />
                </div>

                <div className="flex flex-wrap items-center justify-between gap-2">
                    <Button variant="ghost" size="sm" iconLeft={<Icon icon={Plus} size={14} />} onClick={addField}>
                        {t('creation.common.categories.addField')}
                    </Button>
                    <Button
                        variant="danger-ghost"
                        size="sm"
                        iconLeft={<Icon icon={Trash2} size={14} />}
                        onClick={() => (hasContent ? setConfirmRemove(true) : onRemove())}
                    >
                        {t('creation.common.categories.remove')}
                    </Button>
                </div>
            </ReadOnlyFieldset>

            <ConfirmDialog
                visible={confirmRemove}
                variant="danger"
                title={t('creation.common.categories.removeTitle', { name: category.name })}
                message={t('creation.common.categories.removeBody')}
                confirmLabel={t('creation.common.categories.remove')}
                cancelLabel={t('common.cancel')}
                onConfirm={() => {
                    setConfirmRemove(false)
                    onRemove()
                }}
                onCancel={() => setConfirmRemove(false)}
            />
        </Disclosure>
    )
}
