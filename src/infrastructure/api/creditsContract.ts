import { narrationCost } from '@/shared/ai/narrationCost'
import { cardRatio } from '@/shared/ai/mediaOffers'
import {
    CREDIT_POLICY, type CreditBalance, type CreditPage, type CreditReceipt,
    type CreditSnapshot, type NarrationEstimate, type AdminCredits, type TaskCredit, type MediaQuote, type MediaQuoteRequest,
} from '@/shared/types/credits.types'

const operations = [
    'chat_interaction', 'ai_card_generation', 'lorebook_resource_extraction', 'image_generation',
    'card_image_generation', 'theme_song_generation', 'tts_generation', 'voice_call', 'voice_preview',
]
const activities = [
    'chat_character', 'chat_group', 'chat_adventure', 'card_generation', 'novel', 'card_assistant',
    'lorebook_assistant', 'app_assistant', 'novel_assistant', 'lorebook_extraction',
]

const object = (value: unknown) => !!value && typeof value === 'object' && !Array.isArray(value)
const positive = (n: number) => Number.isSafeInteger(n) && n > 0
const amounts = (...values: number[]) => values.every(value => Number.isSafeInteger(value) && value >= 0)
const reference = (s: string) => typeof s === 'string' && /^[1-9]\d*$/.test(s)
const timestamp = (s: string) => typeof s === 'string' && s.endsWith('Z') && Number.isFinite(Date.parse(s))
const exact = (value: object, keys: string[]) => object(value) && Object.keys(value).length === keys.length
    && keys.every(key => Object.prototype.hasOwnProperty.call(value, key))

function check(ok: unknown): asserts ok {
    if (!ok) throw new Error('CREDIT_POLICY_UNAVAILABLE')
}

export function validNarrationEstimate(value: unknown): value is NarrationEstimate {
    const data = value as NarrationEstimate
    if (!exact(data, ['payer', 'micros_per_credit', 'parts']) || data.payer !== 'platform' || !positive(data.micros_per_credit)
        || !Array.isArray(data.parts) || !data.parts.length) return false
    return data.parts.every((row, i) => exact(row, ['index', 'provider_name', 'model_id', 'model_name', 'unit', 'units', 'micros_per_unit'])
        && amounts(row.index) && (i === 0 || row.index > data.parts[i - 1].index)
        && typeof row.provider_name === 'string' && !!row.provider_name.trim()
        && typeof row.model_id === 'string' && !!row.model_id.trim()
        && typeof row.model_name === 'string' && !!row.model_name.trim()
        && (row.unit === 'characters' || row.unit === 'utf8_bytes')
        && positive(row.units) && positive(row.micros_per_unit))
        && positive(narrationCost(data).micros)
}

function validateSnapshot(data: CreditSnapshot) {
    check(object(data) && data.contract_version === 2 && ['active', 'paused'].includes(data.mode)
        && data.policy_revision === CREDIT_POLICY && typeof data.policy_hash === 'string' && /^[a-f0-9]{64}$/.test(data.policy_hash)
        && amounts(data.activation_revision, data.account_sequence, data.free_previews_left) && timestamp(data.as_of))
    for (const p of [data.day, data.cycle]) {
        check(p && typeof p.id === 'string' && p.id.length > 0 && timestamp(p.start) && timestamp(p.end)
            && Date.parse(p.start) <= Date.parse(data.as_of) && Date.parse(data.as_of) < Date.parse(p.end)
            && positive(p.allocation) && amounts(p.remaining, p.used, p.reserved)
            && p.remaining + p.reserved + p.used === p.allocation)
    }
    check(data.included_available === Math.min(data.day.remaining, data.cycle.remaining))
    check(exact(data.wallet, ['promotional', 'dev_pack']))
    for (const source of ['promotional', 'dev_pack'] as const) {
        const b = data.wallet?.[source]
        check(b && amounts(b.balance, b.available, b.reserved)
            && b.balance === b.available + b.reserved)
    }
    check(exact(data.limits, operations) && data.usage?.month === data.as_of.slice(0, 7)
        && exact(data.usage.operations, operations))
    let total = 0
    for (const key of operations) {
        const l = data.limits[key]
        const unit = key === 'voice_call' ? 'milliseconds' : key === 'tts_generation' ? 'characters' : null
        check(l && amounts(l.daily_limit, l.max_in_flight, l.used, l.pending, l.in_flight, l.byok_today,
            l.quantity_used, l.quantity_pending) && l.used + l.pending <= l.daily_limit && l.in_flight <= l.max_in_flight
            && l.quantity_unit === unit && (unit === null ? l.quantity_limit === null && l.quantity_used + l.quantity_pending === 0
                : l.quantity_limit !== null && positive(l.quantity_limit) && l.quantity_used + l.quantity_pending <= l.quantity_limit))
        const row = data.usage.operations[key]
        check(row && amounts(row.credits_used, row.used, row.byok_used, row.billable_ms, row.included_credits_used,
            row.released_credits, row.refunded_credits, row.dev_pack_credits_used, row.promotional_credits_used, row.historical_paid_credits_used))
        check(row.credits_used === row.included_credits_used + row.dev_pack_credits_used + row.promotional_credits_used + row.historical_paid_credits_used)
        total += row.credits_used
    }
    check(amounts(data.usage.credits_used) && total === data.usage.credits_used)
}

export function readCredits(value: unknown): CreditBalance {
    const data = value as CreditBalance
    check(object(data) && data.contract_version === 2)
    validateSnapshot(data)
    const p: CreditBalance['prices'] = data.prices
    check(p && exact(p.text, activities) && Object.values(p.text).every(positive)
        && Array.isArray(p.text_models) && p.text_models.length && p.text_models.every(m => typeof m === 'string' && m)
        && positive(p.audio_ms_per_credit) && positive(p.micros_per_credit)
        && amounts(p.free_previews) && data.free_previews_left <= p.free_previews
        && Array.isArray(p.packs) && p.packs.length && p.packs.every(positive))
    check(object(p.images) && Object.values(p.images).every(r => r && [r.scene, r.square, r.portrait, r.landscape].every(positive)
            && (r.reference_scene === undefined || positive(r.reference_scene))
            && (!r.reference_prices || (['scene', '3:4', '16:9', '1:1'] as const).every(key => {
                const rates = r.reference_prices?.[key]
                return Array.isArray(rates) && rates.length > 0 && rates.every(positive)
                    && (key !== 'scene' || rates[0] === r.reference_scene)
            })))
        && object(p.songs) && Object.values(p.songs).every(r => r && positive(r.credits) && positive(r.seconds))
        && object(p.narration) && Object.values(p.narration).every(r => r && ['characters', 'utf8_bytes'].includes(r.unit)
            && positive(r.micros_per_unit)))
    return data
}

export function validTaskCredit(r: TaskCredit) {
    return !!r && reference(r.action_id) && ['held', 'running', 'settled', 'released', 'reconciling'].includes(r.status)
        && ['included', 'promotional', 'dev_pack', 'user_byok'].includes(r.source)
        && amounts(r.held_credits, r.net_credits, r.released_credits, r.refunded_credits)
        && (r.status === 'settled' || (!r.net_credits && !r.refunded_credits))
        && (!['released', 'settled'].includes(r.status) || !r.held_credits)
        && (r.source !== 'user_byok' || !r.net_credits && !r.held_credits && !r.refunded_credits && !r.released_credits)
}

export function validCompactCredit(value: unknown): value is TaskCredit {
    const row = value as TaskCredit
    return exact(row, ['action_id', 'status', 'source', 'held_credits', 'net_credits', 'released_credits', 'refunded_credits'])
        && validTaskCredit(row)
}

export function readCreditReceipt(value: unknown, key?: string): CreditReceipt {
    const row = value as CreditReceipt
    check(object(row) && typeof row.request_id === 'string' && (!key || row.request_id === key)
        // Read-only receipts retain the policy published at admission. Commands require today's revision.
        && typeof row.policy_revision === 'string' && !!row.policy_revision.trim()
        && operations.includes(row.operation) && timestamp(row.as_of)
        && Array.isArray(row.sources) && row.sources.length === 1 && validTaskCredit({ ...row, source: row.sources[0] })
        && (row.job_id === null || typeof row.job_id === 'string' && /^[\w-]+$/.test(row.job_id))
        && typeof row.erased === 'boolean' && typeof row.variant === 'string'
        && (row.with_character_reference === undefined ||
            row.operation === 'image_generation' && typeof row.with_character_reference === 'boolean')
        && (row.unit === null || ['milliseconds', 'characters'].includes(row.unit))
        && amounts(row.max_credits, row.quantity, row.account_sequence, row.settled_credits)
        && row.settled_credits === row.net_credits + row.refunded_credits
        && row.max_credits === row.settled_credits + row.held_credits + row.released_credits)
    return row
}

export function readCreditPage(value: unknown): CreditPage {
    const page = value as CreditPage
    check(Array.isArray(page?.items) && (page.next_before === null || reference(page.next_before)))
    return { items: page.items.map(row => readCreditReceipt(row)), next_before: page.next_before }
}

export function readAdminCredits(value: unknown, uid: number): AdminCredits {
    const data = value as AdminCredits
    validateSnapshot(data)
    check(data.user_id === uid && Array.isArray(data.packs)
        && data.packs.every(p => p && reference(p.event_id) && positive(p.available))
        && data.packs.reduce((n, p) => n + p.available, 0) === data.wallet.dev_pack.available)
    check(Array.isArray(data.recent))
    data.recent.forEach(r => readCreditReceipt(r))
    return data
}

export function readMediaQuote(value: unknown, id: string, request: MediaQuoteRequest): MediaQuote {
    const q = value as MediaQuote & { basis?: Record<string, unknown> }
    check(q?.request_id === id && q.operation === request.activity && q.preview_only === true
        && (q.mode === 'active' || q.mode === 'paused') && q.policy_revision === CREDIT_POLICY
        && (q.as_of === undefined || timestamp(q.as_of))
        && amounts(q.max_credits, q.activation_revision, q.account_sequence) && positive(q.expires_at)
        && (q.payer === 'platform' || q.payer === 'user_byok' && !q.max_credits)
        && typeof q.requires_confirmation === 'boolean' && Array.isArray(q.funding_options)
        && q.eligible === (q.funding_options.length > 0) && (q.eligible ? q.reason_code === null : typeof q.reason_code === 'string'))
    if (request.expected_offering_revision) {
        check(q.basis?.offering_revision === request.expected_offering_revision && q.payer === 'platform'
            && typeof q.basis.effective_model === 'string' && !!q.basis.effective_model.trim() && positive(q.max_credits))
        if (request.activity === 'theme_song_generation') {
            check(q.basis.model_alias === request.model_alias && q.basis.writer_included === true)
        } else {
            check(q.basis.profile_id === request.profile_id && q.basis.row_version === request.expected_row_version)
        }
    }
    if (request.activity === 'image_generation') {
        const count = request.with_character_reference ? request.reference_count ?? 1 : undefined
        // A text-only quote must never authorize sharing or paying for an image input.
        check(q.basis?.profile_id === request.profile_id && q.basis.row_version === request.expected_row_version
            && q.basis.aspect_ratio === '16:9' && q.basis.with_character_reference === request.with_character_reference
            && q.basis.reference_count === count && q.basis.writer_included === false
            && (q.payer === 'user_byok' || positive(q.max_credits)))
    }
    if (request.activity === 'card_image_generation' && (request.studio_mode || request.expected_offering_revision)) {
        check(q.basis?.profile_id === request.profile_id && q.basis.row_version === request.expected_row_version
            && q.basis.aspect_ratio === (request.aspect_ratio ?? cardRatio(request.card_type)) && q.basis.studio_mode === request.studio_mode
            && q.basis.writer_included === true && q.basis.reference_count === request.reference_count
            && q.basis.with_character_reference === request.with_character_reference
            && (q.payer === 'user_byok' || positive(q.max_credits)))
    }
    for (const option of q.funding_options) {
        check(option && option.max_credits === q.max_credits && option.requires_confirmation === q.requires_confirmation
            && (q.payer === 'user_byok' ? option.source === 'user_byok' : option.remaining_after !== undefined
                && amounts(option.remaining_after) && (q.requires_confirmation
                    ? ['promotional', 'dev_pack'].includes(option.source) : option.source === 'included')))
    }
    return q
}
