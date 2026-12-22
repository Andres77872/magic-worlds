/**
 * Edits of the book the studio has open. The form and the copilot change the same
 * draft by the same rules: which entries follow the book's own matching settings,
 * and what leaves the book together with an entry.
 */
import type { Lorebook, LorebookEntry } from '@/shared'
import { generateUUID } from '@/utils/uuid'
import { blankEntryDraft } from './lorebookTransforms'

/** The entries that follow the book's matching settings instead of keeping their own. */
export function defaultIds(book: Lorebook): string[] {
    const ids = book.metadata?.matchingDefaults
    return Array.isArray(ids) ? ids.filter((id): id is string => typeof id === 'string') : []
}

/** Makes these entries, and no others, follow the book's matching settings. */
export function inherit(book: Lorebook, ids: string[]): Lorebook {
    const { matchWholeWords, caseSensitive } = book.settings
    return {
        ...book, metadata: { ...book.metadata, matchingDefaults: ids },
        entries: book.entries.map(row => ids.includes(row.id) ? { ...row, matchWholeWords, caseSensitive } : row),
    }
}

export const isBlankEntry = (entry: LorebookEntry) => !entry.title.trim() && !entry.content.trim() && entry.keys.length === 0

/** The place a new entry takes in the order they reach the AI: after the ones there are. */
export const nextOrder = (book: Lorebook, index = 0) => (book.entries.length + index) * 10

export function newEntry(lorebookId: string, order: number, id = generateUUID()): LorebookEntry {
    return { ...blankEntryDraft(order), id, lorebookId }
}

/** Adds entries at the end of the book, following its matching settings. */
export function addEntries(book: Lorebook, entries: readonly LorebookEntry[]): Lorebook {
    return inherit({ ...book, entries: [...book.entries, ...entries] }, [...defaultIds(book), ...entries.map((entry) => entry.id)])
}

/** Takes entries out of the book, with their examples. */
export function removeEntries(book: Lorebook, ids: ReadonlySet<string>): Lorebook {
    const metadata = { ...book.metadata }
    if (Array.isArray(metadata.examples)) metadata.examples = metadata.examples.filter((example) => !ids.has(example.entryId))
    if (metadata.matchingDefaults) metadata.matchingDefaults = defaultIds(book).filter((id) => !ids.has(id))
    return { ...book, metadata, entries: book.entries.filter((entry) => !ids.has(entry.id)) }
}

export function changeSettings(book: Lorebook, changes: Partial<Lorebook['settings']>): Lorebook {
    const next = { ...book, settings: { ...book.settings, ...changes } }
    const ids = defaultIds(book)
    return ids.length > 0 ? inherit(next, ids) : next
}
