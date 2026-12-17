/**
 * Authentication types
 */

export type AvatarVariantId = 'A' | 'B' | 'C' | 'D'

export interface User {
    user_hash: string
    username: string
    /** Optional public-facing name. Null/absent → fall back to {@link username}. */
    display_name?: string | null
    /** Protected root-relative avatar URL (e.g. `/user/me/avatar/variant_A/512.webp`). */
    avatar_url?: string | null
    email?: string | null
    user_type: string
    created_at: string | null
    updated_at: string | null
}

/**
 * Per-type counts of cards the user has authored, as returned inside the
 * `/user/me` response (magic-worlds-api `UserCardCounts`).
 */
export interface UserCardCounts {
    character: number
    world: number
    adventure_template: number
    item: number
}

export interface UserProfile {
    user_hash: string
    username: string
    /** Optional public-facing name. Null/absent → fall back to {@link username}. */
    display_name?: string | null
    /** Protected root-relative URL for the active profile avatar variant. */
    avatar_url?: string | null
    /** Currently active variant ('A' | 'B' | 'C' | 'D'), or null if none ready yet. */
    active_avatar_variant?: AvatarVariantId | null
    /** Variants ready on disk for selection ('A'..'D'). */
    available_avatar_variants?: AvatarVariantId[]
    user_type: string
    card_counts: UserCardCounts
}

export type PreferredLanguage = 'en' | 'es'

/**
 * A catalog model tier name (`surfaces.narration.*`, `surfaces.preview.tiers.*`
 * of `capabilities` of `GET /voices/context`, a catalog language's `accepted_models`), never
 * a provider model id. It describes the catalog only: no account or session
 * chooses a narration tier (D-7 dropped the Expressive choice).
 */
export type NarrationTier = 'standard' | 'expressive'

/** `GET /user/preferences` (08 §5.2). */
export interface UserPreferences {
    preferred_language: PreferredLanguage
    has_preference: boolean
}

/**
 * `PATCH /user/preferences` (08 §5.2). `preferred_language` is required; any
 * other key is refused with 422.
 */
export interface UserPreferencesUpdate {
    preferred_language: PreferredLanguage
}

export interface Project {
    project_hash: string
    project_name: string
    project_description: string
    created_at: string | null
    updated_at: string | null
}

export interface UserGroupInfo {
    group_hash: string
    group_name: string
    description?: string
}

export interface BrowserAuthResponse {
    success: boolean
    message: string
    access_token?: string
    session_token?: string
    token_type?: string
    expires_in?: number
    expires_at?: string | null
    refresh_expires_in?: number
    refresh_expires_at?: string | null
    user?: User
    project?: Project | null
    accessible_projects?: Project[]
    user_groups?: UserGroupInfo[]
    user_id?: number | string
}

export type LoginResponse = BrowserAuthResponse

export interface LoginCredentials {
    username: string
    password: string
}

export interface RegisterData {
    username: string
    password: string
    email?: string
}

export type RegisterResponse = BrowserAuthResponse

export interface ChatMessage {
    role: 'user' | 'assistant'
    content: string
}

export interface AuthState {
    isAuthenticated: boolean
    user: User | null
    token: string | null
    projects: Project[]
    isLoading: boolean
    error: string | null
}

/**
 * Generic accepted body returned by the BFF password/email proxy routes.
 * Forgot-password and email-verify always return this (no account enumeration);
 * change-password returns it on success.
 */
export interface GenericMessageResponse {
    success: boolean
    message: string
}

export type ChangePasswordResponse = GenericMessageResponse

export interface PasswordForgotRequest {
    email_or_username: string
}

export interface PasswordResetRequest {
    token: string
    new_password: string
}

export interface PasswordChangeRequest {
    current_password: string
    new_password: string
}

export interface EmailVerifyRequest {
    token: string
}

export type EmailStatus = 'activated' | 'pending' | 'removed' | 'suppressed'

/** One of a user's email addresses (owner view; provider returns masked values). */
export interface UserEmail {
    id: string
    email?: string | null
    email_masked?: string | null
    status: EmailStatus | string
    is_primary: boolean
    added_at?: string | null
    activated_at?: string | null
    last_activation_sent_at?: string | null
}

export interface EmailListResponse {
    success: boolean
    message?: string
    emails: UserEmail[]
}
