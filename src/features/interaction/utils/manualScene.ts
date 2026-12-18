import type { ChatImageGeneration, ChatImageRegenerateOptions, ImageProfile, SceneReference, SceneSubject, VisualSelection } from '@/shared'
import type { CreditBalance } from '@/shared/types/credits.types'
import { imageTariff, referenceScenePrice } from '@/features/credits/imagePrice'
import { supportsReference } from '@/features/imageProfiles/imageProfileModel'

/** Manual scenes use the current profile even when automatic illustrations are off. */
export function sceneProfile(profiles: readonly ImageProfile[], picked: string | null, fallback: string | null) {
    return profiles.find(p => p.profile_id === (picked ?? fallback))
}

/** An unavailable original or view always requires another decision. Never use
 * a new primary or bill text silently for a previously visual request. */
export function subjectsFromReferences(used: SceneReference[], selection?: VisualSelection): SceneSubject[] {
    return used.map(ref => {
        const pinned = selection?.references.find(item => item.card_id === ref.card_id)
        return { card_id: ref.card_id, revision: selection?.revision ?? 0,
            ...(pinned?.asset_id !== ref.asset_id && { variant_asset_id: ref.asset_id }),
            ...(ref.expression && { expression: ref.expression }), ...(ref.pose && { pose: ref.pose }) }
    })
}

/** Same key as the server's plan. The same file may be both a face and a
 * posture, but a repeated crop is a single provider input. */
export function inputCount(selection: VisualSelection | undefined, subjects: SceneSubject[]) {
    const unique = new Set<string>()
    const seen = new Set<string>()
    for (const choice of subjects) {
        const pinned = selection?.references.find(r => r.card_id === choice.card_id)
        if (!pinned || choice.revision !== selection?.revision || seen.has(choice.card_id)) return null
        seen.add(choice.card_id)
        const id = choice.variant_asset_id ?? pinned.asset_id
        if (id !== pinned.asset_id && !pinned.views?.some(v => v.asset_id === id && !v.cells?.length)) return null
        unique.add(id)
        for (const key of ['expression', 'pose'] as const) {
            const view = choice[key]
            if (!view) continue
            const sheet = pinned.views?.find(item => item.asset_id === view.asset_id && item.kind === (key === 'pose' ? 'poses' : 'expressions'))
            const cell = sheet?.cells?.[view.position - 1]
            if (!cell) return null
            unique.add(JSON.stringify([view.asset_id, cell.x, cell.y, cell.width, cell.height]))
        }
    }
    return unique.size
}

export function sceneOptions(profile: ImageProfile, balance: CreditBalance | null, sourceJobId?: string,
                             selection?: VisualSelection, chosen?: string | SceneSubject[] | null): ChatImageRegenerateOptions | null {
    const personal = profile.credential_mode === 'user_byok'
    const subjects = Array.isArray(chosen) ? chosen : chosen && selection ? [{ card_id: chosen, revision: selection.revision }] : []
    const count = inputCount(selection, subjects)
    if (count == null || count && !supportsReference(profile)) return null
    const price = count ? referenceScenePrice(balance, profile, count)
        : personal ? 0 : balance ? imageTariff(balance, profile)?.scene : undefined
    if (balance?.mode === 'paused' || price == null || !Number.isSafeInteger(price) || price < 0) return null
    return {
        imageProfileId: profile.profile_id, profileVersion: profile.row_version, maxCredits: price,
        ...(personal ? { provider: profile.provider } : {}),
        ...(sourceJobId ? { sourceJobId } : {}),
        ...(subjects.length > 1 ? { subjects } : subjects.length ? { subject: subjects[0] } : {}),
    }
}

/** A new image or a changed reference deserves a preview before sharing a file with fal. */
export function quickSceneOptions(profile: ImageProfile | undefined, balance: CreditBalance | null,
                                  selection: VisualSelection | undefined, source: ChatImageGeneration) {
    if (!profile || !balance) return null
    const used = source.references_used ?? []
    if (!supportsReference(profile)) return sceneOptions(profile, balance, source.job_id)
    if (supportsReference(profile) && !used.length && selection?.references.length) return null
    const options = sceneOptions(profile, balance, source.job_id, selection, subjectsFromReferences(used, selection))
    // Review a switch of payer, profile or tariff before sending the original
    // again. Extra balances also require the normal explicit consent flow.
    if ((options?.subject || options?.subjects) && (
        source.credential_mode !== profile.credential_mode || source.image_profile_id !== profile.profile_id ||
        source.credit_cost !== options.maxCredits || (options.maxCredits ?? 0) > balance.included_available
    )) return null
    return options
}
