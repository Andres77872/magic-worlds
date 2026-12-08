/**
 * App knowledge — the context the app-wide assistant reads before answering.
 *
 * Everything here is pure: it turns the localized product guide (the same copy
 * the Docs page renders) and the signed-in user's library (already loaded by
 * DataProvider) into compact Markdown sections with stable in-app links. The
 * page decides which sections ride along; the BFF only forwards the text. Only a
 * text reply (assistant tools off) sends this digest: a tools turn reads saved
 * content on the server, so the page builds the digest only for text replies.
 *
 * Nothing here cuts text inside a record. A pinned (focus) record is sent
 * whole. A digest row is an index entry: a short preview of a record the user
 * can pin or the assistant can open. The only budget is the selected LLM
 * profile's input budget: when the knowledge does not fit it, whole rows and
 * whole records are left out, counted in the text and flagged as partial.
 * Token figures are the shared `estimateTokens` heuristic, never a billing number.
 */

import type { TFunction } from 'i18next'
import type { Adventure, Character, Item, Lorebook, LorebookResource, PageType, Story, World } from '@/shared'
import { DOC_MAP_GROUPS, getDocsContent, guideItemsFor, withNote } from '@/features/docs/components/docsContent'
import { buildLinkedEditorHash, buildOwnedCardsHash, buildResourceHash, pageHash } from '@/features/gallery/galleryLinks'
import { estimateTokens } from '@/features/lorebook/lorebookTransforms'
import { isPersonaCard } from '@/utils/characterRoles'

export type KnowledgeSourceKey = 'guide' | 'library' | 'lorebooks' | 'resources' | 'novels'

export const KNOWLEDGE_SOURCE_KEYS: readonly KnowledgeSourceKey[] = ['guide', 'library', 'lorebooks', 'resources', 'novels']

/** Library shapes the assistant can focus on in full detail. */
export type FocusKind = 'character' | 'persona' | 'world' | 'item' | 'adventure' | 'lorebook' | 'resource' | 'novel'

export interface FocusRef {
    kind: FocusKind
    id: string
}

export interface KnowledgeLibrary {
    characters: Character[]
    worlds: World[]
    items: Item[]
    adventures: Adventure[]
    lorebooks: Lorebook[]
    resources: LorebookResource[]
    stories: Story[]
}

export interface KnowledgeSection {
    key: KnowledgeSourceKey | 'focus'
    /** Number of records the section describes (guide = guide sections). */
    count: number
    /** The whole section, before any budget. */
    markdown: string
    tokens: number
    /** Always false: a section is built whole; only `composeKnowledge` leaves units out. */
    truncated: boolean
    /** The heading, then one unit per row or record. A budget keeps or drops whole units. */
    units?: string[]
}

export interface AppKnowledge {
    /** The enabled sections joined in send order — what the BFF receives as `context`. */
    markdown: string
    tokens: number
    truncated: boolean
}

/**
 * How many records each source holds (the guide: its sections), for the source
 * switches. Cheap, and the same with or without a digest.
 */
export function knowledgeCounts(library: KnowledgeLibrary, t: TFunction): Record<KnowledgeSourceKey, number> {
    return {
        guide: getDocsContent(t).sections.length,
        library: library.characters.length + library.worlds.length + library.items.length + library.adventures.length,
        lorebooks: library.lorebooks.length,
        resources: library.resources.length,
        novels: library.stories.length,
    }
}

/** The shape of a digest row (an index entry), and the knowledge's share of the profile's budget. */
export const KNOWLEDGE_LIMITS = {
    /** Preview prose per record inside a digest; a cut preview ends in "…". */
    summary: 220,
    /** Lorebook entries or novel chapters listed under a digest row; the rest are counted ("…and N more"). */
    digestEntries: 12,
    /**
     * The share of the profile's input budget the knowledge may fill. The rest
     * is left for the conversation, which the runtime trims to what remains.
     */
    budgetShare: 0.5,
} as const

// ---------------------------------------------------------------------------
// Text helpers
// ---------------------------------------------------------------------------

/** Collapse whitespace and clip to `max` characters on a word boundary. */
export function clip(text: string | null | undefined, max: number): string {
    const flat = (text ?? '').replace(/\s+/g, ' ').trim()
    if (flat.length <= max) return flat
    const cut = flat.slice(0, max)
    const space = cut.lastIndexOf(' ')
    return `${(space > max * 0.6 ? cut.slice(0, space) : cut).trimEnd()}…`
}

/** One line of whole text: whitespace collapsed, nothing cut. */
function flat(text: string | null | undefined): string {
    return (text ?? '').replace(/\s+/g, ' ').trim()
}

/** Whole multi-line prose with tidy paragraph breaks, nothing cut (focus detail). */
function block(text: string | null | undefined): string {
    return (text ?? '').replace(/\r\n?/g, '\n').replace(/\n{3,}/g, '\n\n').trim()
}

/** Markdown link label: the whole name; brackets would break the link syntax. */
function label(text: string | null | undefined, fallback: string): string {
    return flat(text).replace(/[[\]]/g, '') || fallback
}

/** A digest row's short list: the first `max` values, the rest counted. */
function list(values: readonly string[] | null | undefined, max = 8): string {
    const clean = (values ?? []).map(flat).filter(Boolean)
    if (!clean.length) return ''
    return clean.length > max ? `${clean.slice(0, max).join(', ')}, +${clean.length - max}` : clean.join(', ')
}

/** Every value of a pinned record's list. */
function fullList(values: readonly string[] | null | undefined): string {
    return (values ?? []).map(flat).filter(Boolean).join(', ')
}

function attributeLines(groups: Character['category']): string[] {
    const lines: string[] = []
    for (const group of groups ?? []) {
        const pairs = (group.attributes ?? [])
            .flatMap((attribute) => Object.entries(attribute))
            .map(([key, value]) => `${key}: ${value}`)
        if (group.name || pairs.length) lines.push(`- ${group.name || 'Attributes'}${pairs.length ? ` — ${flat(pairs.join('; '))}` : ''}`)
    }
    return lines
}

function recordLines(title: string, record: Record<string, string | number> | undefined): string[] {
    const pairs = Object.entries(record ?? {}).filter(([, value]) => String(value).trim())
    return pairs.length ? [`- ${title}: ${flat(pairs.map(([key, value]) => `${key} ${value}`).join('; '))}`] : []
}

/**
 * Keep whole units while the token budget lasts (`null`: keep everything).
 * Returns the kept text, its cost and whether anything was left out, so the
 * UI can say "partial" honestly. A unit is never cut.
 */
function fitUnits(units: string[], budget: number | null, overflowNote: (dropped: number) => string): { text: string; tokens: number; truncated: boolean } {
    const kept: string[] = []
    let used = 0
    for (let index = 0; index < units.length; index += 1) {
        const cost = estimateTokens(units[index])
        if (budget !== null && used + cost > budget) {
            // The heading alone says nothing: leave the section out entirely.
            if (index <= 1) return { text: '', tokens: 0, truncated: true }
            kept.push(overflowNote(units.length - index))
            return { text: kept.join('\n'), tokens: used, truncated: true }
        }
        kept.push(units[index])
        used += cost
    }
    return { text: kept.join('\n'), tokens: used, truncated: false }
}

function section(key: KnowledgeSection['key'], count: number, units: string[]): KnowledgeSection {
    const markdown = units.join('\n').trim()
    return { key, count, markdown, tokens: markdown ? estimateTokens(markdown) : 0, truncated: false, units }
}

// ---------------------------------------------------------------------------
// In-app links
// ---------------------------------------------------------------------------

/**
 * The in-app link for a record. Cards link to the Library revealing them;
 * lorebooks and novels link to their editor, which opens on them straight from
 * the URL (`LinkedEditorGate`), so these links also work in a new tab.
 */
export function focusLink(ref: FocusRef): string {
    switch (ref.kind) {
        case 'character':
        case 'persona':
        case 'world':
        case 'item':
        case 'adventure':
            return buildOwnedCardsHash(ref.kind, { cardId: ref.id })
        case 'resource':
            return buildResourceHash(ref.id)
        case 'lorebook':
            return buildLinkedEditorHash('lorebook', ref.id)
        case 'novel':
            return buildLinkedEditorHash('story', ref.id)
    }
}

/** Recognize the lorebook/novel links `focusLink` emits; other hashes navigate natively. */
export function parseFocusLink(href: string | null | undefined): FocusRef | null {
    if (!href?.startsWith('#/')) return null
    const [path, query = ''] = href.slice(1).split('?')
    const params = new URLSearchParams(query)
    if (path === '/lorebook' && params.get('lorebook')) return { kind: 'lorebook', id: params.get('lorebook')! }
    if (path === '/story' && params.get('story')) return { kind: 'novel', id: params.get('story')! }
    return null
}

// ---------------------------------------------------------------------------
// Product guide
// ---------------------------------------------------------------------------

/**
 * The Docs page copy as Markdown, plus the route of every workspace so the
 * assistant can answer "where do I…" with a clickable link. Follows the active
 * language because it is built from the same i18n keys.
 */
export function buildGuideSection(t: TFunction, isPageVisible: (page: PageType, hash?: string) => boolean = () => true): KnowledgeSection {
    const docs = getDocsContent(t)
    const visible = isPageVisible
    const lines: string[] = [`# ${docs.page.title}`, docs.page.subtitle, '']
    for (const entry of docs.sections) {
        lines.push(`## ${entry.title}`, withNote({ body: entry.intro, note: entry.note }))
        if (entry.id === 'map') {
            for (const group of DOC_MAP_GROUPS) {
                lines.push(`### ${docs.mapHeadings[group]}`)
                for (const item of docs.mapItems) {
                    const href = item.hash ?? pageHash(item.page)
                    if (item.group !== group || !visible(item.page, href)) continue
                    lines.push(`- [${label(item.title, item.page)}](${href}) — ${flat(withNote(item))}`)
                }
            }
            lines.push(`### ${docs.mapHeadings.utilityRail}`)
            for (const item of docs.utilityItems) {
                // A utility that is a page of its own (AI settings, the profile) is linked like the workspaces above.
                const name = item.page && visible(item.page) ? `[${item.title}](${pageHash(item.page)})` : item.title
                lines.push(`- ${name} — ${flat(item.body)}`)
            }
        } else if (entry.id === 'roadmap') {
            lines.push(docs.roadmap.reviewed, docs.roadmap.note)
            for (const item of docs.roadmap.items) {
                lines.push(`### ${item.title} — ${item.status}`, item.availability)
                lines.push(`- **${docs.roadmap.labels.current}** — ${item.current}`)
                lines.push(`- **${docs.roadmap.labels.next}** — ${item.next}`)
                lines.push(`- **${docs.roadmap.labels.decision}** — ${item.decision}`)
            }
            for (const initiative of docs.roadmap.initiatives) {
                lines.push(`### ${initiative.title} — ${initiative.progress}`, initiative.tagline, initiative.scope)
                for (const phase of initiative.phases) lines.push(`${phase.number}. **${phase.title}** (${phase.statusLabel}) — ${phase.body}`)
            }
            lines.push(`### ${docs.roadmap.labels.done}`)
            for (const entry of docs.roadmap.done) lines.push(`- **${entry.title}** (${entry.areaTitle}) — ${entry.body}`)
        } else if (entry.id === 'best-practices') {
            for (const practice of docs.bestPractices) lines.push(`- ${flat(practice)}`)
        } else {
            for (const item of guideItemsFor(docs, entry.id)) lines.push(`- **${item.title}** — ${flat(withNote(item))}`)
        }
        lines.push('')
    }
    lines.push(`### ${t('appAssistant.knowledge.routesHeading')}`)
    for (const action of docs.primaryActions) {
        if (visible(action.page)) lines.push(`- [${label(action.label, action.page)}](${pageHash(action.page)})`)
    }
    // The product guide is one unit: it is sent whole or not at all.
    return section('guide', docs.sections.length, [lines.join('\n').trim()])
}

// ---------------------------------------------------------------------------
// Library digests
// ---------------------------------------------------------------------------

function cardLine(kind: FocusKind, id: string, name: string, meta: string[], summary: string | null | undefined, triggers?: string[]): string {
    const head = `- [${label(name, kind)}](${focusLink({ kind, id })})`
    const facts = meta.filter(Boolean).join(' · ')
    const body = clip(summary, KNOWLEDGE_LIMITS.summary)
    const keys = list(triggers, 6)
    return [head, facts && ` (${facts})`, body && ` — ${body}`, keys && ` · triggers: ${keys}`].filter(Boolean).join('')
}

export function adventureName(adventure: Adventure): string {
    return adventure.scenario?.split(/[.\n]/)[0] || adventure.world?.name || adventure.id
}

export function buildLibrarySection(library: Pick<KnowledgeLibrary, 'characters' | 'worlds' | 'items' | 'adventures'>, t: TFunction): KnowledgeSection {
    const characters = library.characters.filter((card) => !isPersonaCard(card))
    const personas = library.characters.filter(isPersonaCard)
    const groups: Array<{ heading: string; lines: string[] }> = [
        {
            heading: t('appAssistant.knowledge.characters', { count: characters.length }),
            lines: characters.map((card) => cardLine('character', card.id, card.name, [card.race, card.class ?? ''], card.description, card.triggers)),
        },
        {
            heading: t('appAssistant.knowledge.personas', { count: personas.length }),
            lines: personas.map((card) => cardLine('persona', card.id, card.name,
                [card.race, card.is_default_persona ? t('appAssistant.knowledge.defaultPersona') : ''], card.description, card.triggers)),
        },
        {
            heading: t('appAssistant.knowledge.worlds', { count: library.worlds.length }),
            lines: library.worlds.map((world) => cardLine('world', world.id, world.name, [world.type], world.description, world.triggers)),
        },
        {
            heading: t('appAssistant.knowledge.items', { count: library.items.length }),
            lines: library.items.map((item) => cardLine('item', item.id, item.name, [item.type ?? '', item.rarity ?? ''], item.description, item.triggers)),
        },
        {
            heading: t('appAssistant.knowledge.adventures', { count: library.adventures.length }),
            lines: library.adventures.map((adventure) => cardLine('adventure', adventure.id, adventureName(adventure),
                [list(adventure.characters?.map((card) => card.name), 4), adventure.world?.name ?? ''], adventure.scenario, adventure.triggers)),
        },
    ]
    const count = characters.length + personas.length + library.worlds.length + library.items.length + library.adventures.length
    return digest('library', t('appAssistant.knowledge.libraryHeading'), groups, count, t)
}

export function buildLorebookSection(lorebooks: Lorebook[], t: TFunction): KnowledgeSection {
    const lines = lorebooks.map((lorebook) => {
        const entries = lorebook.entries ?? []
        const head = cardLine('lorebook', lorebook.id, lorebook.name, [
            t('appAssistant.knowledge.entryCount', { count: entries.length }),
            lorebook.enabled === false ? t('appAssistant.knowledge.disabled') : '',
            list(lorebook.tags, 4),
        ], lorebook.description)
        const titles = entries
            .slice(0, KNOWLEDGE_LIMITS.digestEntries)
            .map((entry) => `  - ${flat(entry.title) || clip(entry.content, 60)}${entry.keys.length ? ` [${list(entry.keys, 4)}]` : ''}`)
        if (entries.length > KNOWLEDGE_LIMITS.digestEntries) {
            titles.push(`  - ${t('appAssistant.knowledge.moreEntries', { count: entries.length - KNOWLEDGE_LIMITS.digestEntries })}`)
        }
        return [head, ...titles].join('\n')
    })
    return digest('lorebooks', t('appAssistant.knowledge.lorebooksHeading', { count: lorebooks.length }), [{ heading: '', lines }], lorebooks.length, t)
}

export function buildResourceSection(resources: LorebookResource[], t: TFunction): KnowledgeSection {
    const lines = resources.map((resource) => cardLine('resource', resource.id, resource.title, [
        resource.fileName,
        t('appAssistant.knowledge.chars', { count: resource.contentLength ?? resource.content.length }),
        resource.linkCount ? t('appAssistant.knowledge.linkedLorebooks', { count: resource.linkCount }) : '',
    ], resource.description || resource.extraction?.shortSummary || resource.content, resource.triggers))
    return digest('resources', t('appAssistant.knowledge.resourcesHeading', { count: resources.length }), [{ heading: '', lines }], resources.length, t)
}

export function buildNovelSection(stories: Story[], t: TFunction): KnowledgeSection {
    const lines = stories.map((story) => {
        const chapters = [...(story.chapters ?? [])].sort((a, b) => a.order - b.order)
        const head = cardLine('novel', story.id, story.title, [t('appAssistant.knowledge.chapterCount', { count: story.chapterCount??chapters.length })], story.description)
        const titles = chapters.slice(0, KNOWLEDGE_LIMITS.digestEntries).map((chapter) => `  - ${flat(chapter.title)} (${chapter.status})`)
        if (chapters.length > KNOWLEDGE_LIMITS.digestEntries) {
            titles.push(`  - ${t('appAssistant.knowledge.moreChapters', { count: chapters.length - KNOWLEDGE_LIMITS.digestEntries })}`)
        }
        return [head, ...titles].join('\n')
    })
    return digest('novels', t('appAssistant.knowledge.novelsHeading', { count: stories.length }), [{ heading: '', lines }], stories.length, t)
}

function digest(key: KnowledgeSourceKey, heading: string, groups: Array<{ heading: string; lines: string[] }>, count: number, t: TFunction): KnowledgeSection {
    if (count === 0) return section(key, 0, [`## ${heading}\n${t('appAssistant.knowledge.empty')}`])
    const units: string[] = [`## ${heading}`]
    for (const group of groups) {
        if (!group.lines.length) continue
        // A group heading rides with its first row, so a budget never keeps a bare heading.
        units.push(group.heading ? `### ${group.heading}\n${group.lines[0]}` : group.lines[0], ...group.lines.slice(1))
    }
    return section(key, count, units)
}

// ---------------------------------------------------------------------------
// Focus (full detail)
// ---------------------------------------------------------------------------

export function findFocusRecord(library: KnowledgeLibrary, ref: FocusRef): { name: string } | null {
    switch (ref.kind) {
        case 'character':
        case 'persona':
            return library.characters.find((card) => card.id === ref.id) ?? null
        case 'world':
            return library.worlds.find((card) => card.id === ref.id) ?? null
        case 'item':
            return library.items.find((card) => card.id === ref.id) ?? null
        case 'adventure': {
            const adventure = library.adventures.find((card) => card.id === ref.id)
            return adventure ? { name: adventureName(adventure) } : null
        }
        case 'lorebook':
            return library.lorebooks.find((lorebook) => lorebook.id === ref.id) ?? null
        case 'resource': {
            const resource = library.resources.find((entry) => entry.id === ref.id)
            return resource ? { name: resource.title } : null
        }
        case 'novel': {
            const story = library.stories.find((entry) => entry.id === ref.id)
            return story ? { name: story.title } : null
        }
    }
}

function focusDetail(library: KnowledgeLibrary, ref: FocusRef, t: TFunction): string | null {
    const link = focusLink(ref)
    switch (ref.kind) {
        case 'character':
        case 'persona': {
            const card = library.characters.find((entry) => entry.id === ref.id)
            if (!card) return null
            return [
                `### [${label(card.name, ref.kind)}](${link}) — ${t(`appAssistant.focusKinds.${ref.kind}`)}`,
                [card.race, card.class].filter(Boolean).join(' · '),
                block(card.description),
                card.greeting ? `- Greeting: ${flat(card.greeting)}` : '',
                ...recordLines('Stats', card.stats),
                ...recordLines('Skills', card.skills),
                ...recordLines('Traits', card.traits),
                ...recordLines('Equipment', card.equipment),
                ...attributeLines(card.category),
                card.triggers?.length ? `- Triggers: ${fullList(card.triggers)}` : '',
            ].filter(Boolean).join('\n')
        }
        case 'world': {
            const world = library.worlds.find((entry) => entry.id === ref.id)
            if (!world) return null
            return [
                `### [${label(world.name, ref.kind)}](${link}) — ${t('appAssistant.focusKinds.world')}`,
                world.type,
                block(world.description),
                ...recordLines('Details', world.details),
                ...attributeLines(world.category),
                world.triggers?.length ? `- Triggers: ${fullList(world.triggers)}` : '',
            ].filter(Boolean).join('\n')
        }
        case 'item': {
            const item = library.items.find((entry) => entry.id === ref.id)
            if (!item) return null
            return [
                `### [${label(item.name, ref.kind)}](${link}) — ${t('appAssistant.focusKinds.item')}`,
                [item.type, item.rarity, item.value].filter(Boolean).join(' · '),
                block(item.description),
                item.effects?.length ? `- Effects: ${fullList(item.effects)}` : '',
                item.requirements?.length ? `- Requirements: ${fullList(item.requirements)}` : '',
                item.limitations?.length ? `- Limitations: ${fullList(item.limitations)}` : '',
                item.origin ? `- Origin: ${flat(item.origin)}` : '',
                ...attributeLines(item.category),
                item.triggers?.length ? `- Triggers: ${fullList(item.triggers)}` : '',
            ].filter(Boolean).join('\n')
        }
        case 'adventure': {
            const adventure = library.adventures.find((entry) => entry.id === ref.id)
            if (!adventure) return null
            return [
                `### [${label(adventureName(adventure), ref.kind)}](${link}) — ${t('appAssistant.focusKinds.adventure')}`,
                block(adventure.scenario),
                adventure.characters?.length ? `- Cast: ${fullList(adventure.characters.map((card) => card.name))}` : '',
                adventure.world?.name ? `- World: ${adventure.world.name}` : '',
                ...recordLines('Objectives', adventure.objectives),
                ...recordLines('Notes', adventure.notes),
                adventure.triggers?.length ? `- Triggers: ${fullList(adventure.triggers)}` : '',
            ].filter(Boolean).join('\n')
        }
        case 'lorebook': {
            const lorebook = library.lorebooks.find((entry) => entry.id === ref.id)
            if (!lorebook) return null
            return [
                `### [${label(lorebook.name, ref.kind)}](${link}) — ${t('appAssistant.focusKinds.lorebook')}`,
                block(lorebook.description),
                ...lorebook.entries.map((entry) => `- **${flat(entry.title) || '—'}**${entry.keys.length ? ` [${fullList(entry.keys)}]` : ''}${entry.enabled ? '' : ' (off)'}: ${flat(entry.content)}`),
            ].filter(Boolean).join('\n')
        }
        case 'resource': {
            const resource = library.resources.find((entry) => entry.id === ref.id)
            if (!resource) return null
            return [
                `### [${label(resource.title, ref.kind)}](${link}) — ${t('appAssistant.focusKinds.resource')}`,
                resource.description ? block(resource.description) : '',
                resource.triggers.length ? `- Triggers: ${fullList(resource.triggers)}` : '',
                resource.extraction?.longSummary ? `- Summary: ${flat(resource.extraction.longSummary)}` : '',
                block(resource.content),
            ].filter(Boolean).join('\n')
        }
        case 'novel': {
            const story = library.stories.find((entry) => entry.id === ref.id)
            if (!story) return null
            const chapters = [...(story.chapters ?? [])].sort((a, b) => a.order - b.order)
            return [
                `### [${label(story.title, ref.kind)}](${link}) — ${t('appAssistant.focusKinds.novel')}`,
                story.description ? block(story.description) : '',
                t('appAssistantTools.metadataOnly'),
                ...chapters.map((chapter) => `- **${flat(chapter.title)}** (${chapter.status})`),
            ].filter(Boolean).join('\n')
        }
    }
}

/** Rough token cost of sending one record in full detail (the focus block's size). */
export function estimateFocusTokens(library: KnowledgeLibrary, ref: FocusRef, t: TFunction): number {
    const block = focusDetail(library, ref, t)
    return block ? estimateTokens(block) : 0
}

export function buildFocusSection(library: KnowledgeLibrary, focus: readonly FocusRef[], t: TFunction): KnowledgeSection {
    const blocks = focus.map((ref) => focusDetail(library, ref, t)).filter((block): block is string => Boolean(block))
    if (!blocks.length) return section('focus', 0, [])
    // One unit per pinned record: each is sent whole or, when it cannot fit, left out and counted.
    return section('focus', blocks.length, [`## ${t('appAssistant.knowledge.focusHeading')}`, ...blocks])
}

// ---------------------------------------------------------------------------
// Composition
// ---------------------------------------------------------------------------

export interface ComposeKnowledgeOptions {
    t: TFunction
    library: KnowledgeLibrary
    enabled: ReadonlySet<KnowledgeSourceKey>
    focus?: readonly FocusRef[]
    /** Pages hidden by feature flags are left out of the guide's route list. */
    /** `hash` is given when a guide entry names a route inside a page (the Library on one card type). */
    isPageVisible?: (page: PageType, hash?: string) => boolean
    /** The page the user came from, so "this page" questions have an anchor. */
    originPage?: PageType | null
    /**
     * The selected LLM profile's `max_input_tokens`. The knowledge may fill
     * `KNOWLEDGE_LIMITS.budgetShare` of it. Unknown (`null`): nothing is left out
     * here; the server's request limit and the model's context still apply.
     */
    inputTokens?: number | null
}

/**
 * Build the enabled sections and join them, focus first: what the user pinned
 * matters most when the total budget forces a cut.
 */
export function composeKnowledge({ t, library, enabled, focus = [], isPageVisible, originPage = null, inputTokens = null }: ComposeKnowledgeOptions): AppKnowledge {
    const focusSources: Record<FocusKind, KnowledgeSourceKey> = {
        character: 'library', persona: 'library', world: 'library', item: 'library', adventure: 'library',
        lorebook: 'lorebooks', resource: 'resources', novel: 'novels',
    }
    const builders: Record<KnowledgeSourceKey, () => KnowledgeSection> = {
        guide: () => buildGuideSection(t, isPageVisible),
        library: () => buildLibrarySection(library, t),
        lorebooks: () => buildLorebookSection(library.lorebooks, t),
        resources: () => buildResourceSection(library.resources, t),
        novels: () => buildNovelSection(library.stories, t),
    }
    const included = [
        buildFocusSection(library, focus.filter(ref => enabled.has(focusSources[ref.kind])), t),
        ...KNOWLEDGE_SOURCE_KEYS.filter((key) => enabled.has(key)).map((key) => builders[key]()),
    ].filter((entry) => entry.markdown)
    const parts: string[] = []
    const budget = inputTokens === null ? null : Math.floor(inputTokens * KNOWLEDGE_LIMITS.budgetShare)
    let used = 0
    let truncated = false
    if (originPage) {
        const origin = `${t('appAssistant.knowledge.origin')}: ${pageHash(originPage)}`
        parts.push(origin)
        used += estimateTokens(origin)
    }
    // Send order is priority order: what the user pinned first, then the guide, then the indexes.
    for (const entry of included) {
        const fitted = fitUnits(entry.units ?? [entry.markdown], budget === null ? null : Math.max(0, budget - used),
            (dropped) => `- ${t('appAssistant.knowledge.omitted', { count: dropped })}`)
        truncated = truncated || fitted.truncated
        if (!fitted.text) continue
        parts.push(fitted.text)
        used += fitted.tokens
    }
    const markdown = parts.join('\n\n')
    return { markdown, tokens: markdown ? estimateTokens(markdown) : 0, truncated }
}
