/**
 * A creator's form as the copilot uses it: what it holds now, where each place
 * is and how to write there. A creator gives its own fields; the guided ones and
 * the author's categories work the same way in the four of them.
 */
import { flushSync } from 'react-dom'
import type { AssistantCardType } from '@/shared/types/assistant.types'
import { guidedInput, type CategoryRowsApi } from '../components/useCategoryRows'
import type { CardFieldDefinition, GuidedSectionDefinition } from '../engine/types'
import type { GuidedCardApi } from '../engine/useGuidedCard'
import { isAttribute, isBlank, type CardDocument, type CardEdit, type CardPlace } from './cardEdits'

export interface CopilotFormField {
    /** The field's name, as its label reads on screen. */
    label: string
    set: (value: unknown) => void
    /** The selector of its control. */
    input: string
    /** The category row that holds it; the essentials have none. */
    row?: string
    /** What a comparison shows of a value the author does not read as text, such as the names of a cast. */
    reads?: (value: unknown) => unknown
}

/** An attribute the form shows in a field of its own (a world's place type). */
export interface CopilotFormMirror extends Omit<CopilotFormField, 'set' | 'reads'> {
    category: string
    attribute: string
}

export interface CopilotFormSource {
    cardType: AssistantCardType
    /** The card is the author's own voice in play. */
    persona?: boolean
    /** The card as it would be sent now. */
    read: () => CardDocument
    /** The fields the form has, by the names the card stores them under. A field it does not have is never written. */
    fields: Readonly<Record<string, CopilotFormField>>
    mirrors?: readonly CopilotFormMirror[]
    guided: GuidedCardApi
    guidedFields: readonly CardFieldDefinition[]
    /** The guided categories by the row that shows each. */
    sections: Readonly<Record<string, GuidedSectionDefinition>>
    /** The free-form categories the creator starts with, by id: the row that shows each and the selector of its first box. */
    defaults?: Readonly<Record<string, { row: string; input: string }>>
    rows: Pick<CategoryRowsApi, 'goToField' | 'goToCategory' | 'setOpen'>
    /** Leaves the creator's entry for its form; undefined while the form is on screen. */
    enter?: () => void
}

export interface CopilotForm {
    cardType: AssistantCardType
    persona: boolean
    /** The card's name, for the copilot to call it by. Blank until it has one. */
    name: string
    read: () => CardDocument
    /** Puts the edits in the form in one step. `dropEmpty`: categories that go when nothing is left in them. */
    write: (edits: readonly CardEdit[], dropEmpty?: readonly string[]) => void
    accepts: (place: CardPlace) => boolean
    hasCategory: (name: string) => boolean
    label: (place: CardPlace) => string
    /** A value of a place as a comparison shows it. */
    reads: (place: CardPlace, value: unknown) => unknown
    /** The name of the category that shows a place, for places inside one. */
    rowTitle: (place: CardPlace) => string | undefined
    /** Opens the row a place is in. `focus` also takes the author there. */
    show: (place: CardPlace, options?: { focus?: boolean }) => void
    enter?: () => void
}

const same = (a: string, b: string) => a.trim().toLowerCase() === b.trim().toLowerCase()

export const asText = (value: unknown): string => (typeof value === 'string' ? value : '')
export const asList = (value: unknown): string[] => (Array.isArray(value) ? value.filter((item): item is string => typeof item === 'string') : [])

/** Where the card stores a guided field. */
export function guidedPlace(fields: readonly CardFieldDefinition[], id: string): CardPlace | undefined {
    const field = fields.find((item) => item.id === id)
    return field && { category: field.binding.group, attribute: field.binding.key }
}

export function copilotForm({ cardType, persona = false, read, fields, mirrors = [], guided, guidedFields, sections, defaults = {}, rows, enter }: CopilotFormSource): CopilotForm {
    const guidedAt = (place: CardPlace) => (isAttribute(place)
        ? guidedFields.find((field) => same(field.binding.group, place.category) && same(field.binding.key, place.attribute))
        : undefined)
    const mirrorAt = (place: CardPlace) => (isAttribute(place)
        ? mirrors.find((mirror) => same(mirror.category, place.category) && same(mirror.attribute, place.attribute))
        : undefined)
    const sectionOf = (fieldId: string) => Object.entries(sections).find(([, section]) => section.fieldIds.includes(fieldId))
    const ownCategory = (name: string) => guided.categories.find((category) => same(category.name, name))

    return {
        cardType,
        persona,
        name: asText(read().name).trim(),
        read,
        write: (edits, dropEmpty = []) => {
            if (edits.length === 0) return
            flushSync(() => {
                const attributes = []
                for (const { place, after, category } of edits) {
                    if (isAttribute(place)) {
                        attributes.push({ ...place, value: typeof after === 'string' && after.trim() ? after : null, description: category?.description })
                    } else fields[place.field]?.set(after)
                }
                if (attributes.length > 0) guided.writeAttributes(attributes, dropEmpty)
            })
        },
        accepts: (place) => isAttribute(place) || place.field in fields,
        hasCategory: guided.hasCategory,
        label: (place) => (isAttribute(place)
            ? (guidedAt(place)?.label ?? mirrorAt(place)?.label ?? place.attribute)
            : (fields[place.field]?.label ?? place.field.replace(/_/g, ' '))),
        reads: (place, value) => (isAttribute(place) || isBlank(value) ? value : fields[place.field]?.reads?.(value) ?? value),
        rowTitle: (place) => {
            if (!isAttribute(place)) return undefined
            const field = guidedAt(place)
            return (field && sectionOf(field.id)?.[1].title) ?? place.category
        },
        show: (place, { focus = true } = {}) => {
            const go = (selector: string, row?: string, fieldId?: string) => {
                if (focus) rows.goToField(selector, row, fieldId)
                else if (row) rows.setOpen(row, true)
            }
            if (!isAttribute(place)) {
                const field = fields[place.field]
                if (field) go(field.input, field.row)
                return
            }
            const field = guidedAt(place)
            if (field) return go(guidedInput(field.id), sectionOf(field.id)?.[0], field.id)
            const mirror = mirrorAt(place)
            if (mirror) return go(mirror.input, mirror.row)
            const category = ownCategory(place.category)
            if (!category) return
            const start = defaults[category.id]
            if (start) return go(start.input, start.row)
            if (focus) rows.goToCategory(category.id)
            else rows.setOpen(category.id, true)
        },
        enter,
    }
}
