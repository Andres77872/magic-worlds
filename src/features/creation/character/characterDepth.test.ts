import { describe, expect, it } from 'vitest'
import { characterDepth, characterReview, type CharacterDepthFacts } from './characterDepth'

const SENTENCE = 'A dwarf smith who hums at the forge, trusts slowly and never leaves a broken thing unmended.'

function facts(over: Partial<CharacterDepthFacts> = {}): CharacterDepthFacts {
    return { role: 'character', name: 'Bren', description: SENTENCE, greeting: '', triggerCount: 0, values: {}, ...over }
}

describe('characterDepth', () => {
    it('starts at the name, then the description', () => {
        expect(characterDepth(facts({ name: ' ', description: '' }))).toEqual({ level: 0, next: 'name' })
        expect(characterDepth(facts({ description: '  ' }))).toEqual({ level: 0, next: 'description' })
    })

    it('asks a short description for more before anything else', () => {
        expect(characterDepth(facts({ description: 'A dwarf smith.', values: { 'personality.motivation': 'Gold' } })))
            .toEqual({ level: 1, next: 'describeMore' })
        expect(characterDepth(facts())).toEqual({ level: 2, next: 'motivation' })
    })

    it('is playable with a motivation and a way into the scene: a greeting or a trigger', () => {
        const values = { 'personality.motivation': 'To buy back the forge.' }
        expect(characterDepth(facts({ values }))).toEqual({ level: 2, next: 'greeting' })
        expect(characterDepth(facts({ values, triggerCount: 1 }))).toEqual({ level: 3, next: 'greeting' })
        expect(characterDepth(facts({ values, greeting: 'Mind the coals.' }))).toEqual({ level: 3, next: 'stake' })
    })

    it('is scene-ready with a greeting, something to lose and a tie', () => {
        const playable = { 'personality.motivation': 'To buy back the forge.' }
        const greeting = 'Mind the coals.'
        expect(characterDepth(facts({ greeting, values: { ...playable, 'personality.secret': 'She rigged the game.' } })))
            .toEqual({ level: 3, next: 'tie' })
        expect(characterDepth(facts({ greeting, values: { ...playable, 'personality.fear': 'Open water.', 'ties.rivals': 'Master Corvane.' } })))
            .toEqual({ level: 4, next: 'done' })
        // A trigger makes a card playable, but only a greeting opens a scene.
        expect(characterDepth(facts({ triggerCount: 2, values: { ...playable, 'personality.fear': 'Open water.', 'ties.bonds': 'Her sister.' } })))
            .toEqual({ level: 3, next: 'greeting' })
    })

    it('never asks a persona for a greeting', () => {
        const values = { 'personality.motivation': 'To see the far shore.' }
        expect(characterDepth(facts({ role: 'persona', values }))).toEqual({ level: 3, next: 'stake' })
        expect(characterDepth(facts({ role: 'persona', values: { ...values, 'personality.secret': 'A forged ledger.', 'ties.bonds': 'Her sister.' } })))
            .toEqual({ level: 4, next: 'done' })
    })
})

describe('characterReview', () => {
    const found = (over: Partial<CharacterDepthFacts> = {}) => characterReview(facts(over)).map((finding) => finding.code)

    it('asks a character for a greeting and a motivation', () => {
        expect(found()).toEqual(['noGreeting', 'noMotivation'])
        expect(found({ greeting: 'Mind the coals.', values: { 'personality.motivation': 'Gold' } })).toEqual([])
    })

    it('never asks a persona for a greeting', () => {
        expect(found({ role: 'persona' })).toEqual(['noMotivation'])
    })

    it('says so when a motivation meets something to lose', () => {
        const values = { 'personality.motivation': 'To buy back the forge.', 'personality.secret': 'She sold it herself.' }
        expect(characterReview(facts({ greeting: 'Mind the coals.', values }))).toEqual([{ code: 'drivesOk', tone: 'ok' }])
    })
})
