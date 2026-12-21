import { describe, expect, it } from 'vitest'
import { reviewCard, type CardReviewFacts } from './cardReview'

const SENTENCE = 'A dwarf smith who hums at the forge, trusts slowly and never leaves a broken thing unmended.'

function facts(over: Partial<CardReviewFacts> = {}): CardReviewFacts {
    return { name: 'Bren', description: SENTENCE, triggers: [], categories: [], ...over }
}

const codes = (over: Partial<CardReviewFacts> = {}) => reviewCard(facts(over), []).map((finding) => finding.code)

describe('reviewCard', () => {
    it('says what the essentials lack, and when the description is enough', () => {
        expect(codes({ name: ' ', description: '' })).toEqual(['noName', 'noDescription'])
        expect(codes({ description: 'A dwarf smith.' })).toEqual(['shortDescription'])
        expect(reviewCard(facts(), [])).toEqual([{ code: 'descriptionOk', tone: 'ok' }])
    })

    it('warns about each trigger that would fire in almost every scene', () => {
        expect(reviewCard(facts({ triggers: ['the', 'Bren Ironhand', ' king '] }), []).slice(1)).toEqual([
            { code: 'broadTrigger', tone: 'warn', subject: 'the', ref: 'the' },
            { code: 'broadTrigger', tone: 'warn', subject: 'king', ref: ' king ' },
        ])
    })

    it("names the author's categories that would not be saved as they are", () => {
        const findings = reviewCard(
            facts({
                categories: [
                    { id: 'a', name: 'Occupation', fields: [{ key: 'Trade', value: 'Smith' }] },
                    { id: 'b', name: 'Backstory', fields: [{ key: 'Origin', value: '' }] },
                    { id: 'c', name: ' ', fields: [] },
                ],
            }),
            [],
        )
        expect(findings.slice(1)).toEqual([
            { code: 'emptyCategoryFields', tone: 'todo', subject: 'Backstory', ref: 'b' },
            { code: 'emptyCategory', tone: 'todo', subject: '', ref: 'c' },
        ])
    })

    it("puts the card type's findings after the essentials and before the author's categories", () => {
        const findings = reviewCard(
            facts({ triggers: ['a'], categories: [{ id: 'c', name: 'Notes', fields: [] }] }),
            [{ code: 'noMotivation', tone: 'todo' }],
        )
        expect(findings.map((finding) => finding.code)).toEqual(['descriptionOk', 'broadTrigger', 'noMotivation', 'emptyCategory'])
    })
})
