import { describe, expect, it } from 'vitest'
import { itemDepth, itemReview, type ItemDepthFacts } from './itemDepth'

const LONG = 'A brass compass whose needle ignores north and points to whatever its bearer has lost.'

const item = (over: Partial<ItemDepthFacts> = {}): ItemDepthFacts => ({
    name: 'Moonlit Compass',
    description: LONG,
    effectCount: 0,
    limitationCount: 0,
    triggerCount: 0,
    values: {},
    ...over,
})

describe('itemDepth', () => {
    it('asks for the name, then the description, then a fuller one', () => {
        expect(itemDepth(item({ name: ' ', description: '' }))).toEqual({ level: 0, next: 'name' })
        expect(itemDepth(item({ description: '' }))).toEqual({ level: 0, next: 'description' })
        expect(itemDepth(item({ description: 'A brass compass.' }))).toEqual({ level: 1, next: 'describeMore' })
        expect(itemDepth(item())).toEqual({ level: 2, next: 'effect' })
    })

    it('is playable with an effect and either how it is used or a trigger', () => {
        expect(itemDepth(item({ effectCount: 1 }))).toEqual({ level: 2, next: 'use' })
        expect(itemDepth(item({ effectCount: 1, values: { 'use.how': 'Held flat in an open palm' } }))).toEqual({ level: 3, next: 'limit' })
        expect(itemDepth(item({ effectCount: 1, triggerCount: 2 })).level).toBe(3)
    })

    it('is scene-ready with a cost or a limitation, and an owner or a place', () => {
        const playable = { effectCount: 1, triggerCount: 1 }
        expect(itemDepth(item({ ...playable, limitationCount: 1 }))).toEqual({ level: 3, next: 'whereabouts' })
        expect(itemDepth(item({ ...playable, values: { 'use.cost': 'A memory', 'whereabouts.location': 'The tide-drawer' } })))
            .toEqual({ level: 4, next: 'done' })
        expect(itemDepth(item({ ...playable, limitationCount: 1, values: { 'whereabouts.owner': 'Mara' } })).level).toBe(4)
    })

    it('does not count a limit or an owner before the item is playable', () => {
        expect(itemDepth(item({ limitationCount: 1, values: { 'whereabouts.owner': 'Mara' } }))).toEqual({ level: 2, next: 'effect' })
    })
})

describe('itemReview', () => {
    it('asks for an effect and a limit, and says so when both are there', () => {
        expect(itemReview(item()).map((finding) => finding.code)).toEqual(['noEffects', 'noLimits'])
        expect(itemReview(item({ effectCount: 1 })).map((finding) => finding.code)).toEqual(['noLimits'])
        expect(itemReview(item({ effectCount: 1, values: { 'use.cost': 'A memory each time.' } }))).toEqual([{ code: 'effectOk', tone: 'ok' }])
        expect(itemReview(item({ effectCount: 2, limitationCount: 1 }))).toEqual([{ code: 'effectOk', tone: 'ok' }])
    })
})
