import { describe, expect, it } from 'vitest'
import type { CardDocument, CardEdit, CardPlace } from './cardEdits'
import {
    chosen,
    dismissed,
    offeredCategories,
    settleTurn,
    taken,
    takenBack,
    unchosen,
    undoEdits,
    waitingAt,
    withTurn,
    writtenAt,
    type CopilotTarget,
} from './copilotLedger'

const MOTIVATION: CardPlace = { category: 'Personality', attribute: 'Motivation' }
const DESCRIPTION: CardPlace = { field: 'description' }
const GREETING: CardPlace = { field: 'greeting' }
const personality = (motivation: string) => [{ name: 'Personality', description: '', attributes: [{ Motivation: motivation }] }]

const target = (card: CardDocument): CopilotTarget => ({
    card,
    accepts: (place) => 'category' in place || ['name', 'description', 'greeting', 'triggers'].includes(place.field),
    hasCategory: (name) => ['personality', 'voice'].includes(name.toLowerCase()),
})
const edit = (place: CardPlace, before: unknown, after: unknown): CardEdit => ({ place, before, after })
const places = (edits: CardEdit[]) => edits.map((item) => item.place)

describe('what goes into the form', () => {
    it('writes what the author asked for in their words', () => {
        const turn = settleTurn('t1', { kind: 'chat' }, { edits: [edit(DESCRIPTION, 'A smith.', 'A stubborn smith.')] }, target({ description: 'A smith.' }))
        expect(turn.written).toEqual([edit(DESCRIPTION, 'A smith.', 'A stubborn smith.')])
    })

    it('makes a proposal wait where the author wrote while the turn ran', () => {
        const turn = settleTurn('t1', { kind: 'chat' }, { edits: [edit(DESCRIPTION, 'A smith.', 'A stubborn smith.')] }, target({ description: 'A retired smith.' }))
        expect(turn.written).toEqual([])
        // It says which text it was about, so the field can tell that it changed since.
        expect(turn.waiting).toEqual([edit(DESCRIPTION, 'A smith.', 'A stubborn smith.')])
    })

    it('fills only the blanks it was sent to', () => {
        const turn = settleTurn(
            't1',
            { kind: 'fill', places: [GREETING, MOTIVATION] },
            { edits: [edit(GREETING, null, 'You came back.'), edit(MOTIVATION, null, 'Reopen the forge'), edit(DESCRIPTION, 'A smith.', 'Rewritten.')] },
            target({ description: 'A smith.', category: personality('Leave') }),
        )
        expect(places(turn.written)).toEqual([GREETING])
        // The author wrote a motivation meanwhile, and nobody asked for another description.
        expect(places(turn.waiting)).toEqual([MOTIVATION])
        expect(places(turn.unasked)).toEqual([DESCRIPTION])
    })

    it('leaves another version of a written field waiting there', () => {
        const turn = settleTurn('t1', { kind: 'rewrite', place: DESCRIPTION, how: 'shorter' }, { edits: [edit(DESCRIPTION, 'Long.', 'Short.')] }, target({ description: 'Long.' }))
        expect(turn.written).toEqual([])
        expect(waitingAt([turn], DESCRIPTION)?.edit.after).toBe('Short.')
    })

    it('offers new categories without putting any in', () => {
        const trade: CardPlace = { category: 'Trade', attribute: 'Makes' }
        const turn = settleTurn('t1', { kind: 'categories' }, { edits: [edit(trade, null, 'Hinges'), edit(MOTIVATION, null, 'Leave')] }, target({}))
        expect(places(turn.waiting)).toEqual([trade])
        expect(places(turn.unasked)).toEqual([MOTIVATION])
        // They are chosen in the chat, not in a field.
        expect(waitingAt([turn], trade)).toBeNull()
    })

    it('writes a whole card around what the author already has', () => {
        const turn = settleTurn(
            'g1',
            { kind: 'card' },
            { edits: [edit(DESCRIPTION, null, 'Generated.'), edit(GREETING, null, 'You came back.'), edit({ category: 'Trade', attribute: 'Makes' }, null, 'Hinges')] },
            target({ description: 'Mine.' }),
        )
        expect(places(turn.written)).toEqual([GREETING, { category: 'Trade', attribute: 'Makes' }])
        expect(turn.started).toEqual(['Trade'])
        expect(turn.waiting).toEqual([])
    })

    it('never takes out what the reply only forgot', () => {
        const forgotten = edit(MOTIVATION, 'Leave', null)
        const card = { category: personality('Leave') }
        expect(settleTurn('t1', { kind: 'chat' }, { edits: [], omitted: [forgotten] }, target(card))).toMatchObject({ written: [], omitted: [forgotten] })
        expect(settleTurn('t1', { kind: 'chat' }, { edits: [], omitted: [forgotten], removals: true }, target(card))).toMatchObject({ written: [forgotten], omitted: [] })
    })

    it('has nothing to do where the form already says it', () => {
        const turn = settleTurn('t1', { kind: 'chat' }, { edits: [edit(DESCRIPTION, 'A smith.', 'A stubborn smith.')] }, target({ description: 'A stubborn smith. ' }))
        expect([...turn.written, ...turn.waiting]).toEqual([])
    })
})

describe('taking a turn back', () => {
    const turn = settleTurn(
        't1',
        { kind: 'chat' },
        { edits: [edit(DESCRIPTION, 'A smith.', 'A stubborn smith.'), edit(GREETING, null, 'You came back.')] },
        target({ description: 'A smith.' }),
    )

    it('puts back each place as it was', () => {
        expect(undoEdits(turn, { description: 'A stubborn smith.', greeting: 'You came back.' })).toEqual({
            edits: [edit(DESCRIPTION, 'A stubborn smith.', 'A smith.'), edit(GREETING, 'You came back.', null)],
            kept: [],
        })
    })

    it('leaves what the author changed after', () => {
        const { edits, kept } = undoEdits(turn, { description: 'A stubborn smith, and mine now.', greeting: 'You came back.' })
        expect(places(edits)).toEqual([GREETING])
        expect(kept).toEqual([DESCRIPTION])
    })

    it('marks a field as written by the copilot only while its text stands', () => {
        expect(writtenAt([turn], GREETING, { greeting: 'You came back.' })?.turn.id).toBe('t1')
        expect(writtenAt([turn], GREETING, { greeting: 'You came back, late.' })).toBeNull()
        expect(writtenAt([{ ...turn, undone: { kept: [] } }], GREETING, { greeting: 'You came back.' })).toBeNull()
    })

    it('ends when its last field goes back', () => {
        const one = takenBack(turn, [DESCRIPTION])
        expect(one.undone).toBeUndefined()
        expect(takenBack(one, [GREETING]).undone).toEqual({ kept: [] })
    })
})

describe('choosing what waits', () => {
    const first = settleTurn('t1', { kind: 'rewrite', place: DESCRIPTION, how: 'shorter' }, { edits: [edit(DESCRIPTION, 'Long.', 'Short.')] }, target({ description: 'Long.' }))

    it('moves an accepted text into what the turn wrote', () => {
        const accepted = taken(first, [edit(DESCRIPTION, 'Long.', 'Short.')], [])
        expect(accepted.waiting).toEqual([])
        expect(writtenAt([accepted], DESCRIPTION, { description: 'Short.' })?.edit.before).toBe('Long.')
    })

    it('drops a text the author turned down', () => {
        expect(waitingAt([dismissed(first, [DESCRIPTION])], DESCRIPTION)).toBeNull()
    })

    it('keeps a category on offer after the author chose it, so it can be taken out from the list', () => {
        const trade: CardPlace = { category: 'Trade', attribute: 'Makes' }
        const past: CardPlace = { category: 'Past', attribute: 'Origin' }
        const offer = settleTurn('t1', { kind: 'categories' }, { edits: [edit(trade, null, 'Hinges'), edit(past, null, 'The north slope')] }, target({}))
        expect(offeredCategories(offer).map((item) => item.name)).toEqual(['Trade', 'Past'])
        const picked = chosen(offer, [edit(trade, null, 'Hinges')])
        expect(places(picked.written)).toEqual([trade])
        expect(offeredCategories(picked).map((item) => item.name)).toEqual(['Trade', 'Past'])
        const back = unchosen(picked, [trade])
        expect(back.written).toEqual([])
        expect(back.undone).toBeUndefined()
    })

    it('keeps one version waiting per field, the newest', () => {
        const second = settleTurn('t2', { kind: 'rewrite', place: DESCRIPTION, how: 'sharper' }, { edits: [edit(DESCRIPTION, 'Long.', 'Sharp.')] }, target({ description: 'Long.' }))
        const turns = withTurn([first], second)
        expect(turns.map((item) => item.waiting.length)).toEqual([0, 1])
        expect(waitingAt(turns, DESCRIPTION)?.edit.after).toBe('Sharp.')
    })
})
