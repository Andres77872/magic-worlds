import { describe, expect, it } from 'vitest'
import type { CardDocument, CardEdit } from './cardEdits'
import type { CopilotTarget } from './copilotLedger'
import { partialCard, startCardWriting, type PreviewPiece } from './cardWriting'

const FIELDS = ['name', 'description', 'triggers']

/** A form that takes the edits it is given, as a creator's does. */
function openForm(card: Record<string, unknown> = {}, shown: string[] = ['Personality']) {
    let now = card
    return {
        target: (): CopilotTarget => ({
            card: now,
            accepts: (place) => 'category' in place || FIELDS.includes(place.field),
            hasCategory: (name) => shown.some((item) => item.toLowerCase() === name.toLowerCase())
                || (now.category as { name: string }[] | undefined)?.some((item) => item.name === name) === true,
        }),
        write: (edits: CardEdit[]) => {
            for (const { place, after } of edits) {
                if ('field' in place) { now = { ...now, [place.field]: after }; continue }
                const categories = (now.category as { name: string; attributes: Record<string, string>[] }[] | undefined) ?? []
                const others = categories.filter((item) => item.name !== place.category)
                const rows = (categories.find((item) => item.name === place.category)?.attributes ?? []).filter((row) => !(place.attribute in row))
                const next = after === null ? rows : [...rows, { [place.attribute]: String(after) }]
                now = { ...now, category: next.length ? [...others, { name: place.category, attributes: next }] : others }
            }
        },
        type: (field: string, value: unknown) => { now = { ...now, [field]: value } },
        read: () => now as CardDocument,
    }
}

const said = (...pieces: [PreviewPiece['path'], string][]) => partialCard(pieces.map(([path, text]) => ({ path, text })))

describe('a card as far as it has arrived', () => {
    it('puts each piece in its field, list or category', () => {
        expect(said(
            [['name'], 'Isolde'],
            [['triggers', 0], 'forge'], [['triggers', 1], 'the smith'],
            [['category', 0, 'name'], 'Personality'],
            [['category', 0, 'description'], 'What drives her'],
            [['category', 0, 'attributes', 0, 'Motivation'], 'Reopen the forge'],
        )).toEqual({
            name: 'Isolde',
            triggers: ['forge', 'the smith'],
            category: [{ name: 'Personality', description: 'What drives her', attributes: [{ Motivation: 'Reopen the forge' }] }],
        })
    })

    it('waits for a category until it has something in it', () => {
        expect(said([['category', 0, 'name'], 'Perso'])).toEqual({})
    })
})

describe('writing it into the form', () => {
    it('grows a field as its text arrives', () => {
        const form = openForm()
        const run = startCardWriting(FIELDS)
        form.write(run.next({ description: 'A stub' }, form.target()))
        form.write(run.next({ description: 'A stubborn smith.' }, form.target()))
        expect(form.read().description).toBe('A stubborn smith.')
        // Undoing it goes back to the blank field, not to the half-written one.
        expect(run.turn('g1', false).written).toEqual([{ place: { field: 'description' }, before: null, after: 'A stubborn smith.' }])
    })

    it('leaves alone what the author wrote before and what they change meanwhile', () => {
        const form = openForm({ name: 'Mara' })
        const run = startCardWriting(FIELDS)
        form.write(run.next({ name: 'Isolde', description: 'A stub' }, form.target()))
        expect(form.read().name).toBe('Mara')
        form.type('description', 'A stubborn smith, mine now.')
        form.write(run.next({ name: 'Isolde', description: 'A stubborn smith.' }, form.target()))
        form.write(run.finish({ name: 'Isolde', description: 'A stubborn smith.' }, form.target()))
        expect(form.read().description).toBe('A stubborn smith, mine now.')
        expect(run.turn('g1', false).written).toEqual([])
    })

    it('does not write again a field the author emptied', () => {
        const form = openForm()
        const run = startCardWriting(FIELDS)
        form.write(run.next({ description: 'A stub' }, form.target()))
        form.type('description', '')
        expect(run.next({ description: 'A stubborn smith.' }, form.target())).toEqual([])
    })

    it('takes out what was shown on the way and is not in the finished card', () => {
        const form = openForm()
        const run = startCardWriting(FIELDS)
        form.write(run.next({ description: 'A smith.', category: [{ name: 'Trade', attributes: [{ Makes: 'Hin' }] }] }, form.target()))
        expect(run.started()).toEqual(['Trade'])
        form.write(run.finish({ description: 'A smith.' }, form.target()))
        expect(form.read().category).toEqual([])
        expect(run.turn('g1', false)).toMatchObject({ started: [], written: [{ place: { field: 'description' } }] })
    })

    it('keeps what had arrived when it is stopped', () => {
        const form = openForm()
        const run = startCardWriting(FIELDS)
        expect(run.wrote()).toBe(false)
        form.write(run.next({ name: 'Isolde' }, form.target()))
        expect(run.wrote()).toBe(true)
        expect(run.turn('g1', true)).toMatchObject({ run: { kind: 'card' }, partial: true, written: [{ after: 'Isolde' }] })
    })
})
