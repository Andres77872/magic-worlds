/**
 * App knowledge — what the app-wide assistant page knows about the viewer's own library.
 *
 * The assistant reads the guide and saved content on the server, through its tools. The
 * page only names what a turn may read: the sources that are switched on and the records
 * pinned as focus. Everything here is pure and works on the library DataProvider already
 * loaded: the counts beside the source switches, the pinned records and their in-app links.
 */

import type { TFunction } from 'i18next'
import type { Adventure, Character, Item, Lorebook, LorebookResource, Story, World } from '@/shared'
import { getDocsContent } from '@/features/docs/components/docsContent'
import { buildLinkedEditorHash, buildOwnedCardsHash, buildResourceHash } from '@/features/gallery/galleryLinks'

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
