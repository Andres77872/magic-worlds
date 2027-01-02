import { fixtureContext } from '@/features/credits/credit.fixtures'
import { cardPrice, imageTariff, referenceScenePrice } from '@/features/credits/imagePrice'
import { rootList, userList } from '@/features/imageProfiles/imageProfileFixtures'
import { musicModelList } from '@/features/musicModels/musicModelFixtures'
import type { MediaQuote, MediaQuoteRequest } from '@/shared/types/credits.types'
import { referenceQuote } from './characterVisual'

/** The API's price preview for the fixture models: the account's tariff, tied to the offer that was asked about. */
export function mediaQuote(request: MediaQuoteRequest, balance = fixtureContext.balance,
    profiles = [...userList.items, ...rootList.items]): MediaQuote {
    const answer = (credits: number | null | undefined, revision?: string, model?: string): MediaQuote => ({
        ...referenceQuote(credits ?? 0), operation: request.activity, policy_hash: balance.policy_hash,
        activation_revision: balance.activation_revision, account_sequence: balance.account_sequence,
        ...(revision && { basis: { offering_revision: revision, effective_model: model } }),
    })
    if (request.activity === 'theme_song_generation') {
        const { offer } = musicModelList.models.find(model => model.alias === request.model_alias)!
        return answer(balance.prices.songs[request.model_alias]?.credits, offer.offering_revision, offer.model_id)
    }
    const profile = profiles.find(item => item.profile_id === request.profile_id)!
    const count = request.reference_count ?? 0
    const credits = request.activity === 'image_generation'
        ? count ? referenceScenePrice(balance, profile, count) : imageTariff(balance, profile)?.scene
        : cardPrice(balance, profile, request.card_type, request.studio_mode && {
            ratio: request.aspect_ratio as '3:4', referenceCount: count, mode: request.studio_mode })
    return answer(credits, profile.offer?.offering_revision, count ? profile.offer?.inputs?.model_id : profile.model_id)
}
