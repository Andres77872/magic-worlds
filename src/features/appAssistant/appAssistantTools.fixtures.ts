import { characters } from '@/ui/components/lists/fixtures'
import { DEFAULT_ASSISTANT_TOOLS, type AppAssistantRun, type AppAssistantTools, type AppToolCapabilities } from '@/shared/types/appAssistantTools.types'

export const toolCapabilities: AppToolCapabilities = {
    version: 1, enabled: true, sources: ['guide','library','lorebooks','novels','resources','conversations'],
    cards_edit: true, lorebooks_edit: true, novels_edit: false,
}
/** A turn's policy with every source the server offers switched on and the default tool groups. */
export const allSourceTools: AppAssistantTools = { ...structuredClone(DEFAULT_ASSISTANT_TOOLS), sources: [...toolCapabilities.sources] }
export const savedRun: AppAssistantRun = {
    schema_version: 1, request_id: 'turn-1', answer: 'The archivist now guards the drowned bells.',
    sources: ['library','novels'],
    evidence: [{ id: 'a'.repeat(64), ref: { kind: 'novel', id: 'novel-1' }, title: 'The drowned bells / Arrival',
        text: 'She heard the bells beneath the harbor.', revision: '2', href: '#/story?story=novel-1', basis: 'saved', section: 'scene-1', start: 0, end: 40 }],
    maps: [{ ref: { kind: 'novel', id: 'novel-1' }, view: 'structure', snapshot: 'b'.repeat(64),
        nodes: [{ id: 'novel-1', kind: 'novel', label: 'The drowned bells' }, { id: 'scene-1', kind: 'scene', label: 'Arrival' }],
        edges: [{ source: 'novel-1', target: 'scene-1', relation: 'contains', basis: 'explicit' }],
        coverage: { complete: true, returned: 1, considered: 1 }, next_cursor: null }],
    actions: [{ action_id: 'c'.repeat(64), type: 'patch_card', ref: { kind: 'character', id: characters[0].id },
        title: characters[0].name, revision: '2026-10-31T12:00:00', content_hash: 'd'.repeat(64), fields: ['description'],
        status: 'committed', href: '#/library?card_type=character&character_role=character&reveal=character%3A' + characters[0].id }],
    steps: [{ tool: 'mw_read_card', response: 'Reading the archivist.' }], coverage: { complete: true },
}
