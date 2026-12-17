import type { Lorebook } from '@/shared/types/lorebook.types'
import { lorebookToApiPayload, normalizeLorebook } from './lorebookTransforms'

type Row = Record<string, unknown>
const same = (a: unknown, b: unknown) => JSON.stringify(a) === JSON.stringify(b)
const keyed = (rows: Row[]) => new Map(rows.map(row => [String(row.id), row]))

export function sameAuthoredLorebook(left: Lorebook, right: Lorebook) {
    const wire = (book: Lorebook) => lorebookToApiPayload({ ...book, entries: [...book.entries].sort((a,b) => a.id.localeCompare(b.id)) })
    return same(wire(left), wire(right))
}

/** Three-way merge of authored fields only. An entry/resource deletion conflicts
 * with any concurrent edit of that identity. Lists of keys/tags are atomic. */
export function mergeLorebookDraft(base: Lorebook, local: Lorebook, head: Lorebook): Lorebook | null {
    // An unstamped draft or a just-created book may have new server-assigned
    // entry identities. Never guess identity from text, title or array index.
    if (!base.writeStamp || base.id !== local.id || local.id !== head.id) return null
    if (local.entries.some(e => e.id.startsWith('draft-entry-')) && head.entries.some(e => !base.entries.some(b => b.id === e.id)))
        return null
    const wire = (book: Lorebook) => {
        const body = lorebookToApiPayload(book)
        return { ...body, entries: (body.entries as Row[]).map((r, i) => ({ ...r, id: book.entries[i].id })) } as Row
    }
    const old = wire(base), mine = wire(local), theirs = wire(head)
    let conflict = false
    const value = (a: unknown, b: unknown, c: unknown) => {
        if (same(a, b)) return c
        if (same(a, c) || same(b, c)) return b
        conflict = true
        return c
    }
    const fields = (a: Row, b: Row, c: Row) => Object.fromEntries(
        Object.keys({ ...a, ...b, ...c }).map(k => [k, value(a[k], b[k], c[k])]))
    const rows = (a: Row[], b: Row[], c: Row[]) => {
        const before = keyed(a), draft = keyed(b), saved = keyed(c)
        return [...new Set([...saved.keys(), ...draft.keys(), ...before.keys()])].flatMap(id => {
            const x = before.get(id), y = draft.get(id), z = saved.get(id)
            const row = x && y && z ? fields(x, y, z) : value(x, y, z) as Row | undefined
            return row ? [row] : []
        })
    }
    const root = (r: Row) => Object.fromEntries(Object.entries(r).filter(([k]) => !['entries', 'settings', 'metadata'].includes(k)))
    const extras = (r: Row) => Object.fromEntries(Object.entries(r.metadata as Row).filter(([k]) => k !== 'resources'))
    const resources = (r: Row) => (r.metadata as { resources: Row[] }).resources
    const mergedResources = rows(resources(old), resources(mine), resources(theirs))
    const authored = {
        ...fields(root(old), root(mine), root(theirs)),
        settings: fields(old.settings as Row, mine.settings as Row, theirs.settings as Row),
        entries: rows(old.entries as Row[], mine.entries as Row[], theirs.entries as Row[]),
        metadata: { ...head.metadata,
            ...fields(extras(old), extras(mine), extras(theirs)),
            resources: mergedResources.map(r => {
            const saved = (head.metadata?.resources as Row[] | undefined)?.find(e => e.id === r.id)
            const localResource = (local.metadata?.resources as Row[] | undefined)?.find(e => e.id === r.id)
            return { ...(same(r, resources(theirs).find(e => e.id === r.id)) ? saved : localResource), ...r }
        }) },
    }
    return conflict ? null : normalizeLorebook({ ...head, ...authored })
}
