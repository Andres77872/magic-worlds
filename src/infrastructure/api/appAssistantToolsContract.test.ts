import { describe, expect, it } from 'vitest'
import { savedRun } from '@/features/appAssistant/appAssistantTools.fixtures'
import { isAppAssistantRun, isAppToolCapabilities, isAppToolPreferences } from './appAssistantToolsContract'
import { toolCapabilities, enabledTools } from '@/features/appAssistant/appAssistantTools.fixtures'

describe('app tool wire contracts', () => {
    it('accepts checked runs only under the matching question and answer', () => {
        expect(isAppAssistantRun(savedRun, 'turn-1', savedRun.answer)).toBe(true)
        expect(isAppAssistantRun(savedRun, 'other-request')).toBe(false)
        expect(isAppAssistantRun(savedRun, undefined, 'different answer')).toBe(false)
    })
    it('rejects novel mutation receipts, broken map endpoints and duplicate citations', () => {
        const novel = structuredClone(savedRun)
        novel.actions[0].ref.kind = 'novel'
        expect(isAppAssistantRun(novel)).toBe(false)
        const map = structuredClone(savedRun)
        map.maps[0].edges[0].target = 'missing'
        expect(isAppAssistantRun(map)).toBe(false)
        expect(isAppAssistantRun({ ...savedRun, evidence: [...savedRun.evidence, ...savedRun.evidence] })).toBe(false)
    })
    it('rejects untyped extra payload and external evidence links', () => {
        expect(isAppAssistantRun({ ...savedRun, provider_key: 'private' })).toBe(false)
        const run = structuredClone(savedRun)
        run.evidence[0].href = 'javascript:alert(1)'
        expect(isAppAssistantRun(run)).toBe(false)
    })
    it('validates the versioned capabilities and preference ceiling', () => {
        expect(isAppToolCapabilities(toolCapabilities)).toBe(true)
        expect(isAppToolCapabilities({ ...toolCapabilities, novels_edit: true })).toBe(false)
        expect(isAppToolPreferences({ version: 1, enabled: true, toolsets: enabledTools.toolsets })).toBe(true)
        expect(isAppToolPreferences({ version: 1, enabled: true, toolsets: { ...enabledTools.toolsets, novel_edit: true } })).toBe(false)
    })
})
