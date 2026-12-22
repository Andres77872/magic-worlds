import { describe, expect, it } from 'vitest'
import type { Lorebook, LorebookEntry } from '@/shared'
import { newEntry } from '../lorebookDraft'
import type { LorebookChange } from '../lorebookChanges'
import { blankLorebookDraft } from '../lorebookTransforms'
import { addProposed, removedEntry, restoreEntry, writeLore } from './loreEdits'
import {
    changeOffer, offerState, settleLore, takenLore, undoLore, waitingText, withLoreTurn, writtenText, type LoreRun, type LoreTurn,
} from './loreLedger'

const entry = (id: string, fields: Partial<LorebookEntry> = {}): LorebookEntry => ({ ...newEntry('book', 0, id), title: id, ...fields })
const book = (entries: LorebookEntry[], more: Partial<Lorebook> = {}): Lorebook =>
    ({ ...blankLorebookDraft(), id: 'book', name: 'Valley', attachments: [], entries, ...more }) as Lorebook
const update = (id: string, field: string, before: unknown, after: unknown): LorebookChange => ({ op: 'update', id, title: id, field, before, after })
const added = (id: string, fields: Partial<LorebookEntry> = {}): LorebookChange => {
    const proposed = entry(id, { content: `About ${id}.`, keys: [id], ...fields })
    return { op: 'add', id, title: id, before: null, after: Object.fromEntries(Object.entries(proposed).filter(([key]) => key !== 'id' && key !== 'lorebookId')) }
}
const settle = (run: LoreRun, changes: LorebookChange[], draft: Lorebook) => settleLore('one', run, changes, draft)
const textOf = (draft: Lorebook, id: string) => draft.entries.find((item) => item.id === id)?.content

describe('settling a reply', () => {
    const draft = book([entry('oath', { content: 'An oath.', keys: ['oath'] }), entry('bell')])

    it('writes what the author asked for in the chat and leaves what they wrote meanwhile', () => {
        const turn = settle({ kind: 'chat' }, [
            update('oath', 'content', 'An oath.', 'A broken oath cools the metal.'),
            update('bell', 'content', '', 'A bell with no clapper.'),
            update('oath', 'keys', ['promise'], ['oath', 'promise']),
            { field: 'name', before: 'Valley', after: 'The valley of embers' },
        ], draft)
        expect(turn.written.map(({ id, field }) => [id, field])).toEqual([['oath', 'content'], ['bell', 'content'], [undefined, 'name']])
        // The reply answers a list of keywords the entry no longer has.
        expect(turn.waiting.map(({ id, field, before }) => [id, field, before])).toEqual([['oath', 'keys', ['promise']]])
    })

    it('completes only the empty text and keywords of the entry it was asked about', () => {
        const run: LoreRun = { kind: 'complete', entry: 'bell' }
        const turn = settle(run, [
            update('bell', 'content', '', 'A bell with no clapper.'),
            update('bell', 'keys', [], ['bell']),
            update('bell', 'entryType', 'other', 'place'),
            update('oath', 'content', 'An oath.', 'Longer.'),
        ], draft)
        expect(turn.written.map(({ field }) => field)).toEqual(['content', 'keys'])
        expect(turn.unasked.map(({ id, field }) => [id, field])).toEqual([['bell', 'entryType'], ['oath', 'content']])
        // The author wrote the text while it was being completed.
        const meanwhile = book([entry('bell', { content: 'Mine.' })])
        expect(settle(run, [update('bell', 'content', '', 'Theirs.')], meanwhile).waiting).toHaveLength(1)
    })

    it('writes an empty text and leaves a shorter one waiting', () => {
        expect(settle({ kind: 'write', entry: 'bell' }, [update('bell', 'content', '', 'New.')], draft).written).toHaveLength(1)
        expect(settle({ kind: 'write', entry: 'oath' }, [update('oath', 'content', 'An oath.', 'New.')], draft).waiting).toHaveLength(1)
        expect(settle({ kind: 'shorten', entry: 'oath' }, [update('oath', 'content', 'An oath.', 'Oath.')], draft).waiting).toHaveLength(1)
    })

    it('writes nothing by itself when it was asked for entries or for a review', () => {
        for (const kind of ['propose', 'review'] as const) {
            const turn = settle({ kind }, [update('bell', 'content', '', 'New.'), added('gate')], draft)
            expect(turn.written).toEqual([])
            expect(turn.unasked).toHaveLength(1)
            expect(turn.offers).toHaveLength(1)
        }
    })

    it('leaves out what is already so and what is about an entry that is gone', () => {
        const turn = settle({ kind: 'chat' }, [
            update('oath', 'content', 'Old.', 'An oath.'),
            update('gone', 'content', '', 'New.'),
            { op: 'delete', id: 'gone', title: 'gone', before: {}, after: null },
            added('oath'),
        ], draft)
        expect([turn.written, turn.waiting, turn.unasked, turn.offers]).toEqual([[], [], [], []])
    })
})

describe('new entries', () => {
    const draft = book([entry('oath', { content: 'An oath.' })])
    const offer = { change: added('bell') }

    it('go in at the end with the id they were proposed with, following the book', () => {
        const loose = book([entry('oath')], { settings: { ...draft.settings, matchWholeWords: false } })
        const next = addProposed(loose, [added('bell'), added('gate', { caseSensitive: true })])
        expect(next.entries.map(({ id, insertionOrder }) => [id, insertionOrder])).toEqual([['oath', 0], ['bell', 10], ['gate', 20]])
        // The reply said nothing about the first one's matching; the second asked for its own.
        expect(next.entries.map(({ matchWholeWords }) => matchWholeWords)).toEqual([true, false, true])
        expect(next.metadata?.matchingDefaults).toEqual(['bell'])
    })

    it('say whether they are in, edited, dropped or still to decide', () => {
        expect(offerState(offer, draft)).toBe('open')
        expect(offerState({ ...offer, dropped: true }, draft)).toBe('dropped')
        const inside = addProposed(draft, [offer.change])
        expect(offerState(offer, inside)).toBe('there')
        expect(offerState(offer, writeLore(inside, [update('bell', 'content', '', 'Mine.')]))).toBe('edited')
    })
})

it('puts a removed entry back where it was, with its examples and its matching', () => {
    const draft = book([entry('oath'), entry('bell', { content: 'A bell.' }), entry('gate')], {
        metadata: { matchingDefaults: ['oath', 'bell'], examples: [{ entryId: 'bell', id: 'x' }, { entryId: 'gate', id: 'y' }] } as Lorebook['metadata'],
    })
    const removed = removedEntry(draft, 'bell')!
    const without = { ...draft, entries: draft.entries.filter(({ id }) => id !== 'bell'), metadata: { ...draft.metadata, matchingDefaults: ['oath'], examples: [{ entryId: 'gate', id: 'y' }] } } as Lorebook
    const back = restoreEntry(without, removed)
    expect(back.entries.map(({ id }) => id)).toEqual(['oath', 'bell', 'gate'])
    expect(back.metadata?.matchingDefaults).toEqual(['oath', 'bell'])
    expect(back.metadata?.examples).toHaveLength(2)
    expect(restoreEntry(back, removed)).toBe(back)

    const turn = settle({ kind: 'chat' }, [{ op: 'delete', id: 'bell', title: 'bell', before: {}, after: null }], draft)
    expect(offerState(turn.offers[0], draft)).toBe('open')
    expect(offerState(turn.offers[0], without)).toBe('gone')
    expect(offerState(changeOffer(turn, 'bell', { removed }).offers[0], without)).toBe('there')
})

it('undoes what it wrote and keeps what the author changed afterwards', () => {
    const start = book([entry('bell')])
    const turn = settle({ kind: 'complete', entry: 'bell' }, [
        update('bell', 'content', '', 'A bell with no clapper.'), update('bell', 'keys', [], ['bell']),
    ], start)
    const written = writeLore(start, turn.written)
    expect(writeLore(written, undoLore(turn, written).changes)).toEqual(start)
    const edited = writeLore(written, [update('bell', 'keys', [], ['bell', 'plaza'])])
    const { changes, kept } = undoLore(turn, edited)
    expect(changes.map(({ field }) => field)).toEqual(['content'])
    expect(kept.map(({ field }) => field)).toEqual(['keys'])
})

it('goes back to what the author had when a waiting version is taken after another', () => {
    const start = book([entry('oath', { content: 'An oath.' })])
    const first = settle({ kind: 'chat' }, [update('oath', 'content', 'An oath.', 'Second.')], start)
    const now = writeLore(start, first.written)
    const turn = takenLore(first, [{ ...first.written[0], before: 'Second.', after: 'Third.' }])
    expect(turn.written).toHaveLength(1)
    expect(textOf(writeLore(now, undoLore(turn, writeLore(now, turn.written)).changes), 'oath')).toBe('An oath.')
})

it('an entry with a matching setting of its own stops following the book, and follows it again when it is undone', () => {
    const start = book([entry('bell')], { metadata: { matchingDefaults: ['bell'] } as Lorebook['metadata'] })
    const turn = settle({ kind: 'chat' }, [update('bell', 'caseSensitive', false, true)], start)
    const written = writeLore(start, turn.written)
    expect(written.metadata?.matchingDefaults).toEqual([])
    expect(writeLore(written, [{ field: 'settings.matchWholeWords', before: true, after: false }]).entries[0].matchWholeWords).toBe(true)
    expect(writeLore(written, undoLore(turn, written).changes).metadata?.matchingDefaults).toEqual(['bell'])
})

describe('the text of an entry', () => {
    const start = book([entry('oath', { content: 'An oath.' }), entry('bell')])
    const turns = (...items: LoreTurn[]) => items.reduce<LoreTurn[]>((all, item) => withLoreTurn(all, item), [])
    const shorten = (id: string, after: string) =>
        settleLore(id, { kind: 'shorten', entry: 'oath' }, [update('oath', 'content', 'An oath.', after)], start)

    it('has the latest version waiting beside it', () => {
        const all = turns(shorten('one', 'Oath.'), shorten('two', 'An oath'))
        expect(waitingText(all, 'oath')?.change.after).toBe('An oath')
        expect(all[0].waiting).toEqual([])
        expect(waitingText(all, 'bell')).toBeNull()
    })

    it('is the copilot’s until the author touches it, also in an entry it proposed whole', () => {
        const wrote = settle({ kind: 'write', entry: 'bell' }, [update('bell', 'content', '', 'A bell.')], start)
        const now = writeLore(start, wrote.written)
        expect(writtenText([wrote], 'bell', now)?.change?.after).toBe('A bell.')
        expect(writtenText([wrote], 'bell', writeLore(now, [update('bell', 'content', '', 'Mine.')]))).toBeNull()
        expect(writtenText([{ ...wrote, undone: { kept: [] } }], 'bell', now)).toBeNull()

        const proposed = settleLore('two', { kind: 'propose' }, [added('gate')], start)
        const inside = addProposed(start, [proposed.offers[0].change])
        expect(writtenText([proposed], 'gate', inside)).toMatchObject({ change: null })
        expect(writtenText([proposed], 'gate', writeLore(inside, [update('gate', 'content', '', 'Mine.')]))).toBeNull()
    })
})
