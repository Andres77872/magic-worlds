import { describe, expect, it } from 'vitest'
import { editsOf, editsOfCard, isBlank, placeKey, readPlace, sameValue } from './cardEdits'
import { wordDiff } from './wordDiff'

const category = (name: string, ...attributes: Record<string, string>[]) => ({ name, description: '', attributes })

describe('places of a card', () => {
    it('finds a category attribute whatever its case, and tells repeated ones apart', () => {
        const card = { category: [category('Personality', { Motivation: 'Reopen the forge' }), category('Allies', { Name: 'Mara' }, { Name: 'Orrin' })] }
        expect(readPlace(card, { category: 'personality', attribute: 'MOTIVATION' })).toBe('Reopen the forge')
        expect(readPlace(card, { category: 'Allies', attribute: 'Name', nth: 1 })).toBe('Orrin')
        expect(readPlace(card, { category: 'Voice', attribute: 'Speech Style' })).toBeUndefined()
    })

    it('reads an empty field the same whether it is missing, blank or an empty list', () => {
        expect([undefined, null, '', '  ', []].every(isBlank)).toBe(true)
        expect(sameValue(null, '')).toBe(true)
        expect(sameValue('A smith. ', 'A smith.')).toBe(true)
        expect(sameValue(['forge'], ['forge', 'ash'])).toBe(false)
    })

    it('reads a card inside a card the same with or without the fields the server writes out empty', () => {
        const mara = { id: 'c-1', name: 'Mara', description: 'A smith.' }
        expect(sameValue([mara], [{ description: 'A smith.', name: 'Mara ', id: 'c-1', alias: null, triggers: [], is_default_persona: false }])).toBe(true)
        expect(sameValue([mara], [{ ...mara, description: 'A retired smith.' }])).toBe(false)
        expect(sameValue([mara], [mara, { id: 'c-2', name: 'Orrin' }])).toBe(false)
    })
})

describe('a proposal as single places', () => {
    it('keeps to what changes inside the category list', () => {
        const { edits, omitted } = editsOf([
            { field: 'description', before: 'A smith.', after: 'A smith who talks to her forge.' },
            {
                field: 'category',
                before: [category('Personality', { Motivation: 'Reopen the forge' }, { Fear: 'The dark' }), category('Notes', { Guild: 'Smiths' })],
                after: [category('Personality', { Motivation: 'Reopen the forge' }, { Fear: 'A cold forge' }), category('Trade', { Makes: 'Hinges' })],
            },
        ])
        expect(edits.map((edit) => [placeKey(edit.place), edit.before, edit.after])).toEqual([
            ['f:description', 'A smith.', 'A smith who talks to her forge.'],
            [placeKey({ category: 'Personality', attribute: 'Fear' }), 'The dark', 'A cold forge'],
            [placeKey({ category: 'Trade', attribute: 'Makes' }), null, 'Hinges'],
        ])
        // Left out of the list the model wrote again. Nobody asked to remove it.
        expect(omitted).toEqual([{ place: { category: 'Notes', attribute: 'Guild' }, before: 'Smiths', after: null }])
    })

    it('takes a whole card as every place it fills', () => {
        const edits = editsOfCard({ name: 'Isolde', race: '', triggers: ['forge'], category: [category('Voice', { 'Speech Style': 'Short' })] }, ['name', 'race', 'triggers'])
        expect(edits.map((edit) => placeKey(edit.place))).toEqual(['f:name', 'f:triggers', placeKey({ category: 'Voice', attribute: 'Speech Style' })])
    })
})

describe('two versions word by word', () => {
    it('marks only what changes', () => {
        expect(wordDiff('A tired smith.', 'A stubborn smith.')).toEqual([
            { text: 'A ' }, { text: 'tired', change: 'removed' }, { text: 'stubborn', change: 'added' }, { text: ' smith.' },
        ])
    })

    it('reads a phrase written anew as one replacement', () => {
        expect(wordDiff('The forge is cold. Nobody knows why.', 'The forge is cold. The river took it.')).toEqual([
            { text: 'The forge is cold. ' }, { text: 'Nobody knows why.', change: 'removed' }, { text: 'The river took it.', change: 'added' },
        ])
    })

    it('rebuilds both versions from its parts', () => {
        const before = 'Isolde works at night.\nShe sings.'
        const after = 'At night, Isolde works alone.\nShe sings low.'
        const parts = wordDiff(before, after)
        expect(parts.filter((part) => part.change !== 'added').map((part) => part.text).join('')).toBe(before)
        expect(parts.filter((part) => part.change !== 'removed').map((part) => part.text).join('')).toBe(after)
    })

    it('shows a text that is all new or all gone', () => {
        expect(wordDiff('', 'New')).toEqual([{ text: 'New', change: 'added' }])
        expect(wordDiff('Old', '')).toEqual([{ text: 'Old', change: 'removed' }])
    })
})
