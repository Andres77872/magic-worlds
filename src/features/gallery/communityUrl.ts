/**
 * Community URLs: the public card browser.
 *
 * `#/community` is the index (one shelf per card type).
 * `#/community?card_type=<type>[&character_role=persona]` browses every public
 * card of one type, with search and paging. `card=<card_type>:<card_id>` opens
 * the preview of one public card over either view.
 *
 * A public card is not workspace content, so these hashes never carry
 * `workspace=`. Parsing is strict and serializing is canonical, like the
 * Library's (`libraryUrl.ts`), so history entries compare by string.
 */
import type { ShareableCardType } from '@/shared'
import { isLibraryCardId, typeFilterFromParams, typeFilterParams } from '@/features/library/libraryUrl'
import type { GalleryType } from './galleryConfig'

export const COMMUNITY_PATH = '/community'

const PUBLIC_CARD_TYPES: readonly ShareableCardType[] = ['character', 'world', 'item', 'adventure_template']

export interface PublicCardRef {
    cardType: ShareableCardType
    cardId: string
}

export interface CommunityRoute {
    /** The one type being browsed; `null` on the index. */
    type: GalleryType | null
    /** The public card whose preview is open. */
    card: PublicCardRef | null
}

export const COMMUNITY_INDEX: CommunityRoute = Object.freeze({ type: null, card: null })

function parseCard(raw: string | null): PublicCardRef | null {
    if (!raw) return null
    const separator = raw.indexOf(':')
    if (separator <= 0) return null
    const cardType = raw.slice(0, separator) as ShareableCardType
    const cardId = raw.slice(separator + 1)
    return PUBLIC_CARD_TYPES.includes(cardType) && isLibraryCardId(cardId) ? { cardType, cardId } : null
}

/** Parses a community hash; `null` when the hash is not the community route. */
export function parseCommunityHash(hash: string = typeof window === 'undefined' ? '' : window.location.hash): CommunityRoute | null {
    const withoutHash = hash.startsWith('#') ? hash.slice(1) : hash
    const queryIndex = withoutHash.indexOf('?')
    const path = queryIndex === -1 ? withoutHash : withoutHash.slice(0, queryIndex)
    if (path !== COMMUNITY_PATH) return null
    const params = new URLSearchParams(queryIndex === -1 ? '' : withoutHash.slice(queryIndex + 1))
    const filter = typeFilterFromParams(params.get('card_type'), params.get('character_role'))
    return { type: filter === 'all' ? null : filter, card: parseCard(params.get('card')) }
}

/** Canonical community hash; the index has no parameters. */
export function buildCommunityHash(route: Partial<CommunityRoute> = {}): string {
    const params = new URLSearchParams()
    const typeParams = typeFilterParams(route.type ?? 'all')
    if (typeParams.card_type) params.set('card_type', typeParams.card_type)
    if (typeParams.character_role) params.set('character_role', typeParams.character_role)
    if (route.card) params.set('card', `${route.card.cardType}:${route.card.cardId}`)
    const search = params.toString()
    return `#${COMMUNITY_PATH}${search ? `?${search}` : ''}`
}
