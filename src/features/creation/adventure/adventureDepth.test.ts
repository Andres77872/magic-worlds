import { describe, expect, it } from 'vitest'
import { PROPOSED_NAME_CHARS, adventureDepth, adventureReview, proposeAdventureName, type AdventureDepthFacts } from './adventureDepth'

const LONG = 'The tavern door bursts open and a hooded courier presses a sealed letter into your hand.'

const adventure = (over: Partial<AdventureDepthFacts> = {}): AdventureDepthFacts => ({ premise: LONG, castCount: 0, values: {}, ...over })

describe('adventureDepth', () => {
    it('asks for the premise, then a fuller one, then the stakes', () => {
        expect(adventureDepth(adventure({ premise: '  ' }))).toEqual({ level: 0, next: 'premise' })
        expect(adventureDepth(adventure({ premise: 'A heist at dawn.' }))).toEqual({ level: 1, next: 'describeMore' })
        expect(adventureDepth(adventure())).toEqual({ level: 2, next: 'stake' })
    })

    it('is playable with something at stake and either a cast or an opening scene', () => {
        const stake = { 'stakes.what': 'The city' }
        expect(adventureDepth(adventure({ values: stake }))).toEqual({ level: 2, next: 'start' })
        expect(adventureDepth(adventure({ values: stake, castCount: 1 }))).toEqual({ level: 3, next: 'opening' })
        expect(adventureDepth(adventure({ values: { ...stake, 'opening.scene': 'Rain on the docks' } }))).toEqual({ level: 3, next: 'antagonist' })
    })

    it('is scene-ready with an opening scene, an antagonist and a cast', () => {
        const values = { 'stakes.what': 'The city', 'opening.scene': 'Rain on the docks', 'opposition.antagonist': 'The Serpent Court' }
        expect(adventureDepth(adventure({ values }))).toEqual({ level: 3, next: 'cast' })
        expect(adventureDepth(adventure({ values, castCount: 2 }))).toEqual({ level: 4, next: 'done' })
    })

    it('does not count an antagonist before something is at stake', () => {
        expect(adventureDepth(adventure({ castCount: 1, values: { 'opening.scene': 'Rain', 'opposition.antagonist': 'The Court' } })))
            .toEqual({ level: 2, next: 'stake' })
    })
})

describe('proposeAdventureName', () => {
    it('offers the first sentence without its full stop', () => {
        expect(proposeAdventureName('The tavern door bursts open. A courier steps in.')).toBe('The tavern door bursts open')
        expect(proposeAdventureName('The beacons are lit.')).toBe('The beacons are lit')
        // A question or an exclamation is part of the title.
        expect(proposeAdventureName('Who stole the bell? Nobody saw.')).toBe('Who stole the bell?')
        expect(proposeAdventureName('“Run!” she said. Nobody ran.')).toBe('“Run!”')
        expect(proposeAdventureName('“They are already here.” The letter says no more.')).toBe('They are already here')
        expect(proposeAdventureName('The “Liar’s Bell” tolls at dusk. Nobody rings it.')).toBe('The “Liar’s Bell” tolls at dusk')
    })

    it('offers the first line when it has no sentence mark', () => {
        expect(proposeAdventureName('A heist at dawn\nThree thieves, one vault')).toBe('A heist at dawn')
    })

    it('cuts a long sentence between words and says it was cut', () => {
        const name = proposeAdventureName('A hooded courier presses a sealed letter into your hand and whispers a warning about the harbor')
        expect(name).toBe('A hooded courier presses a sealed letter into…')
        expect(name.length).toBeLessThanOrEqual(PROPOSED_NAME_CHARS)
    })

    it('never cuts inside a word', () => {
        const word = 'x'.repeat(PROPOSED_NAME_CHARS + 20)
        expect(proposeAdventureName(`${word} and more`)).toBe(word)
    })

    it('is empty for an empty premise', () => {
        expect(proposeAdventureName('   \n  ')).toBe('')
    })
})

describe('adventureReview', () => {
    it('asks for the stakes, an opening scene and a cast', () => {
        expect(adventureReview(adventure()).map((finding) => finding.code)).toEqual(['noStakes', 'noOpening', 'noCast'])
        expect(adventureReview(adventure({ castCount: 2, values: { 'stakes.what': 'The city burns at dawn.' } })).map((finding) => finding.code))
            .toEqual(['noOpening'])
    })

    it('says so when there is something at stake and a first scene', () => {
        const values = { 'stakes.what': 'The city burns at dawn.', 'opening.scene': 'Rain on the tavern roof.' }
        expect(adventureReview(adventure({ castCount: 1, values }))).toEqual([{ code: 'sceneOk', tone: 'ok' }])
    })
})
