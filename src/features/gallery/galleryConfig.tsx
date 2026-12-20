/**
 * Per-type card configuration: how each card type is read and how its raw rows
 * become a GalleryItem. The Library, Community and the shared-card page render
 * the items; everything type-specific lives here.
 *
 * Workspace R1: an owned card is read with the scoped client of the selected
 * workspace (`useWorkspace().api`) — `galleryConfigFor(type, api)` binds it.
 * Public/community fetchers stay on the unscoped singleton.
 */

import { readWorldPlaceType, worldPlaceTypeLabel, type Adventure, type CardActor, type CardVisibility, type Character, type Item, type SharedCardResource, type ShareableCardType, type World } from '@/shared'
import type { LibraryItem } from '@/shared/types'
import { apiService, resolveMediaUrl, type ApiService } from '@/infrastructure/api'
import { effectiveName } from '@/utils/displayName'
import { transformCharacters, transformItems, transformTemplates, transformWorlds } from '../../utils/cardTransforms'
import { sceneTags, sceneTitle } from '../landing/components/sceneModel'

/** Creator/owner credit: prefer the chosen display name, fall back to username. */
function actorName(actor?: CardActor | null): string | null {
    return actor ? (effectiveName(actor) || null) : null
}

export type GalleryType = 'character' | 'persona' | 'world' | 'item' | 'adventure'

export interface GalleryItem {
    id: string
    title: string
    /** Identity badge: race / world type / world name. */
    badge?: string
    /** Mono "where" label above the name (adventures only). */
    eyebrow?: string
    /** One-line narrative hook shown under the name. */
    description?: string
    tags: string[]
    imageUrl?: string
    themeSongUrl?: string
    visibility?: CardVisibility
    resource?: SharedCardResource
    ownerName?: string | null
    originalCreatorName?: string | null
    /** Newest saved version number (versionable cards only); 0/undefined when none saved. */
    versionNumber?: number
    /** Owner-only: true when there are unpublished draft edits (absent on public/foreign reads). */
    hasDraft?: boolean
    /** Character-card metadata used to mark the selected player persona. */
    isDefaultPersona?: boolean
    backendType: ShareableCardType
    galleryType: GalleryType
    /** Original typed entity, for wiring actions. */
    source: Character | World | Item | Adventure
}

/** One public card type as a paged list (`useCardGallery` pages through it). */
export interface GalleryConfig {
    fetchPage: (skip: number, limit: number, q?: string) => Promise<unknown>
    toItems: (raw: unknown) => GalleryItem[]
}

/** An owned card type: one card is read with the caller's scoped client. */
export interface GalleryTypeConfig {
    fetchItemWith: (api: ApiService, id: string) => Promise<unknown>
    toItems: (raw: unknown) => GalleryItem[]
}

const NO_WORKSPACE = () => Promise.reject(new Error('The library is not ready yet.'))

/** Reads one owned card of `type` with a scoped client (`null` before the workspace handshake). */
export function galleryConfigFor(type: GalleryType, api: ApiService | null): { fetchItem: (id: string) => Promise<unknown> } {
    const { fetchItemWith } = GALLERY_CONFIG[type]
    return { fetchItem: api ? (id) => fetchItemWith(api, id) : NO_WORKSPACE }
}

export const characterGalleryItem = (character: Character): GalleryItem => ({
    id: character.id,
    title: character.name,
    badge: character.race || undefined,
    description: character.description || undefined,
    tags: character.triggers ?? [],
    imageUrl: resolveMediaUrl(character.image_url),
    themeSongUrl: resolveMediaUrl(character.theme_song_url),
    visibility: character.visibility,
    originalCreatorName: actorName(character.original_creator),
    versionNumber: character.latest_version_number,
    hasDraft: character.has_draft,
    backendType: 'character',
    galleryType: 'character',
    source: character,
})

export const personaGalleryItem = (character: Character): GalleryItem => ({
    id: character.id,
    title: character.name,
    badge: character.race || undefined,
    description: character.description || undefined,
    tags: character.triggers ?? [],
    imageUrl: resolveMediaUrl(character.image_url),
    themeSongUrl: resolveMediaUrl(character.theme_song_url),
    visibility: character.visibility,
    originalCreatorName: actorName(character.original_creator),
    versionNumber: character.latest_version_number,
    hasDraft: character.has_draft,
    isDefaultPersona: Boolean(character.is_default_persona),
    backendType: 'character',
    galleryType: 'persona',
    source: character,
})

const characterItems = (raw: unknown): GalleryItem[] =>
    transformCharacters(raw).map(characterGalleryItem)

const personaItems = (raw: unknown): GalleryItem[] =>
    transformCharacters(raw).map(personaGalleryItem)

const worldItems = (raw: unknown): GalleryItem[] =>
    transformWorlds(raw).map((world) => ({
        id: world.id,
        title: world.name,
        badge: [worldPlaceTypeLabel(readWorldPlaceType(world)), world.type].filter(Boolean).join(' / ') || undefined,
        description: world.description || undefined,
        tags: world.triggers ?? [],
        imageUrl: resolveMediaUrl(world.image_url),
        themeSongUrl: resolveMediaUrl(world.theme_song_url),
        visibility: world.visibility,
        originalCreatorName: actorName(world.original_creator),
        versionNumber: world.latest_version_number,
        hasDraft: world.has_draft,
        backendType: 'world',
        galleryType: 'world',
        source: world,
    }))

const itemItems = (raw: unknown): GalleryItem[] =>
    transformItems(raw).map((item) => ({
        id: item.id,
        title: item.name,
        badge: [item.type, item.rarity].filter(Boolean).join(' / ') || undefined,
        description: item.description || undefined,
        tags: item.triggers ?? [],
        imageUrl: resolveMediaUrl(item.image_url),
        themeSongUrl: resolveMediaUrl(item.theme_song_url),
        visibility: item.visibility,
        originalCreatorName: actorName(item.original_creator),
        versionNumber: item.latest_version_number,
        hasDraft: item.has_draft,
        backendType: 'item',
        galleryType: 'item',
        source: item,
    }))

const adventureItems = (raw: unknown): GalleryItem[] =>
    transformTemplates(raw).map((template) => ({
        id: template.id,
        // Same title/tags derivation as the dashboard's scene cards.
        title: sceneTitle(template),
        // World name reads as a mono eyebrow above the title (matches the
        // showcase card). No description: the title is already derived from the
        // scenario when there's no persona, so a description line would just echo it.
        eyebrow: template.world?.name?.trim() || undefined,
        tags: sceneTags(template),
        imageUrl: resolveMediaUrl(template.image_url),
        themeSongUrl: resolveMediaUrl(template.theme_song_url),
        visibility: template.visibility,
        originalCreatorName: actorName(template.original_creator),
        versionNumber: template.latest_version_number,
        hasDraft: template.has_draft,
        backendType: 'adventure_template',
        galleryType: 'adventure',
        source: template,
    }))

function resourceActorName(actor?: CardActor | null): string | null {
    return actorName(actor)
}

function resourceCard(resource: SharedCardResource): Record<string, unknown> {
    const card = resource.card && typeof resource.card === 'object' ? { ...resource.card } as Record<string, unknown> : {}
    if (resource.visibility) card.visibility = resource.visibility
    if (resource.original_creator) card.original_creator = resource.original_creator
    return card
}

function resourceList(raw: unknown): SharedCardResource[] {
    if (Array.isArray(raw)) return raw as SharedCardResource[]
    if (raw && typeof raw === 'object' && Array.isArray((raw as { items?: unknown }).items)) {
        return (raw as { items: SharedCardResource[] }).items
    }
    if (raw && typeof raw === 'object' && 'card_type' in raw && 'card' in raw) return [raw as SharedCardResource]
    return []
}

function annotateResourceItems(items: GalleryItem[], resource: SharedCardResource, galleryType: GalleryType): GalleryItem[] {
    return items.map((item) => ({
        ...item,
        resource,
        visibility: resource.visibility ?? item.visibility,
        ownerName: resourceActorName(resource.owner),
        originalCreatorName: resourceActorName(resource.original_creator) ?? item.originalCreatorName,
        backendType: resource.card_type,
        galleryType,
    }))
}

export function backendCardTypeFor(type: GalleryType): ShareableCardType {
    if (type === 'adventure') return 'adventure_template'
    if (type === 'persona') return 'character'
    return type
}

export function roleForGalleryType(type: GalleryType): 'character' | 'persona' | undefined {
    if (type === 'character') return 'character'
    if (type === 'persona') return 'persona'
    return undefined
}

export function galleryTypeForResource(resource: SharedCardResource): GalleryType {
    if (resource.card_type === 'adventure_template') return 'adventure'
    if (resource.card_type === 'character') {
        const card = resource.card as { role?: unknown } | undefined
        return card?.role === 'persona' ? 'persona' : 'character'
    }
    return resource.card_type
}

export function publicItems(raw: unknown, fallbackType?: GalleryType): GalleryItem[] {
    return resourceList(raw).flatMap((resource) => {
        const galleryType = galleryTypeForResource(resource)
        if (fallbackType && galleryType !== fallbackType) return []
        const card = resourceCard(resource)
        if (resource.card_type === 'character') {
            const mapper = galleryType === 'persona' ? personaItems : characterItems
            return annotateResourceItems(mapper([card]), resource, galleryType)
        }
        if (resource.card_type === 'world') return annotateResourceItems(worldItems([card]), resource, 'world')
        if (resource.card_type === 'item') return annotateResourceItems(itemItems([card]), resource, 'item')
        if (resource.card_type === 'adventure_template') return annotateResourceItems(adventureItems([card]), resource, 'adventure')
        return []
    })
}

export function publicConfigFor(type: GalleryType): GalleryConfig {
    const cardType = backendCardTypeFor(type)
    const role = roleForGalleryType(type)
    return {
        fetchPage: (skip, limit, q) => apiService.listPublicCards(skip, limit, q, cardType, role),
        toItems: (raw) => publicItems(raw, type),
    }
}

export const GALLERY_CONFIG: Record<GalleryType, GalleryTypeConfig> = {
    character: { fetchItemWith: (api, id) => api.getCharacter(id), toItems: characterItems },
    persona: { fetchItemWith: (api, id) => api.getCharacter(id), toItems: personaItems },
    world: { fetchItemWith: (api, id) => api.getWorld(id), toItems: worldItems },
    item: { fetchItemWith: (api, id) => api.getItem(id), toItems: itemItems },
    adventure: { fetchItemWith: (api, id) => api.getAdventureTemplate(id), toItems: adventureItems },
}

/**
 * Mixed library entries (`GET /workspaces/{id}/cards`) as gallery items, with
 * the unchanged per-type mapping: personas keep their default marker, worlds
 * their place-type badge, adventures their scene title. Unknown entries drop.
 */
export function galleryItemsFromLibrary(items: readonly LibraryItem[]): GalleryItem[] {
    return items.flatMap((entry) => {
        const card = entry.card as unknown
        if (entry.card_type === 'character') {
            const character = transformCharacters([card])[0]
            if (!character) return []
            return [character.role === 'persona' ? personaGalleryItem(character) : characterGalleryItem(character)]
        }
        if (entry.card_type === 'world') return worldItems([card])
        if (entry.card_type === 'item') return itemItems([card])
        if (entry.card_type === 'adventure_template') return adventureItems([card])
        return []
    })
}

/** One owned card (per-type read DTO) as a gallery item; personas map by role. */
export function galleryItemFromCard(cardType: ShareableCardType, raw: unknown): GalleryItem | null {
    return galleryItemsFromLibrary([{ card_type: cardType, card: raw as LibraryItem['card'] }])[0] ?? null
}
