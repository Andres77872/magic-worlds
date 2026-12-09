/**
 * App knowledge — what the app-wide assistant page knows about the viewer's own library.
 *
 * The assistant reads the guide and saved content on the server, through its tools. The
 * page only names what a turn may read: the sources that are switched on and the records
 * pinned as focus. Everything here is pure and works on the library DataProvider already
 * loaded: the counts beside the source switches, the pinned records, their in-app links
 * and a rough size for each.
 *
 * Token figures are the shared `estimateTokens` heuristic, never a billing number.
 */

import type { TFunction } from 'i18next'
import type { Adventure, Character, Item, Lorebook, LorebookResource, Story, World } from '@/shared'
import { getDocsContent } from '@/features/docs/components/docsContent'
import { buildLinkedEditorHash, buildOwnedCardsHash, buildResourceHash } from '@/features/gallery/galleryLinks'
import { estimateTokens } from '@/features/lorebook/lorebookTransforms'

export type KnowledgeSourceKey = 'guide' | 'library' | 'lorebooks' | 'resources' | 'novels'

export const KNOWLEDGE_SOURCE_KEYS: readonly KnowledgeSourceKey[] = ['guide', 'library', 'lorebooks', 'resources', 'novels']

/** Library shapes a turn can start from (the focus shelf). */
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

/** How many records each source holds (the guide: its sections), for the source switches. */
export function knowledgeCounts(library: KnowledgeLibrary, t: TFunction): Record<KnowledgeSourceKey, number> {
    return {
        guide: getDocsContent(t).sections.length,
        library: library.characters.length + library.worlds.length + library.items.length + library.adventures.length,
        lorebooks: library.lorebooks.length,
        resources: library.resources.length,
        novels: library.stories.length,
    }
}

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

/** Whole multi-line prose with tidy paragraph breaks, nothing cut. */
function block(text: string | null | undefined): string {
    return (text ?? '').replace(/\r\n?/g, '\n').replace(/\n{3,}/g, '\n\n').trim()
}

/** Markdown link label: the whole name; brackets would break the link syntax. */
function label(text: string | null | undefined, fallback: string): string {
    return flat(text).replace(/[[\]]/g, '') || fallback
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
// Pinned records
// ---------------------------------------------------------------------------

export function adventureName(adventure: Adventure): string {
    return adventure.scenario?.split(/[.\n]/)[0] || adventure.world?.name || adventure.id
}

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
                ...chapters.map((chapter) => `- **${flat(chapter.title)}** (${chapter.status})`),
            ].filter(Boolean).join('\n')
        }
    }
}

/** Rough size of one record in full detail: about what pinning it adds to a turn. */
export function estimateFocusTokens(library: KnowledgeLibrary, ref: FocusRef, t: TFunction): number {
    const block = focusDetail(library, ref, t)
    return block ? estimateTokens(block) : 0
}
