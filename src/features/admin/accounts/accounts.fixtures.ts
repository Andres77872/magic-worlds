import type { CreditAccount, CreditOverviewResponse, AccessGroup } from '@/shared'
import type { LlmProviderUsage } from '@/shared/types/llmProfile.types'

export const defaultGroup: AccessGroup = {
    group_code: 'default',
    version: '1', feature_revision: '1', feature_flags: {},
    display_name: 'Default',
    is_active: true,
    is_default: true,
    member_count: 128,
    created_at: '2026-01-01T00:00:00',
    updated_at: '2026-01-01T00:00:00',
}

export const artistsGroup: AccessGroup = {
    ...defaultGroup,
    is_default: false,
    group_code: 'artists',
    display_name: 'Artists',
    member_count: 17,
}

export const editorsGroup: AccessGroup = {
    ...defaultGroup,
    is_default: false,
    group_code: 'editors',
    display_name: 'Editors',
    member_count: 4,
}

export const writersGroup: AccessGroup = {
    ...defaultGroup,
    group_code: 'writers',
    display_name: 'Writers',
    is_default: false,
    member_count: 2,
    created_at: '2026-06-10T09:30:00',
    updated_at: '2026-06-10T09:30:00',
}

export const retiredGroup: AccessGroup = {
    ...writersGroup,
    group_code: 'beta-2025',
    display_name: 'Beta 2025',
    is_active: false,
    member_count: 0,
}

export const groups: AccessGroup[] = [defaultGroup, artistsGroup, editorsGroup, writersGroup, retiredGroup]

export const members: CreditAccount[] = [
    {
        user_id: 42,
        user_hash: 'usr-lyra-7f3a',
        username: 'lyra',
        display_name: 'Lyra of the Vale',
        user_type: 'consumer',
        created_at: '2026-02-14T10:00:00',
        group_code: 'editors',
        daily_credit_limit: 100, credits_reserved_today: 0,
        credits_used_today: 212,
        credits_used_month: 3140,
        promotional_balance: 40,
    },
    {
        user_id: 7,
        user_hash: 'usr-root-0001',
        username: 'root',
        display_name: null,
        user_type: 'root',
        created_at: '2026-01-01T00:00:00',
        group_code: 'writers',
        daily_credit_limit: 100, credits_reserved_today: 0,
        credits_used_today: 12,
        credits_used_month: 380,
        promotional_balance: 0,
    },
    {
        user_id: 913,
        user_hash: 'usr-newcomer-2b',
        username: 'newcomer',
        display_name: null,
        user_type: 'consumer',
        created_at: '2026-06-19T07:45:00',
        group_code: 'default',
        daily_credit_limit: 100, credits_reserved_today: 0,
        credits_used_today: 0,
        credits_used_month: 0,
        promotional_balance: 25,
    },
]

export const overview: CreditOverviewResponse = {
    usage_date: '2026-06-19',
    month: '2026-06',
    month_start: '2026-06-01',
    month_end: '2026-06-19',
    totals: {
        users: 151,
        active_users_today: 38,
        credits_used_today: 1_420,
        active_users_month: 96,
        credits_used_month: 41_300,
        included_credits_used_month: 36_800,
        extra_credits_used_month: 4_500,
        promotional_balance: 2150,
    },
    operations_month: [
        { operation: 'chat_interaction', active_users: 90, used: 21_400, credits_used: 21_400 },
        { operation: 'ai_card_generation', active_users: 41, used: 3_900, credits_used: 3_900 },
        { operation: 'image_generation', active_users: 52, used: 8_200, credits_used: 8_200 },
        { operation: 'card_image_generation', active_users: 30, used: 2_100, credits_used: 2_100 },
        { operation: 'theme_song_generation', active_users: 12, used: 640, credits_used: 640 },
        { operation: 'tts_generation', active_users: 27, used: 3_060, credits_used: 3_060 },
        { operation: 'voice_call', active_users: 5, used: 1_400, credits_used: 1_400 },
        { operation: 'lorebook_resource_extraction', active_users: 9, used: 600, credits_used: 600 },
    ],
    capacity_month: [
        { operation: 'chat_interaction', payer_mode: 'platform', active_users: 90, request_count: 21_400 },
        { operation: 'chat_interaction', payer_mode: 'user_byok', active_users: 2, request_count: 17 },
        { operation: 'chat_interaction', payer_mode: 'unattributed', active_users: 1, request_count: 3 },
    ],
}

/** Provider estimates by payer for June: BYOK is billed to members, history has no payer. */
export const providerUsage: LlmProviderUsage = {
    from_date: '2026-06-01',
    to_date: '2026-06-19',
    by_payer: {
        platform: {
            requests: 21_400,
            prompt_tokens: 18_200_000,
            completion_tokens: 2_950_000,
            cached_tokens_read: 4_100_000,
            reasoning_tokens: 0,
            unknown_cost_calls: 0,
            provider_estimates: [{ currency: 'USD', amount: '84.125', estimated_calls: 21_400 }],
        },
        user_byok: {
            requests: 17,
            prompt_tokens: 41_000,
            completion_tokens: 6_200,
            cached_tokens_read: 0,
            reasoning_tokens: 1_100,
            unknown_cost_calls: 2,
            provider_estimates: [{ currency: 'USD', amount: '0.2675', estimated_calls: 15 }],
        },
        unattributed: {
            requests: 3,
            prompt_tokens: 2_400,
            completion_tokens: 300,
            cached_tokens_read: 0,
            reasoning_tokens: 0,
            unknown_cost_calls: 3,
            provider_estimates: [],
        },
    },
}
