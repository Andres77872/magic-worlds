import { describe, expect, it } from 'vitest'
import { DEFAULT_ASSISTANT_TOOLS } from '@/shared/types/appAssistantTools.types'
import { appAssistantAdapter, titleFromQuestion } from './appAssistantAdapter'

const tools = { ...structuredClone(DEFAULT_ASSISTANT_TOOLS), sources: ['guide' as const, 'library' as const] }
const binding = { locale: 'es' as const, page: '#/gallery/lorebooks', tools }

describe('titleFromQuestion', () => {
    it('uses the first non-empty line, clipped', () => {
        expect(titleFromQuestion('\n  Where are lorebooks?\nsecond line')).toBe('Where are lorebooks?')
        expect(titleFromQuestion('x'.repeat(200))).toHaveLength(80)
        expect(titleFromQuestion('x'.repeat(200)).endsWith('…')).toBe(true)
    })
})

describe('appAssistantAdapter', () => {
    it('lives on its own page and lists every app conversation', () => {
        expect(appAssistantAdapter.lifecycle).toBe('page')
        expect(appAssistantAdapter.scope(binding)).toEqual({ kind: 'app' })
    })

    it('titles a conversation from the opening question', () => {
        expect(appAssistantAdapter.title(binding, 'How do resources work?\nAnd lorebooks?')).toBe('How do resources work?')
    })

    it('sends the question with the reply language, the origin page and what the turn may read', () => {
        expect(appAssistantAdapter.turnBody(binding, 'Hola', null)).toEqual({
            kind: 'app',
            message: 'Hola',
            locale: 'es',
            page: '#/gallery/lorebooks',
            tools,
        })
    })

    it('sends its own copy of the policy: a later change to the page never rewrites a turn in flight', () => {
        const body = appAssistantAdapter.turnBody(binding, 'Hola', null)
        expect(body.kind === 'app' && body.tools).not.toBe(tools)
        expect(body.kind === 'app' && body.tools.sources).not.toBe(tools.sources)
    })
})
