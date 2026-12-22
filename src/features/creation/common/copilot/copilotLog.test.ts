import { describe, expect, it } from 'vitest'
import { closePrompts, currentRound, nextQuestion, openPrompt, placeEntries, type CopilotLogEntry } from './copilotLog'

const at = { id: 7, sequence: 4 }
const personality = (...attributes: Record<string, string>[]) => ({ category: [{ name: 'Personality', attributes }] })

describe('what the next message answers', () => {
    const asked: CopilotLogEntry[] = [
        { id: '1', after: null, kind: 'author', text: 'Interview me' },
        { id: '2', after: null, kind: 'question', question: 'want' },
    ]

    it('is the last thing the copilot asked', () => {
        expect(openPrompt(asked)?.id).toBe('2')
    })

    it('is nothing once the author went on to something else', () => {
        expect(openPrompt(closePrompts(asked))).toBeNull()
    })
})

describe('the interview', () => {
    it('asks only about what the card does not say', () => {
        expect(nextQuestion('character', personality({ Motivation: 'Reopen the forge' }))?.id).toBe('fear')
        expect(nextQuestion('character', personality({ Motivation: 'Reopen the forge' }), ['fear'])?.id).toBe('speech')
    })

    it('counts the questions since it was last asked for', () => {
        const log: CopilotLogEntry[] = [
            { id: '1', after: null, kind: 'question', question: 'want', done: true },
            { id: '2', after: null, kind: 'copilot', text: 'That is enough to play with.' },
            { id: '3', after: null, kind: 'author', text: 'Interview me' },
            { id: '4', after: null, kind: 'question', question: 'fear', done: true, answered: true },
            { id: '5', after: null, kind: 'author', text: 'The guild' },
            { id: '6', after: null, kind: 'question', question: 'speech' },
        ]
        expect(currentRound(log).map((entry) => entry.question)).toEqual(['fear', 'speech'])
    })
})

describe('where an entry goes', () => {
    const messages = [{ message_id: 5, sequence_no: 3 }, { message_id: 7, sequence_no: 4 }, { message_id: -2, sequence_no: 5 }]

    it('is right after its message', () => {
        expect(placeEntries(messages, [{ after: at }]).after.get(7)).toHaveLength(1)
        expect(placeEntries(messages, [{ after: { id: -2, sequence: 5 } }]).after.get(-2)).toHaveLength(1)
    })

    it('is before the first message when the thread was empty', () => {
        expect(placeEntries(messages, [{ after: null }]).start).toHaveLength(1)
    })

    it('stays where it was in the order when its message is gone', () => {
        // A stopped reply keeps a local id until the thread is read again.
        const placed = placeEntries(messages.slice(0, 2), [{ after: { id: -9, sequence: 3 } }])
        expect(placed.after.get(5)).toHaveLength(1)
        expect(placeEntries(messages, [{ after: { id: 1, sequence: 1 } }]).start).toHaveLength(1)
    })
})
