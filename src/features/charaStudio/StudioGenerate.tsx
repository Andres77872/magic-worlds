import { useEffect, useRef, useState, type Ref } from 'react'
import { useTranslation } from 'react-i18next'
import { RefreshCw, WandSparkles } from 'lucide-react'
import { ApiError, type ImageJobPublicResponse } from '@/infrastructure/api'
import type { ImageGenerationSelection, useImageGenerationProfile } from '@/features/imageProfiles/useImageGenerationProfile'
import { useCredits } from '@/features/credits/context'
import { cardPrice, MAX_REFERENCE_IMAGES } from '@/features/credits/imagePrice'
import { useMediaQuote } from '@/features/credits/useMediaQuote'
import { MediaCreditHint } from '@/features/credits/MediaCreditHint'
import { llmRecoveryMessage } from '@/features/llmProfiles/llmRecovery'
import type { CardPortraitRequest, StudioRequest } from '@/shared'
import { generateUUID } from '@/utils/uuid'
import { Button, Callout, Icon } from '@/ui/primitives'
import { imageCount, type Ratio, type StudioProps } from './studioModel'

export type StudioProfile = ReturnType<typeof useImageGenerationProfile>
interface Props {
    buttonRef?: Ref<HTMLButtonElement>
    studio: StudioProps
    profile: StudioProfile
    request: StudioRequest
    ratio: Ratio
    instruction: string
    disabled: boolean
    onBusy: (running: boolean) => void
    onComplete: (id: string, spec: StudioRequest) => void
    onName: () => void
}

interface Attempt {
    identity: string
    key: string
    jobId?: string
}

/** Reopen an accepted job by id. Reuse the admission id after an uncertain response.
 * The retry identity excludes credentials and never leaves this editor. */
export function StudioGenerate({ buttonRef, studio, profile, request, ratio, instruction, disabled, onBusy, onComplete, onName }: Props) {
    const { t } = useTranslation()
    const { balance, failed, reload } = useCredits()
    const { api } = studio.visual
    const selected = profile.selected
    const count = imageCount(request)
    const unsupported = count > 0 && !!selected && (!selected.supports_image_edit || selected.provider !== 'fal')
    const amount = selected && balance ? cardPrice(balance, selected, 'character', { ratio, referenceCount: count }) : undefined
    const estimate = useMediaQuote(selected && amount != null ? {
        activity: 'card_image_generation', card_type: 'character', profile_id: selected.profile_id,
        expected_row_version: selected.row_version, aspect_ratio: ratio, studio_mode: request.mode,
        ...(count > 0 && { reference_count: count, with_character_reference: true }),
    } : null, amount)
    const [stage, setStage] = useState<string>()
    const [error, setError] = useState<string>()
    const [retry, setRetry] = useState<Attempt>()
    const flight = useRef<AbortController | null>(null)
    const body: CardPortraitRequest = {
        card_type: 'character', card_id: studio.cardId || undefined, name: studio.name.trim(), subtype: studio.race.trim() || undefined,
        description: studio.description.trim() || undefined, extra_direction: instruction.trim() || undefined,
        aspect_ratio: ratio, studio: request, image_profile_id: selected?.profile_id,
    }
    const identity = JSON.stringify([body, selected?.row_version, amount])
    const previous = retry?.identity === identity ? retry : undefined
    const missingProfile = profile.loaded && !selected && !!profile.chosen
    const unavailable = failed || balance?.mode === 'paused' || profile.failed || (profile.loaded && (!selected || amount == null))
    const blocked = disabled || !!stage || !api || !selected || (!previous?.jobId &&
        (unavailable || !estimate.quote || estimate.quote.payer !== selected.credential_mode || !!estimate.refusal || !!estimate.changed))
    useEffect(() => () => { flight.current?.abort() }, [api])

    function describeFailure(error: unknown, fallback: string) {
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
        if (blocked || flight.current || !api || !selected || amount == null || selection.image_profile_id !== selected.profile_id) return
        const attempt: Attempt = previous ? { ...previous } : { key: generateUUID(), identity }
        const controller = new AbortController()
        const { signal } = controller
        flight.current = controller
        setError(undefined)
        onBusy(true)
        setStage('starting')
        try {
            let job: ImageJobPublicResponse = attempt.jobId ? await api.getImageJob(attempt.jobId)
                : await api.generateCardPortrait({ ...body, ...selection }, {
                    signal, requestId: attempt.key, idempotencyKey: attempt.key, maxCredits: amount, imageProfileVersion: selected.row_version,
                })
            if (signal.aborted) return
            attempt.jobId = job.job_id
            if (['pending', 'in_progress', 'mirroring'].includes(job.status)) {
                setStage(job.status)
                job = await api.waitForImageJob(job.job_id, { signal, onUpdate: update => {
                    if (!signal.aborted && ['pending', 'in_progress', 'mirroring'].includes(update.status)) setStage(update.status)
                } })
            }
            if (signal.aborted) return
            const id = job.assets?.[0]?.asset_id
            if (job.status === 'completed' && id) {
                setRetry(undefined)
                onComplete(id, request)
            } else if (['pending', 'in_progress', 'mirroring'].includes(job.status)) {
                setRetry(attempt)
                setError(t('charaStudio.stillRunning'))
            } else {
                setRetry(undefined)
                setError(describeFailure(job.error, t('charaStudio.failed')))
            }
        } catch (cause) {
            if (signal.aborted) return
            const refused = cause instanceof ApiError && cause.status >= 400 && cause.status < 500 && cause.status !== 408
            setRetry(refused ? undefined : attempt)
            if (refused) void profile.reload()
            setError(describeFailure(cause, t(refused ? 'charaStudio.failed' : 'charaStudio.lost')))
        } finally {
            if (!signal.aborted) {
                flight.current = null
                setStage(undefined)
                onBusy(false)
                reload()
            }
        }
    }

    const label = previous ? 'charaStudio.recover' : request.position ? 'charaStudio.tryChange'
        : request.mode === 'edit' ? 'charaStudio.tryEdit' : 'charaStudio.generate'
    const reason = missingProfile ? 'imageProfiles.errors.IMAGE_PROFILE_UNAVAILABLE'
        : count > MAX_REFERENCE_IMAGES ? 'llmProfiles.recovery.VISUAL_REFERENCE_LIMIT'
        : unsupported && profile.loaded ? 'charaStudio.unsupported'
            : unavailable ? 'accountCredits.unavailable' : undefined
    return <div className="space-y-2">
        {reason && <p role="status" className="text-label text-amber-500">{t(reason)}</p>}
        {!studio.name.trim() && <Button variant="secondary" size="sm" full onClick={onName}>{t('charaStudio.emptyName')}</Button>}
        <Button ref={buttonRef} variant="arcane" full disabled={blocked || !studio.name.trim()} iconLeft={<Icon icon={WandSparkles} size={17} />}
            onClick={() => previous?.jobId ? void run({ image_profile_id: selected?.profile_id }) : profile.request(selection => { void run(selection) })}>
            {stage ? t('imageGeneration.stages.' + stage) : t(label)}
            {!stage && amount != null && !previous?.jobId && ' · ' + t('accountCredits.price', { amount })}
        </Button>
        <div aria-live="polite" className="space-y-1 text-caption text-parchment-300">
            {!stage && amount != null && <span>{ratio} · {count ? t('charaStudio.inputCount', { n: count }) : t('charaStudio.textOnly')}</span>}
            {stage ? <p>{t('charaStudio.working')}</p> : <MediaCreditHint estimate={estimate} />}
        </div>
        {(estimate.changed || unavailable || !!estimate.refusal) && !unsupported &&
            <Button variant="ghost" size="sm" iconLeft={<Icon icon={RefreshCw} size={14} />}
                onClick={() => { reload(); void profile.reload() }}>{t('charaStudio.refreshPrice')}</Button>}
        {error && <Callout tone="warning" role="alert">{error}</Callout>}
    </div>
}
