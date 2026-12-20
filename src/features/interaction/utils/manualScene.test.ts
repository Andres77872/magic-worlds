import { describe, expect, it } from 'vitest'
import { creditFixture } from '@/features/credits/credit.fixtures'
import { gptProfile, kreaProfile, personalProfile } from '@/features/imageProfiles/imageProfileFixtures'
import { publishedResult, publishedScene } from '@/test/fixtures/builtinScene'
import { chatVisual } from '@/test/fixtures/characterVisual'
import { quickSceneOptions, sceneOptions } from './manualScene'

const profile = publishedScene(gptProfile)
const source = publishedResult(profile)

describe('manual scene pricing', () => {
    it('executes only an unchanged approved scene, reusing its original text and current room revision', () => {
        const decision = quickSceneOptions({ profile, balance: creditFixture(), selection: chatVisual, source })
        expect(decision).toEqual({ action: 'execute', options: {
            imageProfileId: profile.profile_id, profileVersion: 1, maxCredits: 2, sourceJobId: 'harbor',
            subject: { card_id: 'mara', revision: chatVisual.revision },
            offeringRevision: profile.offer!.offering_revision, referenceCount: 1,
        } })
        const text = publishedScene()
        expect(quickSceneOptions({ profile: text, balance: creditFixture(), source: publishedResult(text, []) }))
            .toMatchObject({ action: 'execute', options: { referenceCount: 0, maxCredits: 2 } })
    })

    it('requires explicit review before retrying an uncharged or unsettled platform job at the same price', () => {
        for (const prior of [
            { ...source, status: 'failed' as const, credit: { ...source.credit!, status: 'released' as const, net_credits: 0, released_credits: 2 } },
            { ...source, status: 'failed' as const },
            { ...source, credit: { ...source.credit!, status: 'running' as const, net_credits: 0, held_credits: 2 } },
            { ...source, credit: { ...source.credit!, net_credits: 0, refunded_credits: 2 } },
        ]) {
            expect(quickSceneOptions({ profile, balance: creditFixture(), selection: chatVisual, source: prior }))
                .toMatchObject({ action: 'review', reason: 'retry', options: { sourceJobId: source.job_id, maxCredits: 2 } })
        }
    })

    it('reviews the loss of a reference and quotes the text-only destination without an attachment', () => {
        const decision = quickSceneOptions({ profile: publishedScene(), balance: creditFixture(), source, selection: chatVisual })
        expect(decision).toMatchObject({ action: 'review', reason: 'removed', options: {
            sourceJobId: 'harbor', imageProfileId: kreaProfile.profile_id, maxCredits: 2, referenceCount: 0,
        } })
        expect(decision.options).not.toHaveProperty('subject')
        expect(decision.options).not.toHaveProperty('subjects')
    })

    it('requires review for changed terms, incomplete history or a different source of credits', () => {
        const balance = creditFixture()
        const plan = { profile, balance, selection: chatVisual, source }
        const changed = { ...chatVisual, references: [{ ...chatVisual.references[0], asset_id: 'other' }] }
        expect(quickSceneOptions({ ...plan, selection: changed })).toMatchObject({ action: 'block', reason: 'references' })
        expect(quickSceneOptions({ ...plan, selection: { ...chatVisual, revision: 7 } })).toMatchObject({ action: 'review', reason: 'files' })
        for (const prior of [
            { ...source, provider: 'second_provider' }, { ...source, credit_cost: 1 },
            { ...source, image_profile_id: 'old' }, { ...source, terms: undefined }, { ...source, credit: undefined },
            { ...source, terms: { ...source.terms!, profile_version: 2 } },
            { ...source, terms: { ...source.terms!, offering_revision: 'b'.repeat(64) } },
            { ...source, credit: { ...source.credit!, source: 'promotional' as const } },
            { ...source, credential_mode: 'user_byok' as const, credit_cost: 0 },
            { ...source, references_used: [] },
        ]) expect(quickSceneOptions({ ...plan, source: prior }).action).toBe('review')
        expect(quickSceneOptions({ ...plan, balance: { ...balance, included_available: 1 } })).toMatchObject({ action: 'review', reason: 'funding' })
        for (const state of [{ balance: null }, { allowed: false }, { saving: true }, { stale: true }, { failed: true }]) {
            expect(quickSceneOptions({ ...plan, ...state })).toMatchObject({ action: 'block', options: null })
        }
        expect(quickSceneOptions({ ...plan, profile: undefined, balance: null,
            failure: { requestId: 'lost', error: { category: 'request', detail: '' } } }))
            .toEqual({ action: 'recover', requestId: 'lost', options: null })
    })

    it('never substitutes the text tariff when the reference price is missing or disagrees with the account', () => {
        const balance = creditFixture()
        const price = balance.prices.images[gptProfile.model_id]
        for (const reference of [undefined, 1, 0, 4]) {
            price.reference_scene = reference
            expect(sceneOptions(gptProfile, balance, undefined, chatVisual, 'mara')).toBeNull()
            expect(sceneOptions(gptProfile, balance, undefined, chatVisual, null)?.maxCredits).toBe(1)
        }
        expect(sceneOptions(gptProfile, { ...creditFixture(), mode: 'paused' }, undefined, chatVisual, 'mara')).toBeNull()
    })

    it('keeps a personal profile on its own key even when the same model has a platform price', () => {
        const personal = { ...personalProfile, model_id: gptProfile.model_id, supports_character_reference: true,
            reference_scene_credits: 0 }
        expect(sceneOptions(personal, creditFixture(), undefined, chatVisual, 'mara')).toMatchObject({
            provider: 'fal', maxCredits: 0, subject: { card_id: 'mara', revision: 1 },
        })
        expect(quickSceneOptions({ profile: personal, balance: creditFixture(), selection: chatVisual, source }).action).toBe('review')
    })
})
