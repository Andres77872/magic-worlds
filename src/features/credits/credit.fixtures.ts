import { CREDIT_POLICY, type CreditBalance } from '@/shared/types/credits.types'

export function creditFixture(): CreditBalance {
    const activities = { chat_interaction: 50, ai_card_generation: 40, image_generation: 20, card_image_generation: 5,
        theme_song_generation: 1, tts_generation: 12, voice_preview: 6, voice_call: 30, lorebook_resource_extraction: 5 }
    const limits = Object.fromEntries(Object.entries(activities).map(([key, daily_limit]) => [key, {
        daily_limit, max_in_flight: 1, used: 0, pending: 0, in_flight: 0, quantity_used: 0, quantity_pending: 0, byok_today: 0,
        quantity_limit: key === 'voice_call' ? 300000 : key === 'tts_generation' ? 2400 : null,
        quantity_unit: key === 'voice_call' ? 'milliseconds' : key === 'tts_generation' ? 'characters' : null,
    }]))
    const operations = Object.fromEntries(Object.keys(activities).map(key => [key, {
        credits_used: 0, used: 0, byok_used: 0, billable_ms: 0, included_credits_used: 0, released_credits: 0,
        refunded_credits: 0, dev_pack_credits_used: 0, promotional_credits_used: 0, historical_paid_credits_used: 0,
    }]))
    const prices: CreditBalance['prices'] = {
        text: { chat_character: 2, chat_group: 3, chat_adventure: 3, novel: 2, card_generation: 2, card_assistant: 3,
            app_assistant: 5, lorebook_assistant: 1, novel_assistant: 5, lorebook_extraction: 8 },
        text_models: ['model'], images: {
            'fal-ai/krea-2/turbo': { scene: 2, portrait: 3, square: 3, landscape: 3 },
            'openai/gpt-image-2.5/flare/text-to-image': { scene: 1, reference_scene: 2, portrait: 3, square: 3, landscape: 3 },
            'openai/gpt-image-2.6/sunburst/text-to-image': { scene: 3, reference_scene: 4, portrait: 5, square: 5, landscape: 4 },
        },
        narration: { 'drama-3': { unit: 'utf8_bytes', micros_per_unit: 10 } }, songs: {
            ace_step: { credits: 6, seconds: 60 }, lyria_4: { credits: 14, seconds: 60 }, choir_1: { credits: 8, seconds: 60 },
        },
        packs: [500, 1000, 2500, 5000], free_previews: 3, audio_ms_per_credit: 10000, micros_per_credit: 7500,
    }
    const wallet = {
        promotional: { balance: 10, reserved: 5, available: 5 },
        dev_pack: { balance: 500, reserved: 0, available: 500 },
    }
    return {
        mode: 'active', contract_version: 2, activation_revision: 4, account_sequence: 19, policy_revision: CREDIT_POLICY,
        policy_hash: 'b'.repeat(64), as_of: '2027-01-03T07:40:14.020000Z', free_previews_left: 3, included_available: 4,
        day: { id: 'day', start: '2027-01-03T00:00:00Z', end: '2027-01-04T00:00:00Z', allocation: 100, used: 0, reserved: 0, remaining: 100 },
        cycle: { id: 'cycle', start: '2026-12-16T00:00:00Z', end: '2027-01-15T00:00:00Z', allocation: 1000, used: 995, reserved: 1, remaining: 4 },
        wallet, prices, limits, usage: { month: '2027-01', credits_used: 0, operations },
    }
}

export const fixtureContext = { balance: creditFixture(), failed: false, reload: () => {} }

export function voiceBalance(left: number, daily = 6, narration = 0, seconds = 0) {
    const balance = creditFixture()
    const used = daily - left
    balance.free_previews_left = Math.max(0, Math.min(left, balance.prices.free_previews - used))
    Object.assign(balance.limits.voice_preview, { daily_limit: daily, used })
    Object.assign(balance.limits.tts_generation, { quantity_used: narration, quantity_limit: 12_000 })
    Object.assign(balance.limits.voice_call, { quantity_used: seconds * 1000, quantity_limit: 1_800_000 })
    return balance
}
