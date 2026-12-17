/**
 * Credit grant types and account administration. Credit codes are shareable one-time
 * grants; email credit grants attach credits to addresses and are claimable from
 * Profile after the address is known to the account.
 */

export type CreditGrantStatus = 'active' | 'disabled' | 'claimed'

/**
 * The state a grant is presented as in the admin console. Unlike the stored
 * `CreditGrantStatus`, this folds in the computed `expired` state (an `active`
 * grant whose `expires_at` is in the past).
 */
export type CreditGrantViewStatus = 'active' | 'claimed' | 'expired' | 'disabled'

/** Which inventory the unified console is showing. */
export type CreditGrantKind = 'code' | 'email'

/** Server-side filter for admin grant listings. `undefined` = all states. */
export type CreditGrantListStatus = 'active' | 'claimed' | 'expired' | 'disabled'

/** Server-side ordering for admin grant listings. */
export type CreditGrantListSort = 'recent' | 'credits' | 'expiry'

export interface CreditGrantListParams {
    status?: CreditGrantListStatus
    search?: string
    sort?: CreditGrantListSort
    limit?: number
    offset?: number
}

/** Per-state counts + summed credits for one grant inventory. */
export interface CreditGrantStateCounts {
    active: number
    active_credits: number
    claimed: number
    claimed_credits: number
    expired: number
    expired_credits: number
    disabled: number
    disabled_credits: number
    total: number
    total_credits: number
}

export interface CreditGrantSummaryResponse {
    codes: CreditGrantStateCounts
    emails: CreditGrantStateCounts
}

export interface CreditCodeGrant {
    code_id: number
    label: string | null
    credits: number
    status: CreditGrantStatus
    expires_at: string | null
    claimed_by_user_id: number | null
    claimed_at: string | null
    created_by_user_id: number | null
    reason: string | null
    created_at: string | null
    updated_at: string | null
    /** Computed server-side: an `active` grant whose `expires_at` has passed. */
    is_expired?: boolean
    code?: string | null
}

export interface CreditCodeGrantCreateRequest {
    credits: number
    label?: string | null
    expires_at?: string | null
    reason?: string | null
}

export interface CreditCodeGrantUpdateRequest {
    credits?: number | null
    label?: string | null
    status?: 'active' | 'disabled'
    expires_at?: string | null
    reason?: string | null
}

export interface CreditCodeGrantListResponse {
    items: CreditCodeGrant[]
    limit: number
    offset: number
    next_offset: number | null
    total?: number | null
}

/** Credits attached to a target email address and optionally delivered by email. */
export type EmailDeliveryStatus = 'pending' | 'queued' | 'processing' | 'retry' | 'sent' | 'delivered'
    | 'bounced' | 'complained' | 'suppressed' | 'dead' | 'cancelled'
export type EmailDeliverySync = 'not_linked' | 'fresh' | 'stale' | 'unavailable'

export interface EmailStatusPage {
    items: EmailCreditGrant[]
    unavailable: number
    ignored: number
    rejected: number
}

export interface EmailCreditGrant {
    grant_id: number
    email: string
    label: string | null
    credits: number
    status: CreditGrantStatus
    expires_at: string | null
    claimed_by_user_id: number | null
    claimed_at: string | null
    created_by_user_id: number | null
    reason: string | null
    created_at: string | null
    updated_at: string | null
    /** Computed server-side: an `active` grant whose `expires_at` has passed. */
    is_expired?: boolean
    batch_id?: string
    email_admission_status?: 'pending' | 'reserved' | 'uncertain' | 'accepted' | 'blocked' | 'cancelled'
    email_delivery_uncertain?: boolean
    email_message_id?: string | null
    email_accepted_at?: string | null
    email_delivery_revision?: number
    email_delivery_sync?: EmailDeliverySync
    email_delivery_status?: EmailDeliveryStatus | null
    email_delivery_checked_at?: string | null
}

export interface EmailGrantProgress {
    batch_id: string
    accepted: number
    pending: number
    reserved: number
    uncertain: number
    blocked: number
    cancelled: number
}

export interface EmailCreditBatchSummary {
    batch_id: string
    batch_size: number
    created_at: string
}

export interface EmailCreditGrantCreateRequest {
    emails: string[]
    credits: number
    label?: string | null
    expires_at?: string | null
    reason?: string | null
}

export interface EmailCreditGrantUpdateRequest {
    email?: string | null
    credits?: number | null
    label?: string | null
    status?: 'active' | 'disabled'
    expires_at?: string | null
    reason?: string | null
}

export interface EmailCreditGrantListResponse {
    items: EmailCreditGrant[]
    limit: number
    offset: number
    next_offset: number | null
    total?: number | null
}

export interface CreditCodeRedeemRequest {
    code: string
}

export interface CreditCodeRedeemResponse {
    credits_added: number
}

/** Pending email grant visible to a signed-in user through activated account emails. */
export interface EmailCreditGrantOffer {
    grant_id: number
    email_masked?: string | null
    label?: string | null
    credits: number
    expires_at?: string | null
}

export interface EmailCreditGrantOfferListResponse {
    items: EmailCreditGrantOffer[]
    total_credits: number
}

export interface EmailCreditGrantClaimResponse {
    credits_added: number
    claimed_grants: EmailCreditGrantOffer[]
}

export interface AccessGroup {
    group_code: string
    display_name: string
    is_active: boolean
    is_default: boolean
    member_count: number
    feature_flags: Record<string, boolean>
    version: string
    feature_revision: string
    created_at: string | null
    updated_at: string | null
}

export interface AccessGroupListResponse {
    catalog_revision: string
    flags: import('../featureFlagRuntime').FeatureFlagDefinition[]
    items: AccessGroup[]
}

interface AccessFields {
    display_name: string
    is_active: boolean
    feature_flags: Record<string, boolean>
    catalog_revision: string
    mutation_id: string
}

export interface AccessGroupCreateRequest extends AccessFields {
    group_code: string
}

export interface AccessGroupUpdateRequest extends AccessFields {
    expected_version: string
}

export type CreditAccountSort = 'recent' | 'usage_today' | 'usage_month' | 'promotional' | 'username'

export interface CreditAccountListParams {
    group_code?: string
    search?: string
    sort?: CreditAccountSort
    limit?: number
    offset?: number
}

export interface CreditAccount {
    user_id: number
    user_hash: string
    username: string
    display_name: string | null
    user_type: string
    created_at: string | null
    group_code: string
    daily_credit_limit: number
    credits_used_today: number
    credits_reserved_today: number
    credits_used_month: number
    promotional_balance: number
}

export interface CreditAccountListResponse {
    items: CreditAccount[]
    limit: number
    offset: number
    next_offset: number | null
    total: number
    usage_date: string
    month: string
}

export interface AccessAssignRequest {
    user_id: number
    group_code: string
}

export interface AccessAssignResponse extends AccessAssignRequest {
    outcome: 'accepted'
    user_hash: string
    username: string
    previous_group_code: string
    changed: boolean
}

export interface CreditOverviewTotals {
    users: number
    active_users_today: number
    credits_used_today: number
    active_users_month: number
    credits_used_month: number
    included_credits_used_month: number
    extra_credits_used_month: number
    promotional_balance: number
}

export interface CreditOverviewOperation {
    operation: string
    active_users: number
    used: number
    credits_used: number
}

export interface CreditOverviewCapacity {
    operation: string
    payer_mode: 'platform' | 'user_byok' | 'unattributed'
    active_users: number
    request_count: number
}

export interface CreditOverviewResponse {
    usage_date: string
    month: string
    month_start: string
    month_end: string
    totals: CreditOverviewTotals
    operations_month: CreditOverviewOperation[]
    capacity_month: CreditOverviewCapacity[]
}
