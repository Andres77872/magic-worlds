import type { Adventure, CardMediaTargetType, Character, EffectiveVoice, Item, StoredCharacterVoice, World } from '@/shared'
import { readWorldPlaceType, worldPlaceTypeLabel } from '@/shared'
import { apiService, resolveMediaUrl, type ApiService } from '@/infrastructure/api'
import { transformCharacters, transformItems, transformTemplates, transformWorlds } from '@/utils/cardTransforms'

export type CardPreviewTargetType = CardMediaTargetType | 'persona'

export interface CardPreviewTarget {
    type: CardPreviewTargetType
    id: string
    fallbackName?: string
}

export interface CardPreview {
    id: string
    type: CardPreviewTargetType
    mediaType: CardMediaTargetType
    title: string
    badge?: string
    description?: string
    imageUrl?: string
    themeSongUrl?: string
    triggers: string[]
    categories?: Array<{ name: string; description?: string; attributes?: Array<Record<string, string>> }>
    createdAt?: string
    updatedAt?: string
    /** Version of this displayed copy; 0/undefined when no saved version is recorded. */
    versionNumber?: number
    sourceStatusLabel?: string
    /**
     * Character cards only, never personas (D38): the stored voice and its
     * read-only projection. The body shows a voice line for either supported provider’s projection.
     */
    voice?: { stored: StoredCharacterVoice | null; effective: EffectiveVoice | null }
}

export interface CardPreviewLibrary {
    characters: Character[]
    worlds: World[]
    items: Item[]
    templateAdventures: Adventure[]
}

export function mediaTargetType(type: CardPreviewTargetType): CardMediaTargetType {
    return type === 'persona' ? 'character' : type
}

export function cardPreviewTypeLabel(type: CardPreviewTargetType): string {
    if (type === 'adventure_template') return 'Adventure'
    if (type === 'item') return 'Item'
    if (type === 'persona') return 'Persona'
    return type === 'character' ? 'Character' : 'World'
}

function toCharacterPreview(card: Character, target: CardPreviewTarget): CardPreview {
    const type = target.type === 'persona' || card.role === 'persona' ? 'persona' : 'character'
    return {
        id: card.id || target.id,
        type,
        mediaType: 'character',
        title: card.name || target.fallbackName || 'Unnamed character',
        badge: type === 'persona' && card.is_default_persona ? 'Default persona' : card.race || cardPreviewTypeLabel(type),
        description: card.description,
        imageUrl: resolveMediaUrl(card.image_url),
        themeSongUrl: resolveMediaUrl(card.theme_song_url),
        triggers: card.triggers ?? [],
        categories: card.category,
        createdAt: card.createdAt,
        updatedAt: card.updatedAt,
        versionNumber: card.latest_version_number,
        ...(type === 'character' && card.effective_voice
            ? { voice: { stored: card.voice ?? null, effective: card.effective_voice } }
            : {}),
    }
}

function toWorldPreview(card: World, target: CardPreviewTarget): CardPreview {
    return {
        id: card.id || target.id,
        type: 'world',
        mediaType: 'world',
        title: card.name || target.fallbackName || 'Unnamed world',
        badge: [worldPlaceTypeLabel(readWorldPlaceType(card)), card.type].filter(Boolean).join(' / ') || 'World',
        description: card.description,
        imageUrl: resolveMediaUrl(card.image_url),
        themeSongUrl: resolveMediaUrl(card.theme_song_url),
        triggers: card.triggers ?? [],
        categories: card.category,
        createdAt: card.createdAt,
        updatedAt: card.updatedAt,
        versionNumber: card.latest_version_number,
    }
}

function toItemPreview(card: Item, target: CardPreviewTarget): CardPreview {
    return {
        id: card.id || target.id,
        type: 'item',
        mediaType: 'item',
        title: card.name || target.fallbackName || 'Unnamed item',
        badge: [card.type, card.rarity].filter(Boolean).join(' / ') || 'Item',
        description: card.description,
        imageUrl: resolveMediaUrl(card.image_url),
        themeSongUrl: resolveMediaUrl(card.theme_song_url),
        triggers: card.triggers ?? [],
        categories: card.category,
        createdAt: card.createdAt,
        updatedAt: card.updatedAt,
        versionNumber: card.latest_version_number,
    }
}

function toAdventurePreview(card: Adventure, target: CardPreviewTarget): CardPreview {
    const worldName = card.world?.name?.trim()
    return {
        id: card.id || target.id,
        type: 'adventure_template',
        mediaType: 'adventure_template',
        title: card.scenario || target.fallbackName || 'Adventure',
        badge: worldName || 'Adventure',
        description: card.scenario,
        imageUrl: resolveMediaUrl(card.image_url),
        themeSongUrl: resolveMediaUrl(card.theme_song_url),
        triggers: card.triggers ?? [],
        categories: card.category,
        createdAt: card.createdAt,
        updatedAt: card.updatedAt,
        versionNumber: card.latest_version_number,
    }
}

export function findLocalCardPreview(library: CardPreviewLibrary, target: CardPreviewTarget): CardPreview | null {
    if (target.type === 'character' || target.type === 'persona') {
        const card = library.characters.find((item) => item.id === target.id)
        return card ? toCharacterPreview(card, target) : null
    }
    if (target.type === 'world') {
        const card = library.worlds.find((item) => item.id === target.id)
        return card ? toWorldPreview(card, target) : null
    }
    if (target.type === 'item') {
        const card = library.items.find((item) => item.id === target.id)
        return card ? toItemPreview(card, target) : null
    }
    const card = library.templateAdventures.find((item) => item.id === target.id)
    return card ? toAdventurePreview(card, target) : null
}

/**
 * Fetch a card the local library does not hold. Cards are private content
 * (Workspace R1): pass the scoped client of the workspace the card is looked up
 * in — `useWorkspace().api` for the current one. The unscoped default is
 * rejected by the server with WORKSPACE_REQUIRED.
 */
export async function fetchCardPreview(target: CardPreviewTarget, api: ApiService = apiService): Promise<CardPreview | null> {
    if (target.type === 'character' || target.type === 'persona') {
        const card = transformCharacters([await api.getCharacter(target.id)])[0]
        return card ? toCharacterPreview(card, target) : null
    }
    if (target.type === 'world') {
        const card = transformWorlds([await api.getWorld(target.id)])[0]
        return card ? toWorldPreview(card, target) : null
    }
    if (target.type === 'item') {
        const card = transformItems([await api.getItem(target.id)])[0]
        return card ? toItemPreview(card, target) : null
    }
    const card = transformTemplates([await api.getAdventureTemplate(target.id)])[0]
    return card ? toAdventurePreview(card, target) : null
}
