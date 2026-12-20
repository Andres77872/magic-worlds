import type { ChatImageGeneration, ChatImageRegenerateOptions, ImageProfile, SceneReference, SceneSubject, VisualSelection } from '@/shared'
import type { CreditBalance, MediaQuoteRequest } from '@/shared/types/credits.types'
import type { ChatImageStartFailure } from './chatImageStore'
import { canUseImage } from '@/shared/ai/mediaOffers'
import { imageInputLimit, imageTariff, referenceScenePrice } from '@/features/credits/imagePrice'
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

/** The provider always gets each visible identity first. The metadata agent
 * may also choose one expression and one pose per person. Quote the largest
 * supported combination up front and let the server settle the actual subset. */
export function automaticReferenceLimit(selection: VisualSelection, profile: ImageProfile) {
    let count = new Set(selection.references.map(ref => ref.asset_id)).size
    for (const ref of selection.references) {
        for (const kind of ['expressions', 'poses']) {
            if (ref.views?.some(view => view.kind === kind && view.cells?.length)) count++
        }
    }
    return Math.min(count, imageInputLimit(profile))
}

/** Compare media and crop coordinates, independent of JSON property order. */
export function sameSceneReferences(before: VisualSelection | undefined, now: VisualSelection) {
    if (!before || before.references.length !== now.references.length) return false
    const project = (ref: SceneReference) => (ref.views ?? []).map(view => [
        view.asset_id, view.kind, view.reference_labels ?? [],
        (view.cells ?? []).map(cell => [cell.x, cell.y, cell.width, cell.height]),
    ])
    return before.references.every(ref => now.references.some(candidate => candidate.card_id === ref.card_id &&
        candidate.asset_id === ref.asset_id && candidate.role === ref.role &&
        JSON.stringify(project(candidate)) === JSON.stringify(project(ref))))
}

export type SceneBlock = 'permission' | 'profile' | 'balance' | 'saving' | 'stale' | 'references' | 'limit' | 'tariff'
export type SceneReview = 'new' | 'removed' | 'files' | 'selection' | 'price' | 'funding' | 'unknown' | 'retry'
type Prepared = ChatImageRegenerateOptions & { imageProfileId: string; profileVersion: number; maxCredits: number }

export type SceneDecision =
    | { action: 'execute'; options: Prepared }
    | { action: 'review'; reason: SceneReview; options: Prepared }
    | { action: 'recover'; requestId: string; options: null }
    | { action: 'block'; reason: SceneBlock; options: null }

interface Preparation {
    profile?: ImageProfile
    balance: CreditBalance | null
    selection?: VisualSelection
    /** Omitted in adventures. A room may still be loading in a character chat. */
    allowReferences?: boolean
    source?: ChatImageGeneration | null
    failure?: Pick<ChatImageStartFailure, 'requestId' | 'retry' | 'error'>
    chosen?: SceneSubject[]
    automaticLimit?: number
    prompt?: string
    allowed?: boolean
    saving?: boolean
    stale?: boolean
    failed?: boolean
}

export const sceneSubjects = (options?: ChatImageRegenerateOptions) =>
    options?.subjects ?? (options?.subject ? [options.subject] : [])

function priceScene(profile: ImageProfile, balance: CreditBalance | null, count: number) {
    if (!balance || balance.mode !== 'active') return
    if (count) return referenceScenePrice(balance, profile, count)
    return imageTariff(balance, profile)?.scene
}

/** One preparation for the shortcut, the editor, recovery and the optional
 * scene. A review carries the new terms for display, never implicit consent. */
export function prepareScene(input: Preparation): SceneDecision {
    const { profile, balance, source, selection, failure } = input
    if (failure?.requestId) return { action: 'recover', requestId: failure.requestId, options: null }
    const block = (reason: SceneBlock): SceneDecision => ({ action: 'block', reason, options: null })
    if (input.allowed === false) return block('permission')
    if (input.saving) return block('saving')
    if (input.stale) return block('stale')
    if (!profile || !canUseImage(profile, 'image_generation')) return block('profile')
    if (input.failed || !balance || balance.mode !== 'active') return block('balance')

    const retry = failure?.retry
    const used = source?.references_used
    const previous = retry ? sceneSubjects(retry) : subjectsFromReferences(used ?? [], selection)
    const selected = input.chosen ?? previous
    const compatible = input.allowReferences !== false && supportsReference(profile)
    const subjects = compatible ? selected : []
    const identities = inputCount(selection, subjects)
    if (identities == null) return block('references')
    const count = input.automaticLimit ?? identities
    if (count > imageInputLimit(profile)) return block('limit')
    const personal = profile.credential_mode === 'user_byok'
    const price = priceScene(profile, balance, count)
    if (price == null || !Number.isSafeInteger(price) || (personal ? price !== 0 : price <= 0)) return block('tariff')
    const sourceJobId = retry?.sourceJobId ?? source?.job_id
    const prompt = input.prompt ?? retry?.prompt
    const options: Prepared = {
        imageProfileId: profile.profile_id, profileVersion: profile.row_version, maxCredits: price,
        ...(personal ? { provider: profile.provider } : {}),
        ...(profile.offer && { offeringRevision: profile.offer.offering_revision, referenceCount: count }),
        ...(sourceJobId ? { sourceJobId } : {}),
        ...(prompt?.trim() ? { prompt: prompt.trim() } : {}),
        ...(subjects.length > 1 ? { subjects } : subjects.length ? { subject: subjects[0] } : {}),
    }
    const review = (reason: SceneReview): SceneDecision => ({ action: 'review', reason, options })
    if (!count && (previous.length || selected.length || source?.operation === 'reference_to_image')) return review('removed')
    if (!personal && price > balance.included_available) return review('funding')
    if (failure) {
        // A known refusal is not a receipt. Keep the text and valid inputs,
        // but re-evaluate the current profile before any further dispatch.
        if (!retry || !sameScene(retry, options) || failure.error.code) return review('retry')
        return { action: 'execute', options }
    }
    if (!source) return review('new')
    if (source.credential_mode !== profile.credential_mode || source.provider !== profile.provider
        || source.image_profile_id !== profile.profile_id || source.model !== profile.model_id) return review('selection')
    if (source.credit_cost == null) return review('unknown')
    if (source.credit_cost !== price) return review('price')
    if (!used || !source.operation || !source.prompt) return review('unknown')
    if (JSON.stringify(previous) !== JSON.stringify(subjects)
        || (!used.length && compatible && selection?.references.length)) return review('files')
    if (!personal) {
        const { terms, credit } = source
        if (!terms || !credit || !profile.offer) return review('unknown')
        if (credit.source !== 'included') return review('funding')
        if (terms.profile_version !== options.profileVersion || terms.offering_revision !== options.offeringRevision
            || terms.effective_model !== (count ? profile.offer.inputs?.model_id : profile.model_id)) return review('selection')
        if (terms.reference_count !== count || terms.visual_revision !== (count ? selection?.revision : null)) return review('files')
        // The original estimate is not evidence that a previous attempt cost this much.
        if (source.status !== 'completed' || credit.status !== 'settled' || credit.refunded_credits
            || credit.net_credits !== price) return review('retry')
    }
    return { action: 'execute', options }
}

/** Only the explicit choice is priced. Never drop input files on a request to prepare them. */
export function sceneOptions(profile: ImageProfile, balance: CreditBalance | null, sourceJobId?: string,
                             selection?: VisualSelection, chosen?: string | SceneSubject[] | null): ChatImageRegenerateOptions | null {
    const subjects = Array.isArray(chosen) ? chosen : chosen && selection ? [{ card_id: chosen, revision: selection.revision }] : []
    if (chosen && !Array.isArray(chosen) && !selection || subjects.length && !supportsReference(profile)) return null
    const { options } = prepareScene({ profile, balance, selection, chosen: subjects })
    return options && sourceJobId ? { ...options, sourceJobId } : options
}

export function quickSceneOptions(input: Omit<Preparation, 'chosen' | 'prompt'>) {
    return prepareScene(input)
}

export function sceneQuote(options: ChatImageRegenerateOptions, count = options.referenceCount ?? 0): MediaQuoteRequest | null {
    if (!options.imageProfileId || !options.profileVersion || !(count || options.offeringRevision)) return null
    return {
        activity: 'image_generation', profile_id: options.imageProfileId, expected_row_version: options.profileVersion,
        ...(options.offeringRevision && { expected_offering_revision: options.offeringRevision }),
        ...(count && { with_character_reference: true as const }),
        ...(count && (count > 1 || options.offeringRevision) ? { reference_count: count } : {}),
    }
}

export function sameScene(left: ChatImageRegenerateOptions, right: ChatImageRegenerateOptions): boolean {
    return left.sourceJobId === right.sourceJobId && left.prompt?.trim() === right.prompt?.trim()
        && left.imageProfileId === right.imageProfileId && left.profileVersion === right.profileVersion
        && left.offeringRevision === right.offeringRevision && left.referenceCount === right.referenceCount
        && left.provider === right.provider && left.maxCredits === right.maxCredits
        && JSON.stringify(sceneSubjects(left)) === JSON.stringify(sceneSubjects(right))
}
