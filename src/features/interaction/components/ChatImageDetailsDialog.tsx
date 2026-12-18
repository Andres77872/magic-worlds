/**
 * One scene image's details: the image, the scene prompt it was drawn from
 * (editable), the model and how it was made, and a regenerate that runs the
 * edited prompt on the chosen model. Regenerating adds an image to the turn;
 * the one shown here stays. Prompt text belongs to the player who owns the
 * chat and is shown only here, never in socket frames.
 */
import { useEffect, useRef, useState } from 'react'
import { useCredits } from '@/features/credits/context'
import { MAX_REFERENCE_IMAGES } from '@/features/credits/imagePrice'
import { useMediaQuote } from '@/features/credits/useMediaQuote'
import { MediaCreditHint } from '@/features/credits/MediaCreditHint'
import { llmRecoveryMessage } from '@/features/llmProfiles/llmRecovery'
import { ImageModelPicker } from '@/features/imageProfiles/ImageModelPicker'
import { ReferenceList, RefreshReferences, SceneReferences } from './SceneReferences'
import { inputCount, sceneOptions, subjectsFromReferences } from '../utils/manualScene'
import { supportsReference } from '@/features/imageProfiles/imageProfileModel'
import { useTranslation } from 'react-i18next'
import { Check, Copy, Images, RefreshCw, RotateCcw } from 'lucide-react'
import type { ChatImageError, ChatImageGeneration, ImageProfile, SceneSubject, VisualSelection } from '@/shared'
import { ImageKeyDialog } from '@/features/imageProfiles/ImageKeyDialog'
import { imageKeyEndpoint, providerKeyVault } from '@/infrastructure/api/providerKeyVault'
import { AuthenticatedImage, Button, Callout, Eyebrow, Field, Icon, Modal, Textarea } from '@/ui/primitives'
import { formatApiDateTime } from '@/utils/time'
import type { ChatImageRegenerateOptions, ChatImageRegenerateOutcome } from '../hooks/useChatImages'

// The server refuses links and inline data in a scene prompt.
const REFUSED_PROMPT = /(https?:\/\/|data:)/i

export interface ChatImageDetailsDialogProps {
    /** The selected result, or a new manual illustration for a completed message. */
    scene?: { messageId: number; prompt: string }
    visual?: VisualSelection
    initialSubjects?: SceneSubject[]
    group?: boolean
    onRefreshImages?: () => Promise<void>
    error?: ChatImageError
    /** Current chat pick. Undefined for adventure dialogs. */
    chatProfileId?: string | null
    generation: ChatImageGeneration | null
    /** The profiles chat images can run on (`chatPickableProfiles`). */
    profiles: readonly ImageProfile[]
    defaultId: string | null
    /** New images can be requested (the server supports it and the chat is writable). */
    canGenerate: boolean
    onClose: () => void
    onRegenerate: (options: ChatImageRegenerateOptions) => void | Promise<ChatImageRegenerateOutcome>
}

export function ChatImageDetailsDialog(props: ChatImageDetailsDialogProps) {
    if (!props.generation && !props.scene) return null
    return <SceneEditor key={props.generation?.job_id ?? `new-${props.scene?.messageId}`} {...props} />
}

function SceneEditor({ generation, scene, profiles, defaultId, chatProfileId, visual, group, error, canGenerate, initialSubjects,
    onClose, onRegenerate, onRefreshImages }: ChatImageDetailsDialogProps) {
    const { t } = useTranslation()
    const { balance, failed, reload } = useCredits()
    const original = (generation?.prompt ?? scene?.prompt ?? '').trim()
    const [prompt, setPrompt] = useState(original)
    const [profileOverride, setProfileOverride] = useState<string | null | undefined>()
    const [subjectOverride, setSubjectOverride] = useState<SceneSubject[] | undefined>(initialSubjects)
    const [refreshing, setRefreshing] = useState(false)
    const [submitting, setSubmitting] = useState(false)
    const [refused, setRefused] = useState(false)
    const [copied, setCopied] = useState(false)
    const [keyNeeded, setKeyNeeded] = useState<ImageProfile | null>(null)
    // The asset that failed to load; another asset (a new job) gets its own try.
    const [failedUrl, setFailedUrl] = useState<string | null>(null)
    const copiedTimer = useRef<number | null>(null)
    const mounted = useRef(false)

    useEffect(() => {
        mounted.current = true
        return () => {
            mounted.current = false
            if (copiedTimer.current !== null) window.clearTimeout(copiedTimer.current)
        }
    }, [])

    const character = chatProfileId !== undefined
    const initialId = character ? chatProfileId : generation?.image_profile_id
    const picked = profileOverride === undefined ? initialId : profileOverride
    // Never change the payer when the room's selection or a one-off choice disappears.
    const profileId = character || profiles.some(profile => profile.profile_id === picked) ? picked ?? null : null
    const runsOn = profiles.find(profile => profile.profile_id === (profileId ?? defaultId))
    const compatible = character && supportsReference(runsOn)
    const used = generation?.references_used
    const defaults = group ? [] : visual?.references.filter(ref => ref.role === 'character') ?? []
    const selected = subjectOverride ?? subjectsFromReferences(used ?? defaults, visual)
    const count = compatible ? inputCount(visual, selected) : 0
    const missingSubject = count === null
    const tooMany = count !== null && count > MAX_REFERENCE_IMAGES
    const options = runsOn && !failed && !missingSubject ? sceneOptions(runsOn, balance, character ? generation?.job_id : undefined,
        visual, compatible ? selected : []) : null
    const usingImages = !!(options?.subject || options?.subjects)
    const preview = useMediaQuote(canGenerate && usingImages && runsOn ? {
        activity: 'image_generation', profile_id: runsOn.profile_id, expected_row_version: runsOn.row_version,
        with_character_reference: true, ...(count && count > 1 ? { reference_count: count } : {}),
    } : null, options?.maxCredits)
    const estimate = preview.quote && preview.quote.payer !== runsOn?.credential_mode ? { changed: true } : preview
    const priceMissing = !!count && runsOn?.reference_scene_credits == null
    const priceMismatch = !!count && !tooMany && !priceMissing && !failed && balance?.mode === 'active' && !options
    const promptIssue = REFUSED_PROMPT.test(prompt) ? t('chatImages.details.promptLinks') : null
    const blocked = !canGenerate || !!promptIssue || (!generation && !prompt.trim()) || !options || submitting ||
        refreshing || !!estimate.refusal || estimate.changed ||
        (usingImages && !estimate.quote)
    const asset = generation?.assets[0]
    const providerName = generation?.provider ? t(`imageProfiles.providers.${generation.provider}`) : null
    const sceneCost = options?.maxCredits
    const regenerateLabel = sceneCost
        ? t(generation ? 'chatImages.details.regenerateCost' : 'chatImages.visual.sceneCost', { count: sceneCost })
        : t(generation ? 'chatImages.details.regenerate' : 'chatImages.visual.sceneAction')
    const howMade = generation?.trigger === 'regenerate'
        ? t(generation.prompt_edited ? 'chatImages.details.triggers.edited' : 'chatImages.details.triggers.regenerate')
        : t('chatImages.details.triggers.auto')
    const cost = generation?.credential_mode === 'user_byok' ? t('chatImages.details.costYourKey')
        : typeof generation?.credit_cost === 'number' ? t('chatImages.control.credits', { count: generation.credit_cost }) : null
    const metadata: Array<[string, string | null | undefined]> = !generation ? [] : [
        [t('chatImages.details.fields.model'), generation.model_display_name ?? generation.model],
        [t('chatImages.details.fields.profile'), generation.profile_name],
        [t('chatImages.details.fields.provider'), providerName],
        [t('chatImages.details.fields.size'), asset?.width && asset.height ? `${asset.width} × ${asset.height}` : null],
        [t('chatImages.details.fields.seed'), typeof asset?.seed === 'number' ? String(asset.seed) : null],
        [t('chatImages.details.fields.created'), formatApiDateTime(generation.created_at)],
        [t('chatImages.details.fields.status'), t(`chatImages.details.status.${generation.status}`)],
        [t('chatImages.details.fields.cost'), cost],
        [t('chatImages.details.fields.trigger'), howMade],
    ]

    const copy = async () => {
        try {
            await navigator.clipboard.writeText(prompt)
            setCopied(true)
            if (copiedTimer.current !== null) window.clearTimeout(copiedTimer.current)
            copiedTimer.current = window.setTimeout(() => setCopied(false), 2000)
        } catch {
            // Clipboard refused (permissions, insecure context): nothing to report beyond the unchanged label.
        }
    }

    const run = async () => {
        if (blocked || !options) return
        setSubmitting(true)
        const edited = prompt.trim()
        const result = await onRegenerate({ ...options, ...(edited && (!generation || edited !== original) ? { prompt: edited } : {}) })
        if (!mounted.current) return
        setSubmitting(false)
        if (result === 'failed') setRefused(true)
        else if (result !== 'skipped') onClose()
    }

    const regenerate = () => {
        if (blocked) return
        // A personal profile runs on the player's key: ask for it first when none is held.
        if (runsOn?.credential_mode === 'user_byok' && !providerKeyVault.has(imageKeyEndpoint(runsOn.provider))) {
            setKeyNeeded(runsOn)
            return
        }
        void run()
    }

    const submitKey = (key: string) => {
        if (!keyNeeded) return
        providerKeyVault.remember(imageKeyEndpoint(keyNeeded.provider), key)
        setKeyNeeded(null)
        if (keyNeeded.profile_id === runsOn?.profile_id && keyNeeded.row_version === runsOn.row_version) void run()
    }

    return <>
        <Modal open={keyNeeded === null} onClose={onClose} size="lg" icon={<Icon icon={Images} size={18} />}
            title={t('chatImages.details.title')}
            footer={<>
                <Button variant="ghost" onClick={onClose}>{t('chatImages.details.close')}</Button>
                {canGenerate && <Button iconLeft={<Icon icon={RefreshCw} size={15} />} disabled={Boolean(blocked)} onClick={regenerate}>
                    {regenerateLabel}
                </Button>}
            </>}>
            <div className="flex flex-col gap-4">
                {generation && (asset && failedUrl !== asset.url
                    ? <AuthenticatedImage src={asset.url} alt={t('chatImages.details.imageAlt')} onError={() => setFailedUrl(asset.url)}
                        // The box keeps the image's shape while its bytes load.
                        style={asset.width && asset.height ? { aspectRatio: `${asset.width} / ${asset.height}` } : undefined}
                        className="max-h-[40vh] w-full rounded-md bg-ink-900 object-contain" />
                    : <p className="rounded-md bg-ink-900 px-3 py-6 text-center text-caption text-parchment-400">
                        {t(asset ? 'interaction.image.loadFailed' : 'chatImages.details.noImage')}
                    </p>)}
                {character && generation && <section className="space-y-2">
                    <Eyebrow tone="muted">{t('chatImages.visual.used')}</Eyebrow>
                    {generation.references_used?.length ? <ReferenceList references={generation.references_used} />
                        : <p className="text-label text-parchment-300">{t(generation.references_used ? 'chatImages.visual.fromText' : 'chatImages.visual.noData')}</p>}
                </section>}
                {character && canGenerate && <Eyebrow tone="ember">{t('chatImages.visual.next')}</Eyebrow>}

                <Field label={t('chatImages.details.prompt')} error={promptIssue ?? undefined}
                    helper={promptIssue ? undefined : !generation ? t('chatImages.visual.sceneHelp') : t(original ? 'chatImages.details.promptHelper' : 'chatImages.details.promptMissing')}>
                    <Textarea rows={4} value={prompt} readOnly={!canGenerate || submitting}
                        className="font-narrative" onChange={event => setPrompt(event.target.value)} />
                </Field>
                <div className="-mt-2 flex flex-wrap gap-2">
                    <Button variant="ghost" size="sm" disabled={!prompt} onClick={() => void copy()}
                        iconLeft={<Icon icon={copied ? Check : Copy} size={14} />}>
                        {t(copied ? 'chatImages.details.copied' : 'chatImages.details.copy')}
                    </Button>
                    {canGenerate && original && prompt !== original && <Button variant="ghost" size="sm" onClick={() => setPrompt(original)}
                        iconLeft={<Icon icon={RotateCcw} size={14} />}>
                        {t('chatImages.details.reset')}
                    </Button>}
                </div>

                {canGenerate && profiles.length > 0 && <ImageModelPicker label={t('chatImages.details.model')} forCharacterScene={character}
                    offered={{ models: profiles, defaultId }} value={profileId} onChange={setProfileOverride} disabled={submitting} />}
                {canGenerate && character && <>
                    {!runsOn && <p role="status" className="text-caption text-parchment-300">{t('chatImages.visual.modelMissing')}</p>}
                    {runsOn && !compatible && <p role="status" className="text-caption text-parchment-300">{t('chatImages.visual.textOnly')}</p>}
                    {missingSubject && <Callout role="status" tone="warning">{t('chatImages.visual.missing')}</Callout>}
                    {compatible && visual && <SceneReferences selection={visual} selected={selected} onSelect={setSubjectOverride}
                        confirmText={missingSubject} disabled={submitting || refreshing} />}
                    {missingSubject && !visual && <Button size="sm" variant="secondary" onClick={() => setSubjectOverride([])}>
                        {t('chatImages.visual.none')}
                    </Button>}
                    {tooMany && <Callout role="status" tone="warning">
                        {t('charaStudio.refLimit', { count, max: MAX_REFERENCE_IMAGES })}
                    </Callout>}
                    {priceMissing && <Callout role="status" tone="warning">{t('chatImages.visual.unpriced')}</Callout>}
                    {priceMismatch && <Callout role="status" tone="warning">{t('accountCredits.quoteChanged')}</Callout>}
                    {!balance && !failed && !options && <p role="status" className="text-caption text-parchment-300">{t('accountCredits.loading')}</p>}
                    {failed && <Callout role="alert" tone="warning"
                        action={<Button size="sm" variant="secondary" onClick={reload}>{t('common.tryAgain')}</Button>}>
                        {t('accountCredits.failed')}
                    </Callout>}
                    {balance?.mode === 'paused' && <Callout role="status" tone="warning">{t('accountCredits.paused')}</Callout>}
                    {usingImages && <div className="space-y-1 text-caption text-parchment-200">
                        {count && count > 1 ? <p>{t('charaStudio.multiSend', { n: count })} {options?.provider && t('chatImages.visual.keyCost')}</p>
                            : <p>{options?.provider ? <>{t('chatImages.visual.send')} {t('chatImages.visual.keyCost')}</>
                            : t('chatImages.visual.platformSend')}</p>}
                        {runsOn?.credential_mode === 'platform' && balance && <p className="font-semibold text-parchment-50">
                            {t('chatImages.visual.platformCost', { amount: sceneCost, text: balance.prices.images[runsOn.model_id].scene })}
                        </p>}
                        {!estimate.quote && !estimate.changed && !estimate.refusal && <p role="status">{t('accountCredits.loading')}</p>}
                        <MediaCreditHint estimate={estimate} />
                    </div>}
                    {onRefreshImages && <RefreshReferences onRefresh={onRefreshImages} onBusy={setRefreshing} disabled={submitting} />}
                </>}
                {refused && error && <Callout role="alert" tone="warning">
                    {llmRecoveryMessage({ code: error.code?.toUpperCase() }, t) ?? error.detail}
                </Callout>}

                {generation && character && canGenerate && <Eyebrow tone="muted">{t('chatImages.visual.metadata')}</Eyebrow>}
                {generation && <dl className="grid grid-cols-[auto_1fr] gap-x-4 gap-y-1.5 text-caption">
                    {metadata.filter(([, value]) => value).map(([label, value]) => <div key={label} className="contents">
                        <dt className="text-parchment-400">{label}</dt>
                        <dd className="min-w-0 break-words text-parchment-100">{value}</dd>
                    </div>)}
                </dl>}

                {generation?.model_prompt && <details className="rounded-md border border-parchment-50/[.08] px-3 py-2">
                    <summary className="cursor-pointer font-ui text-caption text-parchment-300">{t('chatImages.details.modelPrompt')}</summary>
                    <p className="mt-2 whitespace-pre-wrap break-words font-mono text-caption text-parchment-200">{generation.model_prompt}</p>
                </details>}
            </div>
        </Modal>
        <ImageKeyDialog provider={keyNeeded?.provider ?? null} onSubmit={submitKey} onCancel={() => setKeyNeeded(null)} />
    </>
}
