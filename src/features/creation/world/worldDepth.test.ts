import { describe, expect, it } from 'vitest'
import { worldDepth, worldReview, type WorldDepthFacts } from './worldDepth'

const LONG = 'A drowned kingdom of a hundred islands where the tide decides the map and ferrymen rule.'

const world = (over: Partial<WorldDepthFacts> = {}): WorldDepthFacts => ({ name: 'The Drowned Coast', description: LONG, values: {}, ...over })

describe('worldDepth', () => {
    it('asks for the name, then the description, then a fuller one', () => {
        expect(worldDepth(world({ name: '', description: '' }))).toEqual({ level: 0, next: 'name' })
        expect(worldDepth(world({ description: '' }))).toEqual({ level: 0, next: 'description' })
        expect(worldDepth(world({ description: 'A drowned coast.' }))).toEqual({ level: 1, next: 'describeMore' })
        expect(worldDepth(world())).toEqual({ level: 2, next: 'conflict' })
    })

    it('is playable with an active conflict and something to do or a landmark', () => {
        expect(worldDepth(world({ values: { 'conflict.active': 'The tide-tax revolt' } }))).toEqual({ level: 2, next: 'ground' })
        expect(worldDepth(world({ values: { 'conflict.active': 'The tide-tax revolt', 'scenes.todo': 'Bid for ferry routes' } })))
            .toEqual({ level: 3, next: 'power' })
        expect(worldDepth(world({ values: { 'conflict.active': 'The tide-tax revolt', 'scenes.landmarks': 'The Ninth Isle' } })).level).toBe(3)
    })

    it('is scene-ready once a power and a hidden truth join it', () => {
        const playable = { 'conflict.active': 'The tide-tax revolt', 'scenes.todo': 'Bid for ferry routes' }
        expect(worldDepth(world({ values: { ...playable, 'factions.rival': 'The Saltborn Guild' } }))).toEqual({ level: 3, next: 'secret' })
        expect(worldDepth(world({ values: { ...playable, 'factions.ruling': 'The Tidecourt', 'secrets.truth': 'Something pulls the islands down' } })))
            .toEqual({ level: 4, next: 'done' })
    })

    it('does not count a power or a secret before the world is playable', () => {
        expect(worldDepth(world({ values: { 'factions.ruling': 'The Tidecourt', 'secrets.truth': 'A truth' } }))).toEqual({ level: 2, next: 'conflict' })
    })

    it('ignores values that are only spaces', () => {
        expect(worldDepth(world({ values: { 'conflict.active': '   ' } })).next).toBe('conflict')
    })
})

describe('worldReview', () => {
    it('asks for a conflict and something to do, and says so when both are there', () => {
        expect(worldReview(world()).map((finding) => finding.code)).toEqual(['noConflict', 'nothingToDo'])
        expect(worldReview(world({ values: { 'conflict.active': 'The tide-tax revolt.' } })).map((finding) => finding.code)).toEqual(['nothingToDo'])
        expect(worldReview(world({ values: { 'conflict.active': 'The tide-tax revolt.', 'scenes.landmarks': 'The Bell Stair.' } })))
            .toEqual([{ code: 'groundOk', tone: 'ok' }])
    })
})
