/**
 * Per-session voice refresh (EP-2).
 *
 * Routes (session documents, called on the session's `withWorkspace(id)` client):
 * - `POST /character-chats/{id}/voice/refresh` (body `{}`) → the chat DTO;
 * - `POST /adventure-sessions/{id}/voices/refresh` (`AdventureVoiceRefreshRequest`)
 *   → the session DTO.
 *
 * Every authenticated caller is served (I-68: no cohort); a 404 reads as unavailable.
 */

/** The two session routers that share the session voice routes (same values as `config.basePath`). */
export type VoiceSessionBasePath = 'adventure-sessions' | 'character-chats'

/** The EP-2 adventure refresh body: 1..6 unique snapshot card ids, or null for every cast card. */
export interface AdventureVoiceRefreshRequest {
    card_ids: string[] | null
}
