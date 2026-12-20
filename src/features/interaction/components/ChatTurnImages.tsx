import type { ReactNode } from 'react'
import { llmRecoveryMessage } from '@/features/llmProfiles/llmRecovery'
import { useTranslation } from 'react-i18next'
import { ImagePlus, Info, KeyRound, RefreshCw, RotateCcw } from 'lucide-react'
import type { ChatImageError, ChatImageGeneration } from '../../../shared'
import { Button, Icon, IconButton } from '@/ui/primitives'
import { acceptsPersonalImageKey } from '@/shared/ai/mediaOffers'
import type { ChatTurnImagesView } from '../hooks/useChatImages'
import { isSafeAssetUrl, type ChatImageStartFailure } from '../utils/chatImageStore'
import { useChatImageActions, type ChatImageActions } from './chatImageActions'
import { DEFAULT_SCENE_ASPECT, SCENE_OVERLAY_BUTTON, SceneImage, SceneImageNotice, SceneImagePlaceholder } from './GeneratedImage'
import { ReplyVersionSwitcher } from './ReplyVersionSwitcher'

interface ChatTurnImagesProps {
    /** The assistant message the images belong to; nothing renders before it is known. */
    messageId?: number
    images?: ChatTurnImagesView
    /** The turn has a scene prompt, so an image can be generated for it on request. */
    hasPrompt?: boolean
    streaming?: boolean
}

/**
 * Every scene image of one chat turn, newest shown first, with a pager to look
 * back. One aspect-reserved box carries the whole lifecycle: "starting" from
 * the end of the reply, then queued, generating and saving, then loading until
 * the image paints. Failures, a missing key, a quota, a removed image and an
 * image that never started each say so in a line under the turn.
 */
export function ChatTurnImages({ messageId, images, hasPrompt = false, streaming = false }: ChatTurnImagesProps) {
    const { t } = useTranslation()
    const actions = useChatImageActions()
    if (streaming || !messageId) return null

    const canGenerate = Boolean(actions?.canGenerate)
    const generations = images?.generations ?? []
    const found = generations.findIndex((generation) => generation.job_id === images?.selectedJobId)
    const index = found >= 0 ? found : generations.length - 1
    const selected = generations[index]
    const startFailure = images?.startFailure
    const next = actions?.prepare?.(selected, startFailure?.requestId ? startFailure : undefined)
    const recover = () => actions?.recover?.(messageId)
    const regenerate = (generation?: ChatImageGeneration) => {
        if (next?.action === 'recover' || startFailure?.requestId) return recover()
        // Preserve the existing personal text-only flow. Never infer a key
        // destination from an unknown provider, or drop a visual input.
        if (generation?.credential_mode === 'user_byok' && generation.image_profile_id && generation.provider
            && acceptsPersonalImageKey(generation.provider) && !generation.references_used?.length
            && generation.operation !== 'reference_to_image' && !generation.terms && !generation.prompt_edited) {
            return actions?.regenerate(messageId, { provider: generation.provider, imageProfileId: generation.image_profile_id })
        }
        if (generation && next?.action === 'execute') return actions?.regenerate(messageId, next.options)
        if (generation && actions?.openDetails) return actions.openDetails(messageId, generation.job_id)
        return actions?.openScene?.(messageId)
    }
    const retryStart = () => {
        if (!startFailure) return
        const proposal = actions?.prepare?.(undefined, startFailure)
        if (proposal?.action === 'recover' || startFailure.requestId) return recover()
        if (proposal?.action === 'execute') return actions?.regenerate(messageId, proposal.options)
        if (startFailure.retry) return actions?.openScene?.(messageId, startFailure.retry)
        return actions?.openScene?.(messageId)
    }

    let body: ReactNode = null
    if (selected) {
        body = <GenerationBody messageId={messageId} generation={selected} actions={actions} onRegenerate={() => regenerate(selected)}
            nextCost={selected.credential_mode === 'user_byok' && !selected.references_used?.length ? undefined : next?.options?.maxCredits} recover={!!startFailure?.requestId} />
    } else if (startFailure) {
        body = <FailureNotice messageId={messageId} failure={startFailure} actions={actions} onRetry={retryStart} />
    } else if (images?.scheduled && images.stalled) {
        body = (
            <SceneImageNotice tone="quiet" action={canGenerate && <NoticeButton icon={RotateCcw} onClick={() => regenerate()}>{t('interaction.image.retry')}</NoticeButton>}>
                {t('interaction.image.notStarted')}
            </SceneImageNotice>
        )
    } else if (images?.scheduled) {
        body = <SceneImagePlaceholder stage="starting" />
    } else if ((hasPrompt || actions?.canCompose) && canGenerate) {
        body = (
            <Button variant="ghost" size="sm" className="self-start" iconLeft={<Icon icon={ImagePlus} size={16} />} onClick={() => regenerate()}>
                {t('interaction.image.generate')}
            </Button>
        )
    }

    // A refused regenerate leaves the shown image in place and explains under it.
    const refusal = selected && startFailure
        ? <FailureNotice messageId={messageId} failure={startFailure} actions={actions} onRetry={retryStart} />
        : null
    if (!body && !refusal) return null

    return (
        <div className="mt-4 flex w-full flex-col gap-2" data-testid="chat-turn-images">
            {body}
            {selected?.status === 'completed' && selected.assets.length > 0 && !!selected.references_used?.length && actions?.openDetails &&
                <Button size="sm" variant="ghost" className="h-auto max-w-full self-start whitespace-normal text-left"
                    iconLeft={<Icon icon={Info} size={15} />}
                    onClick={() => actions.openDetails?.(messageId, selected.job_id, true)}>
                    <span className="min-w-0 [overflow-wrap:anywhere]">
                        {t('chatImages.visual.used')} · {selected.references_used.map(ref => ref.name).join(', ')}
                    </span>
                </Button>}
            {refusal}
            {generations.length > 1 && (
                <ReplyVersionSwitcher
                    index={index}
                    count={generations.length}
                    onSelect={(next) => actions?.select(messageId, generations[next].job_id)}
                    disabled={!actions}
                    labels={{
                        group: t('interaction.image.pager.group'),
                        previous: t('interaction.image.pager.previous'),
                        next: t('interaction.image.pager.next'),
                        position: t('interaction.image.pager.position', { index: index + 1, count: generations.length }),
                    }}
                />
            )}
        </div>
    )
}

function GenerationBody({ messageId, generation, actions, onRegenerate, nextCost, recover }: {
    messageId: number
    generation: ChatImageGeneration
    actions: ChatImageActions | null
    onRegenerate: () => void
    nextCost?: number | null
    recover: boolean
}) {
    const { t } = useTranslation()
    const canGenerate = Boolean(actions?.canGenerate)
    // The store already filters assets; a view built elsewhere is filtered here too.
    const asset = generation.assets.find((candidate) => isSafeAssetUrl(candidate.url))
    const regenerateLabel = recover ? t('chatImages.visual.recover')
        : nextCost != null && nextCost > 0 ? t('interaction.image.regenerateCost', { count: nextCost })
            : t('interaction.image.regenerate')
    const aspectRatio = asset?.width && asset.height ? asset.width / asset.height : parseAspectRatio(generation.aspect_ratio)

    switch (generation.status) {
        case 'pending':
        case 'in_progress':
        case 'mirroring':
            return <SceneImagePlaceholder stage={generation.status} aspectRatio={aspectRatio} />
        case 'completed': {
            if (!asset) {
                return (
                    <SceneImageNotice tone="quiet" action={canGenerate && <NoticeButton icon={RefreshCw} onClick={onRegenerate}>{regenerateLabel}</NoticeButton>}>
                        {t('interaction.image.deleted')}
                    </SceneImageNotice>
                )
            }
            const overlay = (
                <>
                    {actions?.openDetails && (
                        <IconButton label={t('interaction.image.details')} size="sm" className={SCENE_OVERLAY_BUTTON} onClick={() => actions.openDetails?.(messageId, generation.job_id)}>
                            <Icon icon={Info} size={16} />
                        </IconButton>
                    )}
                    {canGenerate && (
                        <IconButton label={regenerateLabel} size="sm" className={SCENE_OVERLAY_BUTTON} onClick={onRegenerate}>
                            <Icon icon={RefreshCw} size={16} />
                        </IconButton>
                    )}
                </>
            )
            return <SceneImage key={asset.url} url={asset.url} aspectRatio={aspectRatio} actions={overlay} />
        }
        case 'unavailable':
            return <SceneImageNotice tone="quiet">{t('interaction.image.unavailable')}</SceneImageNotice>
        default:
            return (
                <FailureNotice
                    messageId={messageId}
                    failure={{ status: generation.status, error: generation.error ?? { category: 'failed', detail: '' }, image_profile_id: generation.image_profile_id, provider: generation.provider }}
                    actions={actions}
                    onRetry={onRegenerate}
                />
            )
    }
}

function FailureNotice({ messageId, failure, actions, onRetry }: {
    messageId: number
    failure: ChatImageStartFailure
    actions: ChatImageActions | null
    onRetry: () => void
}) {
    const { t } = useTranslation()
    const canGenerate = Boolean(actions?.canGenerate)
    if (failure.requestId) return <SceneImageNotice action={canGenerate && actions?.recover &&
        <NoticeButton icon={RotateCcw} onClick={onRetry}>{t('chatImages.visual.recover')}</NoticeButton>}>
        {t('chatImages.visual.unconfirmed')}
    </SceneImageNotice>
    const creditMessage = llmRecoveryMessage({ code: failure.error.code?.toUpperCase() }, t)
    if (creditMessage) return <SceneImageNotice action={canGenerate && actions?.openScene &&
        <NoticeButton icon={ImagePlus} onClick={onRetry}>{t('chatImages.details.title')}</NoticeButton>}>
        {creditMessage}
    </SceneImageNotice>
    if (isKeyNeeded(failure.error) && failure.image_profile_id && failure.provider && acceptsPersonalImageKey(failure.provider)) {
        const provider = failure.provider
        const addKey = actions?.addKeyAndGenerate
        return (
            <SceneImageNotice
                tone="quiet"
                action={canGenerate && addKey && (
                    <NoticeButton icon={KeyRound} onClick={() => addKey(messageId, {
                        provider, imageProfileId: failure.image_profile_id,
                        ...(failure.retry ? { options: failure.retry } : {}),
                    })}>
                        {t('interaction.image.addKeyAndGenerate')}
                    </NoticeButton>
                )}
            >
                {t('interaction.image.keyNeeded')}
            </SceneImageNotice>
        )
    }
    if (failure.status === 'unavailable') return <SceneImageNotice tone="quiet">{t('interaction.image.unavailable')}</SceneImageNotice>
    if (failure.status === 'quota_exceeded' || failure.error.code === 'quota_exceeded') {
        return <SceneImageNotice>{t('interaction.image.quota')}</SceneImageNotice>
    }
    return (
        <SceneImageNotice action={canGenerate && <NoticeButton icon={RotateCcw} onClick={onRetry}>{t('interaction.image.retry')}</NoticeButton>}>
            {failure.retryId ? t('chatImages.visual.notFound') : failure.error.detail || t('interaction.image.failed')}
        </SceneImageNotice>
    )
}

function NoticeButton({ icon, onClick, children }: { icon: typeof RotateCcw; onClick: () => void; children: ReactNode }) {
    return (
        <Button variant="ghost" size="xs" iconLeft={<Icon icon={icon} size={14} />} onClick={onClick}>
            {children}
        </Button>
    )
}

function isKeyNeeded(error: ChatImageError | null | undefined): boolean {
    return (error?.code ?? '').toLowerCase() === 'provider_credentials_missing'
}

function parseAspectRatio(value: string | null | undefined): number {
    const match = value ? /^(\d+(?:\.\d+)?):(\d+(?:\.\d+)?)$/.exec(value) : null
    const ratio = match ? Number(match[1]) / Number(match[2]) : Number.NaN
    return Number.isFinite(ratio) && ratio > 0 ? ratio : DEFAULT_SCENE_ASPECT
}
