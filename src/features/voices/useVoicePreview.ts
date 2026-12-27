/**
 * "Hear these settings" (D18, 05 §6, 09 §4.4, EP-6): a metered render of one
 * fixed `text_id` with a voice and its settings.
 *
 * - One request at a time, latest wins: a new run aborts the previous request,
 *   and a sequence number drops any late response, so a slow preview never
 *   replaces a newer one (the D30 preview race).
 * - Allowance is shared per account through PreviewAllowanceProvider, seeded
 *   from account usage and reconciled across tabs and interrupted requests.
 * - Unconfirmed requests authorize zero credits. A server price precondition
 *   opens the session confirmation and retries the same input with a cap of 1.
 *   A cached result succeeds at cap 0 without consuming that confirmation.
 * - 428 `attestation_required` opens the attestation prompt and retries once
 *   (`useAttestation().withAttestation`).
 * - The audio comes from the shared clip cache (`audioClips`): a render that
 *   played before (the same `/voice-presets/preview/{cache_key}.mp3`) starts
 *   without a download. Each clip plays from this hook's own object URL,
 *   revoked when replaced or on unmount.
 * - Thought previews play at ×0.708 (D16), times the voice's `gain_db` when the
 *   server sends one.
 * - The body is `{voice_key, settings, emotion, text_id, language, max_credit_cost}` (EP-6). There is
 *   one narration quality, so no tier is sent (the server refuses one).
 * - Every clip carries its `signature` (`previewSignature`), so a screen can
 *   tell a clip of other settings from one of the settings shown.
 * - The account ledger reports remaining renders and free slots separately.
 *   While it loads the voice context supplies both values. nextCostsCredit
 *   says the next render (a cache miss) costs 1 credit: previews left, none
 *   of them free.
 * - `usage` is the same profile read's D24 usage (narration, calls), for the
 *   Studio usage strip (AC-S3); no extra request.
 * - 05 §6.4: a token-bucket 429 (`rate_limited` with a Retry-After) shows the
 *   rate-limit copy and retries once after that wait (`tokenBucketRetryDelayMs`).
 *   The daily allowance and the in-flight cap are never retried.
 */
import { DEFAULT_FISH_MODEL } from '@/shared/voice/speechAdapters'
import { llmRecoveryMessage } from '@/features/llmProfiles/llmRecovery'
import { useCallback, useEffect, useRef, useState } from 'react'
import { useTranslation } from 'react-i18next'
import type { TFunction } from 'i18next'
import { apiService } from '@/infrastructure/api'
import { useAttestation } from '@/features/legal/attestation/attestationContext'
import type {
    VoiceProvider,
    PreviewTextId,
    VoiceEmotion,
    VoicePresetPreviewRequestV2,
    VoicePresetPreviewResponse,
    VoicePreviewAllowance,
    VoiceSettingsV2,
    VoicePerformance,
    UtterancePerformance,
} from '@/shared'
import { audioClips, type AudioClipCache } from '@/shared/voice/audioClipCache'
import { clipVolume } from '@/shared/voice/clipVolume'
import { usePreviewAllowance } from './usePreviewAllowance'
import { previewCreditConfirmed, usePreviewCreditConfirm } from './usePreviewCreditConfirm'


/** A settings preview (EP-6): a voice and its settings, reading one fixed line (or, with `authoredText`, a comparison line). */
export interface VoicePreviewInput {
    modelId?: import('@/shared').FishSpeechModel
    performance?: VoicePerformance | UtterancePerformance | null
    authoredText?: string
    provider?: VoiceProvider
    voiceKey: string
    /** Amount shown on a published preset's play button, never part of the audio identity. */
    displayedMaximum?: 0 | 1
    settings: VoiceSettingsV2 | null
    emotion: VoiceEmotion | null
    textId: PreviewTextId
    /** The language of the chosen text set. */
    language: string
    /** What the clip belongs to (a saved voice's card, the editor), so a page shows it only there. */
    key?: string | null
}

export interface VoicePreviewClip {
    /** Object URL of the rendered audio. */
    src: string
    /** The input's `key`, or null. */
    key: string | null
    textId: PreviewTextId
    /** The language of the rendered text. */
    language: string
    /** The rendered text when the server sends it; otherwise the chooser's text. */
    text: string | null
    /** Element volume, 0..1 (thought factor and `gain_db`, D16). */
    volume: number
    cached: boolean
    /** A fresh render or the voice's catalog sample (no fixed-text transcript). */
    source?: 'render' | 'sample' | null
    /** What was asked for (`previewSignature` of the input): a screen compares it with what it shows now. */
    signature: string
}

/** Why the last preview did not play. `limitReached` shows in the allowance helper, not as an error. */
export type VoicePreviewProblem = 'limitReached' | 'rateLimited' | 'noCredits' | 'voiceUnavailable' | 'unavailable' | 'attestation' | 'failed'

type Status = 'idle' | 'loading' | 'ready' | 'error'

interface PreviewState {
    status: Status
    clip: VoicePreviewClip | null
    problem: VoicePreviewProblem | null
    creditCode?: string
}

const IDLE: PreviewState = { status: 'idle', clip: null, problem: null }

/** 429 codes for the daily preview limit (D18). */
const DAILY_LIMIT_CODES: ReadonlySet<string> = new Set(['daily_limit_reached', 'preview_limit_reached', 'preview_limit_hit', 'daily_limit'])

/** Token-bucket 429s (D37) keep the daily count. */
const RATE_LIMIT_CODES: ReadonlySet<string> = new Set(['rate_limited', 'rate_limit_exceeded', 'too_many_requests'])

interface ErrorLike {
    status?: unknown
    code?: unknown
    category?: unknown
    name?: unknown
    retryAfterSeconds?: unknown
    details?: unknown
}

function isAbort(error: unknown): boolean {
    return (error as ErrorLike | null)?.name === 'AbortError'
}

/** The `previews_left` an error body carries (`detail.previews_left`), or null. */
export function previewsLeftOf(error: unknown): number | null {
    const details = (error as ErrorLike | null)?.details
    return details && typeof details === 'object' ? count((details as { previews_left?: unknown }).previews_left) : null
}

/**
 * Why a preview failed. A 429 is the daily limit when its code or
 * `previews_left: 0` says so, or when nothing marks it as the token bucket (a
 * code, `retry_after`, or previews still left).
 */
export function classifyPreviewError(error: unknown): VoicePreviewProblem {
    const failure = (error ?? {}) as ErrorLike
    const status = typeof failure.status === 'number' ? failure.status : 0
    const code = typeof failure.code === 'string' ? failure.code.toLowerCase() : ''
    if (status === 428 || code === 'attestation_required') return 'attestation'
    if (status === 429) {
        const left = previewsLeftOf(error)
        if (DAILY_LIMIT_CODES.has(code) || left === 0) return 'limitReached'
        const bucket = RATE_LIMIT_CODES.has(code) || failure.category === 'rate_limited' || typeof failure.retryAfterSeconds === 'number'
        return bucket || left !== null ? 'rateLimited' : 'limitReached'
    }
    if (status === 402 || code === 'insufficient_credits') return 'noCredits'
    if (code === 'voice_unavailable') return 'voiceUnavailable'
    if (status === 503 || code === 'moderation_unavailable') return 'unavailable'
    return 'failed'
}

/**
 * The longest Retry-After a token-bucket 429 is retried after on its own (05 §6.4).
 * The recipe-preview bucket (6/min) never asks for more than 10 s; a longer wait
 * is shown as the rate-limit copy only, so a spinner never hangs on a bad header.
 */
export const MAX_AUTO_RETRY_AFTER_SECONDS = 30

/**
 * The wait in ms before the one automatic retry of a preview 429 (05 §6.4),
 * or null when it is not retried. The BFF tells its 429s apart by code: the
 * recipe-preview token bucket (and the reservation race) answer `rate_limited`
 * with `retry_after_seconds` and a `Retry-After` header; the daily allowance
 * answers `daily_limit_reached` with `previews_left: 0`, and the in-flight cap
 * `CREDIT_CONCURRENCY_LIMIT`. Only the first is retried, and only when it
 * says how long to wait.
 */
export function tokenBucketRetryDelayMs(error: unknown): number | null {
    const failure = (error ?? {}) as ErrorLike
    if (failure.status !== 429) return null
    const code = typeof failure.code === 'string' ? failure.code.toLowerCase() : ''
    if (!RATE_LIMIT_CODES.has(code) || previewsLeftOf(error) === 0) return null
    const seconds = failure.retryAfterSeconds
    if (typeof seconds !== 'number' || !Number.isFinite(seconds) || seconds < 0 || seconds > MAX_AUTO_RETRY_AFTER_SECONDS) return null
    return Math.ceil(seconds * 1000)
}

/** Resolves after `ms`, or rejects with an `AbortError` when the signal aborts first. */
function abortableDelay(ms: number, signal: AbortSignal): Promise<void> {
    return new Promise((resolve, reject) => {
        const aborted = () => Object.assign(new Error('The preview was stopped.'), { name: 'AbortError' })
        if (signal.aborted) {
            reject(aborted())
            return
        }
        const onAbort = () => {
            clearTimeout(timer)
            reject(aborted())
        }
        const timer = setTimeout(() => {
            signal.removeEventListener('abort', onAbort)
            resolve()
        }, ms)
        signal.addEventListener('abort', onAbort, { once: true })
    })
}

const PROBLEM_KEYS: Record<Exclude<VoicePreviewProblem, 'limitReached'>, string> = {
    rateLimited: 'voices.preview.rateLimited',
    noCredits: 'voices.preview.noCredits',
    voiceUnavailable: 'voices.preview.voiceUnavailable',
    unavailable: 'voices.preview.unavailable',
    attestation: 'attestation.required',
    failed: 'voices.preview.error',
}

/** Inline error copy; the daily limit has none (the allowance helper says it). */
export function previewProblemMessage(problem: VoicePreviewProblem | null, t: TFunction): string | null {
    if (!problem || problem === 'limitReached') return null
    return t(PROBLEM_KEYS[problem])
}

function count(value: unknown): number | null {
    return typeof value === 'number' && Number.isFinite(value) && value >= 0 ? Math.floor(value) : null
}

/**
 * The transcript under a played clip: the server's text, else the chooser's fixed
 * text. A catalog sample (EP-6 `source: 'sample'`) is the voice's own recording,
 * not the fixed line, so it has none (null).
 */
export function clipTranscript(clip: Pick<VoicePreviewClip, 'text' | 'source'>, fixedText: string): string | null {
    if (clip.source === 'sample') return null
    return clip.text ?? fixedText
}

/** The response's audio path: its `url`, else the documented `/voice-presets/preview/{cache_key}.mp3`. */
export function previewAudioUrl(response: VoicePresetPreviewResponse | null | undefined): string | null {
    if (!response) return null
    if (typeof response.url === 'string' && response.url.trim()) return response.url
    if (typeof response.cache_key === 'string' && response.cache_key.trim()) {
        return `/voice-presets/preview/${encodeURIComponent(response.cache_key)}.mp3`
    }
    return null
}

/** Audio identity only; run adds the separately authorized spending cap. */
export function previewRequestBody(input: VoicePreviewInput): VoicePresetPreviewRequestV2 {
    return {
        voice_key: input.voiceKey,
        ...(input.provider === 'fish_audio' ? { schema_version: 3 as const, provider: 'fish_audio' as const } : {}),
        ...(input.provider === 'fish_audio' ? { model_id: input.modelId ?? DEFAULT_FISH_MODEL } : {}),
        ...(input.provider === 'fish_audio' && input.performance ? { performance: input.performance } : {}),
        settings: input.settings ?? null,
        emotion: input.emotion ?? null,
        text_id: input.textId,
        language: input.language,
    }
}

/** Who a preview is: the same signature, the same audio. A comparison line counts with its text and direction. */
export function previewSignature(input: Omit<VoicePreviewInput, 'key'>): string {
    return JSON.stringify([previewRequestBody({ ...input, key: null }), input.authoredText ?? null, input.authoredText !== undefined ? input.performance ?? null : null])
}

export interface UseVoicePreviewOptions {
    /** Seeds the allowance while true (an open drawer, a signed-in page). */
    enabled?: boolean
    userHash?: string | null
    /** The previews left that the voice context reported: shown until the account's own read answers. */
    seed?: VoicePreviewAllowance | null
    /** Where the audio is kept (tests); default the shared clip cache. */
    clips?: AudioClipCache
}

export function useVoicePreview({ enabled = true, userHash = null, seed = null, clips = audioClips }: UseVoicePreviewOptions = {}) {
    const { t } = useTranslation()
    const attestation = useAttestation()
    const attestationRef = useRef(attestation)
    const [state, setState] = useState<PreviewState>(IDLE)
    const allowance = usePreviewAllowance(enabled, userHash)
    const { previewsLeft, freePreviewsLeft, usage, beginRequest, setAllowance, refreshAllowance, invalidate } = allowance
    const account = allowance.userHash
    const credit = usePreviewCreditConfirm(account)
    const guardCredit = credit.guard
    const cancelCredit = credit.cancel
    const seq = useRef(0)
    const controller = useRef<AbortController | null>(null)
    const objectUrl = useRef<string | null>(null)

    useEffect(() => {
        attestationRef.current = attestation
    }, [attestation])

    const replaceObjectUrl = useCallback((next: string | null) => {
        if (objectUrl.current) URL.revokeObjectURL(objectUrl.current)
        objectUrl.current = next
    }, [])

    useEffect(() => () => {
        seq.current += 1
        if (controller.current) invalidate()
        controller.current?.abort()
        controller.current = null
        if (objectUrl.current) URL.revokeObjectURL(objectUrl.current)
        objectUrl.current = null
    }, [invalidate])

    const execute = useCallback(async function executePreview(input: VoicePreviewInput, approved = false) {
        cancelCredit()
        if (controller.current) invalidate()
        controller.current?.abort()
        const abort = new AbortController()
        controller.current = abort
        const mine = ++seq.current
        const allowanceRequest = beginRequest()
        // A hint (including an unknown or stale free count) never authorizes a debit.
        // The session notice is not consent to exceed this play button's price.
        // A cache hit is always allowed, even when the daily quota is empty.
        const maxCreditCost = approved || (input.displayedMaximum !== 0 && previewCreditConfirmed(account)) ? 1 : 0
        setState((current) => ({ ...current, status: 'loading', problem: null, creditCode: undefined }))

        const once = () => input.authoredText !== undefined
            ? apiService.previewVoicePerformance({ voice_key: input.voiceKey, text: input.authoredText,
                model_id: input.modelId ?? DEFAULT_FISH_MODEL,
                language: input.language as 'en' | 'es', kind: input.textId, emotion: input.emotion,
                performance: input.performance as UtterancePerformance, max_credit_cost: maxCreditCost }, abort.signal)
            : apiService.previewVoice({ ...previewRequestBody(input), max_credit_cost: maxCreditCost }, { signal: abort.signal })
        // 05 §6.4: a token-bucket 429 shows its copy, waits its Retry-After and retries once.
        let bucketRetried = false
        const request = async () => {
            try {
                return await once()
            } catch (error) {
                const delay = bucketRetried ? null : tokenBucketRetryDelayMs(error)
                if (delay === null || mine !== seq.current) throw error
                bucketRetried = true
                setState((current) => ({ ...current, status: 'loading', problem: 'rateLimited' }))
                await abortableDelay(delay, abort.signal)
                setState((current) => ({ ...current, problem: null }))
                return once()
            }
        }
        try {
            const gate = attestationRef.current
            const response = await (gate ? gate.withAttestation(request) : request())
            const left = count(response?.previews_left)
            // A stopped clip stays stopped, but its completed render still consumed allowance.
            if (left !== null) setAllowance(left, count(response?.free_previews_left), allowanceRequest)
            if (mine !== seq.current) return
            const url = previewAudioUrl(response)
            if (!url) throw new Error('The preview response has no audio.')
            const blob = await clips.get(url)
            if (mine !== seq.current) return
            const text = typeof response.text === 'string' && response.text.trim() ? response.text : null
            const gainDb = response.gain_db ?? 0
            const src = URL.createObjectURL(blob)
            replaceObjectUrl(src)
            setState({
                status: 'ready',
                problem: null,
                clip: {
                    src,
                    key: input.key ?? null,
                    textId: input.textId,
                    language: input.language,
                    text,
                    volume: clipVolume(1, gainDb, input.textId),
                    cached: response.cached === true,
                    source: response.source === 'sample' || response.source === 'render' ? response.source : null,
                    signature: previewSignature(input),
                },
            })
        } catch (error) {
            if (mine !== seq.current || isAbort(error)) return
            const failure = error as ErrorLike
            const details = failure?.details as { required_credit_cost?: unknown; free_previews_left?: unknown } | undefined
            if (failure?.status === 409 && failure.code === 'preview_credit_confirmation_required' && maxCreditCost === 0 && details?.required_credit_cost === 1) {
                setAllowance(previewsLeftOf(error), count(details.free_previews_left), allowanceRequest)
                setState(current => ({ ...current, status: current.clip ? 'ready' : 'idle', problem: null }))
                guardCredit(true, () => {
                    if (mine === seq.current && !abort.signal.aborted) void executePreview(input, true)
                }, input.displayedMaximum === 0)
                return
            }
            const problem = classifyPreviewError(error)
            const left = previewsLeftOf(error)
            if (left !== null) {
                setAllowance(left, null, allowanceRequest)
            } else if (problem === 'limitReached') {
                setAllowance(0, 0, allowanceRequest)
                // The server's own count wins when the profile reports one.
                refreshAllowance()
            }
            const creditCode = typeof failure?.code === 'string' && failure.code.startsWith('CREDIT_') ? failure.code : undefined
            setState((current) => ({ ...current, status: 'error', problem, creditCode }))
        } finally {
            if (controller.current === abort) controller.current = null
        }
    }, [account, beginRequest, cancelCredit, clips, guardCredit, invalidate, replaceObjectUrl, setAllowance, refreshAllowance])

    const run = useCallback((input: VoicePreviewInput) => execute(input), [execute])

    /**
     * Abort the client wait (the server may still finish and cache the render); keep the last clip.
     * A stopped load drops its problem: the token-bucket wait's copy has nothing pending after it.
     */
    const stop = useCallback(() => {
        seq.current += 1
        cancelCredit()
        if (controller.current) invalidate()
        controller.current?.abort()
        controller.current = null
        setState((current) => (current.status === 'loading' ? { ...current, status: current.clip ? 'ready' : 'idle', problem: null } : current))
    }, [cancelCredit, invalidate])

    /** Stop and forget the clip (another text chosen, the drawer closed). */
    const reset = useCallback(() => {
        seq.current += 1
        cancelCredit()
        if (controller.current) invalidate()
        controller.current?.abort()
        controller.current = null
        replaceObjectUrl(null)
        setState((current) => (current === IDLE ? current : IDLE))
    }, [cancelCredit, invalidate, replaceObjectUrl])

    useEffect(() => { reset() }, [account, reset])

    // Until the account's own read answers, the voice context's count stands in for it. It is never written into
    // the allowance: a read already under way keeps its answer.
    const left = previewsLeft ?? seed?.previewsLeft ?? null
    const free = previewsLeft !== null ? freePreviewsLeft : seed?.freePreviewsLeft ?? null

    return {
        status: state.status,
        loading: state.status === 'loading',
        clip: state.clip,
        problem: state.problem,
        error: state.problem && state.creditCode
            ? llmRecoveryMessage({ code: state.creditCode }, t) ?? previewProblemMessage(state.problem, t)
            : previewProblemMessage(state.problem, t),
        previewsLeft: left,
        /** Free renders left today (AC-P5); null when unknown. */
        freePreviewsLeft: free,
        /** The next render (a cache miss) costs 1 credit: previews left, none free (05 §6.3). */
        nextCostsCredit: left !== null && left > 0 && free === 0,
        /** Today's narration and call usage from the same profile read (AC-S3), or null. */
        usage,
        credit,
        limitReached: left === 0,
        run,
        stop,
        reset,
        refreshAllowance,
    }
}

export type VoicePreview = ReturnType<typeof useVoicePreview>
