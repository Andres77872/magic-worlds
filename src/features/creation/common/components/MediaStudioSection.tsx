/**
 * MediaStudioSection — generated card image + music theme affordances shared
 * by the card creators and the in-session card drawer.
 *
 * Privacy contract: the client only ever sends the card's own information (the
 * `template`) plus an optional free-text direction. The backend builds the real,
 * optimized generation prompt — never the client. Portraits come from
 * `/images/card-portrait` (no saved card required); theme songs come from
 * `/theme-songs`, which needs an owned card id, so the theme button first awaits
 * `ensureSaved()` (the "auto-save then generate" flow).
 *
 * Both generators submit async backend jobs. Portraits still wait locally for a
 * renderable asset; theme songs hand off to the global background task drawer.
 */

import { useContext, useEffect, useRef, useState, type ChangeEvent } from 'react'
import { useTranslation } from 'react-i18next'
import type { TFunction } from 'i18next'
import { Eye, History, ImagePlus, ImageUp, Music2, Sparkles, Trash2 } from 'lucide-react'
import { BACKGROUND_TASK_ACTIVE_STATUSES, type CardMediaTargetType, type CardPortraitRequest, type ThemeSongJobPublic } from '@/shared'
import { IMAGE_UPLOAD_TYPES,IMAGE_UPLOAD_MAX_BYTES } from '@/shared/imageAssets'
import { useCredits } from '@/features/credits/context'
import { useMediaQuote } from '@/features/credits/useMediaQuote'
import { MediaCreditHint } from '@/features/credits/MediaCreditHint'
import { usePortraitOrder } from '@/features/imageProfiles/usePortraitOrder'
import { PortraitReview } from '@/features/imageProfiles/PortraitReview'
import { builtinPortraitMessage, waitingForPortrait } from '@/features/imageProfiles/portraitSubmission'
import { llmRecoveryMessage } from '@/features/llmProfiles/llmRecovery'
import { useBackgroundTasks } from '@/app/hooks'
import { resolveMediaUrl, type ImageJobPublicResponse } from '@/infrastructure/api'
import { useScopedApi } from '@/shared/hooks/useScopedApi'
import { Button, Eyebrow, Field, Icon, IconButton, ImageLightbox, Portrait, SectionHeader, Switch } from '@/ui/primitives'
import { AudioWavePlayer } from '@/ui/components/audio'
import { ImageGenerationStatus, type ImageGenerationStage } from '@/ui/components'
import { CreatorField, CreatorTextarea } from './CreatorField'
import { MediaHistoryDrawer, type MediaHistoryDrawerProps } from './MediaHistoryDrawer'
import { ModelPicker } from '@/features/llmProfiles/ModelPicker'
import { ImageKeyDialog } from '@/features/imageProfiles/ImageKeyDialog'
import { useImageModelKeys } from '@/features/imageProfiles/ImageModelPicker'
import { ImageModelPickerView } from '@/features/imageProfiles/ImageModelPickerView'
import { AuthContext } from '@/app/providers/AuthProvider'
import { MusicModelPicker } from '@/features/musicModels/MusicModelPicker'
import { musicTariff } from '@/shared/ai/mediaOffers'
import { builtinMusicChoice, matchesReviewedSong, musicModels, selectedMusicModel, useMusicModels } from '@/shared/ai/musicModels'
import { useImageGenerationProfile, type ImageChoice, type ImageGenerationSelection } from '@/features/imageProfiles/useImageGenerationProfile'
import type { ImageProvider } from '@/shared/types/imageProfile.types'
import { ReadOnlyFieldset } from './ReadOnlyFieldset'

type AttributeGroups = CardPortraitRequest['category']

const ACCEPTED_IMAGE_TYPES = IMAGE_UPLOAD_TYPES
const MAX_UPLOAD_BYTES = IMAGE_UPLOAD_MAX_BYTES

/**
 * Hover/focus overlay of image actions for a portrait thumbnail: view full-size,
 * replace (upload a custom file), and remove. Sits on top of a `Portrait`; the
 * parent must be `group relative` for the reveal-on-hover to work.
 */
function PortraitActions({
    onView,
    onReplace,
    onRemove,
    disabled,
}: {
    onView: () => void
    onReplace: () => void
    onRemove: () => void
    disabled?: boolean
}) {
    const { t } = useTranslation()
    return (
        <div className="absolute inset-0 flex items-start justify-end gap-1 rounded-xl [&>button]:shrink bg-gradient-to-b from-ink-900/60 via-transparent to-transparent p-2 opacity-0 transition-opacity group-hover:opacity-100 group-focus-within:opacity-100 pointer-coarse:opacity-100">
            <IconButton label={t('creation.common.media.viewImage')} size="sm" onClick={onView} disabled={disabled}>
                <Eye size={16} strokeWidth={1.75} />
            </IconButton>
            <IconButton label={t('creation.common.media.replaceImage')} size="sm" onClick={onReplace} disabled={disabled}>
                <ImageUp size={16} strokeWidth={1.75} />
            </IconButton>
            <IconButton label={t('creation.common.media.removeImage')} size="sm" tone="danger" onClick={onRemove} disabled={disabled}>
                <Trash2 size={16} strokeWidth={1.75} />
            </IconButton>
        </div>
    )
}

export interface MediaStudioSectionProps {
    cardType: CardMediaTargetType
    /** Lower-case noun for copy, e.g. "character" / "world" / "adventure". */
    noun: string
    /** Card-info template the backend folds into the private prompt. */
    template: {
        name: string
        description?: string
        /** Race for a character, type for a world. */
        subtype?: string
        category?: AttributeGroups
    }
    /** Current portrait URL (as returned by the backend; may be relative). */
    imageUrl?: string
    onImageUrl: (url: string | undefined) => void
    chatReference?: MediaHistoryDrawerProps['chatReference']
    imageChoice?: ImageChoice
    /** Current theme-song URL (as returned by the backend; may be relative). */
    themeSongUrl?: string
    /** Persist an explicitly selected theme onto the card (history picker). */
    onThemeSongUrl: (url: string | undefined) => void
    /** Update parent form state for a generated theme without issuing another card PUT. */
    onGeneratedThemeSongUrl?: (url: string | undefined) => void
    /**
     * Resolve to the owned card id used as the theme target — auto-saving the
     * card first if needed. Throw with a user-facing message if it can't.
     */
    ensureSaved: () => Promise<string>
    /** Known card id, if the card already exists — used to list existing themes. */
    themeTargetId?: string
    /** When set, theme generation is disabled and this hint is shown. */
    themeDisabledReason?: string
    isAuthenticated: boolean
    onAuthRequired: () => void
    /**
     * `full` (default) shows a portrait thumbnail + roomy layout — used where there
     * is no separate live-preview card (e.g. the in-session card drawer). `compact`
     * drops the thumbnail and tightens spacing for the creators' preview dock, where
     * the live-preview card above already shows the portrait.
     */
    layout?: 'full' | 'compact'
    /**
     * Workspace R1: the workspace the card's media jobs belong to — the edited
     * card's own workspace, or a new card's creation origin. Default = committed.
     */
    workspaceId?: string | null
    /** Archived workspace: every generate, upload, replace and remove action is off. */
    readOnly?: boolean
}

const ACTIVE_THEME_STATUSES = new Set<string>(BACKGROUND_TASK_ACTIVE_STATUSES)

function mediaErrorCopy(error: unknown, noun: string, t: TFunction): string {
    // ApiError carries `message`; a failed job's public error carries `detail`.
    const err = error as { message?: string; detail?: string; category?: string; code?: string | null; status?: number; retryAfterSeconds?: number; requestId?: string }
    if (err.message === 'IMAGE_CREDENTIAL_HTTPS_REQUIRED') return t('imageProfiles.key.httpsRequired')
    const suffix = err.requestId ? t('creation.common.media.errors.supportId', { requestId: err.requestId }) : ''
    // An archived or deleted image profile comes back as not_found too; it is not a missing card.
    const recovery = llmRecoveryMessage(err, t)
    if (recovery) return recovery + suffix
    const profileCode = err.code?.toUpperCase()
    if (profileCode === 'IMAGE_PROFILE_UNAVAILABLE' || profileCode === 'IMAGE_PROFILE_NOT_FOUND') {
        return `${t(`imageProfiles.errors.${profileCode}`)}${suffix}`
    }
    const Noun = noun.charAt(0).toUpperCase() + noun.slice(1)
    if (err.category === 'quota_exceeded' || err.status === 429) {
        const retry = err.retryAfterSeconds
            ? t('creation.common.media.errors.quotaRetryHours', { count: Math.ceil(err.retryAfterSeconds / 3600) })
            : t('creation.common.media.errors.quotaRetryLater')
        return `${t('creation.common.media.errors.quotaExceeded', { noun })}${retry}${suffix}`
    }
    if (err.category === 'unavailable' || err.status === 503) {
        return `${t('creation.common.media.errors.unavailable', { noun: Noun })}${suffix}`
    }
    if (err.category === 'not_found') return `${t('creation.common.media.errors.notFound', { noun })}${suffix}`
    if (err.category === 'invalid' || err.category === 'validation') {
        return `${err.message || err.detail || t('creation.common.media.errors.invalid')}${suffix}`
    }
    if (err.status === 0 || err.category === 'timeout') {
        return `${t('creation.common.media.errors.timeout')}${suffix}`
    }
    return err.message || err.detail || t('creation.common.media.errors.generic', { noun })
}

function firstCompletedThemeUrl(jobs: ThemeSongJobPublic[]): string | undefined {
    for (const job of jobs) {
        if (job.status === 'completed' && job.assets?.length) return job.assets[0].url
    }
    return undefined
}

export function MediaStudioSection({
    cardType,
    noun,
    template,
    imageUrl,
    onImageUrl,
    chatReference,
    imageChoice,
    themeSongUrl,
    onThemeSongUrl,
    onGeneratedThemeSongUrl,
    ensureSaved,
    themeTargetId,
    themeDisabledReason,
    isAuthenticated,
    onAuthRequired,
    layout = 'full',
    workspaceId,
    readOnly = false,
}: MediaStudioSectionProps) {
    const { t } = useTranslation()
    const { tasks, registerThemeSongJob } = useBackgroundTasks()
    // Every image/theme job, upload and history read runs in the card's workspace.
    const api = useScopedApi(workspaceId)
    const mountedRef = useRef(true)
    useEffect(() => {
        mountedRef.current = true
        return () => {
            mountedRef.current = false
        }
    }, [])

    /* ----------------------------- portrait ----------------------------- */
    const [direction, setDirection] = useState('')
    const [imgJobBusy, setImgJobBusy] = useState(false)
    const [imgBusyKind, setImgBusyKind] = useState<'generate' | 'upload'>('generate')
    const [imgStage, setImgStage] = useState<ImageJobPublicResponse['status'] | null>(null)
    const [imgError, setImgError] = useState<string | null>(null)
    const [imgNotice, setImgNotice] = useState<string | null>(null)
    const [viewerOpen, setViewerOpen] = useState(false)
    const imgAbortRef = useRef<AbortController | null>(null)
    const imageProfile = useImageGenerationProfile(isAuthenticated, imageChoice, workspaceId)
    const { balance, failed: creditFailure, reload: reloadBalance } = useCredits()
    const [songRefresh, setSongRefresh] = useState(0)
    const shown = imageProfile.selected
    const blocked = creditFailure || balance?.mode === 'paused'
    const order = usePortraitOrder({ api, workspaceId, profile: imageProfile, body: {
        card_type: cardType,
        card_id: themeTargetId || undefined,
        name: template.name, description: template.description, subtype: template.subtype,
        category: template.category, extra_direction: direction,
    } })
    const { amount: portraitPrice, estimate: portrait, blocked: portraitBlocked } = order
    const portraitSuffix = !imageProfile.blocked && !order.recovering && portraitPrice !== undefined ? ' · ' + t('accountCredits.price', { amount: portraitPrice }) : ''
    // Busy from the click on: an unloaded image model list loads before the job starts.
    const imgBusy = imgJobBusy || imageProfile.preparing
    const fileInputRef = useRef<HTMLInputElement | null>(null)

    const openFilePicker = () => fileInputRef.current?.click()

    const handleUploadImage = async (file: File) => {
        if (readOnly) return
        if (!isAuthenticated) {
            onAuthRequired()
            return
        }
        if (!ACCEPTED_IMAGE_TYPES.has(file.type)) {
            setImgError(t('creation.common.media.notices.chooseImageType'))
            return
        }
        if (file.size > MAX_UPLOAD_BYTES) {
            setImgError(t('creation.common.media.notices.tooLarge'))
            return
        }
        if (!api) return
        const controller = new AbortController()
        imgAbortRef.current = controller
        setImgBusyKind('upload')
        setImgJobBusy(true)
        setImgError(null)
        setImgNotice(null)
        try {
            const res = await api.uploadCardImage(file, { signal: controller.signal })
            if (!mountedRef.current) return
            onImageUrl(res.url)
        } catch (err) {
            if (!mountedRef.current) return
            if (controller.signal.aborted) {
                setImgError(t('creation.common.media.notices.uploadCanceled'))
            } else {
                setImgError(mediaErrorCopy(err, 'image', t))
            }
        } finally {
            if (mountedRef.current) setImgJobBusy(false)
            imgAbortRef.current = null
        }
    }

    const handleFileChange = (e: ChangeEvent<HTMLInputElement>) => {
        const file = e.target.files?.[0]
        e.target.value = '' // allow re-selecting the same file
        if (file) void handleUploadImage(file)
    }

    const handleRemoveImage = () => {
        if (readOnly) return
        onImageUrl(undefined)
        setImgError(null)
        setImgNotice(null)
        setViewerOpen(false)
    }

    const handleGenerateImage = () => {
        if (readOnly || portraitBlocked) return
        if (!isAuthenticated) {
            onAuthRequired()
            return
        }
        if (!template.name.trim()) {
            setImgError(t('creation.common.media.notices.nameFirst', { noun }))
            return
        }
        setImgBusyKind('generate')
        // A personal profile may first ask for the user's provider key.
        order.begin(generateImage)
    }

    const generateImage = async (selection: ImageGenerationSelection, byokProvider?: ImageProvider) => {
        // A wrong personal key is dropped so the next attempt asks for it again; a
        // gone profile or a missing key refreshes the picker (see `recover`).
        const failureCopy = (error: unknown) => {
            if (shown?.offer) return builtinPortraitMessage(error, t)
            const code = (error as { code?: string | null }).code
            if (code === 'provider_credentials_rejected' && byokProvider) {
                imageProfile.forgetKey(byokProvider)
                return t('imageProfiles.key.rejected')
            }
            imageProfile.recover(code, (next, provider) => { void generateImage(next, provider) })
            return mediaErrorCopy(error, 'portrait', t)
        }
        if (!api || imgAbortRef.current) return
        const controller = new AbortController()
        imgAbortRef.current = controller
        setImgBusyKind('generate')
        setImgStage(null)
        setImgJobBusy(true)
        setImgError(null)
        setImgNotice(null)
        try {
            const job = await order.submit(selection, controller, setImgStage)
            if (!mountedRef.current || !order.current()) return
            if (controller.signal.aborted) {
                setImgNotice(t('creation.common.media.notices.imageCanceled'))
                return
            }
            if (!job) return
            const url = job.assets?.[0]?.url
            if (job.status === 'completed' && url) {
                onImageUrl(url)
            } else if (waitingForPortrait(job)) {
                // The local wait deadline passed but the job is still running server-side —
                // this is "slow", not "failed".
                setImgNotice(t('creation.common.media.errors.timeout'))
            } else {
                setImgError(failureCopy(job.error ?? { category: job.status }))
            }
        } catch (err) {
            if (!mountedRef.current) return
            if (controller.signal.aborted) {
                setImgNotice(t('creation.common.media.notices.imageCanceled'))
            } else {
                setImgError(failureCopy(err))
            }
        } finally {
            if (mountedRef.current) {
                setImgJobBusy(false)
                setImgStage(null)
            }
            imgAbortRef.current = null
        }
    }

    /* ------------------------------ theme ------------------------------ */
    const [songDirection, setSongDirection] = useState('')
    const [themeInstrumental, setThemeInstrumental] = useState(false)
    const [themeUrl, setThemeUrl] = useState<string | undefined>(themeSongUrl)
    // Submitting: from the click until the job is accepted or refused.
    const [themeBusy, setThemeBusy] = useState(false)
    const [themeError, setThemeError] = useState<string | null>(null)
    const [themeNotice, setThemeNotice] = useState<string | null>(null)
    // The job followed to its end: the one started here, or one this card had running when the creator opened.
    const [themeJobId, setThemeJobId] = useState<string | null>(null)
    const themeAbortRef = useRef<AbortController | null>(null)
    // The server's music models (the list the picker shows): the one a song is composed with, and whether it can
    // leave out the vocals. A visitor reads none; generating asks them to sign in first.
    const music = useMusicModels(isAuthenticated)
    const musicModel = selectedMusicModel(music.list)
    const songChoice = builtinMusicChoice(music)
    const tariff = !music.list?.selection?.problem ? musicTariff(musicModel, balance) : undefined
    const songPrice = tariff?.credits
    const listedPrice = musicModel && balance?.prices.songs[musicModel.alias]
    const lengthMismatch = !!(musicModel?.offer && listedPrice && listedPrice.seconds !== musicModel.offer.duration_seconds)
    const instrumentalOffered = musicModel?.supports_instrumental ?? true
    const instrumentalConflict = themeInstrumental && !instrumentalOffered
    const songUnavailable = blocked || !!songChoice?.problem || !!(balance && musicModel && !tariff)
    const songReason = songChoice?.problem === 'duration_unsupported' ? t('aiModels.music.duration_unsupported')
        : songChoice?.problem === 'model_retired' ? t('aiModels.selection.retired')
            : t('aiModels.music.chooseAnother')
    const songPending = isAuthenticated && !songChoice?.executable
    const song = useMediaQuote(musicModel && !songUnavailable && !instrumentalConflict && !songPending ? {
        activity: 'theme_song_generation', model_alias: musicModel.alias,
        ...(musicModel.offer && { expected_offering_revision: musicModel.offer.offering_revision }),
    } : null, songPrice, songRefresh, musicModel?.offer)
    const songBlocked = songUnavailable || instrumentalConflict || songPending || !!song.refusal
        || !!(musicModel?.offer && !song.quote)
    const currentQuote = useRef(song.quote)
    useEffect(() => { currentQuote.current = song.quote }, [song.quote])

    // A song for this card still composing, as the app's task list tracks it: the job started here, or one started
    // before this creator was opened (left and came back, another tab). Generate stays busy until it ends, so a
    // second song is not started by accident.
    const composingTask = tasks.find((task) => task.operation === 'theme_song' && ACTIVE_THEME_STATUSES.has(task.status)
        && (task.task_id === themeJobId || (!!themeTargetId && task.target.type === cardType && task.target.id === themeTargetId)))
    const composing = composingTask !== undefined
    // Adopted while rendering (not in an effect), so the first paint already shows it composing.
    if (composingTask && themeJobId === null) setThemeJobId(composingTask.task_id)

    // Stop the job pollers on unmount. Flipping `mountedRef` only silences the
    // state writes — it does not end waitForImageJob's 2.5s request loop, so
    // leaving a creator mid-generation kept polling for up to three minutes.
    // Declared after both refs so the compiler still sees them as mutable.
    useEffect(() => () => {
        imgAbortRef.current?.abort()
        themeAbortRef.current?.abort()
    }, [])

    // Surface the latest completed theme for an already-saved card.
    useEffect(() => {
        if (!themeTargetId || !api) return
        let cancelled = false
        api
            .listThemeSongs(cardType, themeTargetId)
            .then((res) => {
                if (cancelled) return
                const found = firstCompletedThemeUrl(res.items)
                // Display ONLY: surface the latest completed theme in the studio player.
                // Never persist from inside this fetch — calling onThemeSongUrl here writes
                // on read, which triggers loadData → the page unmounts/remounts (AppRouter
                // shows a spinner while loading) → this effect re-runs → it persists again:
                // an infinite fetch/PUT loop. Persistence happens only on the user-driven
                // generate (handleGenerateTheme) and on Save.
                if (found) setThemeUrl((prev) => prev ?? found)
            })
            .catch(() => {
                /* best-effort — a missing/forbidden list is not an error worth showing */
            })
        return () => {
            cancelled = true
        }
    }, [api, cardType, themeTargetId])

    useEffect(() => {
        if (!themeJobId) return
        const task = tasks.find((item) => item.operation === 'theme_song' && item.task_id === themeJobId)
        if (!task) return
        if (task.status === 'completed') {
            const timer = window.setTimeout(() => {
                const url = task.result?.assets?.[0]?.url
                if (url) {
                    setThemeUrl(url)
                    onGeneratedThemeSongUrl?.(url)
                    setThemeNotice(t('creation.common.media.themeReady'))
                }
                setThemeJobId(null)
            }, 0)
            return () => window.clearTimeout(timer)
        }
        if (task.status === 'failed' || task.status === 'canceled') {
            const timer = window.setTimeout(() => {
                setThemeError(task.error?.detail || mediaErrorCopy({ category: task.status }, 'theme', t))
                setThemeNotice(null)
                setThemeJobId(null)
            }, 0)
            return () => window.clearTimeout(timer)
        }
    }, [onGeneratedThemeSongUrl, t, tasks, themeJobId])

    const handleGenerateTheme = async () => {
        if (readOnly) return
        if (!isAuthenticated) {
            onAuthRequired()
            return
        }
        if (themeDisabledReason || songBlocked || !api || themeBusy || composing) return
        const controller = new AbortController()
        themeAbortRef.current = controller
        setThemeBusy(true)
        setThemeError(null)
        setThemeNotice(null)
        try {
            const targetId = await ensureSaved()
            if (!targetId) {
                setThemeError(t('creation.common.media.notices.saveFirst', { noun }))
                return
            }
            const themeFor = template.name.trim() || t('creation.common.media.notices.defaultThemeTarget', { noun })
            const description = songDirection.trim() || t('creation.common.media.notices.defaultThemeDescription', { name: themeFor })
            // A card save can outlive the quote, the selection or the login.
            const current = await musicModels.current(music)
            if (!mountedRef.current || controller.signal.aborted) return
            if (!matchesReviewedSong(music.confirmed, current) || currentQuote.current !== song.quote) {
                setThemeError(t('aiModels.music.reviewBeforeComposing'))
                return
            }
            const job = await api.generateThemeSong(
                { target_type: cardType, target_id: targetId, description, ...(musicModel ? { model_alias: musicModel.alias } : {}), instrumental: themeInstrumental },
                { signal: controller.signal, ...(songPrice ? { maxCredits: songPrice } : {}),
                    ...(musicModel?.offer && { offeringRevision: musicModel.offer.offering_revision }) },
            )
            if (!mountedRef.current) return
            registerThemeSongJob(job)
            setThemeJobId(job.job_id)
            const url = job.assets?.[0]?.url
            if (job.status === 'completed' && url) {
                setThemeUrl(url)
                onGeneratedThemeSongUrl?.(url)
                setThemeNotice(t('creation.common.media.themeReady'))
            } else if (job.status === 'failed') {
                setThemeError(mediaErrorCopy(job.error ?? { category: job.status }, 'theme', t))
            } else {
                setThemeNotice(t('creation.common.media.themeComposing'))
            }
        } catch (err) {
            if (!mountedRef.current) return
            if (controller.signal.aborted) {
                setThemeError(t('creation.common.media.notices.themeCanceled'))
            } else {
                setThemeError(mediaErrorCopy(err, 'theme', t))
            }
        } finally {
            if (mountedRef.current) setThemeBusy(false)
            themeAbortRef.current = null
        }
    }

    // The viewer's role decides one thing here: only root sees (and sets) the models that write the prompts.
    const isRoot = useContext(AuthContext)?.user?.user_type === 'root'
    const imageKeys = useImageModelKeys()
    /** Root only, under a picker: the app model that writes this generator's prompt. Users do not choose it. */
    const writerRow = (feature: 'image_prompt' | 'theme_song_writer', label: string, busy: boolean) => isRoot && (
        <div className="flex flex-wrap items-center justify-between gap-2">
            <span className="font-ui text-caption text-parchment-400">{label}</span>
            <ModelPicker feature={feature} disabled={busy} />
        </div>
    )
    // One picker for the image generator: the model, what it costs, and its key when it runs on the user's own.
    // A visitor has no model list; generating asks them to sign in first.
    const imageModelPicker = isAuthenticated && (
        <div className="flex flex-col gap-1.5">
            <Field label={t('aiModels.image.label')}>
                <ImageModelPickerView variant="field" status={imageProfile.failed ? 'failed' : imageProfile.loaded ? 'ready' : 'loading'}
                    models={imageProfile.profiles} known={imageProfile.known} value={imageProfile.chosen} defaultId={imageProfile.defaultId}
                    follows={imageProfile.follows} problem={imageProfile.problem} keys={imageKeys} disabled={imgBusy} isRoot={isRoot}
                    refreshFailed={imageProfile.blocked && imageProfile.refreshFailed}
                    onChange={imageProfile.select} onRetry={imageProfile.reload} />
                {order.reason && (imageProfile.blocked || !!imageChoice?.value || !!shown?.offer) && !order.recovering &&
                    <p role="status" className="text-label text-amber-500">{t(order.reason)}</p>}
            </Field>
            {!order.recovering && <MediaCreditHint estimate={portrait} onRetry={shown?.offer && order.refreshPrice} />}
            {cardType === 'character' && shown && shown.supports_character_reference === false &&
                <p role="status" className="text-caption text-parchment-300">{t('chatImages.visual.textOnly')}</p>}
            {writerRow('image_prompt', t('aiModels.image.writer'), imgBusy)}
        </div>
    )

    // One picker for the music generator, beside the instrumental switch: the server's models, and the caller's
    // remembered choice, saved as it changes.
    const themeControls = (
        <div className="flex flex-col gap-1.5">
            <div className="flex flex-wrap items-end gap-3">
                {isAuthenticated && (
                    <div className="min-w-[min(14rem,100%)] flex-1">
                        <Field label={t('aiModels.music.label')} helper={musicModel?.offer?.duration_mode === 'maximum'
                            && !songUnavailable && songPrice && t('aiModels.music.fixedPrice')}>
                            <MusicModelPicker variant="field" disabled={themeBusy} />
                        </Field>
                    </div>
                )}
                <div className="inline-flex h-11 items-center gap-2 font-ui text-xs text-parchment-300">
                    <span>{t('creation.common.media.instrumentalLabel')}</span>
                    <Switch
                        size="sm"
                        checked={themeInstrumental}
                        onChange={setThemeInstrumental}
                        disabled={themeBusy || (!instrumentalOffered && !themeInstrumental)}
                        aria-label={t('creation.common.media.instrumentalLabel')}
                    />
                </div>
            </div>
            {lengthMismatch
                ? <p role="status" className="font-ui text-caption text-amber-500">{t('aiModels.music.lengthMismatch', { seconds: musicModel?.offer?.duration_seconds })}</p>
                : songUnavailable
                ? <p role="status" className="font-ui text-caption text-amber-500">{songReason}</p>
                : instrumentalConflict
                ? <p role="status" className="font-ui text-caption text-amber-500">{t('aiModels.music.keepInstrumental', { name: musicModel?.name })}</p>
                : !instrumentalOffered && musicModel
                ? <p className="font-ui text-[11px] leading-snug text-parchment-400">{t('creation.common.media.instrumentalUnsupported', { name: musicModel.name })}</p>
                : themeInstrumental && <p className="font-ui text-[11px] leading-snug text-parchment-400">{t('creation.common.media.instrumentalHint')}</p>}
            <MediaCreditHint estimate={lengthMismatch ? { changed: true } : song} onRetry={musicModel?.offer && (() => {
                reloadBalance()
                music.reload()
                setSongRefresh(n => n + 1)
            })} />
            {writerRow('theme_song_writer', t('aiModels.music.writer'), themeBusy)}
        </div>
    )
    // While a song for this card is composing, that is what the section says, whoever started it.
    const shownThemeNotice = composing ? t('creation.common.media.themeComposing') : themeNotice

    /* --------------------------- media history --------------------------- */
    const [historyOpen, setHistoryOpen] = useState(false)
    const [historyTab, setHistoryTab] = useState<'images' | 'themes'>('images')

    const openHistory = (whichTab: 'images' | 'themes') => {
        if (!isAuthenticated) {
            onAuthRequired()
            return
        }
        setHistoryTab(whichTab)
        setHistoryOpen(true)
    }

    // Rendered once per layout (like `imageControls`). Selecting an image points the
    // card's image_url; selecting a theme updates both the local player and the
    // persisted theme_song_url. The creators' onImageUrl/onThemeSongUrl handlers
    // persist either immediately when the card already exists; an unsaved new card
    // picks them up on Create via its payload.
    const historyDrawer = (
        <MediaHistoryDrawer
            open={historyOpen}
            onClose={() => setHistoryOpen(false)}
            cardType={cardType}
            cardName={template.name}
            themeTargetId={themeTargetId}
            workspaceId={workspaceId}
            currentImageUrl={imageUrl}
            chatReference={readOnly ? undefined : chatReference}
            currentThemeSongUrl={themeUrl}
            onSelectImage={(url) => onImageUrl(url)}
            onSelectTheme={(url) => {
                setThemeUrl(url)
                onThemeSongUrl(url)
            }}
            tab={historyTab}
            onTabChange={setHistoryTab}
        />
    )

    const resolvedImage = resolveMediaUrl(imageUrl)
    const resolvedTheme = resolveMediaUrl(themeUrl)
    const themeButtonLabel = themeBusy ? t('creation.common.media.starting') : composing ? t('creation.common.media.composing')
        : (resolvedTheme ? t('creation.common.media.regenerateTheme') : t('creation.common.media.generateTheme'))
            + (songPrice ? ' · ' + t('accountCredits.price', { amount: songPrice }) : '')
    const isAdventure = cardType === 'adventure_template'
    const imageLabel = isAdventure
        ? t('creation.common.media.coverImage')
        : cardType === 'world'
          ? t('creation.common.media.settingImage')
          : cardType === 'item'
            ? t('creation.common.media.itemImage')
            : t('creation.common.media.profileImage')
    const imgBusyLabel =
        imgBusyKind === 'upload'
            ? t('creation.common.media.uploading')
            : imgStage === 'pending' || imgStage === 'in_progress' || imgStage === 'mirroring'
              ? t(`creation.common.media.stages.${imgStage}`)
              : t('creation.common.media.generating')
    const imageStage: ImageGenerationStage = imgBusyKind === 'upload'
        ? 'uploading'
        : imgStage === 'pending' || imgStage === 'in_progress' || imgStage === 'mirroring'
          ? imgStage
          : 'starting'
    const imageFeedback = (
        <>
            {imgBusy && <ImageGenerationStatus stage={imageStage} />}
            {imgNotice && <p role="status" className="text-caption text-parchment-300">{imgNotice}</p>}
            {imgError && <p role="alert" className="text-caption text-blood-300">{imgError}</p>}
        </>
    )

    // Rendered once per layout — the hidden picker drives Replace/Upload, the
    // lightbox drives View. Both read the same refs/state as the action buttons.
    const imageControls = (
        <>
            <input
                ref={fileInputRef}
                type="file"
                accept="image/png,image/jpeg,image/webp"
                hidden
                onChange={handleFileChange}
            />
            <ImageLightbox open={viewerOpen} src={resolvedImage} alt={template.name} onClose={() => setViewerOpen(false)} />
            <PortraitReview review={order.review} run={generateImage} disabled={readOnly || imgBusy || !isAuthenticated} />
            <ImageKeyDialog provider={imageProfile.keyPrompt} onSubmit={imageProfile.submitKey} onCancel={imageProfile.cancelKey} />
        </>
    )

    if (layout === 'compact') {
        return (
            <ReadOnlyFieldset disabled={readOnly}>
            <div className="flex flex-col gap-4 border-t border-parchment-50/10 pt-5">
                <div className="flex flex-col gap-0.5">
                    <Eyebrow tone="arcane">{isAdventure ? t('creation.common.media.coverTheme') : t('creation.common.media.portraitTheme')}</Eyebrow>
                    <p className="font-narrative text-xs leading-snug text-parchment-400">
                        {t('creation.common.media.compactBlurb')}
                    </p>
                </div>

                {/* Portrait */}
                <div className="flex flex-col gap-2.5">
                    {imageControls}
                    <div className="flex items-center gap-2">
                        <Icon icon={ImagePlus} size={15} className="text-arcane-300" />
                        <Eyebrow tone="muted">{imageLabel}</Eyebrow>
                    </div>
                    {imageModelPicker}
                    {resolvedImage && (
                        <div className="group relative">
                            <Portrait name={template.name} src={resolvedImage} height={150} className="rounded-xl" />
                            <PortraitActions
                                onView={() => setViewerOpen(true)}
                                onReplace={openFilePicker}
                                onRemove={handleRemoveImage}
                                disabled={imgBusy}
                            />
                        </div>
                    )}
                    {imageFeedback}
                    <CreatorTextarea
                        aria-label={t('creation.common.media.artDirectionLabel')}
                        value={direction}
                        onChange={setDirection}
                        rows={2}
                        placeholder={t('creation.common.media.artDirectionPlaceholderCompact')}
                    />
                    {imgBusy ? (
                        <div className="flex flex-wrap justify-end gap-2">
                            {imgJobBusy && <Button variant="secondary" size="sm" onClick={() => imgAbortRef.current?.abort()}>
                                {imgBusyKind === 'generate' ? t('creation.common.media.stopWaiting') : t('common.cancel')}
                            </Button>}
                            <Button variant="arcane" size="sm" disabled iconLeft={<Icon icon={Sparkles} size={15} />}>
                                {imgBusyLabel}
                            </Button>
                        </div>
                    ) : (
                        <>
                            <Button variant="arcane" size="sm" full disabled={portraitBlocked} onClick={handleGenerateImage} iconLeft={<Icon icon={Sparkles} size={15} />}>
                                {order.recovering ? t('imageProfiles.portrait.recover') : resolvedImage
                                    ? t('creation.common.media.regenerateImage', { label: imageLabel.toLowerCase() })
                                    : t('creation.common.media.generateImage', { label: imageLabel.toLowerCase() })}{portraitSuffix}
                            </Button>
                            <div className="flex items-center justify-center gap-3">
                                {!resolvedImage && (
                                    <button
                                        type="button"
                                        onClick={openFilePicker}
                                        className="text-[11px] text-parchment-400 underline-offset-2 transition-colors hover:text-parchment-200 hover:underline"
                                    >
                                        {t('creation.common.media.uploadOwn')}
                                    </button>
                                )}
                                <button
                                    type="button"
                                    onClick={() => openHistory('images')}
                                    className="inline-flex items-center gap-1 text-[11px] text-arcane-300 underline-offset-2 transition-colors hover:text-arcane-300 hover:underline"
                                >
                                    <Icon icon={History} size={12} /> {t('creation.common.media.browseGallery')}
                                </button>
                            </div>
                        </>
                    )}
                </div>

                <div className="h-px bg-parchment-50/[.07]" />

                {/* Theme song */}
                <div className="flex flex-col gap-2.5">
                    <div className="flex items-center gap-2">
                        <Icon icon={Music2} size={15} className="text-arcane-300" />
                        <Eyebrow tone="muted">{t('creation.common.media.musicTheme')}</Eyebrow>
                    </div>
                    {resolvedTheme && (
                        <AudioWavePlayer
                            src={resolvedTheme}
                            title={template.name.trim() ? t('creation.common.media.themeSuffix', { name: template.name.trim() }) : t('creation.common.media.themeFallback')}
                            trackMeta={{
                                cardName: template.name.trim() || undefined,
                                cardType,
                                cardId: themeTargetId,
                                artworkUrl: resolveMediaUrl(imageUrl),
                            }}
                            className="rounded-xl border border-arcane-500/20 bg-ink-800/60 p-2.5"
                        />
                    )}
                    <CreatorTextarea
                        aria-label={t('creation.common.media.songDirectionLabel')}
                        value={songDirection}
                        onChange={setSongDirection}
                        rows={2}
                        placeholder={t('creation.common.media.songDirectionPlaceholderCompact')}
                    />
                    {themeControls}
                    {themeDisabledReason ? (
                        <Eyebrow tone="muted">{themeDisabledReason}</Eyebrow>
                    ) : (
                        <>
                            {shownThemeNotice && <p className="text-xs text-arcane-300">{shownThemeNotice}</p>}
                            {themeError && <p className="text-xs text-blood-500">{themeError}</p>}
                        </>
                    )}
                    {themeBusy ? (
                        <div className="flex justify-end gap-2">
                            <Button variant="secondary" size="sm" onClick={() => themeAbortRef.current?.abort()}>
                                {t('common.cancel')}
                            </Button>
                            <Button variant="arcane" size="sm" disabled iconLeft={<Icon icon={Sparkles} size={15} />}>
                                {themeButtonLabel}
                            </Button>
                        </div>
                    ) : (
                        <Button
                            variant="arcane"
                            size="sm"
                            full
                            onClick={handleGenerateTheme}
                            disabled={composing || songBlocked || Boolean(themeDisabledReason)}
                            iconLeft={<Icon icon={Sparkles} size={15} />}
                        >
                            {themeButtonLabel}
                        </Button>
                    )}
                    <button
                        type="button"
                        onClick={() => openHistory('themes')}
                        className="inline-flex items-center justify-center gap-1 self-center text-[11px] text-arcane-300 underline-offset-2 transition-colors hover:text-arcane-300 hover:underline"
                    >
                        <Icon icon={History} size={12} /> {t('creation.common.media.browseThemes')}
                    </button>
                </div>

                {historyDrawer}
            </div>
            </ReadOnlyFieldset>
        )
    }

    return (
        <ReadOnlyFieldset disabled={readOnly}>
        <div className="flex flex-col gap-8">
            {/* Portrait */}
            <div className="flex flex-col gap-4">
                {imageControls}
                <SectionHeader as="h3" icon={ImagePlus} tone="arcane" title={imageLabel} />
                {imageModelPicker}
                <div className="grid gap-4 sm:grid-cols-[180px_1fr]">
                    <div className="group relative">
                        <Portrait name={template.name} src={resolvedImage} height={180} className="rounded-xl" />
                        {resolvedImage && (
                            <PortraitActions
                                onView={() => setViewerOpen(true)}
                                onReplace={openFilePicker}
                                onRemove={handleRemoveImage}
                                disabled={imgBusy}
                            />
                        )}
                    </div>
                    <div className="flex flex-col gap-3">
                        {imageFeedback}
                        <CreatorField label={t('creation.common.media.artDirectionLabel')} tooltip={t('creation.common.media.artDirectionHelper')}>
                            <CreatorTextarea
                                value={direction}
                                onChange={setDirection}
                                rows={3}
                                placeholder={t('creation.common.media.artDirectionPlaceholder')}
                            />
                        </CreatorField>
                        <div className="flex flex-wrap items-center justify-between gap-2">
                            <Button variant="ghost" disabled={imgBusy} onClick={() => openHistory('images')} iconLeft={<Icon icon={History} size={16} />}>
                                {t('creation.common.media.gallery')}
                            </Button>
                            <div className="flex flex-wrap justify-end gap-2">
                                {imgJobBusy && (
                                    <Button variant="secondary" onClick={() => imgAbortRef.current?.abort()}>
                                        {imgBusyKind === 'generate' ? t('creation.common.media.stopWaiting') : t('common.cancel')}
                                    </Button>
                                )}
                                {!imgBusy && !resolvedImage && (
                                    <Button variant="secondary" onClick={openFilePicker} iconLeft={<Icon icon={ImageUp} size={16} />}>
                                        {t('creation.common.media.upload')}
                                    </Button>
                                )}
                                <Button
                                    variant="arcane"
                                    onClick={handleGenerateImage}
                                    disabled={imgBusy || portraitBlocked}
                                    iconLeft={<Icon icon={Sparkles} size={16} />}
                                >
                                    {imgBusy ? imgBusyLabel : order.recovering ? t('imageProfiles.portrait.recover') : resolvedImage ? t('creation.common.media.regeneratePortrait') : t('creation.common.media.generatePortrait')}{!imgBusy && portraitSuffix}
                                </Button>
                            </div>
                        </div>
                    </div>
                </div>
            </div>

            {/* Theme song */}
            <div className="flex flex-col gap-4">
                <SectionHeader as="h3" icon={Music2} tone="arcane" title={t('creation.common.media.musicTheme')} />
                {resolvedTheme && (
                    <AudioWavePlayer
                        src={resolvedTheme}
                        title={template.name.trim() ? t('creation.common.media.themeSuffix', { name: template.name.trim() }) : t('creation.common.media.themeFallback')}
                        trackMeta={{
                            cardName: template.name.trim() || undefined,
                            cardType,
                            cardId: themeTargetId,
                            artworkUrl: resolveMediaUrl(imageUrl),
                        }}
                        className="rounded-xl border border-arcane-500/20 bg-ink-800/60 p-3"
                    />
                )}
                <CreatorField label={t('creation.common.media.songDirectionLabel')} tooltip={t('creation.common.media.songDirectionHelper')}>
                    <CreatorTextarea
                        value={songDirection}
                        onChange={setSongDirection}
                        rows={3}
                        placeholder={t('creation.common.media.songDirectionPlaceholder')}
                    />
                </CreatorField>
                {themeControls}
                {themeDisabledReason ? (
                    <Eyebrow tone="muted">{themeDisabledReason}</Eyebrow>
                ) : (
                    <>
                        {shownThemeNotice && <p className="text-sm text-arcane-300">{shownThemeNotice}</p>}
                        {themeError && <p className="text-sm text-blood-500">{themeError}</p>}
                    </>
                )}
                <div className="flex items-center justify-between gap-2">
                    <Button variant="ghost" onClick={() => openHistory('themes')} iconLeft={<Icon icon={History} size={16} />}>
                        {t('creation.common.media.history')}
                    </Button>
                    <div className="flex justify-end gap-2">
                        {themeBusy && (
                            <Button variant="secondary" onClick={() => themeAbortRef.current?.abort()}>
                                {t('common.cancel')}
                            </Button>
                        )}
                        <Button
                            variant="arcane"
                            onClick={handleGenerateTheme}
                            disabled={themeBusy || composing || songBlocked || Boolean(themeDisabledReason)}
                            iconLeft={<Icon icon={Sparkles} size={16} />}
                        >
                            {themeButtonLabel}
                        </Button>
                    </div>
                </div>
            </div>

            {historyDrawer}
        </div>
        </ReadOnlyFieldset>
    )
}
