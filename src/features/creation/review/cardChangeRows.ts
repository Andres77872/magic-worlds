/**
 * A card's changes as the rows a person reads. The server compares whole fields:
 * a category list is read here attribute by attribute, and an adventure's cast
 * member by member, so a row says one thing and nothing that stays the same.
 */
import type { TFunction } from 'i18next'
import type { ApiCategory } from '../common/engine'
import { editsOf, isBlank, type CardPlace } from '../common/copilot/cardEdits'
import { cardLabels, type LabelledCard } from './cardLabels'

export interface CardChange {
    field?: string
    before: unknown
    after: unknown
}

export interface CardChangeRow {
    label: string
    /** What the row is about, under its name: a category, or a member of the cast. */
    about?: string
    /** Left out for a card that does not exist yet. */
    before?: unknown
    after: unknown
    /** What stands for the side that is not there. */
    missing?: 'absent' | 'removed'
}

type Member = Record<string, unknown>

/** What a cast member has, told without its private files. The server sends them only when they are there. */
const FLAGS = new Set(['has_voice', 'has_image', 'has_theme_song', 'linked_to_library', 'is_default_persona'])
const CAST: Readonly<Record<string, LabelledCard>> = { characters: 'character', persona: 'persona', world: 'world' }

/** The order a creator shows its fields in. The server sends them by name. */
const ORDER = ['name', 'alias', 'description', 'greeting', 'type', 'rarity', 'characters', 'persona', 'world', 'category',
    'system_instructions', 'effects', 'requirements', 'limitations', 'origin', 'value', 'race', 'triggers']
const position = ({ field = '' }: CardChange) => (ORDER.includes(field) ? ORDER.indexOf(field) : ORDER.length)

const nothing = (value: unknown) => isBlank(value) || value === false
const same = (a: unknown, b: unknown) => (nothing(a) && nothing(b)) || JSON.stringify(a) === JSON.stringify(b)
const listOf = <T>(value: unknown): T[] => (Array.isArray(value) ? value : value ? [value] : []) as T[]
const key = (name: string) => name.trim().toLowerCase()

export function cardChangeRows(kind: LabelledCard, changes: readonly CardChange[], t: TFunction, created = false): CardChangeRow[] {
    const labels = cardLabels(kind, t)
    return [...changes].sort((a, b) => position(a) - position(b)).flatMap(({ field, before, after }): CardChangeRow[] => {
        // The kind of a new card is what it is called above its fields.
        if (!field || same(before, after) || (created && field === 'role')) return []
        if (field === 'category') return categoryRows(before, after, labels, t, created)
        const label = labels.place({ field })
        if (kind === 'adventure_template' && field in CAST) return castRows(CAST[field], label, before, after, t, created)
        const told = (value: unknown) => (FLAGS.has(field) ? Boolean(value)
            : field === 'role' && value ? t(`appAssistant.focusKinds.${String(value)}`, { defaultValue: String(value) })
            : value)
        return [{ label, after: told(after), ...(created ? {} : { before: told(before) }) }]
    })
}

function categoryRows(before: unknown, after: unknown, labels: ReturnType<typeof cardLabels>, t: TFunction, created: boolean): CardChangeRow[] {
    const { edits, omitted } = editsOf([{ field: 'category', before, after }])
    const row = (place: CardPlace, was: unknown, next: unknown): CardChangeRow => ({
        label: labels.place(place),
        about: labels.category(place),
        after: next,
        ...(created ? {} : { before: was }),
        ...(isBlank(next) ? { missing: 'removed' as const } : {}),
    })
    const rows = [...edits, ...omitted].map((edit) => row(edit.place, edit.before, edit.after))

    // What a category is for, and one that says nothing yet, are not attributes: they have rows of their own.
    const old = new Map(listOf<ApiCategory>(before).map((category) => [key(category.name), category]))
    const next = new Map(listOf<ApiCategory>(after).map((category) => [key(category.name), category]))
    const shown = new Set([...edits, ...omitted].map(({ place }) => ('category' in place ? key(place.category) : '')))
    for (const [id, category] of next) {
        const was = old.get(id)
        if (!was && !shown.has(id)) rows.push({ label: category.name, after: null, ...(created ? {} : { missing: 'absent' as const, before: null }) })
        else if (was && !same(was.description, category.description)) {
            rows.push({ label: category.name, about: t('copilot.changes.fields.purpose'), before: was.description, after: category.description })
        }
    }
    for (const [id, category] of old) {
        if (!next.has(id) && !shown.has(id)) rows.push({ label: category.name, before: null, after: null, missing: 'removed' })
    }
    if (rows.length > 0) return rows
    // The same words in another order.
    const order = (value: unknown) => listOf<ApiCategory>(value).map((category) =>
        `${category.name}: ${listOf<Record<string, string>>(category.attributes).flatMap((item) => Object.keys(item)).join(', ')}`)
    return [{ label: labels.place({ field: 'category' }), before: order(before), after: order(after) }]
}

function castRows(kind: LabelledCard, label: string, before: unknown, after: unknown, t: TFunction, created: boolean): CardChangeRow[] {
    const was = listOf<Member>(before)
    const now = listOf<Member>(after)
    const nameOf = (member: Member) => String(member.name ?? '').trim() || t('copilot.changes.unnamed')
    // An edited list says which member of the saved one each row was. A persona is a single card.
    const origin = (member: Member, index: number) =>
        ('snapshot_index' in member ? was[Number(member.snapshot_index ?? -1)] : Array.isArray(after) ? undefined : was[index])
    /** A whole member under one name: each thing it says, by the name it has in its own editor. */
    const whole = (member: Member) => cardChangeRows(kind, fieldsOf({}, member), t, true)
        .map((row) => ({ [row.about ? `${row.about} · ${row.label}` : row.label]: row.after }))

    const rows: CardChangeRow[] = []
    const names = [was.map(nameOf), now.map(nameOf)]
    if (!created && !same(names[0], names[1])) rows.push({ label, before: names[0], after: names[1] })
    const kept = new Set<Member>()
    now.forEach((member, index) => {
        const source = origin(member, index)
        if (!source) {
            rows.push({ label: nameOf(member), about: label, after: whole(member), ...(created ? {} : { before: null, missing: 'absent' as const }) })
            return
        }
        kept.add(source)
        for (const row of cardChangeRows(kind, fieldsOf(source, member), t)) {
            rows.push({ ...row, about: row.about ? `${nameOf(member)} · ${row.about}` : nameOf(member) })
        }
    })
    for (const member of was) {
        if (!kept.has(member)) rows.push({ label: nameOf(member), about: label, before: whole(member), after: null, missing: 'removed' })
    }
    return rows
}

function fieldsOf(before: Member, after: Member): CardChange[] {
    return [...new Set([...Object.keys(before), ...Object.keys(after)])]
        .filter((field) => field !== 'snapshot_index')
        .map((field) => ({ field, before: before[field], after: after[field] }))
}
