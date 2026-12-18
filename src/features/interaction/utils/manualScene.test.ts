import { describe, expect, it } from 'vitest'
import { creditFixture } from '@/features/credits/credit.fixtures'
import { gptProfile, personalProfile } from '@/features/imageProfiles/imageProfileFixtures'
import type { ChatImageGeneration } from '@/shared'
import { chatVisual } from '@/test/fixtures/characterVisual'
import { quickSceneOptions, sceneOptions } from './manualScene'

const source: ChatImageGeneration = {
    job_id: 'harbor', status: 'completed', trigger: 'regenerate', assets: [], operation: 'reference_to_image',
    references_used: chatVisual.references, image_profile_id: gptProfile.profile_id, credential_mode: 'platform', credit_cost: 2,
}

describe('manual scene pricing', () => {
    it('reuses the selected asset and current room revision at the displayed platform cost', () => {
        const next = { ...chatVisual, revision: 7 }
        expect(quickSceneOptions(gptProfile, creditFixture(), next, source)).toEqual({
            imageProfileId: gptProfile.profile_id, profileVersion: 1, maxCredits: 2, sourceJobId: 'harbor',
            subject: { card_id: 'mara', revision: 7 },
        })
    })

    it('reopens details for a new reference, changed price, different profile or payer, and additional funds', () => {
        const balance = creditFixture()
        const changed = { ...chatVisual, references: [{ ...chatVisual.references[0], asset_id: 'other' }] }
        expect(quickSceneOptions(gptProfile, balance, changed, source)).toBeNull()
        for (const prior of [
            { ...source, credit_cost: 1 },
            { ...source, image_profile_id: 'old' },
            { ...source, credential_mode: 'user_byok' as const, credit_cost: 0 },
            { ...source, references_used: [] },
        ]) expect(quickSceneOptions(gptProfile, balance, chatVisual, prior)).toBeNull()
        expect(quickSceneOptions(gptProfile, { ...balance, included_available: 1 }, chatVisual, source)).toBeNull()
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
        expect(quickSceneOptions(personal, creditFixture(), chatVisual, source)).toBeNull()
    })
})
