/** How the copilot names an entry of the book, and a place in it, inside a sentence. */
import type { TFunction } from 'i18next'
import type { Lorebook, LorebookEntry } from '@/shared'
import { lorebookWords } from '../components/LorebookChangeList'
import type { LorebookChange } from '../lorebookChanges'

/** Enough of an untitled entry's text to tell it from the others in one line. */
const FIRST_WORDS = 6

const lower = (text: string) => text.charAt(0).toLocaleLowerCase() + text.slice(1)

/** What an entry is called: its title or, without one, how its text begins. */
export function entryName(entry: Pick<LorebookEntry, 'title' | 'content'> | undefined, t: TFunction): string {
    const title = entry?.title.trim()
    if (title) return title
    const words = entry?.content.trim().split(/\s+/).filter(Boolean) ?? []
    if (words.length === 0) return t('copilot.lorebook.untitled')
    return words.length > FIRST_WORDS ? `${words.slice(0, FIRST_WORDS).join(' ')}…` : words.join(' ')
}

/** The entry a change is about, by the name it has now or the one it had when it was proposed. */
export function changedEntry(change: LorebookChange, book: Lorebook, t: TFunction): string {
    const entry = book.entries.find((item) => item.id === change.id)
    return entry ? entryName(entry, t) : change.title?.trim() || t('copilot.lorebook.untitled')
}

export function changedField(change: LorebookChange, t: TFunction): string {
    const field = change.field ?? ''
    return t(`copilot.lorebook.fields.${field}`, { defaultValue: lower(lorebookWords(t).field(field)) })
}

/** «text of “The Cold Bell”», or only the field when it is the book's own. */
export function changedPlace(change: LorebookChange, book: Lorebook, t: TFunction): string {
    const field = changedField(change, t)
    return change.id ? t('copilot.lorebook.place', { field, entry: changedEntry(change, book, t) }) : field
}
