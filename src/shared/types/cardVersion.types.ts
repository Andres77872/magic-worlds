/**
 * Card draft/publish versioning + usage metadata (character / world / item / adventure template).
 *
 * The editor saves changes to a private draft; publishing updates the live card
 * and creates an immutable version. Historical restores enter the draft for review.
 * A session/story pins the card id + version it cloned, so the app can show a
 * "newer version available" notice without changing the saved copy.
 */

/** Card types that carry a private draft, version history and usage. */
export type VersionableCardType = 'character' | 'world' | 'item' | 'adventure_template'

/** One immutable saved version of a card body. */
export interface CardVersion {
    version_id: string
    version_number: number
    /** Optional human-readable label captured at save time. */
    label?: string | null
    name?: string
    created_at?: string | null
}

/** Response of `GET /{cards}/{id}/versions`: the history plus the current latest pointer. */
export interface CardVersionList {
    card_id: string
    latest_version_id?: string | null
    latest_version_number: number
    versions: CardVersion[]
}

/** Derived usage for a card: distinct sessions (adventures + chats) and stories. */
export interface CardUsage {
    sessions: number
    stories: number
}

/**
 * The editable body returned by `GET /{cards}/{id}/draft` — the private draft when one
 * exists, else the published body flagged `is_draft: false`. Carries the full card body
 * fields (name/description/category/props…) plus the draft markers below. Typed loosely
 * because the body shape differs per card type; callers narrow via the card mappers.
 */
export interface CardDraftDocument extends Record<string, unknown> {
    id?: string
    name?: string
    /** True when this body is the private draft; false when it's the published fallback. */
    is_draft?: boolean
    /** The published version this draft was forked from. */
    based_on_version_number?: number | null
    /**
     * The stamp of this body (draft, else published) as the server stores it. The editor sends it back as
     * `If-Match` on save, publish, discard and restore, so a draft a novel changed meanwhile is never overwritten.
     */
    draft_stamp?: string
    latest_version_number?: number
    /** True when this body is a read-only historical version (from `GET /{cards}/{id}/versions/{n}`). */
    is_historical?: boolean
    /** The version number this body represents (historical read-only view only). */
    viewing_version_number?: number
}

/**
 * Body returned by `GET /{cards}/{id}/versions/{n}` — a read-only snapshot of a past version.
 * Same shape as {@link CardDraftDocument} but always `is_draft: false` / `is_historical: true`;
 * `latest_version_*` still reflect the current head so "newer version available" can show.
 */
export type CardHistoricalDocument = CardDraftDocument

/** Result of `POST /{cards}/{id}/publish`: the new version + the published card document. */
export interface CardPublishResult {
    version_id: string
    version_number: number
    label?: string | null
    name?: string
    /** The freshly published card document (now live for sessions/clones). */
    card: CardDraftDocument
    /** The stamp of the published body the editor now holds (its next save's `If-Match`). */
    draft_stamp?: string
}
