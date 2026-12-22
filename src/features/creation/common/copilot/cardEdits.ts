/**
 * What a copilot's turn changes in a card, place by place.
 *
 * The server answers with whole fields. A creator's form is finer than that: a
 * category is a row of fields, and the author may have written in one of them
 * while the turn ran. So a change is read as single places, each with what it
 * held and what it would hold, and everything here is compared with the form as
 * it is now, never with the copy the turn was asked about.
 */
import type { AssistantProposalChange } from '@/shared/types/assistant.types'
import { rowsFromApi, type ApiCategory } from '../engine/categorySerialization'

/** A place of a card, by the names it is stored under: a field, or one attribute of a category. */
export type CardPlace =
    | { field: string }
    /** `nth` tells apart attributes that share a name inside one category. */
    | { category: string; attribute: string; nth?: number }

export interface CardEdit {
    place: CardPlace
    before: unknown
    after: unknown
    /** The category this edit starts when the card has none with that name. */
    category?: { name: string; description: string }
}

/** A card as its creator would send it. */
export type CardDocument = Readonly<Record<string, unknown>>

const key = (name: string) => name.trim().toLowerCase()

export const isAttribute = (place: CardPlace): place is Extract<CardPlace, { category: string }> => 'category' in place

export function placeKey(place: CardPlace): string {
    return isAttribute(place) ? `c:${key(place.category)}\0${key(place.attribute)}\0${place.nth ?? 0}` : `f:${place.field}`
}

export const samePlace = (a: CardPlace, b: CardPlace) => placeKey(a) === placeKey(b)

export function isBlank(value: unknown): boolean {
    return value === undefined || value === null || (typeof value === 'string' && !value.trim()) || (Array.isArray(value) && value.length === 0)
}

/** A value without what says nothing, in one order: the server writes out the fields a card leaves empty. */
function told(value: unknown): unknown {
    if (typeof value === 'string') return value.trim()
    if (Array.isArray(value)) return value.map(told)
    if (typeof value !== 'object' || value === null) return value
    return Object.fromEntries(Object.entries(value)
        .filter(([, item]) => !isBlank(item) && item !== false)
        .sort(([a], [b]) => (a < b ? -1 : 1))
        .map(([key, item]) => [key, told(item)]))
}

/** Two values an author would read as the same: spaces around a text and an empty field do not count. */
export function sameValue(a: unknown, b: unknown): boolean {
    if (isBlank(a) || isBlank(b)) return isBlank(a) && isBlank(b)
    return JSON.stringify(told(a)) === JSON.stringify(told(b))
}

const categoriesOf = (value: unknown): ApiCategory[] => (Array.isArray(value) ? (value as ApiCategory[]) : [])

/** A category list as places, in the order they are written. */
function attributePlaces(value: unknown): Map<string, { place: CardPlace; value: string; category: ApiCategory }> {
    const places = new Map<string, { place: CardPlace; value: string; category: ApiCategory }>()
    const seen = new Map<string, number>()
    for (const category of categoriesOf(value)) {
        for (const row of rowsFromApi(category.attributes)) {
            if (!row.key.trim() || !row.value.trim()) continue
            const name = `${key(category.name)}\0${key(row.key)}`
            const nth = seen.get(name) ?? 0
            seen.set(name, nth + 1)
            const place: CardPlace = { category: category.name, attribute: row.key, ...(nth ? { nth } : {}) }
            places.set(placeKey(place), { place, value: row.value, category })
        }
    }
    return places
}

export function readPlace(card: CardDocument, place: CardPlace): unknown {
    if (!isAttribute(place)) return card[place.field]
    return attributePlaces(card.category).get(placeKey(place))?.value
}

/** The names of the categories a card has, as they are compared. */
export function categoryNames(card: CardDocument): Set<string> {
    return new Set(categoriesOf(card.category).map((category) => key(category.name)))
}

export const isNewCategory = (names: ReadonlySet<string>, edit: CardEdit) => isAttribute(edit.place) && !names.has(key(edit.place.category))

/**
 * A server's proposal as single places. `omitted` are attributes the reply left
 * out when it wrote the category list again: a model forgets more often than it
 * removes, so they are told apart and never taken out by themselves.
 */
export function editsOf(changes: readonly AssistantProposalChange[]): { edits: CardEdit[]; omitted: CardEdit[] } {
    const edits: CardEdit[] = []
    const omitted: CardEdit[] = []
    for (const change of changes) {
        if (change.field !== 'category') {
            edits.push({ place: { field: change.field }, before: change.before, after: change.after })
            continue
        }
        const before = attributePlaces(change.before)
        const after = attributePlaces(change.after)
        for (const [id, next] of after) {
            const was = before.get(id)
            if (sameValue(was?.value, next.value)) continue
            edits.push({
                place: next.place,
                before: was?.value ?? null,
                after: next.value,
                category: { name: next.category.name, description: next.category.description ?? '' },
            })
        }
        for (const [id, was] of before) {
            if (!after.has(id)) omitted.push({ place: was.place, before: was.value, after: null })
        }
    }
    return { edits, omitted }
}

/** A whole card as places: every one it fills. */
export function editsOfCard(card: CardDocument, fields: readonly string[]): CardEdit[] {
    return editsOf([
        ...fields.filter((field) => !isBlank(card[field])).map((field) => ({ field, before: null, after: card[field] })),
        ...(isBlank(card.category) ? [] : [{ field: 'category', before: null, after: card.category }]),
    ]).edits
}

/** What putting an edit back leaves. */
export const reversed = (edit: CardEdit): CardEdit => ({ ...edit, before: edit.after, after: edit.before })
