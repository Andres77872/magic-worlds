/**
 * World domain types and interfaces
 */

import type { CardActor, CardVisibility } from './cardSharing.types'
import type { CardOrganization } from './workspace.types'

export interface World {
    id: string
    /** Present on a world's embedded copy in an adventure. */
    source_card_id?: string
    source_card_version_id?: string | null
    source_card_version_number?: number
    name: string
    type: string
    description?: string
    details: Record<string, string>
    /** API attribute groups (name + description + key/value attributes). */
    category?: Array<{ name: string; description?: string; attributes?: Array<Record<string, string>> }>
    /** Keywords that pull this card into the scene when matched in adventure chat. */
    triggers?: string[]
    /** Hosted URL of the card's generated profile portrait, if any. */
    image_url?: string
    /** Hosted URL of the card's generated theme song, if any. */
    theme_song_url?: string
    visibility?: CardVisibility
    original_creator?: CardActor
    /** Newest saved version pointer (read-only; 0/absent when no version saved yet). */
    latest_version_id?: string | null
    latest_version_number?: number
    /** Owner-only: true when there are unpublished draft edits (absent on foreign reads). */
    has_draft?: boolean
    draft_updated_at?: string | null
    /** Workspace R1: server-owned placement (read-only; never written back). */
    organization?: CardOrganization
    createdAt?: string
    updatedAt?: string
}

export interface WorldDetails {
    [key: string]: string
}

export interface WorldFormData {
    name: string
    type: string
    description?: string
    details: WorldDetails
}
