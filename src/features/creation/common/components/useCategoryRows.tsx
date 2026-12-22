/**
 * The category rows of a card creator: the recommended ones (open, hidden,
 * brought back), the author's own, and the moves between them. A creator says
 * which rows it has and what each holds; the rules are the same for every type.
 */
import { useState, type ReactNode, type RefObject } from 'react'
import { flushSync } from 'react-dom'
import { useTranslation } from 'react-i18next'
import { EyeOff } from 'lucide-react'
import type { AttributeCategory } from '@/ui/components/common/AttributeList'
import { Button, Disclosure, Icon } from '@/ui/primitives'
import { closeLayers } from '@/ui/primitives/layerStack'
import { GuidedSection } from '../engine/GuidedSection'
import { categoryNameClash } from '../engine/categoryNames'
import type { CardFieldDefinition, GuidedSectionDefinition } from '../engine/types'
import type { GuidedCardApi } from '../engine/useGuidedCard'
import { useHiddenCategories, type CreatorCardType } from '../engine/useHiddenCategories'
import { AddCategoryRow } from './AddCategoryRow'
import { CustomCategoryRow } from './CustomCategoryRow'
import { ReadOnlyFieldset } from './ReadOnlyFieldset'

export interface CategoryRowsOptions {
    /** Where the hidden rows are remembered, and the prefix of every row's anchor (`world-secrets`). */
    cardType: CreatorCardType
    formRef: RefObject<HTMLFormElement | null>
    guided: GuidedCardApi
    fields: CardFieldDefinition[]
    /** The names the creator's built-in categories save under (`savedNameOwners`). */
    nameOwners: ReadonlyMap<string, string>
    readOnly: boolean
    /** Tells the author a row was hidden. */
    onNotice: (message: string) => void
    /** Recommended rows that start open. */
    initialOpen?: readonly string[]
}

export interface CategoryRowList<Row extends string> {
    /** The recommended rows the card has now, in the order they are drawn. */
    order: readonly Row[]
    titles: Record<Row, string>
    /** A row that holds something is never hidden. */
    hasData: Record<Row, boolean>
}

/** Fields of its own that a guided category shows before its guided ones. */
export interface CategoryRowLead {
    /** What the row holds besides its guided fields, for the closed row's summary. */
    labels?: string[]
    /** How many fields of its own the row leads with, filled or not, for the count of the closed row. */
    total?: number
    content?: ReactNode
}

export interface CategoryRowListApi<Row extends string> {
    /** One recommended category: a row that shows a short summary while closed. */
    row: (id: Row, summary: ReactNode, content: ReactNode) => ReactNode
    /** A category of guided fields, optionally led by fields of its own and closed by a note. */
    guidedRow: (id: Row, section: GuidedSectionDefinition, lead?: CategoryRowLead, footer?: ReactNode) => ReactNode
    /** The author's own categories, then the row that starts one or brings a hidden one back. */
    tail: (suggestions: string[]) => ReactNode
}

export interface CategoryRowsApi {
    /** Open rows by id: a recommended category, or one of the author's own (its category id). */
    open: ReadonlySet<string>
    setOpen: (row: string, open: boolean) => void
    /** Move the focus to a field, first opening its row and surfacing the guided field if needed. */
    goToField: (selector: string, row?: string, fieldId?: string) => void
    /** Open one of the author's own categories and move the focus to its first unfinished field. */
    goToCategory: (categoryId: string) => void
    /** The author's own categories with the fields each holds, as a review reads them. */
    ownCategories: () => { id: string; name: string; fields: readonly { key: string; value: string }[] }[]
    /** What a guided category holds, as the one line its closed row shows. */
    filledIn: (section: GuidedSectionDefinition, lead?: string[]) => string | undefined
    /** How many of a guided category's fields hold something, and how many it has. */
    fieldCount: (section: GuidedSectionDefinition, lead?: CategoryRowLead) => { filled: number; total: number }
    sectionHasData: (section: GuidedSectionDefinition) => boolean
    list: <Row extends string>(list: CategoryRowList<Row>) => CategoryRowListApi<Row>
}

/**
 * The CSS selector, for `goToField`, of what takes the author's words inside a part of the form:
 * its control, or the version that waits in the control's place.
 */
export const controlIn = (part: string) => `${part} :is(input, textarea, [role="combobox"], [data-pending])`
export const guidedInput = (fieldId: string) => controlIn(`[data-guided-field="${fieldId}"]`)

export function useCategoryRows({ cardType, formRef, guided, fields, nameOwners, readOnly, onNotice, initialOpen }: CategoryRowsOptions): CategoryRowsApi {
    const { t } = useTranslation()
    const [open, setOpenRows] = useState<ReadonlySet<string>>(() => new Set(initialOpen))
    const hiddenCategories = useHiddenCategories(cardType)

    const addCategoryId = `${cardType}-add-category`
    const rowId = (id: string) => `${cardType}-${id}`
    const customRowId = (categoryId: string) => `${cardType}-category-${categoryId}`

    const setOpen = (row: string, isOpen: boolean) =>
        setOpenRows((prev) => {
            if (prev.has(row) === isOpen) return prev
            const next = new Set(prev)
            if (isOpen) next.add(row)
            else next.delete(row)
            return next
        })
    const goToField = (selector: string, row?: string, fieldId?: string) => {
        // On a phone the copilot takes the screen: it goes away for the field to be seen, and before it takes the focus.
        flushSync(closeLayers)
        flushSync(() => {
            if (row) setOpen(row, true)
            if (fieldId) guided.activateField(fieldId)
        })
        formRef.current?.querySelector<HTMLElement>(selector)?.focus()
    }
    const focusRowToggle = (anchor: string) => formRef.current?.querySelector<HTMLElement>(`#${anchor} button`)?.focus()
    const goToCategory = (categoryId: string) => {
        flushSync(closeLayers)
        flushSync(() => setOpen(categoryId, true))
        const row = formRef.current?.querySelector<HTMLElement>(`#${customRowId(categoryId)}`)
        const inputs = row?.querySelectorAll<HTMLInputElement | HTMLTextAreaElement>('[data-attribute-row] :is(input, textarea)')
        const unfinished = [...(inputs ?? [])].find((input) => !input.value.trim())
        ;(unfinished ?? row?.querySelector<HTMLElement>('button'))?.focus()
    }
    const ownCategories = () =>
        guided.customCategories.map((category) => ({
            id: category.id,
            name: category.name,
            fields: guided.attributes[category.id] ?? [],
        }))

    const filledIn = (section: GuidedSectionDefinition, lead: string[] = []) => {
        const labels = [
            ...lead,
            ...fields
                .filter((field) => section.fieldIds.includes(field.id) && guided.values[field.id]?.trim())
                .map((field) => field.label),
        ]
        return labels.length > 0 ? labels.join(', ') : undefined
    }
    const sectionHasData = (section: GuidedSectionDefinition) => section.fieldIds.some((id) => guided.values[id]?.trim())
    const fieldCount = (section: GuidedSectionDefinition, lead?: CategoryRowLead) => ({
        filled: section.fieldIds.filter((id) => guided.values[id]?.trim()).length + (lead?.labels?.length ?? 0),
        total: section.fieldIds.length + (lead?.total ?? 0),
    })

    /** Why a category of the author's own cannot take a name: the card saves categories by name. */
    const categoryNameProblem = (categoryName: string, exceptId?: string) => {
        const clash = categoryNameClash(categoryName, nameOwners, guided.customCategories, exceptId)
        if (!clash) return undefined
        return clash.owner
            ? t('creation.common.categories.nameSavedBy', { name: categoryName.trim(), owner: clash.owner })
            : t('creation.common.categories.nameTaken', { name: categoryName.trim() })
    }
    /** A category that arrived sharing its name says what it is saved with. */
    const sharedNameNote = (category: AttributeCategory) => {
        const clash = categoryNameClash(category.name, nameOwners, guided.customCategories, category.id)
        if (!clash) return undefined
        return clash.owner
            ? t('creation.common.categories.savedWith', { owner: clash.owner })
            : t('creation.common.categories.savedWithTwin')
    }
    /** A new category opens with one empty field, ready to type in. */
    const createCategory = (categoryName: string) => {
        let id = ''
        flushSync(() => {
            id = guided.addCategory(categoryName, '')
            guided.addAttribute(id)
            setOpen(id, true)
        })
        formRef.current?.querySelector<HTMLElement>(`#${customRowId(id)} [data-attribute-row] input`)?.focus()
    }
    const removeCategory = (id: string) => {
        flushSync(() => {
            guided.deleteCategory(id)
            setOpen(id, false)
        })
        focusRowToggle(addCategoryId)
    }

    const list = <Row extends string>({ order, titles, hasData }: CategoryRowList<Row>): CategoryRowListApi<Row> => {
        /** A hidden row stays away only while it is empty and closed: a next step or a refused save can still open it. */
        const shown = (id: Row) => !hiddenCategories.hidden.has(id) || hasData[id] || open.has(id)
        const hiddenRows = order.filter((id) => !shown(id)).map((id) => ({ id, title: titles[id] }))

        /** The row leaves the list under the focus, which moves to where the row can be brought back. */
        const hideRow = (id: Row) => {
            flushSync(() => {
                hiddenCategories.hide(id)
                setOpen(id, false)
            })
            focusRowToggle(addCategoryId)
            onNotice(t('creation.common.categories.hiddenNotice', { name: titles[id] }))
        }
        const showRow = (id: string) => {
            flushSync(() => {
                hiddenCategories.show(id)
                setOpen(id, true)
            })
            focusRowToggle(rowId(id))
        }
        const toggleRow = (id: Row, isOpen: boolean) => {
            if (isOpen || !hiddenCategories.hidden.has(id) || hasData[id]) return setOpen(id, isOpen)
            // A hidden row that a next step opened goes away again when it is closed empty.
            flushSync(() => setOpen(id, false))
            focusRowToggle(addCategoryId)
        }

        const row = (id: Row, summary: ReactNode, content: ReactNode) => shown(id) && (
            <Disclosure
                id={rowId(id)}
                title={titles[id]}
                summary={<span className="font-mono">{summary}</span>}
                keepSummary
                open={open.has(id)}
                onOpenChange={(isOpen) => toggleRow(id, isOpen)}
            >
                {content}
                {!hasData[id] && (
                    <div className="mt-3 flex justify-end">
                        <Button variant="ghost" size="xs" iconLeft={<Icon icon={EyeOff} size={14} />} onClick={() => hideRow(id)}>
                            {t('creation.common.categories.hide')}
                        </Button>
                    </div>
                )}
            </Disclosure>
        )
        const guidedRow = (id: Row, section: GuidedSectionDefinition, lead?: CategoryRowLead, footer?: ReactNode) =>
            row(
                id,
                t('creatorAids.rows.count', fieldCount(section, lead)),
                <div className="flex flex-col gap-4">
                    {section.description && <p className="m-0 font-ui text-caption text-parchment-300">{section.description}</p>}
                    {lead?.content}
                    <ReadOnlyFieldset disabled={readOnly}>
                        <GuidedSection bare section={section} guided={guided} />
                    </ReadOnlyFieldset>
                    {footer}
                </div>,
            )
        const tail = (suggestions: string[]) => (
            <>
                {guided.customCategories.map((category) => (
                    <CustomCategoryRow
                        key={category.id}
                        id={customRowId(category.id)}
                        category={category}
                        fields={guided.attributes[category.id] ?? []}
                        open={open.has(category.id)}
                        onOpenChange={(isOpen) => setOpen(category.id, isOpen)}
                        onRename={(next) => guided.renameCategory(category.id, next)}
                        nameProblem={(next) => categoryNameProblem(next, category.id)}
                        sharedNote={sharedNameNote(category)}
                        onAddField={() => guided.addAttribute(category.id)}
                        onUpdateField={(index, field, value) => guided.updateAttribute(category.id, index, field, value)}
                        onRemoveField={(index) => guided.removeAttribute(category.id, index)}
                        onRemove={() => removeCategory(category.id)}
                        readOnly={readOnly}
                    />
                ))}
                <AddCategoryRow
                    id={addCategoryId}
                    hidden={hiddenRows}
                    onShow={showRow}
                    onCreate={createCategory}
                    nameProblem={categoryNameProblem}
                    suggestions={suggestions}
                    readOnly={readOnly}
                />
            </>
        )
        return { row, guidedRow, tail }
    }

    return { open, setOpen, goToField, goToCategory, ownCategories, filledIn, fieldCount, sectionHasData, list }
}
