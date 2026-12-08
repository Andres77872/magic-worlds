import { setTestFeatureFlags } from '@/shared/hooks/testing/featureFlagTestUtils'
import { novel, storyChapter, storyScene } from '@/test/fixtures/story'
import { afterEach, describe, expect, it, vi } from 'vitest'
import { i18n } from '@/app/i18n'
import type { Adventure, Character, Item, Lorebook, LorebookResource, Story, World } from '@/shared'
import { isPageFeatureEnabled } from '@/shared/featureFlags'
import { getDocsContent, withNote } from '@/features/docs/components/docsContent'
import {
    KNOWLEDGE_LIMITS,
    buildGuideSection,
    buildLibrarySection,
    clip,
    composeKnowledge,
    focusLink,
    knowledgeCounts,
    parseFocusLink,
    type KnowledgeLibrary,
    type KnowledgeSourceKey,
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

const ALL: ReadonlySet<KnowledgeSourceKey> = new Set(['guide', 'library', 'lorebooks', 'resources', 'novels'])

afterEach(() => {
    vi.unstubAllEnvs()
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

describe('buildGuideSection', () => {
    it('renders the localized docs with clickable workspace routes', () => {
        const guide = buildGuideSection(t)
        expect(guide.key).toBe('guide')
        expect(guide.markdown).toContain(`# ${t('docs.page.title')}`)
        expect(guide.markdown).toContain(`## ${t('docs.sections.resources.title')}`)
        expect(guide.markdown).toContain('(#/gallery/lorebooks)')
        expect(guide.count).toBeGreaterThan(5)
        expect(guide.tokens).toBeGreaterThan(0)
    })

    it('drops routes for pages the build hides', () => {
        const guide = buildGuideSection(t, (page) => page !== 'gallery-lorebooks')
        expect(guide.markdown).not.toContain('(#/gallery/lorebooks)')
        expect(guide.markdown).toContain('(#/library?card_type=character&character_role=character)')
    })

    it('drops a card type the plan hides while the Library keeps its other types', () => {
        const guide = buildGuideSection(t, (_page, hash) => !hash?.includes('adventure_template'))
        expect(guide.markdown).not.toContain('(#/library?card_type=adventure_template)')
        expect(guide.markdown).toContain('(#/library?card_type=world)')
        expect(guide.markdown).toContain('(#/library)')
    })

    it('follows the active language', () => {
        const guide = buildGuideSection(i18n.getFixedT('es'))
        expect(guide.markdown).toContain(i18n.getFixedT('es')('docs.page.title'))
    })

    it.each([['en', 'AI settings'], ['es', 'Ajustes de IA']])('says where models and keys are chosen, by the page’s current name, in %s', (language, name) => {
        const guide = buildGuideSection(i18n.getFixedT(language))
        expect(guide.markdown).toContain(`- [${name}](#/ai-settings) — `)
        // The pages this one replaced are not named any more.
        expect(guide.markdown).not.toMatch(/Models and profiles|Modelos y perfiles|LLM profile|perfil LLM/)
        // A build that hides the page keeps the explanation and drops the link.
        expect(buildGuideSection(i18n.getFixedT(language), page => page !== 'ai-settings').markdown).toContain(`- ${name} — `)
    })

    it.each(['en', 'es'])('shares localized plan explanations with Docs while dropping excluded novel routes in %s', (language) => {
        setTestFeatureFlags({ novels: false })
        const translate = i18n.getFixedT(language)
        const docs = getDocsContent(translate)
        const novelBody = withNote(docs.writingGuide.find((item) => item.title === translate('docs.guides.writing.novels.title'))!)
        const guide = buildGuideSection(translate, isPageFeatureEnabled)

        expect(novelBody).toContain(translate('docs.availability.disabled', { features: translate('docs.availability.features.novels') }))
        expect(guide.markdown).toContain(novelBody)
        expect(guide.markdown).not.toContain('(#/gallery/stories)')
    })

    it.each(['en', 'es'])('keeps disabled and planned roadmap work in assistant knowledge in %s', (language) => {
        setTestFeatureFlags({ novels: false })
        const translate = i18n.getFixedT(language)
        const { roadmap } = getDocsContent(translate)
        const novels = roadmap.items.find((item) => item.id === 'novels')!
        const charaStudio = roadmap.items.find((item) => item.id === 'charaStudio')!
        const guide = buildGuideSection(translate, isPageFeatureEnabled)

        expect(guide.markdown).toContain(`## ${translate('docs.sections.roadmap.title')}`)
        expect(guide.markdown).toContain(roadmap.reviewed)
        expect(guide.markdown).toContain(roadmap.note)
        expect(novels.status).toBe(translate('docs.roadmap.statuses.partial'))
        expect(novels.availability).toBe(translate('docs.roadmap.availability.disabled'))
        expect(charaStudio.status).toBe(translate('docs.roadmap.statuses.planned'))
        for (const item of [novels, charaStudio]) {
            expect(guide.markdown).toContain(`### ${item.title} — ${item.status}`)
            expect(guide.markdown).toContain(item.availability)
            expect(guide.markdown).toContain(`**${roadmap.labels.current}** — ${item.current}`)
            expect(guide.markdown).toContain(`**${roadmap.labels.next}** — ${item.next}`)
            expect(guide.markdown).toContain(`**${roadmap.labels.decision}** — ${item.decision}`)
        }
        expect(guide.markdown).not.toContain('(#/gallery/stories)')
        expect(guide.markdown).not.toContain('(#/story)')
        expect(guide.markdown).not.toContain('docs.roadmap.')
    })

    it('uses available novel instructions and routes when the owning flag is on', () => {
        setTestFeatureFlags({ novels: true })
        const guide = buildGuideSection(t, isPageFeatureEnabled)
        const note = t('docs.availability.disabled', { features: t('docs.availability.features.novels') })

        expect(guide.markdown).toContain('(#/gallery/stories)')
        expect(guide.markdown).toContain(t('docs.guides.writing.novels.body'))
        expect(guide.markdown).not.toContain(note)
    })
})

describe('buildLibrarySection', () => {
    it('lists each card with a deep link, facts, and triggers, splitting personas out', () => {
        const section = buildLibrarySection(library(), t)
        expect(section.count).toBe(5)
        expect(section.markdown).toContain('[Mira Vell](#/library?card_type=character&character_role=character&reveal=character%3Ac1) (Elf · Archivist) — Keeper of the drowned library. · triggers: Mira, archivist')
        expect(section.markdown).toContain('[Wren](#/library?card_type=character&character_role=persona&reveal=character%3Ap1)')
        expect(section.markdown).toContain('default persona')
        expect(section.markdown).toContain('[Saltmarsh](#/library?card_type=world&reveal=world%3Aw1) (Coastal city)')
        expect(section.markdown).toContain('[The bells stop ringing](#/library?card_type=adventure_template&reveal=adventure_template%3Aa1)')
    })

    it('says so when the library is empty', () => {
        const section = buildLibrarySection({ characters: [], worlds: [], items: [], adventures: [] }, t)
        expect(section.count).toBe(0)
        expect(section.markdown).toContain(t('appAssistant.knowledge.empty'))
    })

    it('builds the whole section: no fixed size leaves a record out', () => {
        const many = Array.from({ length: 400 }, (_, index) => character({ id: `c${index}`, name: `Card ${index}`, description: 'x '.repeat(200) }))
        const section = buildLibrarySection({ characters: many, worlds: [], items: [], adventures: [] }, t)
        expect(section.truncated).toBe(false)
        expect(section.markdown).toContain('[Card 399]')
        expect(section.markdown).not.toMatch(/omitted/)
    })
})

describe('knowledgeCounts', () => {
    it('counts every source, whichever ones are switched on', () => {
        expect(knowledgeCounts(library(), t)).toEqual({ guide: getDocsContent(t).sections.length, library: 5, lorebooks: 1, resources: 1, novels: 1 })
        expect(knowledgeCounts(library({ characters: [], worlds: [], items: [], adventures: [], stories: [] }), t))
            .toMatchObject({ library: 0, novels: 0 })
    })
})

describe('composeKnowledge', () => {
    it('includes only enabled sources', () => {
        const knowledge = composeKnowledge({ t, library: library(), enabled: new Set<KnowledgeSourceKey>(['library']) })
        expect(knowledge.markdown).toContain('Mira Vell')
        expect(knowledge.markdown).not.toContain(t('docs.page.title'))
        expect(knowledge.markdown).not.toContain('Saltmarsh lore')
        expect(knowledge.markdown).not.toContain('Harbor charter')
    })

    it('puts focused records first, in full detail', () => {
        const knowledge = composeKnowledge({
            t, library: library(), enabled: ALL,
            focus: [{ kind: 'lorebook', id: 'l1' }, { kind: 'resource', id: 'r1' }, { kind: 'world', id: 'missing' }],
        })
        expect(knowledge.markdown.startsWith(`## ${t('appAssistant.knowledge.focusHeading')}`)).toBe(true)
        expect(knowledge.markdown).toContain('**Bell guild** [bell, guild]: The guild keeps the harbor bells.')
        expect(knowledge.markdown).toContain('The harbor belongs to all.')
        // The missing record is left out: two pinned records, each under its own linked heading.
        expect(knowledge.markdown.match(/^### \[/gm)).toHaveLength(2)
    })

    it('names the page the user came from', () => {
        const knowledge = composeKnowledge({ t, library: library(), enabled: new Set(), originPage: 'gallery-lorebooks' })
        expect(knowledge.markdown).toBe(`${t('appAssistant.knowledge.origin')}: #/gallery/lorebooks`)
    })

    it('leaves nothing out when the profile budget is unknown', () => {
        const big = Array.from({ length: 300 }, (_, index) => character({ id: `c${index}`, name: `Card ${index}`, description: 'y '.repeat(200) }))
        const knowledge = composeKnowledge({ t, library: library({ characters: big }), enabled: ALL })
        expect(knowledge.truncated).toBe(false)
        expect(knowledge.markdown).toContain('[Card 299]')
    })

    it('fits the profile input budget by whole rows and says what it left out', () => {
        const big = Array.from({ length: 300 }, (_, index) => character({ id: `c${index}`, name: `Card ${index}`, description: 'y '.repeat(200) }))
        const inputTokens = 8_000
        const knowledge = composeKnowledge({ t, library: library({ characters: big }), enabled: new Set<KnowledgeSourceKey>(['library']), inputTokens })
        expect(knowledge.truncated).toBe(true)
        expect(knowledge.tokens).toBeLessThanOrEqual(inputTokens * KNOWLEDGE_LIMITS.budgetShare + 20)
        expect(knowledge.markdown).toMatch(/more records omitted/)
        // Every kept row is whole: a row is never cut to make it fit.
        const rows = knowledge.markdown.split('\n').filter((line) => line.startsWith('- [Card'))
        const roomy = composeKnowledge({ t, library: library({ characters: big }), enabled: new Set<KnowledgeSourceKey>(['library']), inputTokens: 2_000_000 })
        expect(roomy.truncated).toBe(false)
        const whole = new Set(roomy.markdown.split('\n'))
        expect(rows.length).toBeGreaterThan(0)
        expect(rows.every((row) => whole.has(row))).toBe(true)
    })

    it('sends a pinned record whole, however long it is', () => {
        const long = 'The tide archive. '.repeat(2_000).trim()
        const entries = Array.from({ length: 40 }, (_, index) => ({ ...library().lorebooks[0].entries[0], id: `e${index}`, title: `Entry ${index}`, content: `${long} #${index}` }))
        const book = { ...library().lorebooks[0], description: long, entries }
        const knowledge = composeKnowledge({ t, library: library({ lorebooks: [book] }), enabled: ALL, focus: [{ kind: 'lorebook', id: book.id }] })
        expect(knowledge.markdown).toContain(long)
        for (const entry of entries) expect(knowledge.markdown).toContain(`${long} #${entry.id.slice(1)}`)
        expect(knowledge.truncated).toBe(false)
    })
})
