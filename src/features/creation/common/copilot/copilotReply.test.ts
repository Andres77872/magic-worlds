import { describe, expect, it } from 'vitest'
import type { AssistantChatMessage } from '@/shared/types/assistant.types'
import { findingsIn, ideasIn, quickReplies, removesOnPurpose } from './copilotReply'

const reply = (args: unknown, content = 'Done.') => ({
    message_id: 1, conversation_id: 1, sequence_no: 1, role: 'assistant', status: 'completed', content,
    tool_calls: [{ id: 'call-1', type: 'function', function: { name: 'mw_no_card_change', arguments: args } }],
}) as unknown as AssistantChatMessage

describe('what a reply carries besides its text', () => {
    it('reads the arguments written as text or as an object, and nothing from a reply without them', () => {
        expect(quickReplies(reply('{"quick_replies":["Colder"," Older ",""]}'))).toEqual(['Colder', 'Older'])
        expect(quickReplies(reply({ quick_replies: ['Colder'] }))).toEqual(['Colder'])
        expect(quickReplies(reply('{"quick_replies":'))).toEqual([])
        expect(quickReplies({ ...reply('{}'), tool_calls: undefined })).toEqual([])
        expect(quickReplies(reply({ quick_replies: 'Colder' }))).toEqual([])
    })

    it('takes ideas from the lines of a reply, and leaves prose as prose', () => {
        expect(ideasIn(reply('{}', '1. A council of smiths.\n2. The oldest fire.\n- Nobody.'))).toEqual(['A council of smiths.', 'The oldest fire.', 'Nobody.'])
        expect(ideasIn(reply('{"quick_replies":["The oldest fire."]}', 'One\nTwo'))).toEqual(['The oldest fire.'])
        expect(ideasIn(reply('{}', 'I would need to know who lives there first.'))).toEqual([])
    })

    it('reads a review place by place, whatever it leaves out', () => {
        expect(findingsIn(reply({ review: [
            { field: 'description', note: ' It is long. ', value: 'Shorter.' },
            { category: 'Conflict', attribute: 'Active Conflict', note: 'Nothing is at stake.' },
            { category: 'Lore', note: 'It repeats the description.' },
            { field: 'name', note: '' },
            'a note',
        ] }))).toEqual([
            { place: { field: 'description' }, note: 'It is long.', value: 'Shorter.' },
            { place: { category: 'Conflict', attribute: 'Active Conflict' }, note: 'Nothing is at stake.' },
            { place: null, note: 'It repeats the description.' },
        ])
    })

    it('takes a missing attribute as removed only when the reply named its changes one by one', () => {
        expect(removesOnPurpose(reply({ patch: { category_changes: [] } }))).toBe(true)
        expect(removesOnPurpose(reply({ patch: { category: [], category_changes: [] } }))).toBe(false)
        expect(removesOnPurpose(reply({ patch: { category: [] } }))).toBe(false)
    })
})
