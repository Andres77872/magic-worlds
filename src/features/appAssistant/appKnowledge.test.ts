import { novel, storyChapter, storyScene } from '@/test/fixtures/story'
import { describe, expect, it } from 'vitest'
import { i18n } from '@/app/i18n'
import type { Adventure, Character, Item, Lorebook, LorebookResource, Story, World } from '@/shared'
import { getDocsContent } from '@/features/docs/components/docsContent'
import {
    clip,
    estimateFocusTokens,
    findFocusRecord,
    focusLink,
    knowledgeCounts,
    parseFocusLink,
    type KnowledgeLibrary,
} from './appKnowledge'

const t = i18n.getFixedT('en')

const character = (overrides: Partial<Character> = {}): Character => ({
    id: 'c1', name: 'Mira Vell', race: 'Elf', class: 'Archivist', stats: {}, description: 'Keeper of the drowned library.',
    triggers: ['Mira', 'archivist'], ...overrides,
})
const world: World = { id: 'w1', name: 'Saltmarsh', type: 'Coastal city', description: 'A port of fog and bells.', details: {} }
const item: Item = { id: 'i1', name: 'Tide lantern', description: 'Burns under water.', effects: ['Light'], requirements: [], limitations: [], rarity: 'Rare' }
const adventure: Adventure = { id: 'a1', scenario: 'The bells stop ringing. Something rises.', characters: [character()], world }
const lorebook: Lorebook = {
    id: 'l1', name: 'Saltmarsh lore', description: 'Factions and tides.', tags: ['coast'], enabled: true,
    settings: {} as Lorebook['settings'], attachments: [],
    entries: [
        { id: 'e1', lorebookId: 'l1', title: 'Bell guild', entryType: 'faction', content: 'The guild keeps the harbor bells.', keys: ['bell', 'guild'],
            secondaryKeys: [], selectiveLogic: 'and_any', enabled: true, caseSensitive: false, matchWholeWords: true,
            regex: false, insertionOrder: 0, priority: 0, insertionPosition: 'before_context' } as Lorebook['entries'][number],
    ],
}
const resource: LorebookResource = {
    id: 'r1', title: 'Harbor charter', triggers: ['charter'], fileName: 'charter.md', fileType: 'md', content: '# Charter\nThe harbor belongs to all.',
}
const story: Story = {
    ...novel({chapters:[]}),
    id: 's1', title: 'Fog Bells', description: 'A mystery.', source: { kind: 'blank' } as Story['source'],
    chapters: [storyChapter({id:'ch1',storyId:'s1',title:'Low tide',order:1,scenes:[storyScene({storyId:'s1',chapterId:'ch1',body:'The water left.'})]})],
    activeCardRefs: [], activeContext: {} as Story['activeContext'],
}

const library = (overrides: Partial<KnowledgeLibrary> = {}): KnowledgeLibrary => ({
    characters: [character(), character({ id: 'p1', name: 'Wren', role: 'persona', is_default_persona: true })],
    worlds: [world], items: [item], adventures: [adventure], lorebooks: [lorebook], resources: [resource], stories: [story],
    ...overrides,
})

describe('appKnowledge text helpers', () => {
    it('clips on a word boundary and collapses whitespace', () => {
        expect(clip('  one   two\nthree  ', 50)).toBe('one two three')
        expect(clip('alpha beta gamma delta', 12)).toBe('alpha beta…')
        expect(clip(null, 10)).toBe('')
    })

    it('round-trips the assistant-only lorebook and novel links', () => {
        expect(parseFocusLink(focusLink({ kind: 'lorebook', id: 'l 1' }))).toEqual({ kind: 'lorebook', id: 'l 1' })
        expect(parseFocusLink(focusLink({ kind: 'novel', id: 's1' }))).toEqual({ kind: 'novel', id: 's1' })
        expect(parseFocusLink('#/library?reveal=character%3Ac1')).toBeNull()
        expect(parseFocusLink('https://example.com')).toBeNull()
        expect(focusLink({ kind: 'resource', id: 'r1' })).toBe('#/gallery/resources?resource=r1')
    })

    it('links a card to the Library, filtered to its type with the card revealed', () => {
        // No workspace in the link: the reply may be read after a switch, so the owner is looked up when it is followed.
        expect(focusLink({ kind: 'character', id: 'c1' })).toBe('#/library?card_type=character&character_role=character&reveal=character%3Ac1')
        expect(focusLink({ kind: 'persona', id: 'p1' })).toBe('#/library?card_type=character&character_role=persona&reveal=character%3Ap1')
        expect(focusLink({ kind: 'world', id: 'w1' })).toBe('#/library?card_type=world&reveal=world%3Aw1')
        expect(focusLink({ kind: 'item', id: 'i1' })).toBe('#/library?card_type=item&reveal=item%3Ai1')
        expect(focusLink({ kind: 'adventure', id: 'a1' })).toBe('#/library?card_type=adventure_template&reveal=adventure_template%3Aa1')
    })
})

describe('knowledgeCounts', () => {
    it('counts every source, whichever ones are switched on', () => {
        expect(knowledgeCounts(library(), t)).toEqual({ guide: getDocsContent(t).sections.length, library: 5, lorebooks: 1, resources: 1, novels: 1 })
        expect(knowledgeCounts(library({ characters: [], worlds: [], items: [], adventures: [], stories: [] }), t))
            .toMatchObject({ library: 0, novels: 0 })
    })
})

describe('pinned records', () => {
    it('finds a record of every kind by its id, under the name the shelf shows', () => {
        expect(findFocusRecord(library(), { kind: 'character', id: 'c1' })?.name).toBe('Mira Vell')
        expect(findFocusRecord(library(), { kind: 'persona', id: 'p1' })?.name).toBe('Wren')
        expect(findFocusRecord(library(), { kind: 'world', id: 'w1' })?.name).toBe('Saltmarsh')
        expect(findFocusRecord(library(), { kind: 'item', id: 'i1' })?.name).toBe('Tide lantern')
        expect(findFocusRecord(library(), { kind: 'adventure', id: 'a1' })?.name).toBe('The bells stop ringing')
        expect(findFocusRecord(library(), { kind: 'lorebook', id: 'l1' })?.name).toBe('Saltmarsh lore')
        expect(findFocusRecord(library(), { kind: 'resource', id: 'r1' })?.name).toBe('Harbor charter')
        expect(findFocusRecord(library(), { kind: 'novel', id: 's1' })?.name).toBe('Fog Bells')
        expect(findFocusRecord(library(), { kind: 'world', id: 'missing' })).toBeNull()
    })

    it('sizes a pinned record by all of its content, and a missing one as nothing', () => {
        const short = estimateFocusTokens(library(), { kind: 'lorebook', id: 'l1' }, t)
        const long = 'The tide archive. '.repeat(2_000).trim()
        const entries = Array.from({ length: 40 }, (_, index) => ({ ...library().lorebooks[0].entries[0], id: `e${index}`, title: `Entry ${index}`, content: long }))
        const grown = estimateFocusTokens(library({ lorebooks: [{ ...lorebook, entries }] }), { kind: 'lorebook', id: 'l1' }, t)
        expect(short).toBeGreaterThan(0)
        // Every entry counts whole: no entry is clipped or left out of the figure.
        expect(grown).toBeGreaterThan(40 * long.length / 8)
        expect(estimateFocusTokens(library(), { kind: 'lorebook', id: 'missing' }, t)).toBe(0)
    })
})
