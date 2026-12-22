/**
 * What a proposal changes in a book, compared with the draft as it is now: the
 * server answers about the copy it was sent, and the author may have gone on
 * writing. Values are read as they would be saved, which is how a proposal
 * writes them.
 */
import type { Lorebook, LorebookEntry } from '@/shared'
import { sameValue } from '@/features/creation/common/copilot/cardEdits'
import { addEntries, changeSettings, defaultIds, inherit, newEntry, nextOrder } from '../lorebookDraft'
import { entryFields, type LorebookChange } from '../lorebookChanges'
import { DEFAULT_LOREBOOK_SETTINGS } from '../lorebookTransforms'

/** An entry that was taken out, with what the book kept about it, to put it back where it was. */
export interface RemovedEntry {
    entry: LorebookEntry
    index: number
    follows: boolean
    examples: unknown[]
}

const MATCHING = ['matchWholeWords', 'caseSensitive'] as const

type Matching = Pick<LorebookEntry, (typeof MATCHING)[number]>

const matchesBook = (book: Lorebook, entry: Matching) => MATCHING.every((key) => entry[key] === book.settings[key])

/** A proposed entry follows the book like one the author adds. The app's defaults stand for a reply that said nothing about it. */
const followsBook = (book: Lorebook, entry: Matching) =>
    matchesBook(book, entry) || MATCHING.every((key) => entry[key] === DEFAULT_LOREBOOK_SETTINGS[key])

export const changeKey = ({ id, field }: LorebookChange) => `${id ?? ''}:${field ?? ''}`

export const samePlace = (a: LorebookChange, b: LorebookChange) => changeKey(a) === changeKey(b)

/** What the draft says now where a change goes. `undefined`: the entry is not in the book. */
export function readLore(book: Lorebook, { id, field = '' }: LorebookChange): unknown {
    if (id) {
        const entry = book.entries.find((item) => item.id === id)
        return entry && (entryFields(book, entry)[field] ?? null)
    }
    if (field.startsWith('settings.')) return book.settings[field.slice('settings.'.length) as keyof Lorebook['settings']]
    return (book as unknown as Record<string, unknown>)[field] ?? null
}

/** Puts values into the draft. A change of an entry that is no longer there is left out. */
export function writeLore(book: Lorebook, changes: readonly LorebookChange[]): Lorebook {
    let next = book
    for (const { id, field, after } of changes) {
        if (!field) continue
        if (!id) {
            next = field.startsWith('settings.')
                ? changeSettings(next, { [field.slice('settings.'.length)]: after })
                : { ...next, [field]: after }
            continue
        }
        next = { ...next, entries: next.entries.map((entry) => (entry.id === id ? { ...entry, [field]: after } : entry)) }
        if (!(MATCHING as readonly string[]).includes(field)) continue
        // An entry with a matching setting of its own no longer follows the book's.
        const entry = next.entries.find((item) => item.id === id)
        const others = defaultIds(next).filter((item) => item !== id)
        if (entry) next = inherit(next, matchesBook(next, entry) ? [...others, id] : others)
    }
    return next
}

/** A proposed entry as it goes into this book. */
export function entryFrom(book: Lorebook, change: LorebookChange, index = 0): LorebookEntry {
    const fields = change.after as Partial<LorebookEntry>
    const blank = newEntry(book.id, nextOrder(book, index), change.id)
    return { ...blank, title: change.title ?? '', ...fields, id: blank.id, lorebookId: book.id, insertionOrder: fields.insertionOrder || blank.insertionOrder }
}

/** Adds the proposed entries at the end, with the server's own ids: the next turn knows them by those. */
export function addProposed(book: Lorebook, changes: readonly LorebookChange[]): Lorebook {
    return changes.reduce((next, change) => {
        const entry = entryFrom(next, change)
        return followsBook(next, entry) ? addEntries(next, [entry]) : { ...next, entries: [...next.entries, entry] }
    }, book)
}

export function removedEntry(book: Lorebook, id: string): RemovedEntry | null {
    const index = book.entries.findIndex((entry) => entry.id === id)
    if (index < 0) return null
    const examples = book.metadata?.examples
    return {
        entry: book.entries[index],
        index,
        follows: defaultIds(book).includes(id),
        examples: Array.isArray(examples) ? examples.filter((example) => example.entryId === id) : [],
    }
}

/** Puts an entry back in its place. */
export function restoreEntry(book: Lorebook, { entry, index, follows, examples }: RemovedEntry): Lorebook {
    if (book.entries.some((item) => item.id === entry.id)) return book
    const entries = [...book.entries.slice(0, index), entry, ...book.entries.slice(index)]
    const kept = Array.isArray(book.metadata?.examples) ? book.metadata.examples : []
    const next = { ...book, entries, metadata: { ...book.metadata, ...(examples.length > 0 ? { examples: [...kept, ...examples] } : {}) } } as Lorebook
    return follows ? inherit(next, [...defaultIds(book), entry.id]) : next
}

/** Whether an entry still says what the copilot proposed. Its place in the order and the book's own settings do not count. */
export function sameEntry(book: Lorebook, change: LorebookChange): boolean {
    const entry = book.entries.find((item) => item.id === change.id)
    if (!entry) return false
    const now = entryFields(book, entry)
    const proposed = change.after as Record<string, unknown>
    return Object.keys(now)
        .filter((field) => field in proposed && field !== 'insertionOrder' && !(MATCHING as readonly string[]).includes(field))
        .every((field) => sameValue(now[field], proposed[field]))
}
