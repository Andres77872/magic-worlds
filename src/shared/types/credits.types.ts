export const CREDIT_POLICY = 'credits.3'

export interface CreditPeriod {
    id: string
    start: string
    end: string
    allocation: number
    reserved: number
    used: number
    remaining: number
}

interface WalletBucket {
    balance: number
    reserved: number
    available: number
}

export interface CreditSnapshot {
    contract_version: 2
    mode: 'active' | 'paused'
    policy_revision: string
    policy_hash: string
    activation_revision: number
    account_sequence: number
    as_of: string
    day: CreditPeriod
    cycle: CreditPeriod
    included_available: number
    free_previews_left: number
    wallet: Record<'promotional' | 'dev_pack', WalletBucket>
    limits: Record<string, {
        daily_limit: number
        used: number
        pending: number
        in_flight: number
        max_in_flight: number
        quantity_limit: number | null
        quantity_unit: string | null
        quantity_used: number
        quantity_pending: number
        byok_today: number
    }>
    usage: {
        month: string
        credits_used: number
        operations: Record<string, {
            credits_used: number
            included_credits_used: number
            dev_pack_credits_used: number
            promotional_credits_used: number
            released_credits: number
            refunded_credits: number
            byok_used: number
            billable_ms: number
            historical_paid_credits_used: number
            used: number
        }>
    }
}
export type ReferencePrices = Record<'scene' | '3:4' | '16:9' | '1:1', number[]>

export interface CreditBalance extends CreditSnapshot {
    prices: {
        text: Record<string, number>
        text_models: string[]
        images: Record<string, { scene: number; reference_scene?: number; reference_prices?: ReferencePrices; portrait: number; square: number; landscape: number }>
        songs: Record<string, { credits: number; seconds: number }>
        audio_ms_per_credit: number
        free_previews: number
        packs: number[]
        micros_per_credit: number
        narration: Record<string, { unit: 'characters' | 'utf8_bytes'; micros_per_unit: number }>
    }
}
export interface AdminCredits extends CreditSnapshot {
    user_id: number
    recent: CreditReceipt[]
    packs: { event_id: string; available: number }[]
}
export type CreditAdjustment = { user_id: number; reason: string; request_id: string } & (
    | { credits: number; grant_id?: string }
    | { credits: number; action_id: string }
    | { period: 'day' | 'cycle'; expected_period: string }
)
export interface FundingOption {
    source: 'dev_pack' | 'promotional' | 'included'
    max_credits: number
    remaining_after?: number
    quote_id: string
    expires_at: number
}
export interface CallCreditBudget {
    source: Exclude<FundingOption['source'], 'included'>
    max_credits: number
    day_id: string
    cycle_id: string
    policy_revision: typeof CREDIT_POLICY
}
/** Only the prepared, uncached parts of a manual narration. The product
 * character allowance and the provider's pricing unit are independent. */
export interface NarrationEstimate {
    payer: 'platform'
    micros_per_credit: number
    parts: {
        index: number
        provider_name: string
        model_id: string
        model_name: string
        unit: 'characters' | 'utf8_bytes'
        units: number
        micros_per_unit: number
    }[]
}

export interface CreditPrompt {
    narration?: NarrationEstimate
    operation: string
    quantity?: number
    unit?: string
    options: FundingOption[]
    resolve: (choice: string | null) => void
}

export type CreditSource = FundingOption['source'] | 'user_byok'
export interface TaskCredit {
    action_id: string
    status: 'held' | 'running' | 'settled' | 'released' | 'reconciling'
    source: CreditSource
    held_credits: number
    net_credits: number
    released_credits: number
    refunded_credits: number
}

export interface CreditReceipt extends Omit<TaskCredit, 'source'> {
    request_id: string
    operation: string
    policy_revision: string
    variant: string
    with_character_reference?: boolean
    job_id: string | null
    as_of: string
    erased: boolean
    sources: [CreditSource]
    max_credits: number
    settled_credits: number
    quantity: number
    unit: string | null
    account_sequence: number
}

export interface CreditPage {
    items: CreditReceipt[]
    next_before: string | null
}

export type MediaQuoteRequest = { expected_offering_revision?: string } & (
    | { activity: 'image_generation'; profile_id: string; expected_row_version: number; with_character_reference?: true; reference_count?: number }
    | { activity: 'card_image_generation'; profile_id: string; expected_row_version: number; card_type: string;
        aspect_ratio?: string; studio_mode?: 'edit' | 'create'; with_character_reference?: boolean; reference_count?: number }
    | { activity: 'theme_song_generation'; model_alias: string }
)
export interface MediaQuote {
    as_of?: string
    basis?: { effective_model?: string; offering_revision?: string }
    preview_only: true
    mode: 'active' | 'paused'
    request_id: string
    policy_revision: string
    policy_hash: string
    account_sequence: number
    activation_revision: number
    operation: MediaQuoteRequest['activity']
    max_credits: number
    expires_at: number
    payer: 'platform' | 'user_byok'
    eligible: boolean
    reason_code: string | null
    requires_confirmation: boolean
    funding_options: { source: CreditSource; max_credits: number; remaining_after?: number; requires_confirmation: boolean }[]
}

export interface NarrationPrompt {
    narration?: NarrationEstimate
    segments: { index: number; characters: number }[]
    available: number
    max_segments: number
    resolve: (choice: number[] | null) => void
}
