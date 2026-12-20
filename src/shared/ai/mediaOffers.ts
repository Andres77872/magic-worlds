/** Decisions a picker can make from the authorized rows, without another request. */
import { builtinSelection, type SelectionStatus } from './builtinSelection'
import type { CreditBalance, MediaQuote } from '@/shared/types/credits.types'
import type { Offer } from '@/shared/types/builtinSelection.types'
import type { ImageProfile, PersonalImageProvider } from '@/shared/types/imageProfile.types'
import type { ThemeSongModel } from '@/shared/types/media.types'

/** Personal destinations remain opt-in. A new builtin provider is never enough. */
const personalProviders: ReadonlySet<string> = new Set<PersonalImageProvider>(['fal', 'openrouter'])
export const acceptsPersonalImageKey = (provider: string): provider is PersonalImageProvider =>
    personalProviders.has(provider)

/** The ratio used by the server for a card without an explicit Studio size. */
export function cardRatio(cardType: string) {
    return cardType === 'world' ? '16:9' : cardType === 'item' ? '1:1' : '3:4'
}

/** A shared provider can expose several models, including an edit variant. */
export function matchesMediaOffer(quote: MediaQuote, offer: Offer, model = offer.model_id) {
    return quote.payer === offer.payer && quote.basis?.offering_revision === offer.offering_revision
        && quote.basis.effective_model === model
}

type ImageUse = 'image_generation' | 'card_image_generation'

export function builtinImageChoice(profile: ImageProfile, use: ImageUse, state: SelectionStatus & {
    pick?: string | null; origin?: string
} = {}) {
    if (profile.scope !== 'system' || profile.credential_mode !== 'platform') return null
    const decision = profile.offer?.uses[use]
    const legacy = use !== 'image_generation' || profile.provider === 'fal'
    const active = profile.status === 'active' && profile.available
    return builtinSelection({
        ...state, use, reference: { kind: 'image', profileId: profile.profile_id, version: profile.row_version },
        pick: state.pick, origin: state.origin ?? null, offer: profile.offer, provider: profile.provider,
        selectable: active && (decision?.selectable ?? legacy), executable: active && (decision?.executable ?? legacy),
        problem: decision?.reason ?? (!active ? 'model_unavailable' : !decision && !legacy ? 'unsupported_use' : null),
    })
}

export function canUseImage(profile: ImageProfile, use: ImageUse) {
    if (profile.scope === 'system') return builtinImageChoice(profile, use)?.executable === true
    return !profile.offer && profile.available && profile.status === 'active'
        && (use !== 'image_generation' || profile.provider === 'fal')
}

type ImageInputUse = 'scene_reference' | 'card_reference' | 'image_edit' | 'markup'

/** Null means the catalog explicitly offers text only. Only earlier catalogs
 * and personal profiles lack the inputs field and need the old contract. */
export function canUseInputs(profile: ImageProfile | undefined, use: ImageInputUse): boolean {
    if (!profile) return false
    const inputs = profile.offer?.inputs
    if (inputs !== undefined) return !!inputs?.[use].executable && profile.scope === 'system'
        && profile.credential_mode === 'platform' && profile.status === 'active' && profile.available
    if (profile.provider !== 'fal') return false
    if (use === 'markup') return !!profile.supports_markup
    return use === 'scene_reference' ? !!profile.supports_character_reference : !!profile.supports_image_edit
}

/** A tariff for another length does not price this offer. */
export function musicTariff(model: ThemeSongModel | undefined, balance: CreditBalance | null) {
    if (!model || !balance) return undefined
    const price = balance.prices.songs[model.alias]
    return price?.credits && (!model.offer || price.seconds === model.offer.duration_seconds) ? price : undefined
}

export function musicProblem(model: ThemeSongModel | undefined, balance?: CreditBalance | null) {
    return model?.offer?.uses.theme_song_generation.reason ?? model?.unavailable_reason
        ?? (balance && model && !musicTariff(model, balance) ? 'tariff_unavailable' : undefined)
}
