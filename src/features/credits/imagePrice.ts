import type { TFunction } from 'i18next'
import type { CreditBalance } from '@/shared/types/credits.types'
import type { ImageProfile } from '@/shared/types/imageProfile.types'

export function imageTariff(balance: CreditBalance, profile: ImageProfile): CreditBalance['prices']['images'][string] | null {
    if (profile.credential_mode === 'user_byok') return { scene: 0, square: 0, portrait: 0, landscape: 0 }
    if (Object.keys(profile.provider_options).length ||
        Object.entries(profile.settings).some(([key, value]) => key !== 'quality' || value !== 'low')) return null
    return balance.prices.images[profile.model_id] ?? null
}

/** A platform reference needs both an eligible profile and a matching published tariff. */
// fal's limit includes the edit source. The studio library itself has no count limit.
export const MAX_REFERENCE_IMAGES = 16

export function referenceScenePrice(balance: CreditBalance | null, profile: ImageProfile, count = 1) {
    if (!Number.isSafeInteger(count) || count < 1 || count > MAX_REFERENCE_IMAGES) return undefined
    if (profile.provider !== 'fal' || !profile.supports_character_reference) return undefined
    if (profile.credential_mode === 'user_byok') return profile.reference_scene_credits === 0 ? 0 : undefined
    const tariff = balance && imageTariff(balance, profile)
    if (!tariff?.reference_scene || tariff.reference_scene !== profile.reference_scene_credits) return undefined
    return count === 1 ? tariff.reference_scene : tariff.reference_prices?.scene[count - 1]
}

export function cardPrice(balance: CreditBalance, profile: ImageProfile, cardType: string,
                          studio?: { ratio: '3:4' | '1:1' | '16:9'; referenceCount: number }) {
    const price = imageTariff(balance, profile)
    if (!studio) return cardType === 'world' ? price?.landscape : cardType === 'item' ? price?.square : price?.portrait
    const { ratio, referenceCount } = studio
    if (cardType !== 'character' || !Number.isSafeInteger(referenceCount) || referenceCount < 0 || referenceCount > MAX_REFERENCE_IMAGES) return
    if (!referenceCount) return ratio === '16:9' ? price?.landscape : ratio === '1:1' ? price?.square : price?.portrait
    if (!profile.supports_image_edit || profile.provider !== 'fal') return
    if (profile.credential_mode === 'user_byok') return 0
    return price?.reference_prices?.[ratio][referenceCount - 1]
}

export function imagePriceText(balance: CreditBalance | null, profile: ImageProfile, t: TFunction, forCharacterScene = false) {
    if (!balance) return t('accountCredits.unavailable')
    const tariff = imageTariff(balance, profile)
    if (!tariff) return t('accountCredits.unavailable')
    if (forCharacterScene) {
        const reference = referenceScenePrice(balance, profile)
        return reference ? t('accountCredits.imageReferencePrice', { scene: tariff.scene, reference })
            : t('accountCredits.price', { amount: tariff.scene })
    }
    const values = [tariff.landscape, tariff.portrait, tariff.square]
    const card = Math.min(...values) === Math.max(...values) ? tariff.portrait : `${Math.min(...values)}–${Math.max(...values)}`
    return t('accountCredits.imagePrice', { scene: tariff.scene, card })
}
