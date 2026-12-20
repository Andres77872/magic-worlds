import { describe, expect, it } from 'vitest'
import { savedRun } from '@/features/appAssistant/appAssistantTools.fixtures'
import { isAppAssistantRun, isAppContentHit, isAppEvidence, isAppToolCapabilities, isAppToolPreferences } from './appAssistantToolsContract'
import { toolCapabilities, allSourceTools } from '@/features/appAssistant/appAssistantTools.fixtures'

describe('app tool wire contracts', () => {
    it('accepts an editable visual suggestion only for the authorized kind and the saved receipt, with no private file', () => {
        const suggestion = { kind: 'poses', position: 3, operation: 'edit', instruction: 'Look left.' }
        const studio = { ref: savedRun.actions[0].ref, suggestion }
        expect(isAppAssistantRun({ ...savedRun, studio })).toBe(true)
        expect(isAppAssistantRun({ ...savedRun, actions: [], studio: { ...studio, ref: null } })).toBe(true)
        for (const ref of [null, { kind: 'world', id: 'w1' }, { ...studio.ref, id: 'another' }]) {
            expect(isAppAssistantRun({ ...savedRun, studio: { ...studio, ref } })).toBe(false)
        }
        for (const fields of [{ position: 0 }, { position: 1.5 }, { operation: 'create' }, { instruction: '  ' },
            { operation: 'run' }, { kind: 'portrait' }, { source_asset_id: 'private' }, { max_credits: 4 }]) {
            expect(isAppAssistantRun({ ...savedRun, studio: { ...studio, suggestion: { ...suggestion, ...fields } } })).toBe(false)
        }
        expect(isAppAssistantRun({ ...savedRun, sources: ['guide'], studio })).toBe(false)
    })
    it('measures a search hit as the server does, in characters rather than UTF-16 units', () => {
        // The server cuts a description at 220 characters; emoji count once there and twice in a JS string.
        const hit = { ref: { kind: 'world', id: 'w1' }, title: 'Saltmarsh', description: '🌊'.repeat(220), revision: 'r1', href: '#/library', match: 'title' }
        expect(hit.description.length).toBe(440)
        expect(isAppContentHit(hit)).toBe(true)
        expect(isAppContentHit({ ...hit, description: '🌊'.repeat(221) })).toBe(false)
        expect(isAppContentHit({ ...hit, description: 'x'.repeat(221) })).toBe(false)
    })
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
    it('accepts only saved-card receipts: a run never saves a lorebook', () => {
        const action = savedRun.actions[0]
        const lorebook = { ...action, type: 'patch_lorebook', ref: { kind: 'lorebook', id: 'book-1' } }
        expect(isAppAssistantRun({ ...savedRun, actions: [lorebook] })).toBe(false)
        expect(isAppAssistantRun({ ...savedRun, actions: [{ ...action, ref: { kind: 'lorebook', id: 'book-1' } }] })).toBe(false)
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
        expect(isAppToolPreferences({ version: 1, toolsets: allSourceTools.toolsets })).toBe(true)
        expect(isAppToolPreferences({ version: 1, toolsets: { ...allSourceTools.toolsets, novel_edit: true } })).toBe(false)
        expect(isAppToolCapabilities({ ...toolCapabilities, sources: toolCapabilities.sources.filter(source => source !== 'conversations') })).toBe(true)
        expect(isAppToolPreferences({ version: 1, toolsets: { ...allSourceTools.toolsets, conversations_read: true } })).toBe(true)
        // The server always sends every toolset, conversation reads included.
        const withoutConversations = Object.fromEntries(Object.entries(allSourceTools.toolsets).filter(([name]) => name !== 'conversations_read'))
        expect(isAppToolPreferences({ version: 1, toolsets: withoutConversations })).toBe(false)
    })
    it('requires the role, message and sequence for a conversation citation', () => {
        const original = savedRun.evidence[0]
        const message = { ...original, start: 0, end: original.text.length, ref: { kind: 'assistant_chat', id: '7' }, section: '34',
            message_role: 'user', sequence: 2, href: '#/assistant?conversation=7' }
        const run = { ...savedRun, sources: [...savedRun.sources, 'conversations'], evidence: [message] }
        expect(isAppAssistantRun(run)).toBe(true)
        expect(isAppAssistantRun({ ...run, evidence: [{ ...message, sequence: undefined }] })).toBe(false)
        expect(isAppAssistantRun({ ...run, evidence: [{ ...message, message_role: 'assistant' }] })).toBe(false)
        expect(isAppAssistantRun({ ...run, evidence: [{ ...message, ref: { kind: 'novel', id: 'draft' } }] })).toBe(false)
    })
    it('accepts saved chat details without attributing them to a message', () => {
        const citation = { id: 'a'.repeat(64), ref: { kind: 'group_chat', id: '9' }, title: 'Night watch',
            text: 'Kai', revision: '1', href: '#/character-chat?session=9&mode=group-chat', basis: 'conversation_participant' }
        expect(isAppEvidence(citation)).toBe(true)
        expect(isAppEvidence({ ...citation, basis: 'conversation_title', text: citation.title })).toBe(true)
        expect(isAppEvidence({ ...citation, sequence: 1 })).toBe(false)
        expect(isAppEvidence({ ...citation, ref: { kind: 'novel', id: 'draft' } })).toBe(false)
        expect(isAppEvidence({ ...citation, ref: { kind: 'assistant_chat', id: '9' } })).toBe(false)
    })
})
