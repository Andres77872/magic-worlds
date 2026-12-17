import type { TFunction } from 'i18next'
import type { CreditBalance } from '@/shared/types/credits.types'
import type { ImageProfile } from '@/shared/types/imageProfile.types'

export function imageTariff(balance: CreditBalance, profile: ImageProfile) {
    if (profile.credential_mode === 'user_byok') return { scene: 0, square: 0, portrait: 0, landscape: 0 }
    if (Object.keys(profile.provider_options).length ||
        Object.entries(profile.settings).some(([key, value]) => key !== 'quality' || value !== 'low')) return null
    return balance.prices.images[profile.model_id] ?? null
}

export function cardPrice(balance: CreditBalance, profile: ImageProfile, cardType: string) {
    const price = imageTariff(balance, profile)
    return cardType === 'world' ? price?.landscape : cardType === 'item' ? price?.square : price?.portrait
}

export function imagePriceText(balance: CreditBalance | null, profile: ImageProfile, t: TFunction) {
    if (!balance) return t('accountCredits.unavailable')
    const tariff = imageTariff(balance, profile)
    if (!tariff) return t('accountCredits.unavailable')
    const values = [tariff.landscape, tariff.portrait, tariff.square]
    const card = Math.min(...values) === Math.max(...values) ? tariff.portrait : `${Math.min(...values)}–${Math.max(...values)}`
    return t('accountCredits.imagePrice', { scene: tariff.scene, card })
}
