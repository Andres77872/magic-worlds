import { useLayoutEffect, useRef, useState } from 'react'
import { useWorkspace } from '@/app/hooks/useWorkspace'
import type { MediaQuote } from '@/shared/types/credits.types'
import { useCredits } from '@/features/credits/context'
import { cardPrice, imageInputLimit, imageQuoteMatches } from '@/features/credits/imagePrice'
import { useMediaQuote } from '@/features/credits/useMediaQuote'
import { authSession } from '@/infrastructure/api/authSession'
import type { ImageJobPublicResponse } from '@/infrastructure/api'
import { imageModels } from '@/shared/ai/imageModels'
import { canUseInputs, cardRatio } from '@/shared/ai/mediaOffers'
import type { CardPortraitRequest } from '@/shared/types/media.types'
import type { ImageGenerationSelection, useImageGenerationProfile } from './useImageGenerationProfile'
import { portraitRefusal, submitPortrait, type PortraitApi, type PortraitAttempt } from './portraitSubmission'

type Profile = ReturnType<typeof useImageGenerationProfile>
type Run = Parameters<Profile['request']>[0]

interface ActiveEditor {
    editor: string
    controller?: AbortController
}

interface Order {
    api: PortraitApi | null
    workspaceId?: string | null
    profile: Profile
    body: Omit<CardPortraitRequest, 'credentials' | 'image_profile_id' | 'aspect_ratio'>
    studio?: {
        ratio: '3:4' | '1:1' | '16:9'
        count: number
        refresh: number
        retry?: PortraitAttempt
        setRetry: (attempt?: PortraitAttempt) => void
    }
}

/** Both editors share the same quote, explicit builtin consent and recovery path.
 * Only pricing inputs go to the quote service. Card contents stay local until consent. */
export function usePortraitOrder({ api, workspaceId, profile, body, studio }: Order) {
    const { balance, failed, reload } = useCredits()
    const workspace = useWorkspace()
    const target = workspaceId ?? workspace.selectedWorkspaceId
    const owner = authSession.getSnapshot()
    const scope = JSON.stringify([owner.accountKey, owner.authEpoch, profile.sessionEpoch, target, workspaceId ? null : workspace.workspaceEpoch])
    const selected = profile.selected
    const offer = selected?.offer
    const count = studio?.count ?? 0
    const ratio = studio?.ratio ?? cardRatio(body.card_type)
    const mode = body.studio?.mode
    const unsupported = count > 0 && !!selected && !canUseInputs(selected, mode === 'edit' ? 'image_edit' : 'card_reference')
    const overLimit = !unsupported && count > imageInputLimit(selected)
    const amount = selected && balance && !unsupported && !overLimit
        ? cardPrice(balance, selected, body.card_type, studio && { ratio, referenceCount: count, mode }) : undefined
    const [refresh, setRefresh] = useState(0)
    const preview = useMediaQuote(selected && !profile.blocked && amount != null ? {
        activity: 'card_image_generation', card_type: body.card_type, profile_id: selected.profile_id,
        expected_row_version: selected.row_version,
        ...(mode && { aspect_ratio: ratio, studio_mode: mode }),
        ...(offer && { expected_offering_revision: offer.offering_revision }),
        ...(count > 0 && { reference_count: count, with_character_reference: true }),
    } : null, amount, refresh + (studio?.refresh ?? 0), undefined, scope)
    const estimate = preview.quote && !imageQuoteMatches(selected, count, preview.quote) ? { changed: true } : preview
    const unavailable = failed || balance?.mode === 'paused' || profile.blocked || profile.failed
        || (profile.loaded && (!selected || (!!balance && amount == null)))
    const unavailableChoice = profile.chosen ?? profile.problem?.profile_id
    const problem = profile.blocked && profile.known.find(row => row.profile_id === unavailableChoice)?.offer?.uses.card_image_generation.reason
    const reason = problem ? 'aiModels.selection.' + problem
        : profile.loaded && !selected && profile.chosen ? 'imageProfiles.errors.IMAGE_PROFILE_UNAVAILABLE'
        : overLimit ? 'llmProfiles.recovery.VISUAL_REFERENCE_LIMIT'
        : unsupported ? mode === 'edit' ? 'charaStudio.unsupportedEdit' : 'charaStudio.unsupported'
        : profile.blocked && profile.problem ? 'imageProfiles.portrait.choose'
        : unavailable ? 'accountCredits.unavailable' : undefined

    const [local, setLocal] = useState<PortraitAttempt>()
    const retry = studio ? studio.retry : local
    const remember = studio?.setRetry ?? setLocal
    const text = (value?: string | null) => value?.trim() ? (offer ? value : value.trim()) : undefined
    // The same allowlist supplies the review and the order. Never spread a card or editor state into a request.
    const draft = {
        card_type: body.card_type, card_id: body.card_id, name: body.name.trim(),
        description: text(body.description), subtype: text(body.subtype), extra_direction: text(body.extra_direction),
        category: offer && body.category ? body.category.map(({ name, description, attributes }) =>
            ({ name, description: description ?? '', attributes })) : body.category,
        ...(body.studio && { studio: body.studio }),
        ...((studio || offer) && { aspect_ratio: ratio }),
    }
    const identity = JSON.stringify([scope, draft, selected?.profile_id ?? profile.chosen, selected?.row_version, offer?.offering_revision])
    const previous = retry?.identity === identity ? retry : undefined
    const recovering = !!previous && !previous.reviewAgain && (!!offer || !!previous.jobId)
    const requiresQuote = !!offer || !!studio
    const blocked = !recovering && (failed || balance?.mode === 'paused' || profile.blocked || !!estimate.refusal
        || !!(profile.chosen && !selected) || !!(balance && selected && amount == null)
        || (requiresQuote && (!api || !selected || unavailable || !estimate.quote)))
    const [review, setReview] = useState<{ identity: string; choice: string | null; quote: MediaQuote }>()
    const valid = !blocked && !!offer && !!estimate.quote && review?.identity === identity
        && review.choice === profile.chosen && review.quote === estimate.quote

    const editor = JSON.stringify([scope, body.card_type, body.card_id])
    const active = useRef<ActiveEditor | null>(null)
    useLayoutEffect(() => {
        const session: ActiveEditor = { editor }
        active.current = session
        return () => {
            active.current = null
            session.controller?.abort()
        }
    }, [editor])
    const captured = workspace.capture()
    const current = () => active.current?.editor === editor && authSession.isCurrent(owner)
        && (workspaceId || !captured ? true : workspace.isCurrent(captured))
        && imageModels.getSnapshot().sessionEpoch === profile.sessionEpoch

    function refreshPrice() {
        setRefresh(n => n + 1)
        reload()
        profile.reload()
    }

    function begin(run: Run) {
        if (blocked || !current()) return
        if (recovering) run({ image_profile_id: selected?.profile_id })
        else if (!offer) profile.request(run)
        else if (estimate.quote) setReview({ identity, choice: profile.chosen, quote: estimate.quote })
    }

    function confirm(run: Run) {
        if (!valid || !current() || !selected) return
        setReview(undefined)
        if (estimate.validUntil != null && Date.now() >= estimate.validUntil) {
            refreshPrice()
            return
        }
        run({ image_profile_id: selected.profile_id })
    }

    async function submit(selection: ImageGenerationSelection, controller: AbortController, onStage: (status: ImageJobPublicResponse['status']) => void) {
        const session = active.current
        if (!api || !session || session.controller || !current() || blocked || (offer && !recovering && !valid)) return
        if (requiresQuote && selection.image_profile_id !== selected?.profile_id) return
        const priced = selected && selection.image_profile_id === selected.profile_id && amount != null
        if (offer && !recovering && !priced) return
        session.controller = controller
        try {
            return await submitPortrait({
                api, identity, previous, published: !!offer, workspaceId: target, current, signal: controller.signal, onStage,
                body: { ...draft, ...selection },
                price: priced ? {
                    maxCredits: amount, imageProfileVersion: selected.row_version,
                    ...(offer && { offeringRevision: offer.offering_revision, referenceCount: count }),
                } : undefined,
                remember: attempt => { if (current() && (offer || studio)) remember(attempt) },
            })
        } catch (error) {
            if (current() && requiresQuote && portraitRefusal(error)) refreshPrice()
            throw error
        } finally {
            session.controller = undefined
        }
    }

    return {
        amount, estimate, reason, unavailable, unsupported, overLimit, blocked, begin, submit, recovering, previous,
        refreshPrice, current,
        review: review === undefined ? undefined : {
            valid, body: draft, ratio, count, selected, estimate, confirm, cancel: () => setReview(undefined),
        },
    }
}
