/**
 * What differs between two copies of a lorebook, in the shape a proposal's
 * changes have, so both are read with the same comparison. Entries are matched
 * by id. Only what the author writes counts: ids, dates and server state do not.
 */
import type { Lorebook, LorebookEntry, LorebookProposal } from '@/shared/types/lorebook.types'
import { lorebookResourcesFromMetadata } from './lorebookResources'
import { lorebookToApiPayload } from './lorebookTransforms'

export type LorebookChange = LorebookProposal['changes'][number]

type Fields = Record<string, unknown>

const same = (a: unknown, b: unknown) => JSON.stringify(a) === JSON.stringify(b)

/** An entry's authored fields as they are saved, without its identity. */
export function entryFields(book: Lorebook, entry: LorebookEntry): Fields {
    const [wire] = lorebookToApiPayload({ ...book, entries: [entry] }).entries as Fields[]
    return Object.fromEntries(Object.entries(wire).filter(([key]) => key !== 'id' && key !== 'metadata'))
}

export function lorebookChanges(before: Lorebook, after: Lorebook): LorebookChange[] {
    const changes: LorebookChange[] = []
    const compare = (field: string, a: unknown, b: unknown) => {
        if (!same(a, b)) changes.push({ field, before: a, after: b })
    }
    compare('name', before.name, after.name)
    compare('description', before.description ?? '', after.description ?? '')
    compare('tags', before.tags, after.tags)
    compare('enabled', before.enabled, after.enabled)
    for (const key of Object.keys(after.settings) as (keyof Lorebook['settings'])[]) {
        compare(`settings.${key}`, before.settings[key], after.settings[key])
    }
    const files = (book: Lorebook) => lorebookResourcesFromMetadata(book.metadata).map((resource) => resource.title || resource.fileName)
    compare('resources', files(before), files(after))

    const old = new Map(before.entries.map((entry) => [entry.id, entry]))
    for (const entry of after.entries) {
        const previous = old.get(entry.id)
        old.delete(entry.id)
        const next = entryFields(after, entry)
        if (!previous) {
            changes.push({ op: 'add', id: entry.id, title: entry.title, before: null, after: next })
            continue
        }
        const was = entryFields(before, previous)
        for (const [field, value] of Object.entries(next)) {
            if (!same(was[field], value)) {
                changes.push({ op: 'update', id: entry.id, title: previous.title, field, before: was[field], after: value })
            }
        }
    }
    for (const entry of old.values()) {
        changes.push({ op: 'delete', id: entry.id, title: entry.title, before: entryFields(before, entry), after: null })
    }
    return changes
}
