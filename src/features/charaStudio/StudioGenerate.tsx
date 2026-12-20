import { useEffect, useRef, useState, type Ref } from 'react'
import { useTranslation } from 'react-i18next'
import { RefreshCw, WandSparkles } from 'lucide-react'
import type { ImageGenerationSelection, useImageGenerationProfile } from '@/features/imageProfiles/useImageGenerationProfile'
import { PortraitReview } from '@/features/imageProfiles/PortraitReview'
import { builtinPortraitMessage, portraitRefusal, waitingForPortrait } from '@/features/imageProfiles/portraitSubmission'
import { usePortraitOrder } from '@/features/imageProfiles/usePortraitOrder'
import { useCredits } from '@/features/credits/context'
import { MediaCreditHint } from '@/features/credits/MediaCreditHint'
import { llmRecoveryMessage } from '@/features/llmProfiles/llmRecovery'
import type { CardPortraitRequest, StudioRequest } from '@/shared'
import { ImageCrop } from './ImageCanvas'
import { Button, Callout, Icon } from '@/ui/primitives'
import { figureNumberKey, studioImages, type Ratio, type StudioProps } from './studioModel'
import type { Attempt } from './editorDraft'

export type StudioProfile = ReturnType<typeof useImageGenerationProfile>
interface Props {
    buttonRef?: Ref<HTMLButtonElement>
    studio: StudioProps
    profile: StudioProfile
    request: StudioRequest
    ratio: Ratio
    instruction: string
    actionLabel?: string
    previewAttempt?: number
    disabled: boolean
    onBusy: (running: boolean) => void
    onComplete: (id: string, spec: StudioRequest) => void
    onName: () => void
    retry?: Attempt
    setRetry: (attempt?: Attempt) => void
}

function ReviewInput({ image, index, kind }: {
    image: ReturnType<typeof studioImages>[number]; index: number; kind: StudioRequest['kind']
}) {
    const { t } = useTranslation()
    const [ratio, setRatio] = useState(1)
    const caption = image.position ? t('charaStudio.' + figureNumberKey(kind), { n: image.position })
        : image.usage === 'identity' ? t('charaStudio.identityRef')
        : image.usage === 'style' ? t('charaStudio.style') : undefined
    return <figure className="w-24 space-y-1 text-center text-caption text-parchment-300">
        <div className="flex size-24 items-center justify-center">
            <div style={{ aspectRatio: ratio }} className={ratio >= 1 ? 'w-full' : 'h-full'}>
                <ImageCrop id={image.asset_id} cell={image.cell} className="size-full rounded-md" onRatio={setRatio}
                    alt={t('imageProfiles.portrait.input', { number: index + 1 })} />
            </div>
        </div>
        {caption && <figcaption>{caption}</figcaption>}
    </figure>
}

/** Reopen an accepted job by id. Reuse the admission id after an uncertain response.
 * The retry identity excludes credentials and never leaves this editor. */
export function StudioGenerate({ buttonRef, studio, profile, request, ratio, instruction, actionLabel, previewAttempt = 0, disabled, onBusy, onComplete, onName, retry, setRetry }: Props) {
    const { t } = useTranslation()
    const { reload } = useCredits()
    const { api, workspaceId } = studio.visual
    const selected = profile.selected
    const images = studioImages(request)
    const count = images.length
    const [stage, setStage] = useState<string>()
    const [error, setError] = useState<string>()
    const flight = useRef<AbortController | null>(null)
    const body: CardPortraitRequest = {
        card_type: 'character', card_id: studio.cardId || undefined, name: studio.name, subtype: studio.race,
        description: studio.description, extra_direction: instruction,
        studio: request,
    }
    const order = usePortraitOrder({ api, workspaceId, profile, body, studio: { ratio, count, refresh: previewAttempt, retry, setRetry } })
    const { amount, estimate, reason, unavailable, unsupported, overLimit, previous, recovering } = order
    const blocked = disabled || !!stage || !api || order.blocked
    useEffect(() => () => { flight.current = null }, [])

    function describeFailure(error: unknown, fallback: string) {
        if (selected?.offer) return builtinPortraitMessage(error, t)
        const code = typeof error === 'object' && error !== null && 'code' in error && typeof error.code === 'string'
            ? error.code.toUpperCase() : undefined
        if (error instanceof Error && error.message === 'IMAGE_CREDENTIAL_HTTPS_REQUIRED') return t('imageProfiles.key.httpsRequired')
        if (code === 'PROVIDER_CREDENTIALS_REJECTED' || code === 'PROVIDER_CREDENTIALS_MISSING') {
            if (selected?.credential_mode !== 'user_byok') return t('imageProfiles.errors.IMAGE_PROFILE_UNAVAILABLE')
            profile.forgetKey(selected.provider)
            return code === 'PROVIDER_CREDENTIALS_REJECTED' ? t('imageProfiles.key.rejected')
                : t('imageProfiles.key.title', { provider: t('imageProfiles.providers.' + selected.provider) })
        }
        if (code === 'IMAGE_PROFILE_NOT_FOUND' || code === 'IMAGE_PROFILE_UNAVAILABLE') return t('imageProfiles.errors.' + code)
        return llmRecoveryMessage({ code }, t) ?? fallback
    }

    async function run(selection: ImageGenerationSelection) {
        if (blocked || flight.current) return
        const controller = new AbortController()
        const { signal } = controller
        flight.current = controller
        setError(undefined)
        onBusy(true)
        setStage('starting')
        try {
            const job = await order.submit(selection, controller, setStage)
            if (!job || signal.aborted) return
            const id = job.assets?.[0]?.asset_id
            if (job.status === 'completed' && id) {
                onComplete(id, request)
            } else if (waitingForPortrait(job)) {
                setError(t('charaStudio.stillRunning'))
            } else {
                setError(describeFailure(job.error, t('charaStudio.failed')))
            }
        } catch (cause) {
            if (signal.aborted) return
            setError(describeFailure(cause, t(portraitRefusal(cause) ? 'charaStudio.failed' : 'charaStudio.lost')))
        } finally {
            if (flight.current === controller) {
                flight.current = null
                setStage(undefined)
                onBusy(false)
                if (!signal.aborted) reload()
            }
        }
    }

    const label = previous && !previous.reviewAgain ? 'charaStudio.recover' : request.position ? 'charaStudio.tryChange'
        : request.mode === 'edit' ? 'charaStudio.tryEdit' : 'charaStudio.generate'
    return <div className="space-y-2">
        {!recovering && reason && <p role="status" className="text-label text-amber-500">{t(reason)}</p>}
        {!studio.name.trim() && <Button variant="secondary" size="sm" full onClick={onName}>{t('charaStudio.emptyName')}</Button>}
        <Button ref={buttonRef} variant="arcane" full className="h-auto min-h-11 whitespace-normal" disabled={blocked || !studio.name.trim()} iconLeft={<Icon icon={WandSparkles} size={17} />}
            onClick={() => order.begin(run)}>
            {stage ? t('imageGeneration.stages.' + stage) : !previous && actionLabel ? actionLabel : t(label)}
            {!stage && amount != null && !profile.blocked && !recovering && ' · ' + t('accountCredits.price', { amount })}
        </Button>
        <div aria-live="polite" className="space-y-1 text-caption text-parchment-300">
            {!stage && amount != null && <span>{ratio} · {count ? t('charaStudio.inputCount', { n: count }) : t('charaStudio.textOnly')}</span>}
            {stage ? <p>{t('charaStudio.working')}</p> : !recovering && <MediaCreditHint estimate={estimate} />}
        </div>
        {!recovering && (estimate.changed || unavailable || !!estimate.refusal) && !unsupported && !overLimit &&
            <Button variant="ghost" size="sm" iconLeft={<Icon icon={RefreshCw} size={14} />}
                onClick={order.refreshPrice}>{t('charaStudio.refreshPrice')}</Button>}
        <PortraitReview review={order.review} run={run} disabled={blocked || !studio.name.trim()} inputs={
            <div className="flex flex-wrap gap-2">
                {images.map((image, i) => <ReviewInput key={i} image={image} index={i} kind={request.kind} />)}
            </div>
        } />
        {error && <Callout tone="warning" role="alert">{error}</Callout>}
    </div>
}
