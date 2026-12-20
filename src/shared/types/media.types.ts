/**
 * Card media generation types — profile portraits (images) and theme songs
 * (audio). Mirrors the backend FastAPI Pydantic models for `/images/card-portrait`
 * and `/theme-songs`. Image jobs reuse `ImageJobPublicResponse` / `ChatImageAsset`.
 */

import type { StudioCandidate, StudioRequest } from './characterVisual.types'
import type { ChatImageAsset, ChatImageError, ImageLifecycleStatus } from './interaction.types'
import type { TaskCredit } from './credits.types'
import type { RootOrganization } from './workspace.types'

export type CardMediaTargetType = 'character' | 'world' | 'adventure_template' | 'item'

export type ImageAspectRatio = '1:1' | '16:9' | '4:3' | '3:4' | '9:16'

/**
 * The card-info "template" the client sends. The backend folds it (plus the
 * optional `extra_direction`) into the real, optimized generation prompt — the
 * client never supplies the raw image prompt.
 */
export interface CardPortraitRequest {
    studio?: StudioRequest
    card_type: CardMediaTargetType
    /**
     * Optional saved-card id: only tags the job so the media gallery can filter
     * images by card. Omitted for unsaved/snapshot cards.
     */
    card_id?: string | null
    name: string
    description?: string | null
    /** Race for a character, type for a world/item; ignored for adventure templates. */
    subtype?: string | null
    /** Literal place kind/scale for world cards, e.g. country, continent, city. */
    category?: Array<{ name: string; description?: string; attributes?: Array<Record<string, string>> }> | null
    /** Optional extra art direction the user typed in. */
    extra_direction?: string | null
    aspect_ratio?: ImageAspectRatio
    /** The image profile to generate with; omitted uses the caller's default. */
    image_profile_id?: string | null
    /** A personal (BYOK) profile's provider key, for this request only. Never stored. */
    credentials?: { api_key: string }
}

/**
 * Result of storing a user-supplied custom card image (`POST /images/upload`).
 * Mirrors the asset fields of a generated image so an uploaded URL is treated
 * exactly like a generated one: set onto the card's `image_url`, persisted on save.
 */
export interface ImageUploadResponse {
    asset_id: string
    url: string
    content_type: 'image/jpeg' | 'image/png' | 'image/webp'
    file_size_bytes?: number | null
    width?: number | null
    height?: number | null
}

export type ThemeSongJobStatus =
    | 'pending'
    | 'in_progress'
    | 'synthesizing'
    | 'mirroring'
    | 'completed'
    | 'failed'
    | 'canceled'

export interface ThemeSongAssetPublic {
    asset_id: string
    url: string
    content_type: 'audio/mpeg'
    file_size_bytes: number
    duration_ms?: number | null
    sample_rate?: number | null
    channels?: number | null
    bitrate?: number | null
    output_format: 'mp3'
}

/**
 * A music model a theme song can be composed with. The server lists them
 * (`GET /theme-songs/models`), so a model it adds needs no client release; the
 * backend writes each model's own style text and lyrics, the client only picks
 * the alias.
 */
export type ThemeSongModelAlias = string

export interface ThemeSongModel {
    offer?: import('./builtinSelection.types').MusicOffer
    alias: ThemeSongModelAlias
    /** The product's name, as the server gives it. */
    name: string
    /** One sentence on how its songs differ. */
    description: string
    /** False: the model always sings, and an instrumental request is refused. */
    supports_instrumental: boolean
    /** A configured choice can go offline. Never silently switch providers. */
    unavailable_reason?: 'provider_unavailable' | 'duration_unsupported'
}

/** `GET /theme-songs/models` and the answer to `PUT /theme-songs/preferences`. */
export interface ThemeSongModelList {
    selection_version?: 2
    selection?: import('./builtinSelection.types').MusicPreference
    models: ThemeSongModel[]
    default_alias: ThemeSongModelAlias
    /** The caller's remembered model while it is still offered, else the default: what a job uses when it names none. */
    selected_alias: ThemeSongModelAlias
}

/**
 * Where the sung text came from. `writer` = backend LLM writer, `user` =
 * caller-supplied lyrics, `instrumental` = no vocals.
 */
export type ThemeSongLyricsSource = 'writer' | 'user' | 'instrumental'

export interface ThemeSongLyricsPublic {
    source: ThemeSongLyricsSource
    lyrics_sha256?: string | null
    lyrics_length_chars?: number | null
}

export interface ThemeSongTargetRef {
    type: CardMediaTargetType
    id: string
    display_name?: string | null
}

export interface ThemeSongJobPublic {
    credit?: TaskCredit
    job_id: string
    target: ThemeSongTargetRef
    operation: 'theme_song'
    status: ThemeSongJobStatus
    model_alias: ThemeSongModelAlias
    instrumental?: boolean
    status_url: string
    result_url: string
    lyrics?: ThemeSongLyricsPublic | null
    assets: ThemeSongAssetPublic[]
    error?: ThemeSongErrorPublic | null
    /** Workspace R1: the owning workspace (server-owned; never written back). */
    organization?: RootOrganization
    created_at: string
    updated_at: string
}

export interface ThemeSongErrorPublic {
    category: string
    detail: string
    code?: string | null
}

export interface ThemeSongListResponse {
    items: ThemeSongJobPublic[]
    target: ThemeSongTargetRef
    limit: number
    offset: number
    next_offset?: number | null
}

/**
 * User-wide theme song list (`GET /theme-songs/user`) — spans many cards, so
 * there is no single `target` envelope; each item carries its own `target` ref.
 */
export interface UserThemeSongListResponse {
    items: ThemeSongJobPublic[]
    limit: number
    offset: number
    next_offset?: number | null
}

export interface ThemeSongCreateRequest {
    target_type: CardMediaTargetType
    target_id: string
    /** Free-text song direction; the backend folds card facts in and writes the real model inputs. */
    description: string
    /** Optional final lyrics sung verbatim; mutually exclusive with `instrumental`. */
    lyrics?: string | null
    /** Omitted selects the caller's remembered model, else the backend default. */
    model_alias?: ThemeSongModelAlias
    /** Compose without vocals. */
    instrumental?: boolean
}

/**
 * A full image job as returned by the gallery list (`GET /images/jobs`). Richer than
 * the chat-oriented `ImageJobPublicResponse` (which omits timestamps): the gallery
 * needs `created_at` to show recency and `assets[]` to render thumbnails.
 */
export interface ImageJobPublic {
    studio?: StudioCandidate
    credit?: TaskCredit
    job_id: string
    operation?: 'text_to_image' | 'image_edit' | 'reference_to_image'
    status: ImageLifecycleStatus
    model_alias?: string
    generation_prompt?: string | null
    status_url: string
    result_url: string
    assets: ChatImageAsset[]
    error?: ChatImageError | null
    /**
     * Loose card tag captured at creation (card-portrait jobs only); `card_name`
     * is a creation-time snapshot. Null for legacy jobs, uploads, edits and chat
     * images — those only surface in unfiltered gallery views.
     */
    card_type?: CardMediaTargetType | null
    card_id?: string | null
    card_name?: string | null
    /** Workspace R1: the owning workspace (server-owned; never written back). */
    organization?: RootOrganization
    created_at: string
    updated_at: string
}

/**
 * Paginated user-wide image gallery (`GET /images/jobs`). Image jobs are scoped to the
 * user, not to a card, so this is a gallery rather than per-card history — unlike
 * {@link ThemeSongListResponse}. `next_offset` is null on the final page.
 */
export interface ImageJobListResponse {
    items: ImageJobPublic[]
    limit: number
    offset: number
    next_offset?: number | null
}
