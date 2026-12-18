import { describe, expect, it } from 'vitest'
import { creditFixture as response } from '@/features/credits/credit.fixtures'
import { CREDIT_POLICY } from '@/shared/types/credits.types'
import { readAdminCredits, readCreditReceipt, readCredits, readMediaQuote } from './creditsContract'
import { referenceQuote } from '@/test/fixtures/characterVisual'

describe('server credit contract', () => {
    it('checks ownership, grants and availability across calendar months', () => {
        const current = response()
        expect(readCredits(current)).toBe(current)
        const root = { ...current, user_id: 1,
            packs: [{ event_id: '123', available: 500 }], recent: [] }
        expect(readAdminCredits(root, 1)).toBe(root)
        expect(() => readAdminCredits(root, 2)).toThrow('CREDIT_POLICY_UNAVAILABLE')
        expect(() => readAdminCredits({ ...root, packs: [] }, 1)).toThrow('CREDIT_POLICY_UNAVAILABLE')
    })
    it('rejects inconsistent balances, totals, units, stale policies and unsupported sources', () => {
        const b = response()
        for (const broken of [
            { mode: 'off' }, { policy_revision: 'prior' }, { activation_revision: -1 }, { included_available: 100 },
            { wallet: { ...b.wallet, payg_billed: { balance: 20, available: 20, reserved: 0 } } },
            { cycle: { ...b.cycle, remaining: 5 } }, { day: { ...b.day, end: 'yesterday' } },
            { limits: { ...b.limits, voice_call: { ...b.limits.voice_call, quantity_unit: 'seconds' } } },
            { prices: { ...b.prices, songs: { unknown: { credits: 0, seconds: 60 } } } },
            { usage: { ...b.usage, credits_used: 50 } },
        ]) expect(() => readCredits({ ...b, ...broken })).toThrow('CREDIT_POLICY_UNAVAILABLE')
        expect(() => readCredits({ mode: 'compare', contract_version: 2, payments_enabled: true })).toThrow()
        expect(() => readCredits({ mode: 'off', contract_version: 2 })).toThrow()
    })
    it('never treats a simulation or a different request as a usable preview', () => {
        const request = { activity: 'theme_song_generation', model_alias: 'lyria_4' } as const
        const quote = { request_id: 'one', operation: request.activity, policy_revision: CREDIT_POLICY, preview_only: true,
            mode: 'active', policy_hash: 'b'.repeat(64), account_sequence: 2, activation_revision: 1, max_credits: 14,
            eligible: true, reason_code: null, expires_at: 1800000000, payer: 'platform', requires_confirmation: false,
            funding_options: [{ source: 'included', max_credits: 14, remaining_after: 3, requires_confirmation: false }] }
        expect(readMediaQuote(quote, 'one', request)).toBe(quote)
        expect(() => readMediaQuote(quote, 'two', request)).toThrow()
        expect(() => readMediaQuote({ ...quote, mode: 'compare' }, 'one', request)).toThrow()
        expect(() => readMediaQuote({ ...quote, max_credits: 35 }, 'one', request)).toThrow()
    })

    it('requires one quoted reference with the exact profile, version and format', () => {
        const request = { activity: 'image_generation', profile_id: 'profile', expected_row_version: 3,
            with_character_reference: true } as const
        const basis = { profile_id: 'profile', row_version: 3, aspect_ratio: '16:9', with_character_reference: true,
            reference_count: 1, writer_included: false }
        for (const price of [0, 2, 4]) {
            const quote = { ...referenceQuote(price), basis }
            expect(readMediaQuote(quote, 'preview', request)).toBe(quote)
            for (const change of [{ profile_id: 'other' }, { row_version: 2 }, { with_character_reference: false },
                { aspect_ratio: '1:1' }, { reference_count: 2 }, { writer_included: true }]) {
                expect(() => readMediaQuote({ ...quote, basis: { ...basis, ...change } }, 'preview', request)).toThrow()
            }
        }
        expect(() => readMediaQuote({ ...referenceQuote(), basis, payer: 'platform', funding_options: [],
            eligible: false, reason_code: 'CREDIT_PRICE_UNAVAILABLE' }, 'preview', request)).toThrow()
        expect(() => readMediaQuote(referenceQuote(2), 'preview', request)).toThrow()
    })

    it('rejects a free platform tariff without losing prior receipts after a price revision', () => {
        const account = response()
        account.prices.images['openai/gpt-image-2.5/flare/text-to-image'].reference_scene = 0
        expect(() => readCredits(account)).toThrow('CREDIT_POLICY_UNAVAILABLE')
        const receipt = { action_id: '81', request_id: 'old', operation: 'image_generation', variant: 'scene',
            policy_revision: 'credits.1', sources: ['included'], status: 'settled', job_id: 'img-4',
            max_credits: 1, settled_credits: 1, held_credits: 0, released_credits: 0, refunded_credits: 0,
            net_credits: 1, erased: false, unit: null, quantity: 0, account_sequence: 1, as_of: account.as_of }
        expect(readCreditReceipt(receipt)).toBe(receipt)
    })
})
