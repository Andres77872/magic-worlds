import { canUseInputs, cardRatio, matchesMediaOffer } from '@/shared/ai/mediaOffers'
import type { CreditBalance, MediaQuote } from '@/shared/types/credits.types'
import type { ImageProfile } from '@/shared/types/imageProfile.types'

export function imageTariff(balance: CreditBalance, profile: ImageProfile): CreditBalance['prices']['images'][string] | null {
    if (profile.credential_mode === 'user_byok') return { scene: 0, square: 0, portrait: 0, landscape: 0 }
    const key = profile.offer?.price_key
    if (!key) return null
    return Object.prototype.hasOwnProperty.call(balance.prices.images, key) ? balance.prices.images[key] : null
}

// A personal profile publishes no offer. Only fal takes images on a personal key, and it accepts 16 inputs,
// the edit source included. The server applies the same limit.
const PERSONAL_INPUT_LIMIT = 16
export function imageInputLimit(profile?: ImageProfile) {
    return !profile || profile.credential_mode === 'user_byok' ? PERSONAL_INPUT_LIMIT : profile.offer?.inputs?.max_inputs ?? 0
}

/** A reference or edit is billed against the catalog's input model, including in Studio. */
export function imageQuoteMatches(profile: ImageProfile | undefined, count: number, quote: MediaQuote) {
    if (!profile || profile.credential_mode !== quote.payer) return false
    if (profile.credential_mode === 'user_byok') return true
    if (!profile.offer) return false
    const model = count ? profile.offer.inputs?.model_id : profile.model_id
    return !!model && matchesMediaOffer(quote, profile.offer, model)
}

export function referenceScenePrice(balance: CreditBalance | null, profile: ImageProfile, count = 1) {
    if (!Number.isSafeInteger(count) || count < 1 || count > imageInputLimit(profile)) return undefined
    if (!canUseInputs(profile, 'scene_reference')) return undefined
    if (profile.credential_mode === 'user_byok') return profile.reference_scene_credits === 0 ? 0 : undefined
    const tariff = balance && imageTariff(balance, profile)
    if (!tariff?.reference_scene || tariff.reference_scene !== profile.reference_scene_credits) return undefined
    return count === 1 ? tariff.reference_scene : tariff.reference_prices?.scene[count - 1]
}

export function cardPrice(balance: CreditBalance, profile: ImageProfile, cardType: string,
                          studio?: { ratio: '3:4' | '1:1' | '16:9'; referenceCount: number; mode?: 'create' | 'edit' }) {
    const price = imageTariff(balance, profile)
    if (!studio?.referenceCount && profile.offer?.uses.card_image_generation.executable === false) return
    const ratio = studio?.ratio ?? cardRatio(cardType)
    if (studio && cardType !== 'character') return
    if (!studio || studio.referenceCount === 0) return ratio === '16:9' ? price?.landscape : ratio === '1:1' ? price?.square : price?.portrait
    const { referenceCount } = studio
    if (!Number.isSafeInteger(referenceCount) || referenceCount < 0 || referenceCount > imageInputLimit(profile)) return
    if (!canUseInputs(profile, studio.mode === 'edit' ? 'image_edit' : 'card_reference')) return
    if (profile.credential_mode === 'user_byok') return 0
    return price?.reference_prices?.[ratio][referenceCount - 1]
}

export type SceneSurface = 'character' | 'adventure'
