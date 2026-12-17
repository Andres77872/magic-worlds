import { describe, expect, it } from 'vitest'
import { initialAssistantSettings } from '../persistence/assistantDraftJournal'
import { conversationSettings } from './assistantIntent'

describe('free writing requests', () => {
    const settings = initialAssistantSettings('scene-a', null)
    it('accepts questions and requests for prose without an explicit task', () => {
        for (const message of ['¿Qué sabe Luna?', 'Pásalo a primera persona', 'Translate this into Italian']) {
            expect(conversationSettings({ settings, message })).toMatchObject({ task: 'suggest', scope: 'scene', anchorSceneId: 'scene-a' })
        }
    })
    it.each(['Resume este capítulo', 'Please summarize this chapter'])('provides a reviewable chapter summary for %s', message => {
        expect(conversationSettings({ settings, message })).toMatchObject({
            action: { kind: 'summary' }, scope: 'chapter', task: 'ask', revealPolicy: 'through_anchor', includeArchived: false,
        })
        expect(conversationSettings({ settings, message: 'And the next line?' })).toEqual(settings)
    })
    it('respects explicit source choices and does not turn a question into a book edit', () => {
        const chosen = { ...settings, scope: 'scenes' as const, sceneIds: ['scene-a', 'scene-b'] }
        expect(conversationSettings({ settings: chosen, message: 'What is a blurb for this chapter?' })).toEqual(chosen)
        expect(conversationSettings({ settings, message: 'Escribe una sinopsis' }).action).toEqual({ kind: 'copy', form: 'synopsis' })
    })
})
