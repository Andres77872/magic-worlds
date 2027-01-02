import { useFeatureFlags } from '@/shared/hooks/useFeatureFlags'
import type { LlmSelection } from '@/shared/types/llm.types'
import { prepareLlmDispatch } from '@/infrastructure/api/llmPreparation'
import { useCallback, useEffect, useLayoutEffect, useReducer, useRef, useState } from 'react'
import { makeRequestId } from '@/utils/uuid'
import { isSessionPersonaError } from '@/utils/characterRoles'
import { i18n } from '@/app/i18n'
import { registerActiveVoiceCall } from '@/features/call/activeVoiceCall'
import { reduceLiveTranscript, type LiveTranscriptLine } from '@/features/call/liveTranscript'
import { voiceErrorCode } from '@/infrastructure/api/voiceSocket'
import { authSession, type AuthSessionSnapshot } from '@/infrastructure/api/authSession'
import type {
    CallTranscriptSegment,
    VoiceAudioFormat,
    VoiceCallLimits,
    VoiceCallState,
    VoiceEndReason,
    VoiceErrorCategory,
    VoiceInputEvent,
    VoiceSocketClientFrame,
    VoiceSocketServerFrame,
} from '@/shared/types/voice.types'
import type { EffectiveVoice, VoiceSubstitutionReason } from '@/shared/types/voiceCatalog.types'
import type { StoredCharacterVoice } from '@/shared/types/voicePreset.types'
import { isSubstitutionReason, readEffectiveVoice } from '@/shared/voice/effectiveVoice'
import { VoicePlaybackBuffer, type VoicePlaybackState } from '../audio/voicePlaybackBuffer'
import { DEFAULT_CALL_AUDIO_FORMAT, isPlayableCallChunk } from '../audio/audioFormat'
import type { CapturedVoiceSegment } from '../audio/voiceVadWorklet'
import { CONFIRMED_VOICE_MS, hasDistinctSpeech } from '../audio/voiceActivity'
import { createVoiceActivityWorker, VoiceInputFrames, type InputFailure } from '../audio/voiceInputFrames'
import { VoiceSegmentQueue } from '../audio/voiceSegmentQueue'
import { isCallsFeatureEnabled } from '@/shared/featureFlags'
import { type MicrophoneCaptureApi, type MicrophoneCaptureStatus, type VoiceVadTuning, useMicrophoneCapture } from './useMicrophoneCapture'
import { type VoiceCallSocketApi, useVoiceCallSocket } from './useVoiceCallSocket'
import { useSessionWorkspace } from './useSessionWorkspace'
import { useAttestation } from '@/features/legal/attestation/attestationContext'
import type { VoiceSocketStatus } from '@/infrastructure/api'

type VoiceStartFrame = Extract<VoiceSocketClientFrame, { type: 'voice_start' }>
type VoiceErrorFrame = Extract<VoiceSocketServerFrame, { type: 'voice_error' }>
function withCallUsage(limits: VoiceCallLimits | null, usage?: VoiceCallLimits['credit_usage']) {
    if (!limits || !usage || !Number.isSafeInteger(usage.billable_ms) || !Number.isSafeInteger(usage.credits)
        || usage.billable_ms < (limits.credit_usage?.billable_ms ?? 0)
        || usage.credits < (limits.credit_usage?.credits ?? 0)) return limits
    const held = usage.held_credits ?? 0
    const maximum = usage.max_credits ?? limits.credit_usage?.max_credits
    if (!Number.isSafeInteger(held) || held < 0
        || maximum != null && (!Number.isSafeInteger(maximum) || usage.credits + held > maximum)
        || limits.credit_usage?.max_credits != null && maximum !== limits.credit_usage.max_credits) return limits
    return { ...limits, credit_usage: maximum == null ? usage : { ...usage, max_credits: maximum } }
}

type VoiceReadyFrame = Extract<VoiceSocketServerFrame, { type: 'voice_ready' }>
type VoiceStateSnapshotFrame = Extract<VoiceSocketServerFrame, { type: 'voice_state_snapshot' }>
type VoiceSegmentAckFrame = Extract<VoiceSocketServerFrame, { type: 'voice_segment_ack' }>
type TranscriptFinalFrame = Extract<VoiceSocketServerFrame, { type: 'transcript_final' }>
type VoiceTurnStartFrame = Extract<VoiceSocketServerFrame, { type: 'voice_turn_start' }>
type VoiceAudioChunkFrame = Extract<VoiceSocketServerFrame, { type: 'voice_audio_chunk' }>
type VoiceAudioFinalFrame = Extract<VoiceSocketServerFrame, { type: 'voice_audio_final' }>
type VoiceTurnEndFrame = Extract<VoiceSocketServerFrame, { type: 'voice_turn_end' }>
type VoiceCancelledFrame = Extract<VoiceSocketServerFrame, { type: 'voice_cancelled' }>
type VoiceEndedFrame = Extract<VoiceSocketServerFrame, { type: 'voice_ended' }>

export interface VoiceCallControllerError {
    category: VoiceErrorCategory
    /** Stable, traceable code (e.g. VOICE_BUSY) — matches the backend + console logs. */
    code?: string
    message: string
    retryAfterSeconds?: number
    /** Fatal errors end the call; non-fatal ones are transient notices that clear themselves. */
    fatal?: boolean
}

export interface UseVoiceCallControllerOptions {
    sessionId: number | null
    /**
     * Workspace R1: the chat's own workspace (`chat.organization.workspace_id`);
     * omitted, the workspace committed when the call screen opened. Consent,
     * segments, the socket and the end request all stay in it.
     */
    workspaceId?: string | null
    /** Create a draft chat after consent and successful microphone access. */
    ensureSession?: () => Promise<number>
    authKey?: string | null
    consentGranted: boolean
    consentVersion?: 'voice-v2' | 'voice-v3' | 'voice-v4'
    enabled?: boolean
    clientCallId?: string
    autoBargeIn?: boolean
    vad?: VoiceVadTuning
    playbackBuffer?: VoicePlaybackBuffer
    /** The voice picked for this call only (sent on `voice_start`); null/absent: the chat's voice. */
    callVoice?: StoredCharacterVoice | null
}

export interface VoiceCallControllerApi {
    state: VoiceCallState
    socketStatus: VoiceCallSocketApi['socketStatus']
    micStatus: MicrophoneCaptureStatus
    inputProgress: 'device' | 'capturing' | 'confirming' | null
    voiceSessionId: string | null
    activeTurnId: string | null
    limits: VoiceCallLimits | null
    transcript: string | null
    assistantText: string
    /** The running transcript of this call (final user lines + streamed replies), oldest first. */
    transcriptLines: readonly LiveTranscriptLine[]
    error: VoiceCallControllerError | null
    /** Why the call ended (server `voice_ended.reason`, or `user`), once it has. */
    endReason: VoiceEndReason | null
    uploadQueueDepth: number
    elapsedSeconds: number
    /** Seconds until the server's max call length, once the call is live. */
    remainingSeconds: number | null
    isMuted: boolean
    /** Live mic input level (0..1), throttled — drives the call waveform. */
    inputLevel: number
    /** The browser blocked autoplay; `resumePlayback` must run from a user gesture. */
    autoplayBlocked: boolean
    /** Echo cancellation is off, so auto barge-in is disabled (speakers would trigger it). */
    echoCancellationOff: boolean
    /** WS-S1: the announced assistant audio (mp3 44.1 kHz when `voice_ready.audio` is missing). */
    audioFormat: VoiceAudioFormat | null
    /** WS-S1: the voice the call speaks with. */
    effectiveVoice: EffectiveVoice | null
    ttsModelId: string | null
    /** WS-S1: the card voice's name when it was replaced, else null. */
    originalVoiceName: string | null
    /** WS-S2: the substitution reason the reply chunks carry, else null. */
    substitutionReason: VoiceSubstitutionReason | null
    /** R1-BE-04: the substitute a mid-call swap speaks with (`voice_audio_chunk.voice_name`), else null. */
    replacedVoiceName: string | null
    /** The current reply's audio could not be played (unsupported format): it shows as text. */
    audioUnsupported: boolean
    startCall: (budget?: VoiceStartFrame['credit_budget'], selection?: LlmSelection) => Promise<boolean>
    endCall: () => Promise<void>
    bargeIn: () => boolean
    mute: () => void
    unmute: () => void
    resumePlayback: () => Promise<void>
    dismissError: () => void
}

/** How long to wait for the server's voice_ready after voice_start before surfacing an error. */
const VOICE_READY_TIMEOUT_MS = 15_000
/**
 * Segment cap until the server advertises its own (`max_segment_duration_ms`, 30 s by default,
 * so 29.5 s after SEGMENT_LIMIT_MARGIN_MS); builds that advertise none reject > 8 s.
 */
const DEFAULT_MAX_SEGMENT_MS = 7_500
/** Headroom below the server's max segment length (trailing silence, timing jitter). */
const SEGMENT_LIMIT_MARGIN_MS = 500
/**
 * While the character is audible, require more voiced speech before it counts as
 * an interruption, so short backchannels ("mm-hm") and echo don't cut it off
 * (LiveKit's min interruption duration is 0.5 s).
 */
const BARGE_IN_MIN_SPEECH_MS = 500
/**
 * File calls have no live transcription against which to check speaker
 * echo. Allow their echo canceller to settle before the first interruption.
 */
const AEC_WARMUP_MS = 3_000
const DEFAULT_MIN_SPEECH_MS = 250
/** A barge-in the server never confirms (no turn was active) stops showing after this. */
const BARGE_IN_SETTLE_MS = 2_000
/** Non-fatal notices clear themselves after this long. */
const NOTICE_TTL_MS = 8_000
/** WS-C2 playback progress cadence while a reply plays (R-22). */
const PLAYBACK_PROGRESS_MS = 500
/**
 * The worklet reports the mic level ~30×/s; re-rendering the call screen that often is
 * wasted work. Publish at most ~12×/s, and only when the level visibly changed.
 */
const LEVEL_UPDATE_INTERVAL_MS = 80
const LEVEL_UPDATE_EPSILON = 0.02

const TERMINAL_ERROR_CATEGORIES = new Set<VoiceErrorCategory>([
    'disabled',
    'consent_required',
    'consent_stale',
    'quota_exceeded',
    'auth',
    'not_found',
])

/**
 * `voice_error{code:'attestation_required'}` (D26): the call start is the socket
 * handshake, so no 428 is possible. Terminal by code whatever the category; the
 * attestation prompt opens and the user starts the call again (09 §2.2, §4.6).
 */
const ATTESTATION_REQUIRED_CODE = 'attestation_required'

/** Rejection reasons that just mean "nothing intelligible was said" — never shown. */
const SILENT_REJECTIONS = new Set(['no_speech', 'too_short'])

/** Lifecycles in which the call holds (or may soon hold) a server call and its quota. */
const REGISTERED_LIFECYCLES = new Set<string>(['requesting_permission', 'connecting', 'live', 'ending'])
/** A call that is starting or running and that nothing is ending yet. */
const ACTIVE_LIFECYCLES = new Set<string>(['requesting_permission', 'connecting', 'live'])

type CallLifecycle =
    | 'disabled'
    | 'idle'
    | 'consent_required'
    | 'requesting_permission'
    | 'connecting'
    | 'live'
    | 'ending'
    | 'ended'
    | 'error'

/** Server-side progress of the latest user turn. */
type TurnPhase = 'none' | 'uploading' | 'transcribing' | 'thinking' | 'streaming'

interface DerivedStateInput {
    lifecycle: CallLifecycle
    reconnecting: boolean
    bargingIn: boolean
    userSpeaking: boolean
    playback: VoicePlaybackState['status']
    turnPhase: TurnPhase
}

/**
 * The visible call state, derived from independent sources instead of being set
 * imperatively by each frame: "speaking" follows actual playback (not server
 * frames), so a late HTTP response or `voice_turn_end` can never flip the UI to
 * "Transcribing" while the character is still audible.
 */
/** A stall mid-reply (after audio was heard in the same turn) still reads as playing. */
function audiblePlaybackStatus(
    status: VoicePlaybackState['status'],
    turnId: string | null,
    audibleTurnId: string | null,
): VoicePlaybackState['status'] {
    return status === 'buffering' && audibleTurnId !== null && audibleTurnId === turnId ? 'playing' : status
}

export function deriveVoiceCallState(input: DerivedStateInput): VoiceCallState {
    if (input.lifecycle !== 'live') return input.lifecycle
    if (input.reconnecting) return 'reconnecting'
    if (input.bargingIn) return 'barge_in'
    if (input.playback === 'playing' || input.playback === 'blocked') return 'assistant_speaking'
    if (input.userSpeaking) return 'user_speaking'
    switch (input.turnPhase) {
        case 'uploading':
            return 'uploading_segment'
        case 'transcribing':
            return 'transcribing'
        case 'thinking':
        case 'streaming':
            return 'assistant_thinking'
        case 'none':
            return input.playback === 'buffering' ? 'assistant_thinking' : 'listening'
    }
}

export function useVoiceCallController(options: UseVoiceCallControllerOptions): VoiceCallControllerApi {
    useFeatureFlags()
    const [createdSessionId, setCreatedSessionId] = useState<number | null>(null)
    const sessionId = createdSessionId ?? options.sessionId
    const sessionIdRef = useRef(sessionId)
    useEffect(() => { sessionIdRef.current = sessionId }, [sessionId])
    const optionsRef = useRef(options)
    useEffect(() => { optionsRef.current = options })
    const featureEnabled = isCallsFeatureEnabled() && (options.enabled ?? true)
    const mountedRef = useRef(true)
    // Workspace R1: every request of this call rides the chat's own workspace.
    const callWorkspace = useSessionWorkspace(options.workspaceId)
    const apiRef = useRef(callWorkspace.api)
    const workspaceIdRef = useRef(callWorkspace.workspaceId)
    const workspaceActiveRef = useRef(callWorkspace.active)
    const callOwnerRef = useRef<(Pick<AuthSessionSnapshot, 'authEpoch' | 'accountKey' | 'userHash'> & {
        workspace: string | null
        chat: number | null
    }) | null>(null)
    // D26: null outside the attestation provider (isolated renders and tests).
    const attestation = useAttestation()
    const attestationRef = useRef(attestation)
    useEffect(() => { attestationRef.current = attestation }, [attestation])
    useLayoutEffect(() => {
        apiRef.current = callWorkspace.api
        workspaceIdRef.current = callWorkspace.workspaceId
        workspaceActiveRef.current = callWorkspace.active
    }, [callWorkspace.active, callWorkspace.api, callWorkspace.workspaceId])
    /** An end the server has not acknowledged yet (keeps the call registered for a retry). */
    const pendingEndRef = useRef<{ sessionId: number; voiceSessionId: string } | null>(null)
    const registrationRef = useRef<(() => void) | null>(null)
    const endForSwitchRef = useRef<() => Promise<void>>(async () => undefined)

    const lifecycleRef = useRef<CallLifecycle>(featureEnabled ? 'idle' : 'disabled')
    const turnPhaseRef = useRef<TurnPhase>('none')
    const userSpeakingRef = useRef(false)
    const playbackStatusRef = useRef<VoicePlaybackState['status']>('idle')
    const playbackTurnIdRef = useRef<string | null>(null)
    /** Turn whose audio has actually been heard; a later stall in that turn is still "speaking". */
    const audibleTurnIdRef = useRef<string | null>(null)
    const bargingInRef = useRef(false)
    const reconnectingRef = useRef(false)
    const stateRef = useRef<VoiceCallState>(featureEnabled ? 'idle' : 'disabled')

    const [state, setState] = useState<VoiceCallState>(featureEnabled ? 'idle' : 'disabled')
    const [lifecycle, setLifecycleState] = useState<CallLifecycle>(featureEnabled ? 'idle' : 'disabled')
    const [voiceSessionId, setVoiceSessionId] = useState<string | null>(null)
    const [activeTurnId, setActiveTurnId] = useState<string | null>(null)
    const [limits, setLimits] = useState<VoiceCallLimits | null>(null)
    const [transcriptLines, dispatchTranscript] = useReducer(reduceLiveTranscript, [])
    const lastLine = transcriptLines[transcriptLines.length - 1]
    const userLine = lastLine?.role === 'user' ? lastLine : transcriptLines[transcriptLines.length - 2]
    const transcript = userLine?.role === 'user' && userLine.turnId === lastLine.turnId ? userLine.text : null
    const assistantText = lastLine?.role === 'assistant' ? lastLine.text : ''
    const [error, setError] = useState<VoiceCallControllerError | null>(null)
    const [endReason, setEndReason] = useState<VoiceEndReason | null>(null)
    const [uploadQueueDepth, setUploadQueueDepth] = useState(0)
    const [elapsedSeconds, setElapsedSeconds] = useState(0)
    const [inputLevel, setInputLevel] = useState(0)
    const lastLevelRef = useRef({ value: 0, at: 0 })
    const [autoplayBlocked, setAutoplayBlocked] = useState(false)
    // R1 call audio (WS-S1/S2): set from `voice_ready`.
    const [audioFormat, setAudioFormat] = useState<VoiceAudioFormat | null>(null)
    const [effectiveVoice, setEffectiveVoice] = useState<EffectiveVoice | null>(null)
    const [ttsModelId, setTtsModelId] = useState<string | null>(null)
    const [originalVoiceName, setOriginalVoiceName] = useState<string | null>(null)
    const [substitutionReason, setSubstitutionReason] = useState<VoiceSubstitutionReason | null>(null)
    const [replacedVoiceName, setReplacedVoiceName] = useState<string | null>(null)
    const [audioUnsupported, setAudioUnsupported] = useState(false)
    const unsupportedTurnRef = useRef<string | null>(null)
    /** The turn whose reply text `assistantText` shows (captions are cut to `kept_chars` on truncation). */
    const captionTurnIdRef = useRef<string | null>(null)
    const interruptedAudioRef = useRef(new Set<string>())
    const recoveringTurnRef = useRef<string | null>(null)
    const historyReadRef = useRef(0)
    const playbackProgressRef = useRef<ReturnType<typeof setInterval> | null>(null)

    const clientCallIdRef = useRef(options.clientCallId ?? createClientCallId())
    const voiceSessionIdRef = useRef<string | null>(null)
    const activeTurnIdRef = useRef<string | null>(null)
    const uploadsRef = useRef<VoiceSegmentQueue | null>(null)
    const inputRef = useRef<VoiceInputFrames | null>(null)
    const standbyWorkerRef = useRef<Worker | null>(null)
    const [awaitingInput, setAwaitingInput] = useState(false)
    const [hasSamples, setHasSamples] = useState(false)
    const inputAckRef = useRef(false)
    const inputBargeTimer = useRef<ReturnType<typeof setTimeout> | null>(null)
    const interruption = useRef({ sustained: false, distinct: false })
    const captionLinesRef = useRef(transcriptLines)
    useLayoutEffect(() => { captionLinesRef.current = transcriptLines }, [transcriptLines])
    const inputTiming = useRef({ gesture: 0, firstBlock: 0, ready: 0, firstAck: 0, firstText: 0, firstPlayback: 0 })
    // Preload only on the initial setup. Recreating the worker as the call
    // ends can start a second WASM download just before leaving the screen.
    useEffect(() => {
        if (lifecycle !== 'idle' || options.consentVersion !== 'voice-v4' || !featureEnabled
            || typeof Worker === 'undefined') return
        let worker: Worker
        try {
            worker = createVoiceActivityWorker()
        } catch {
            return
        }
        standbyWorkerRef.current = worker
        const release = () => {
            if (standbyWorkerRef.current === worker) {
                standbyWorkerRef.current = null
                worker.terminate()
            }
        }
        worker.onerror = release
        worker.onmessage = event => { if (event.data?.type === 'failed') release() }
        return release
    }, [featureEnabled, lifecycle, options.consentVersion])
    const profilePreparationRef = useRef<AbortController | null>(null)
    const handledRejectionsRef = useRef<Set<number>>(new Set())
    const serverTurnActiveRef = useRef(false)
    /** Turn id the server is currently working on (from transcript_final / turn_start). */
    const serverTurnIdRef = useRef<string | null>(null)
    const socketRef = useRef<VoiceCallSocketApi | null>(null)
    const captureRef = useRef<MicrophoneCaptureApi | null>(null)
    const callTimerRef = useRef<ReturnType<typeof setInterval> | null>(null)
    const callStartedAtRef = useRef<number | null>(null)
    const readyTimeoutRef = useRef<ReturnType<typeof setTimeout> | null>(null)
    const noticeTimerRef = useRef<ReturnType<typeof setTimeout> | null>(null)
    const errorRef = useRef<VoiceCallControllerError | null>(null)
    const bargeInTimerRef = useRef<ReturnType<typeof setTimeout> | null>(null)
    const wakeLockRef = useRef<WakeLockSentinel | null>(null)
    const firstPlaybackAtRef = useRef<number | null>(null)
    const playbackRef = useRef<VoicePlaybackBuffer | null>(null)

    // The buffer is owned per mount: unmount disposes it (detaching its audio events),
    // so a StrictMode re-mount must get a fresh one or "speaking" would never fire.
    useEffect(() => {
        const buffer = optionsRef.current.playbackBuffer ?? new VoicePlaybackBuffer()
        playbackRef.current = buffer
        return () => {
            buffer.dispose()
            if (playbackRef.current === buffer) playbackRef.current = null
        }
    }, [])

    const recompute = useCallback(() => {
        const next = deriveVoiceCallState({
            lifecycle: lifecycleRef.current,
            reconnecting: reconnectingRef.current,
            bargingIn: bargingInRef.current,
            userSpeaking: userSpeakingRef.current,
            playback: audiblePlaybackStatus(playbackStatusRef.current, playbackTurnIdRef.current, audibleTurnIdRef.current),
            turnPhase: turnPhaseRef.current,
        })
        if (next === stateRef.current) return
        stateRef.current = next
        if (mountedRef.current) setState(next)
    }, [])

    /** Keep the tab's active-call registration in step with the lifecycle (see `activeVoiceCall`). */
    const syncCallRegistration = useCallback(() => {
        const holdsCall = REGISTERED_LIFECYCLES.has(lifecycleRef.current) || pendingEndRef.current !== null
        if (holdsCall && !registrationRef.current && mountedRef.current) {
            registrationRef.current = registerActiveVoiceCall({
                workspaceId: workspaceIdRef.current,
                end: () => endForSwitchRef.current(),
            })
        } else if (!holdsCall && registrationRef.current) {
            registrationRef.current()
            registrationRef.current = null
        }
    }, [])

    const setLifecycle = useCallback((next: CallLifecycle) => {
        lifecycleRef.current = next
        if (mountedRef.current) setLifecycleState(next)
        recompute()
        syncCallRegistration()
    }, [recompute, syncCallRegistration])

    const setTurnPhase = useCallback((next: TurnPhase) => {
        turnPhaseRef.current = next
        recompute()
    }, [recompute])

    /** Settle the turn phase once nothing is uploading and no server turn is running. */
    const settleTurnPhase = useCallback(() => {
        if (!uploadsRef.current?.size && !serverTurnActiveRef.current) setTurnPhase('none')
    }, [setTurnPhase])

    const clearCallTimer = useCallback(() => {
        if (callTimerRef.current) {
            clearInterval(callTimerRef.current)
            callTimerRef.current = null
        }
    }, [])

    const clearReadyTimeout = useCallback(() => {
        if (readyTimeoutRef.current) {
            clearTimeout(readyTimeoutRef.current)
            readyTimeoutRef.current = null
        }
    }, [])

    const clearBargeIn = useCallback(() => {
        if (bargeInTimerRef.current) {
            clearTimeout(bargeInTimerRef.current)
            bargeInTimerRef.current = null
        }
        if (!bargingInRef.current) return
        bargingInRef.current = false
        recompute()
    }, [recompute])

    const startCallTimer = useCallback(() => {
        clearCallTimer()
        callStartedAtRef.current = Date.now()
        setElapsedSeconds(0)
        callTimerRef.current = setInterval(() => {
            if (mountedRef.current && callStartedAtRef.current !== null) {
                setElapsedSeconds(Math.max(0, Math.floor((Date.now() - callStartedAtRef.current) / 1000)))
            }
        }, 1000)
    }, [clearCallTimer])

    const setControllerError = useCallback((next: VoiceCallControllerError | null) => {
        if (noticeTimerRef.current) {
            clearTimeout(noticeTimerRef.current)
            noticeTimerRef.current = null
        }
        errorRef.current = next
        if (mountedRef.current) setError(next)
        if (next && !next.fatal) {
            noticeTimerRef.current = setTimeout(() => {
                noticeTimerRef.current = null
                if (errorRef.current === next) errorRef.current = null
                if (mountedRef.current) setError((current) => (current === next ? null : current))
            }, NOTICE_TTL_MS)
        }
    }, [])

    /**
     * A failed turn arrives as a typed `voice_error`, then `voice_turn_end{failed}`, then the
     * upload's HTTP error. Keep the first (most specific) notice instead of a generic one.
     */
    const setNoticeUnlessShowing = useCallback((next: VoiceCallControllerError) => {
        const prior = errorRef.current
        if (prior) {
            // HTTP can finish after a generic socket terminal, including when
            // the detailed voice_error frame was lost during reconnection.
            if (prior.fatal || next.code !== 'PROVIDER_RATE_LIMITED') return
            if (prior.code === next.code && prior.retryAfterSeconds !== undefined) return
        }
        setControllerError(next)
    }, [setControllerError])

    /** Drop a transient notice once the conversation visibly moves on. */
    const clearNotice = useCallback(() => {
        if (errorRef.current && !errorRef.current.fatal) errorRef.current = null
        if (mountedRef.current) setError((current) => (current && !current.fatal ? null : current))
    }, [])

    const acquireWakeLock = useCallback(async () => {
        if (wakeLockRef.current || typeof navigator === 'undefined' || !('wakeLock' in navigator)) return
        if (typeof document !== 'undefined' && document.visibilityState !== 'visible') return
        try {
            const sentinel = await navigator.wakeLock.request('screen')
            if (lifecycleRef.current === 'live' && mountedRef.current) {
                wakeLockRef.current = sentinel
                sentinel.addEventListener('release', () => {
                    if (wakeLockRef.current === sentinel) wakeLockRef.current = null
                })
            } else {
                void sentinel.release().catch(() => undefined)
            }
        } catch {
            // Wake lock is best-effort (denied in low-power mode, unsupported browsers).
        }
    }, [])

    const releaseWakeLock = useCallback(() => {
        const sentinel = wakeLockRef.current
        wakeLockRef.current = null
        if (sentinel) void sentinel.release().catch(() => undefined)
    }, [])

    const stopPlaybackProgress = useCallback(() => {
        if (playbackProgressRef.current) {
            clearInterval(playbackProgressRef.current)
            playbackProgressRef.current = null
        }
    }, [])

    /** WS-C2: while a reply plays, report how much of it played every 500 ms. */
    const startPlaybackProgress = useCallback((turnId: string) => {
        stopPlaybackProgress()
        playbackProgressRef.current = setInterval(() => {
            if (reconnectingRef.current) return
            const played = playbackRef.current?.playedMs?.(turnId)
            if (typeof played !== 'number') return
            socketRef.current?.playback?.(turnId, played)
        }, PLAYBACK_PROGRESS_MS)
    }, [stopPlaybackProgress])

    const releaseAttenuation = useCallback(() => {
        if (inputBargeTimer.current) clearTimeout(inputBargeTimer.current)
        inputBargeTimer.current = null
        interruption.current = { sustained: false, distinct: false }
        playbackRef.current?.attenuate?.(false)
    }, [])

    const stopLocalResources = useCallback((stopOptions?: { closeSocket?: boolean; cancelPlayback?: boolean }) => {
        profilePreparationRef.current?.abort()
        profilePreparationRef.current = null
        stopPlaybackProgress()
        releaseAttenuation()
        inputRef.current?.close()
        inputRef.current = null
        if (mountedRef.current) {
            setAwaitingInput(false)
            setInputLevel(0)
        }
        captureRef.current?.stop()
        callOwnerRef.current = null
        historyReadRef.current += 1
        recoveringTurnRef.current = null
        uploadsRef.current?.close()
        uploadsRef.current = null
        if (stopOptions?.cancelPlayback !== false) playbackRef.current?.cancel({
            voice_session_id: voiceSessionIdRef.current ?? undefined,
            turn_id: activeTurnIdRef.current ?? undefined,
        })
        if (stopOptions?.closeSocket !== false) socketRef.current?.close()
        clearCallTimer()
        clearReadyTimeout()
        clearBargeIn()
        releaseWakeLock()
        dispatchTranscript({ type: 'settle' })
        serverTurnActiveRef.current = false
        serverTurnIdRef.current = null
        userSpeakingRef.current = false
        reconnectingRef.current = false
        turnPhaseRef.current = 'none'
        // The call is over: nothing reaches its voice session any more — no segment of a
        // "Call again" upload, no second HTTP end at unmount (S-1). Callers that still need
        // the id (the end request) read it before calling this.
        voiceSessionIdRef.current = null
        if (mountedRef.current) setVoiceSessionId(null)
    }, [clearBargeIn, clearCallTimer, clearReadyTimeout, releaseAttenuation, releaseWakeLock, stopPlaybackProgress])

    const failInput = useCallback((code: InputFailure) => {
        if (!mountedRef.current || !ACTIVE_LIFECYCLES.has(lifecycleRef.current)) return
        inputRef.current?.close()
        socketRef.current?.end()
        stopLocalResources()
        setControllerError({ category: 'stt_failed', code, message: 'Microphone input stopped.', fatal: true })
        setLifecycle('error')
    }, [setControllerError, setLifecycle, stopLocalResources])

    const mapError = useCallback((unknownError: unknown, fallback: VoiceCallControllerError): VoiceCallControllerError => {
        if (typeof unknownError !== 'object' || unknownError === null) return fallback
        const raw = unknownError as { category?: unknown; code?: unknown; message?: unknown; retryAfterSeconds?: unknown; retry_after_seconds?: unknown; fatal?: unknown }
        const serverCategory = isVoiceErrorCategory(raw.category) ? raw.category : null
        const category = serverCategory ?? fallback.category
        return {
            category,
            // A server-categorized error keeps its own code; the client fallback
            // code only labels failures the server never classified.
            code: typeof raw.code === 'string' ? raw.code : serverCategory ? voiceErrorCode(serverCategory) : fallback.code ?? voiceErrorCode(category),
            message: typeof raw.message === 'string' ? raw.message : fallback.message,
            retryAfterSeconds: typeof raw.retryAfterSeconds === 'number'
                ? raw.retryAfterSeconds
                : typeof raw.retry_after_seconds === 'number'
                  ? raw.retry_after_seconds
                  : fallback.retryAfterSeconds,
            fatal: typeof raw.fatal === 'boolean' ? raw.fatal : fallback.fatal,
        }
    }, [])

    /** Apply the server's segment limit to the running VAD. */
    const applySegmentLimit = useCallback((nextLimits: VoiceCallLimits | null | undefined) => {
        const max = nextLimits?.max_segment_duration_ms
        if (typeof max !== 'number' || !Number.isFinite(max) || max <= SEGMENT_LIMIT_MARGIN_MS * 2) return
        captureRef.current?.configure({ maxSegmentMs: max - SEGMENT_LIMIT_MARGIN_MS })
    }, [])

    const handleRejection = useCallback((seq: number, reason: string | undefined) => {
        if (handledRejectionsRef.current.has(seq)) return
        handledRejectionsRef.current.add(seq)
        if (!SILENT_REJECTIONS.has(reason ?? '')) {
            setControllerError({
                category: reason === 'quota' ? 'quota_exceeded' : 'unsupported_media',
                code: `VOICE_SEGMENT_${(reason ?? 'rejected').toUpperCase()}`,
                message: reason ?? 'Voice segment was rejected.',
                fatal: false,
            })
        }
        settleTurnPhase()
    }, [setControllerError, settleTurnPhase])

    const ownsCall = useCallback((voiceId: string) => {
        const owner = callOwnerRef.current
        return !!owner && mountedRef.current && lifecycleRef.current === 'live'
            && voiceSessionIdRef.current === voiceId && sessionIdRef.current === owner.chat
            && owner.workspace === workspaceIdRef.current && workspaceActiveRef.current
            && authSession.isCurrent(owner)
    }, [])

    const startUploads = useCallback((voiceId: string) => {
        const api = apiRef.current
        const chat = sessionIdRef.current
        if (!api || chat === null || !ownsCall(voiceId)) return
        uploadsRef.current?.ready({
            voiceSessionId: voiceId,
            clientCallId: clientCallIdRef.current,
            current: () => ownsCall(voiceId),
            send: (body, signal) => {
                socketRef.current?.noteSegmentSeq(body.seq)
                setTurnPhase('uploading')
                return api.uploadVoiceSegment(chat, body, { signal })
            },
            rejected: handleRejection,
            failed: (failure) => setNoticeUnlessShowing(mapError(failure, {
                category: 'provider_submission', code: 'VOICE_UPLOAD_FAILED', message: 'Voice segment upload failed.', fatal: false,
            })),
        })
    }, [handleRejection, mapError, ownsCall, setNoticeUnlessShowing, setTurnPhase])

    const sendBargeIn = useCallback((): boolean => {
        const currentVoiceSessionId = voiceSessionIdRef.current
        if (!currentVoiceSessionId || reconnectingRef.current || !ownsCall(currentVoiceSessionId)) return false
        // WS-C1: name the interrupted turn and how much of it played, read before the
        // cancel resets the player. With no turn playing the frame is the bare one.
        const interruptedTurnId = activeTurnIdRef.current
        const frame: Extract<VoiceSocketClientFrame, { type: 'voice_barge_in' }> = { type: 'voice_barge_in', reason: 'barge_in' }
        if (interruptedTurnId) {
            frame.turn_id = interruptedTurnId
            const played = playbackRef.current?.playedMs?.(interruptedTurnId)
            if (typeof played === 'number' && Number.isFinite(played) && played >= 0) frame.played_ms = Math.round(played)
            dispatchTranscript({ type: 'assistant_interrupted', turnId: interruptedTurnId })
        }
        stopPlaybackProgress()
        playbackRef.current?.cancel({ voice_session_id: currentVoiceSessionId, turn_id: activeTurnIdRef.current ?? undefined })
        activeTurnIdRef.current = null
        if (mountedRef.current) setActiveTurnId(null)
        bargingInRef.current = true
        recompute()
        if (bargeInTimerRef.current) clearTimeout(bargeInTimerRef.current)
        bargeInTimerRef.current = setTimeout(() => {
            bargeInTimerRef.current = null
            bargingInRef.current = false
            recompute()
        }, BARGE_IN_SETTLE_MS)
        return socketRef.current?.bargeIn(frame) ?? false
    }, [ownsCall, recompute, stopPlaybackProgress])

    /** Interrupt the character when the user talks over audible playback. */
    const maybeAutoBargeIn = useCallback(() => {
        if (lifecycleRef.current !== 'live' || optionsRef.current.autoBargeIn === false) return
        const capture = captureRef.current
        // Without echo cancellation the character's own voice from the speakers
        // would trigger this — the manual Interrupt button still works.
        if (capture?.rawFallbackActive || capture?.echoCancellation === false) return
        // Only interrupt what the user can hear: buffering before the first audio is not speech yet.
        if (audiblePlaybackStatus(playbackStatusRef.current, playbackTurnIdRef.current, audibleTurnIdRef.current) !== 'playing') return
        const firstPlaybackAt = firstPlaybackAtRef.current
        if (inputRef.current) {
            if (!userSpeakingRef.current || !interruption.current.sustained || !interruption.current.distinct) return
            releaseAttenuation()
        } else if (firstPlaybackAt !== null && Date.now() - firstPlaybackAt < AEC_WARMUP_MS) return
        sendBargeIn()
    }, [releaseAttenuation, sendBargeIn])

    const handleLocalActivity = useCallback((speaking: boolean) => {
        userSpeakingRef.current = speaking
        releaseAttenuation()
        if (speaking && playbackStatusRef.current === 'playing' && optionsRef.current.autoBargeIn !== false) {
            playbackRef.current?.attenuate?.(true)
            // The draft and sustained local voice may arrive in either order.
            inputBargeTimer.current = setTimeout(() => {
                inputBargeTimer.current = null
                interruption.current.sustained = true
                if (inputRef.current) maybeAutoBargeIn()
            }, BARGE_IN_MIN_SPEECH_MS - CONFIRMED_VOICE_MS)
        }
        recompute()
    }, [maybeAutoBargeIn, recompute, releaseAttenuation])

    const handlePlaybackState = useCallback((playbackState: VoicePlaybackState) => {
        const previous = playbackStatusRef.current
        playbackStatusRef.current = playbackState.status
        playbackTurnIdRef.current = playbackState.turnId
        if (playbackState.status === 'playing') audibleTurnIdRef.current = playbackState.turnId
        else if (playbackState.status === 'idle') audibleTurnIdRef.current = null
        if (mountedRef.current) setAutoplayBlocked(playbackState.status === 'blocked')
        if (playbackState.status === 'playing' && playbackState.turnId) {
            if (previous !== 'playing' || !playbackProgressRef.current) startPlaybackProgress(playbackState.turnId)
        } else if (playbackState.status !== 'playing') {
            stopPlaybackProgress()
        }
        const input = inputRef.current
        if (input && previous !== playbackState.status) {
            const playing = playbackState.status === 'playing'
            input.setPlaying(playing)
            if (captureRef.current?.rawFallbackActive || captureRef.current?.echoCancellation === false) {
                // Without echo cancellation the loudspeaker must not feed
                // the character's own speech back as a new paid turn.
                input.setMuted(playing || captureRef.current.isMuted)
            }
            if (!playing) releaseAttenuation()
        }
        if (playbackState.status === 'playing' && previous !== 'playing') {
            if (input && !inputTiming.current.firstPlayback) {
                inputTiming.current.firstPlayback = performance.now()
                if (import.meta.env.DEV) {
                    const t = inputTiming.current
                    console.info('[voice-call] start timings (ms)', {
                        samples: Math.round(t.firstBlock - t.gesture), ready: Math.round(t.ready - t.gesture),
                        firstAck: Math.round(t.firstAck - t.gesture), firstText: Math.round(t.firstText - t.gesture),
                        playback: Math.round(t.firstPlayback - t.gesture),
                    })
                }
            }
            firstPlaybackAtRef.current ??= Date.now()
            if (!input) captureRef.current?.configure({ minSpeechMs: Math.max(BARGE_IN_MIN_SPEECH_MS, optionsRef.current.vad?.minSpeechMs ?? 0) })
            // Audio became audible while the user is mid-utterance: don't talk over them.
            if (userSpeakingRef.current) {
                if (input) handleLocalActivity(true)
                else maybeAutoBargeIn()
            }
        } else if (playbackState.status === 'idle' && previous !== 'idle') {
            if (!input) captureRef.current?.configure({ minSpeechMs: optionsRef.current.vad?.minSpeechMs ?? DEFAULT_MIN_SPEECH_MS })
            if (!serverTurnActiveRef.current) {
                activeTurnIdRef.current = null
                if (mountedRef.current) setActiveTurnId(null)
            }
        }
        recompute()
    }, [handleLocalActivity, maybeAutoBargeIn, recompute, releaseAttenuation, startPlaybackProgress, stopPlaybackProgress])

    useEffect(() => playbackRef.current?.addStateListener(handlePlaybackState), [handlePlaybackState])

    const handleReady = useCallback((frame: VoiceReadyFrame) => {
        // Resume uses a snapshot. A second ready must never restart uploads
        // or reset the confirmed total or the ceiling of a running call.
        if (ownsCall(frame.voice_session_id)) {
            applySegmentLimit(frame.limits)
            if (frame.credit_usage) setLimits(current => withCallUsage(current, frame.credit_usage))
            return
        }
        if (lifecycleRef.current !== 'connecting' || voiceSessionIdRef.current !== null
            || typeof frame.voice_session_id !== 'string' || !frame.voice_session_id.trim()) return
        clearReadyTimeout()
        // A server that charges on write could debit unheard packets. Refuse
        // the pairing before sending any queued microphone segment.
        if (frame.audio_receipts !== true) {
            socketRef.current?.end()
            stopLocalResources()
            setControllerError({ category: 'conflict', code: 'VOICE_AUDIO_RECEIPTS_REQUIRED',
                message: 'Voice delivery confirmation is unavailable.', fatal: true })
            setLifecycle('error')
            return
        }
        voiceSessionIdRef.current = frame.voice_session_id
        setVoiceSessionId(frame.voice_session_id)
        setLimits(withCallUsage({ ...frame.limits, credit_usage: undefined }, frame.credit_usage))
        applySegmentLimit(frame.limits)
        // WS-S1: every call announces its audio; a frame without it (an older BFF build)
        // plays the default mp3 44.1 kHz format.
        const announced = frame.audio && typeof frame.audio === 'object' ? frame.audio : DEFAULT_CALL_AUDIO_FORMAT
        playbackRef.current?.setAudioFormat?.(announced)
        setAudioFormat(announced)
        setEffectiveVoice(readEffectiveVoice(frame.effective_voice))
        setTtsModelId(typeof frame.tts_model_id === 'string' ? frame.tts_model_id : null)
        setOriginalVoiceName(typeof frame.original_voice_name === 'string' && frame.original_voice_name.trim() ? frame.original_voice_name.trim() : null)
        // A new call (e.g. "Call again" on the same screen) starts with no chunk reason and no notice.
        setSubstitutionReason(null)
        setReplacedVoiceName(null)
        unsupportedTurnRef.current = null
        setAudioUnsupported(false)
        handledRejectionsRef.current.clear()
        startCallTimer()
        setLifecycle('live')
        void acquireWakeLock()
        if (inputRef.current) {
            inputTiming.current.ready = performance.now()
            inputRef.current.bind(frame.input)
            if (frame.input?.mode === 'pcm_v1' && frame.input.terms_omitted) setNoticeUnlessShowing({
                category: 'stt_failed', code: 'input_terms_omitted', message: 'Some names could not be used.',
            })
        } else if (frame.input && frame.input.mode !== 'segment_v1') failInput('asr_config_mismatch')
        else startUploads(frame.voice_session_id)
    }, [acquireWakeLock, failInput, setNoticeUnlessShowing, applySegmentLimit, clearReadyTimeout, ownsCall, startUploads, setLifecycle, startCallTimer, setControllerError, stopLocalResources])

    const recoverTranscript = useCallback(async (voiceId: string, turn: string | null, finished: boolean) => {
        const api = apiRef.current
        const chat = sessionIdRef.current
        if (!api || chat === null || !ownsCall(voiceId)) return
        const generation = ++historyReadRef.current
        const current = () => generation === historyReadRef.current && ownsCall(voiceId) && !reconnectingRef.current
        try {
            let segments: CallTranscriptSegment[] = []
            try {
                const saved = await api.getVoiceCallTranscript(voiceId)
                if (!current() || saved.call.voice_session_id !== voiceId || String(saved.call.chat_id) !== String(chat)) return
                segments = saved.segments
            } catch (error) {
                // A new call may have no stored lines yet. An older BFF may
                // expose a text-only answer solely through the same chat.
                if ((error as { status?: number } | null)?.status !== 404) throw error
            }
            if (!current()) return
            // Deliver confirmed lines even if the optional chat read fails.
            if (segments.length) dispatchTranscript({ type: 'recover', segments })
            if (!finished || !turn) return
            const hasReply = segments.some((s) => s.turn_id === turn && s.role === 'assistant' && s.text)
            // Before admission, two segments can become one message. Only
            // the chat knows whether an earlier text was folded into this one.
            const userIndex = segments.findIndex((s) => s.turn_id === turn && s.role === 'user')
            const preceding = segments[userIndex - 1]
            const mayBeMerged = preceding?.role === 'user' && !preceding.turn_id && preceding.text
            if (hasReply && !mayBeMerged) return
            const { messages } = await api.getCharacterChatMessages(chat)
            if (!current()) return
            const recovered: CallTranscriptSegment[] = []
            for (const message of messages) {
                if (message.call?.voice_session_id !== voiceId || message.turn_id !== turn || message.role === 'system') continue
                if (message.role === 'assistant' && hasReply) continue
                const metadata = message.metadata
                const partial = message.role === 'assistant' && message.status === 'failed'
                    && metadata?.partial === true && metadata.response_format === 'mw_spoken_v1'
                if (!partial && message.status !== 'completed') continue
                const text = partial ? metadata?.response_display_text : message.content
                if (typeof text !== 'string' || !text.trim()) continue
                recovered.push({ segment_id: String(message.message_id), seq: message.sequence_no,
                    role: message.role, turn_id: turn, text, partial, status: partial ? 'failed' : 'completed' })
            }
            if (recovered.length) dispatchTranscript({ type: 'recover', segments: [...segments, ...recovered] })
        } catch {
            if (current()) setNoticeUnlessShowing({
                category: 'internal', code: 'VOICE_TRANSCRIPT_UNAVAILABLE', message: 'Call transcript could not be refreshed.', fatal: false,
            })
        }
    }, [ownsCall, setNoticeUnlessShowing])

    const handleStateSnapshot = useCallback((frame: VoiceStateSnapshotFrame) => {
        const voiceId = frame.voice_session_id
        if (!ownsCall(voiceId) || !reconnectingRef.current) return
        if (frame.credit_usage) setLimits(current => withCallUsage(current, frame.credit_usage))
        const previous = activeTurnIdRef.current ?? serverTurnIdRef.current
        const turn = frame.turn_id ?? previous ?? captionTurnIdRef.current
        const identified = Boolean(frame.turn_id) && typeof frame.audio_final === 'boolean' && typeof frame.audio_interrupted === 'boolean'
        const received = turn ? playbackRef.current?.receivedAudioSeq?.(voiceId, turn) ?? 0 : 0
        const gap = !identified || frame.audio_interrupted || received !== frame.last_audio_seq
        const finished = frame.turn_finished ?? (frame.state === 'listening')
        // Discard only the affected playback. A network loss is never a
        // voluntary barge-in and must not shorten the committed reply.
        const discard = (turnId: string) => {
            interruptedAudioRef.current.add(turnId)
            playbackRef.current?.cancel({ voice_session_id: voiceId, turn_id: turnId })
            if (activeTurnIdRef.current === turnId) {
                stopPlaybackProgress()
                activeTurnIdRef.current = null
                setActiveTurnId(null)
            }
        }
        if (previous && previous !== turn) discard(previous)
        if (turn) {
            if (captionTurnIdRef.current !== turn) {
                captionTurnIdRef.current = turn
                if (!finished) dispatchTranscript({ type: 'assistant_start', turnId: turn })
            }
            if (gap) {
                discard(turn)
                if (frame.audio_interrupted || frame.last_audio_seq > 0 || received > 0) {
                    setNoticeUnlessShowing({ category: 'internal', code: 'VOICE_AUDIO_INTERRUPTED', message: 'Audio interrupted.', fatal: false })
                }
            } else if (frame.audio_final) {
                playbackRef.current?.finalize({ type: 'voice_audio_final', voice_session_id: voiceId, turn_id: turn, last_seq: frame.last_audio_seq })
            } else if (previous !== turn) {
                playbackRef.current?.startTurn(voiceId, turn)
                activeTurnIdRef.current = turn
                setActiveTurnId(turn)
            }
            if (finished) dispatchTranscript({ type: 'assistant_end', turnId: turn, status: 'completed' })
        }
        recoveringTurnRef.current = finished ? null : turn
        serverTurnActiveRef.current = !finished && !gap
        serverTurnIdRef.current = serverTurnActiveRef.current ? turn : null
        reconnectingRef.current = false
        clearBargeIn()
        setTurnPhase(serverTurnActiveRef.current ? 'thinking' : 'none')
        void recoverTranscript(voiceId, turn, finished)
        // Older servers with no output cursor may just echo the last attempted
        // upload. A server receipt is authoritative even without an output turn.
        const receipt = frame.confirmed_segment_seq ?? (identified ? frame.last_segment_seq : undefined)
        if (inputRef.current) {
            captureRef.current?.resetPcm?.()
            inputRef.current.bind(frame.input)
        } else uploadsRef.current?.resume(voiceId, receipt)
    }, [clearBargeIn, ownsCall, recoverTranscript, setNoticeUnlessShowing, setTurnPhase, stopPlaybackProgress])

    const handleSocketStatus = useCallback((status: VoiceSocketStatus) => {
        if (lifecycleRef.current !== 'live' || reconnectingRef.current) return
        if (status !== 'connecting' && !(status === 'closed' && inputRef.current)) return
        reconnectingRef.current = true
        if (inputRef.current) {
            inputRef.current.disconnect()
            inputAckRef.current = false
            setAwaitingInput(true)
            dispatchTranscript({ type: 'clear_drafts' })
        }
        uploadsRef.current?.pause()
        recompute()
    }, [recompute])

    const handleSegmentAck = useCallback((frame: VoiceSegmentAckFrame) => {
        if (!ownsCall(frame.voice_session_id)) return
        uploadsRef.current?.acknowledge(frame.seq)
        if (frame.status === 'rejected') {
            handleRejection(frame.seq, frame.reason)
            return
        }
        if (turnPhaseRef.current === 'uploading') setTurnPhase('transcribing')
    }, [handleRejection, ownsCall, setTurnPhase])

    const handleTranscriptFinal = useCallback((frame: TranscriptFinalFrame) => {
        if (!ownsCall(frame.voice_session_id)) return
        uploadsRef.current?.acknowledge(frame.seq)
        clearNotice()
        serverTurnActiveRef.current = true
        serverTurnIdRef.current = frame.turn_id
        dispatchTranscript({ type: 'user_final', turnId: frame.turn_id, seq: frame.seq, text: frame.text })
        setTurnPhase('thinking')
    }, [clearNotice, ownsCall, setTurnPhase])

    const handleTurnStart = useCallback((frame: VoiceTurnStartFrame) => {
        if (!ownsCall(frame.voice_session_id)) return
        if (frame.segment_seq !== undefined) uploadsRef.current?.acknowledge(frame.segment_seq)
        serverTurnActiveRef.current = true
        serverTurnIdRef.current = frame.turn_id
        activeTurnIdRef.current = frame.turn_id
        setActiveTurnId(frame.turn_id)
        dispatchTranscript({ type: 'assistant_start', turnId: frame.turn_id })
        captionTurnIdRef.current = frame.turn_id
        if (unsupportedTurnRef.current !== null) {
            unsupportedTurnRef.current = null
            setAudioUnsupported(false)
        }
        playbackRef.current?.startTurn(frame.voice_session_id, frame.turn_id)
        setTurnPhase('thinking')
    }, [ownsCall, setTurnPhase])

    const handleAudioChunk = useCallback((frame: VoiceAudioChunkFrame) => {
        if (!ownsCall(frame.voice_session_id) || reconnectingRef.current || interruptedAudioRef.current.has(frame.turn_id)) return
        if (serverTurnIdRef.current && frame.turn_id !== serverTurnIdRef.current) return
        const playable = isPlayableCallChunk(frame)
        // Every chunk carries the key (WS-S2): an explicit null (or a missing key) clears an earlier reason.
        const reason = isSubstitutionReason(frame.substitution_reason) ? frame.substitution_reason : null
        setSubstitutionReason((current) => (current === reason ? current : reason))
        // Only chunks after a mid-call swap name the substitute. Never attribute the old model to it.
        const rawName = frame.voice_name
        const voiceName = typeof rawName === 'string' && rawName.trim() ? rawName.trim() : null
        if (voiceName) setTtsModelId(typeof frame.tts_model_id === 'string' ? frame.tts_model_id : null)
        setReplacedVoiceName((current) => (current === voiceName ? current : voiceName))
        // A chunk the player cannot decode is dropped (by the buffer too): the reply stays as text.
        if (!playable) {
            if (unsupportedTurnRef.current !== frame.turn_id) {
                unsupportedTurnRef.current = frame.turn_id
                setAudioUnsupported(true)
            }
            return
        }
        // Chunks of a turn the user already interrupted are dropped by the buffer;
        // they must not resurrect the "speaking" state (or a second barge-in).
        const player = playbackRef.current
        if (!player?.appendChunk(frame)) return
        // An accepted out-of-order chunk may still be waiting behind a gap.
        // Echo only control data, never the audio or any client-side duration.
        if (typeof frame.receipt_id === 'string' && /^[0-9a-f]{32}$/.test(frame.receipt_id)
            && frame.turn_id === serverTurnIdRef.current
            && player.receivedAudioSeq(frame.voice_session_id, frame.turn_id) === frame.seq) {
            socketRef.current?.acknowledgeAudio({
                type: 'voice_audio_ack', voice_session_id: frame.voice_session_id,
                turn_id: frame.turn_id, seq: frame.seq, receipt_id: frame.receipt_id,
            })
        }
        if (activeTurnIdRef.current !== frame.turn_id) {
            activeTurnIdRef.current = frame.turn_id
            setActiveTurnId(frame.turn_id)
        }
        if (turnPhaseRef.current !== 'streaming') setTurnPhase('streaming')
    }, [ownsCall, setTurnPhase])

    const handleAudioFinal = useCallback((frame: VoiceAudioFinalFrame) => {
        if (!ownsCall(frame.voice_session_id) || interruptedAudioRef.current.has(frame.turn_id)) return
        playbackRef.current?.finalize(frame)
    }, [ownsCall])

    /** WS-S3/S4: the server cut the reply where playback stopped; the captions follow (code points, as the BFF counts). */
    const truncateCaption = useCallback((turnId: string | undefined, truncated: boolean | undefined, keptChars: number | undefined) => {
        if (truncated !== true || !turnId) return
        if (typeof keptChars !== 'number' || !Number.isInteger(keptChars) || keptChars < 0) return
        dispatchTranscript({ type: 'assistant_truncate', turnId, keptChars })
    }, [])

    const handleTurnEnd = useCallback((frame: VoiceTurnEndFrame) => {
        if (!ownsCall(frame.voice_session_id)) return
        if (frame.credit_usage) setLimits(current => withCallUsage(current, frame.credit_usage))
        const recovering = recoveringTurnRef.current === frame.turn_id
        if (recovering) recoveringTurnRef.current = null
        if (recovering || (frame.status === 'failed' && frame.partial)) {
            void recoverTranscript(frame.voice_session_id, frame.turn_id, frame.status === 'completed' || frame.partial)
        }
        truncateCaption(frame.turn_id, frame.truncated, frame.kept_chars)
        dispatchTranscript({ type: 'assistant_end', turnId: frame.turn_id, status: frame.status, partial: frame.partial })
        // The end of a turn that was already superseded must not settle the new one.
        if (serverTurnIdRef.current !== null && frame.turn_id !== serverTurnIdRef.current) return
        serverTurnActiveRef.current = false
        serverTurnIdRef.current = null
        clearBargeIn()
        if (frame.status === 'failed') {
            setNoticeUnlessShowing({ category: 'internal', code: 'VOICE_TURN_FAILED', message: 'Voice turn failed.', fatal: false })
        }
        settleTurnPhase()
    }, [clearBargeIn, ownsCall, recoverTranscript, setNoticeUnlessShowing, settleTurnPhase, truncateCaption])

    const handleCancelled = useCallback((frame: VoiceCancelledFrame) => {
        if (!ownsCall(frame.voice_session_id)) return
        truncateCaption(frame.turn_id, frame.truncated, frame.kept_chars)
        if (frame.turn_id && (frame.reason === 'barge_in' || frame.truncated === true)) dispatchTranscript({ type: 'assistant_interrupted', turnId: frame.turn_id })
        playbackRef.current?.cancel(frame)
        if (!frame.turn_id || frame.turn_id === activeTurnIdRef.current) {
            activeTurnIdRef.current = null
            setActiveTurnId(null)
        }
        // The cancelled turn is over server-side; a superseding turn re-opens the
        // phase with its own transcript_final.
        if (!frame.turn_id || frame.turn_id === serverTurnIdRef.current) {
            serverTurnActiveRef.current = false
            serverTurnIdRef.current = null
        }
        clearBargeIn()
        settleTurnPhase()
        recompute()
    }, [clearBargeIn, ownsCall, recompute, settleTurnPhase, truncateCaption])

    const handleSocketError = useCallback((frame: VoiceErrorFrame) => {
        if (frame.voice_session_id !== undefined && !ownsCall(frame.voice_session_id)) return
        if (frame.voice_session_id && frame.credit_usage) setLimits(current => withCallUsage(current, frame.credit_usage))
        const nextError: VoiceCallControllerError = {
            category: frame.category,
            code: frame.code || voiceErrorCode(frame.category),
            message: frame.message,
            retryAfterSeconds: frame.retry_after_seconds,
            fatal: frame.fatal === true || TERMINAL_ERROR_CATEGORIES.has(frame.category) || frame.code === ATTESTATION_REQUIRED_CODE,
        }
        if (!nextError.fatal && nextError.code === 'input_unconfirmed') {
            setNoticeUnlessShowing(nextError)
            if (!serverTurnActiveRef.current) settleTurnPhase()
            return
        }
        if (!nextError.fatal && nextError.code === 'PROVIDER_RATE_LIMITED') {
            setNoticeUnlessShowing(nextError)
        } else {
            setControllerError(nextError)
        }
        // No retry: the call ends, and the user restarts it after attesting.
        if (frame.code === ATTESTATION_REQUIRED_CODE) void attestationRef.current?.requestAttestation()
        if (nextError.fatal) {
            stopLocalResources({ closeSocket: true })
            setLifecycle('error')
            return
        }
        // A non-fatal error ends the current turn, never the call.
        serverTurnActiveRef.current = false
        serverTurnIdRef.current = null
        clearBargeIn()
        settleTurnPhase()
    }, [setNoticeUnlessShowing, clearBargeIn, ownsCall, setControllerError, setLifecycle, settleTurnPhase, stopLocalResources])

    const handleEnded = useCallback((frame: VoiceEndedFrame) => {
        if (!ownsCall(frame.voice_session_id)) return
        if (frame.credit_usage) setLimits(current => withCallUsage(current, frame.credit_usage))
        stopLocalResources({ closeSocket: true })
        if (mountedRef.current) setEndReason(frame.reason)
        setLifecycle('ended')
    }, [ownsCall, setLifecycle, stopLocalResources])

    const handleVadState = useCallback((vadState: 'speech_start' | 'speech_end' | 'silence') => {
        // NOTE: we intentionally do NOT send a `voice_vad` frame. Turns are driven
        // by the uploaded segments (the server merges a split utterance); barge-in
        // uses the supported `voice_barge_in` frame. Keep local state only.
        if (vadState === 'speech_start') {
            userSpeakingRef.current = true
            maybeAutoBargeIn()
        } else {
            userSpeakingRef.current = false
        }
        recompute()
    }, [maybeAutoBargeIn, recompute])

    const handleCapturedSegment = useCallback((segment: CapturedVoiceSegment) => {
        if (import.meta.env.DEV) {
            // Client metrics use the SAME formula the server VAD checks, so this shows
            // exactly which gate fails (server needs rms>=0.012, peak>=0.025, dur>=250ms).
            console.info('[voice-call][SEG]', {
                seq: segment.seq,
                rms: segment.vad.rms,
                peak: segment.vad.peak,
                speech_ms: segment.vad.speech_ms,
                silence_ms: segment.vad.silence_ms,
                duration_ms: segment.duration_ms,
                bytes: segment.byte_length,
            })
        }
        uploadsRef.current?.capture(segment)
    }, [])

    // Declared before the socket hook on purpose: React runs unmount cleanups in declaration
    // order, and the socket hook's closes the socket. Leaving the call screen ends the call over
    // the socket as `navigation` while it is still open; the unmount below still sends the HTTP
    // end. A call already ending sent its own voice_end.
    useEffect(() => () => {
        if (!voiceSessionIdRef.current || lifecycleRef.current !== 'live') return
        inputRef.current?.close()
        socketRef.current?.end('navigation')
    }, [])

    const handleInput = useCallback((frame: VoiceInputEvent) => {
        const input = inputRef.current
        if (!input || lifecycleRef.current !== 'live' || reconnectingRef.current) return
        if (frame.type === 'voice_input_ack') {
            input.ack(frame.generation, frame.frame_seq)
            if (!inputAckRef.current) {
                inputTiming.current.firstAck ||= performance.now()
                inputAckRef.current = true
                setAwaitingInput(false)
            }
        } else if (frame.type === 'voice_input_text') {
            if (frame.text) inputTiming.current.firstText ||= performance.now()
            if (frame.state === 'draft' && userSpeakingRef.current && playbackStatusRef.current === 'playing') {
                const reply = captionLinesRef.current.find(line =>
                    line.role === 'assistant' && line.turnId === playbackTurnIdRef.current)
                interruption.current.distinct = hasDistinctSpeech(frame.text, reply?.text ?? '')
                maybeAutoBargeIn()
            }
            dispatchTranscript({ type: 'user_input', frame })
            if (frame.state === 'final') {
                socketRef.current?.noteSegmentSeq(frame.turn_seq)
                setTurnPhase('thinking')
            } else if (!serverTurnActiveRef.current) {
                setTurnPhase(frame.state === 'draft' ? 'transcribing' : 'none')
            }
        }
    }, [maybeAutoBargeIn, setTurnPhase])

    const socket = useVoiceCallSocket(sessionId, {
        onInput: handleInput,
        getAudioCursor: (voiceId) => {
            if (!ownsCall(voiceId)) return undefined
            const turn = captionTurnIdRef.current ?? activeTurnIdRef.current
            return turn ? { turn_id: turn, last_received_audio_seq: playbackRef.current?.receivedAudioSeq?.(voiceId, turn) ?? 0 }
                : { last_received_audio_seq: 0 }
        },
        onReady: handleReady,
        onStateSnapshot: handleStateSnapshot,
        onSocketStatus: handleSocketStatus,
        onSegmentAck: handleSegmentAck,
        onTranscriptFinal: handleTranscriptFinal,
        onTurnStart: handleTurnStart,
        onAssistantDelta: (frame) => {
            if (!ownsCall(frame.voice_session_id) || frame.turn_id !== captionTurnIdRef.current) return
            dispatchTranscript({ type: 'assistant_delta', turnId: frame.turn_id, content: frame.content })
        },
        onAudioChunk: handleAudioChunk,
        onAudioFinal: handleAudioFinal,
        onTurnEnd: handleTurnEnd,
        onCancelled: handleCancelled,
        onError: handleSocketError,
        onEnded: handleEnded,
    }, options.authKey, undefined, callWorkspace.workspaceId)

    const handleLevel = useCallback((level: number) => {
        const last = lastLevelRef.current
        const now = performance.now()
        const settled = (level === 0) !== (last.value === 0)
        if (!settled && (now - last.at < LEVEL_UPDATE_INTERVAL_MS || Math.abs(level - last.value) < LEVEL_UPDATE_EPSILON)) return
        lastLevelRef.current = { value: level, at: now }
        if (mountedRef.current) setInputLevel(level)
    }, [])

    const capture = useMicrophoneCapture({
        consentGranted: featureEnabled && options.consentGranted,
        onSegment: handleCapturedSegment,
        onPcm: samples => {
            if (!inputTiming.current.firstBlock) {
                inputTiming.current.firstBlock = performance.now()
                setHasSamples(true)
            }
            inputRef.current?.push(samples)
        },
        onDeviceReset: () => {
            const input = inputRef.current
            if (!input) return
            input.setMuted(true)
            dispatchTranscript({ type: 'clear_drafts' })
            const capture = captureRef.current
            input.setMuted(capture?.isMuted === true || (playbackStatusRef.current === 'playing'
                && (capture?.rawFallbackActive === true || capture?.echoCancellation === false)))
        },
        onVadState: handleVadState,
        onLevel: handleLevel,
        vad: { maxSegmentMs: DEFAULT_MAX_SEGMENT_MS, ...options.vad },
    })
    // Callbacks read the latest hook APIs through refs; refresh them before any event runs.
    useLayoutEffect(() => {
        socketRef.current = socket
        captureRef.current = capture
    })
    const echoCancellationOff = capture.rawFallbackActive || capture.echoCancellation === false

    // Surface microphone failures that happen mid-call (no signal, device unplugged).
    useEffect(() => {
        if (lifecycleRef.current !== 'live') return
        if (capture.errorCode === 'no_input') {
            setControllerError({ category: 'unsupported_media', code: 'VOICE_NO_INPUT', message: 'No microphone signal detected.', fatal: false })
        } else if (capture.errorCode === 'device_lost') {
            setControllerError({ category: 'unsupported_media', code: 'VOICE_DEVICE_LOST', message: 'The microphone was disconnected.', fatal: false })
        } else if (capture.errorCode === 'segment_failed') {
            setControllerError({ category: 'unsupported_media', code: 'VOICE_SEGMENT_FAILED', message: 'Could not process audio.', fatal: false })
        }
    }, [capture.errorCode, setControllerError])

    useEffect(() => {
        if (!featureEnabled) setLifecycle('disabled')
        else if (lifecycleRef.current === 'disabled') setLifecycle('idle')
    }, [featureEnabled, setLifecycle])

    const startCall = useCallback(async (budget?: VoiceStartFrame['credit_budget'], selection?: LlmSelection): Promise<boolean> => {
        // Still inside the click: let the audio element play later (iOS autoplay).
        playbackRef.current?.unlock()
        firstPlaybackAtRef.current = null
        setEffectiveVoice(null)
        setTtsModelId(null)
        setControllerError(null)
        setEndReason(null)
        interruptedAudioRef.current.clear()
        captionTurnIdRef.current = null
        activeTurnIdRef.current = null
        setActiveTurnId(null)
        dispatchTranscript({ type: 'reset' })
        if (!featureEnabled) {
            setLifecycle('disabled')
            return false
        }
        if ((sessionId === null && !options.ensureSession) || options.authKey === null) {
            setControllerError({ category: 'auth', message: 'Authentication is required before starting a voice call.', fatal: true })
            setLifecycle('error')
            return false
        }
        if (!options.consentGranted) {
            setLifecycle('consent_required')
            return false
        }

        // Creating the chat changes the voice catalog scope. Send the complete
        // choice from this click, even if a later render sees an older preset.
        const voice = options.callVoice ?? null
        const streaming = options.consentVersion === 'voice-v4'
        const gesture = performance.now()
        inputTiming.current = { gesture, firstBlock: 0, ready: 0, firstAck: 0, firstText: 0, firstPlayback: 0 }
        inputAckRef.current = false
        setAwaitingInput(streaming)
        setHasSamples(false)
        lastLevelRef.current = { at: 0, value: 0 }

        // Request browser microphone access immediately after the explicit consent
        // click. Do not put a network round-trip between the user gesture and
        // getUserMedia; backend consent is still saved before voice_start/segments.
        // A new call supersedes any earlier one server-side.
        pendingEndRef.current = null
        setLimits(null)
        const { authEpoch, accountKey, userHash } = authSession.getSnapshot()
        const owner = { authEpoch, accountKey, userHash, workspace: workspaceIdRef.current, chat: sessionId }
        callOwnerRef.current = owner
        uploadsRef.current?.close()
        let previousDepth = 0
        uploadsRef.current = streaming ? null : new VoiceSegmentQueue((depth) => {
            if (!mountedRef.current) return
            setUploadQueueDepth(depth)
            if (depth === 0 && previousDepth > 0 && lifecycleRef.current === 'live' && callOwnerRef.current === owner) {
                // The last POST may be the only completion signal after a lost end frame.
                serverTurnActiveRef.current = false
                serverTurnIdRef.current = null
                setTurnPhase('none')
            }
            previousDepth = depth
        })
        setLifecycle('requesting_permission')
        if (streaming) {
            try {
                const worker = standbyWorkerRef.current ?? createVoiceActivityWorker()
                standbyWorkerRef.current = null
                inputRef.current = new VoiceInputFrames(worker, {
                    send: block => callOwnerRef.current === owner && authSession.isCurrent(owner)
                        && workspaceActiveRef.current && socketRef.current?.sendInput?.(block) === true,
                    activity: handleLocalActivity,
                    failure: failInput,
                })
            } catch {
                failInput('input_detector_failed')
                return false
            }
        }
        const captureStarted = await (streaming ? captureRef.current?.start('pcm_v1') : captureRef.current?.start())
        // Ended (or switched away) while the permission prompt was open.
        if (callOwnerRef.current !== owner || lifecycleRef.current !== 'requesting_permission') {
            return false
        }
        if (!captureStarted) {
            const category = captureRef.current?.lastErrorCode() === 'permission_denied'
                ? 'permission_denied'
                : 'unsupported_media'
            uploadsRef.current?.close()
            uploadsRef.current = null
            inputRef.current?.close()
            inputRef.current = null
            callOwnerRef.current = null
            console.error(`[voice-call][${voiceErrorCode(category)}] microphone capture failed`, { status: captureRef.current?.status })
            setControllerError({ category, code: voiceErrorCode(category), message: category === 'permission_denied' ? 'Microphone permission was denied.' : 'Voice capture is not supported.', fatal: true })
            setLifecycle('error')
            return false
        }

        let currentSessionId = sessionId
        try {
            const api = apiRef.current
            if (!api) throw new Error('Voice call workspace is unavailable.')
            if (currentSessionId === null) {
                currentSessionId = await options.ensureSession!()
                if (!mountedRef.current || callOwnerRef.current !== owner || !workspaceActiveRef.current || !authSession.isCurrent(owner)) return false
                sessionIdRef.current = currentSessionId
                owner.chat = currentSessionId
                setCreatedSessionId(currentSessionId)
            }
            // A 428 (D26) opens the attestation prompt and retries the consent once.
            const consentSessionId = currentSessionId
            const saveConsent = () => options.consentVersion === 'voice-v3' || streaming
                ? api.saveVoiceConsent(consentSessionId, { consentVersion: options.consentVersion })
                : api.saveVoiceConsent(consentSessionId)
            const consent = await (attestationRef.current?.withAttestation(saveConsent) ?? saveConsent())
            if (!mountedRef.current || lifecycleRef.current !== 'requesting_permission' || callOwnerRef.current !== owner) return false
            if (streaming && (consent.status !== 'accepted' || consent.consent_version !== 'voice-v4')) {
                failInput('asr_config_mismatch')
                return false
            }
            setLimits({ ...consent.limits, credit_usage: undefined })
            applySegmentLimit(consent.limits)
        } catch (consentError) {
            if (callOwnerRef.current !== owner) return false
            stopLocalResources({ closeSocket: true })
            if (isSessionPersonaError(consentError)) {
                setControllerError({ category: 'conflict', code: 'SESSION_PERSONA_INVALID', message: i18n.t('ui.personaPicker.invalidPersona'), fatal: true })
            } else {
                console.error('[voice-call][VOICE_CONSENT_REQUIRED] voice consent could not be saved')
                setControllerError(mapError(consentError, { category: 'consent_required', code: 'VOICE_CONSENT_REQUIRED', message: 'Voice consent could not be saved.', fatal: true }))
            }
            setLifecycle('error')
            return false
        }

        const preparation = new AbortController()
        profilePreparationRef.current?.abort()
        profilePreparationRef.current = preparation
        let llm: VoiceStartFrame['llm']
        try {
            const materialize = await prepareLlmDispatch('callbot', preparation.signal, selection)
            if (!mountedRef.current || lifecycleRef.current !== 'requesting_permission' || callOwnerRef.current !== owner) return false
            const prepared = materialize()
            if (prepared.credentials) throw new Error('FEATURE_BYOK_DISABLED')
            llm = { selection: prepared.selection, expected_revision_id: prepared.expected_revision_id }
        } catch (profileError) {
            if (preparation.signal.aborted) return false
            stopLocalResources({ closeSocket: true })
            setControllerError(mapError(profileError, { category: 'provider_submission', code: 'call_model_unavailable', message: 'The call profile could not be verified.', fatal: true }))
            setLifecycle('error')
            return false
        } finally {
            if (profilePreparationRef.current === preparation) profilePreparationRef.current = null
        }

        // A fresh client_call_id per start makes every "Call" an unambiguously new call
        // (the backend supersedes any leftover active session). A caller-pinned id wins.
        clientCallIdRef.current = options.clientCallId ?? createClientCallId()
        voiceSessionIdRef.current = null
        setVoiceSessionId(null)
        if (import.meta.env.DEV) console.info('[voice-call][CONNECTING] starting voice call')
        setLifecycle('connecting')
        const frame = buildVoiceStartFrame({ clientCallId: clientCallIdRef.current, voice, llm, streaming })
        socketRef.current?.start(budget ? { ...frame, credit_budget: budget } : frame)
        // If voice_ready never arrives, captured segments queue silently and the call sits
        // on "Connecting" forever — surface an error instead of waiting endlessly.
        clearReadyTimeout()
        readyTimeoutRef.current = setTimeout(() => {
            if (!mountedRef.current || voiceSessionIdRef.current !== null) return
            console.error('[voice-call][VOICE_READY_TIMEOUT] voice service did not become ready in time')
            setControllerError({ category: 'internal', code: 'VOICE_READY_TIMEOUT', message: 'The voice service did not respond. Please try again.', fatal: true })
            stopLocalResources({ closeSocket: true })
            setLifecycle('error')
        }, VOICE_READY_TIMEOUT_MS)
        return true
    }, [applySegmentLimit, clearReadyTimeout, failInput, featureEnabled, handleLocalActivity, mapError, options.authKey, options.callVoice, options.clientCallId, options.consentGranted, options.consentVersion, options.ensureSession, sessionId, setControllerError, setLifecycle, setTurnPhase, stopLocalResources])

    /** Local teardown of a call the user (or a workspace switch) ends; false when it already ended. */
    const teardownForEnd = useCallback((): boolean => {
        if (lifecycleRef.current === 'ended' || lifecycleRef.current === 'ending') return false
        setLifecycle('ending')
        const currentSessionId = sessionIdRef.current
        const currentVoiceSessionId = voiceSessionIdRef.current
        if (currentSessionId !== null && currentVoiceSessionId) {
            pendingEndRef.current = { sessionId: currentSessionId, voiceSessionId: currentVoiceSessionId }
        }
        inputRef.current?.close()
        socketRef.current?.end()
        stopLocalResources({ closeSocket: true })
        voiceSessionIdRef.current = null
        activeTurnIdRef.current = null
        if (mountedRef.current) {
            setVoiceSessionId(null)
            setActiveTurnId(null)
        }
        return true
    }, [setLifecycle, stopLocalResources])

    /** Confirm a pending end with the server (`ended` / `not_found` both mean the quota is released). */
    const acknowledgeEnd = useCallback(async () => {
        const pending = pendingEndRef.current
        if (pending) {
            const api = apiRef.current
            if (!api) throw new Error('Voice call workspace is unavailable.')
            await api.endVoiceCall(pending.sessionId, { voiceSessionId: pending.voiceSessionId, reason: 'user' }, { keepalive: true })
            if (pendingEndRef.current === pending) pendingEndRef.current = null
        }
        syncCallRegistration()
    }, [syncCallRegistration])

    const endCall = useCallback(async () => {
        const input = inputRef.current
        const capture = captureRef.current
        if (input && lifecycleRef.current === 'live' && !reconnectingRef.current && capture?.finishPcm) {
            const tail = await capture.finishPcm().catch(() => undefined)
            if (input !== inputRef.current) return
            input.close(tail)
        }
        if (!teardownForEnd()) return
        try {
            await acknowledgeEnd()
        } catch {
            // Local teardown is mandatory even if the backend escape hatch fails; the
            // unconfirmed end stays registered so a workspace switch retries it.
        }
        if (mountedRef.current) setEndReason('user')
        setLifecycle('ended')
    }, [acknowledgeEnd, setLifecycle, teardownForEnd])

    // The switch coordinator's end (`endActiveVoiceCall`): it must hear about a failed
    // acknowledgement, so unlike the End button it rethrows; calling it again retries.
    useEffect(() => {
        endForSwitchRef.current = async () => {
            if (teardownForEnd()) {
                if (mountedRef.current) setEndReason('user')
                setLifecycle('ended')
            }
            await acknowledgeEnd()
        }
    }, [acknowledgeEnd, setLifecycle, teardownForEnd])

    // A committed switch away from the call's workspace closes its socket; end the call
    // too (normally the coordinator already did, before committing).
    useEffect(() => {
        const owner = callOwnerRef.current
        if (!REGISTERED_LIFECYCLES.has(lifecycleRef.current)) return
        if (callWorkspace.active && owner?.workspace === callWorkspace.workspaceId && owner.chat === sessionId) return
        void endForSwitchRef.current().catch(() => undefined)
    }, [callWorkspace.active, callWorkspace.workspaceId, sessionId])

    const bargeIn = useCallback((): boolean => {
        if (lifecycleRef.current !== 'live') return false
        return sendBargeIn()
    }, [sendBargeIn])

    const mute = useCallback(() => {
        captureRef.current?.mute()
        inputRef.current?.setMuted(true)
        if (inputRef.current) dispatchTranscript({ type: 'clear_drafts' })
        setInputLevel(0)
    }, [])
    const unmute = useCallback(() => {
        const capture = captureRef.current
        capture?.unmute()
        const echo = capture?.rawFallbackActive || capture?.echoCancellation === false
        inputRef.current?.setMuted(echo && playbackStatusRef.current === 'playing')
    }, [])
    const resumePlayback = useCallback(async () => {
        await playbackRef.current?.resume()
    }, [])
    const dismissError = useCallback(() => setControllerError(null), [setControllerError])

    const endForLostAuth = useCallback(() => {
        setControllerError({ category: 'auth', message: 'Your session has expired. Please log in again.', fatal: true })
        stopLocalResources({ closeSocket: true })
        setLifecycle('error')
    }, [setControllerError, setLifecycle, stopLocalResources])

    useEffect(() => authSession.subscribe(() => {
        const owner = callOwnerRef.current
        if (owner && !authSession.isCurrent(owner)) endForLostAuth()
    }), [endForLostAuth])

    useEffect(() => {
        const onAuthExpired = () => {
            if (lifecycleRef.current === 'idle' || lifecycleRef.current === 'ended' || lifecycleRef.current === 'disabled') return
            endForLostAuth()
        }
        window.addEventListener('auth:expired', onAuthExpired)
        return () => window.removeEventListener('auth:expired', onAuthExpired)
    }, [endForLostAuth])

    // Auth can also go away with no `auth:expired` event (sign-out, another tab). The socket
    // hook then closes the socket quietly, so the call ends here too instead of keeping the
    // mic, the wake lock and the uploads running (S-2).
    useEffect(() => {
        if (options.authKey !== null || !ACTIVE_LIFECYCLES.has(lifecycleRef.current)) return
        endForLostAuth()
    }, [endForLostAuth, options.authKey])

    // Mobile: keep the screen awake for the call, and end the call when the page
    // is torn down (tab close / navigation) with a request that outlives it.
    useEffect(() => {
        const onVisibilityChange = () => {
            if (document.visibilityState === 'visible' && lifecycleRef.current === 'live') void acquireWakeLock()
        }
        const onPageHide = () => {
            // Unloaded or frozen into the bfcache, the page keeps neither the mic nor the
            // socket, and nothing resumes a restored call: hang up either way (S-4). The end
            // request is a keepalive one, issued synchronously, so it outlives the page.
            if (!ACTIVE_LIFECYCLES.has(lifecycleRef.current)) return
            void endCall()
        }
        document.addEventListener('visibilitychange', onVisibilityChange)
        window.addEventListener('pagehide', onPageHide)
        return () => {
            document.removeEventListener('visibilitychange', onVisibilityChange)
            window.removeEventListener('pagehide', onPageHide)
        }
    }, [acquireWakeLock, endCall])

    useEffect(() => {
        mountedRef.current = true
        return () => {
            mountedRef.current = false
            const currentSessionId = sessionIdRef.current
            const currentVoiceSessionId = voiceSessionIdRef.current
            stopLocalResources({ closeSocket: true })
            if (noticeTimerRef.current) clearTimeout(noticeTimerRef.current)
            if (currentSessionId !== null && currentVoiceSessionId) {
                void apiRef.current?.endVoiceCall(currentSessionId, { voiceSessionId: currentVoiceSessionId, reason: 'user' }, { keepalive: true }).catch(() => undefined)
            }
            registrationRef.current?.()
            registrationRef.current = null
        }
    }, [stopLocalResources])

    return {
        // Capture can restart after device loss or a silent stream while the
        // socket is already live again. Only invite speech once it is ready.
        state: state === 'listening' && capture.status === 'requesting_permission' ? 'requesting_permission'
            : state === 'requesting_permission' && capture.status === 'capturing' ? 'connecting'
            : state === 'listening' && awaitingInput && !capture.isMuted ? 'connecting' : state,
        inputProgress: awaitingInput && capture.status === 'capturing' && !capture.isMuted
            ? !hasSamples ? 'device' : voiceSessionId ? 'confirming' : 'capturing'
            : null,
        socketStatus: socket.socketStatus,
        micStatus: capture.status,
        voiceSessionId,
        activeTurnId,
        limits,
        transcript,
        assistantText,
        transcriptLines,
        error,
        endReason,
        uploadQueueDepth,
        elapsedSeconds,
        remainingSeconds: limits && lifecycle === 'live'
            ? Math.max(0, limits.max_call_seconds - elapsedSeconds)
            : null,
        isMuted: capture.isMuted,
        inputLevel,
        autoplayBlocked,
        echoCancellationOff,
        audioFormat,
        effectiveVoice,
        ttsModelId,
        originalVoiceName,
        substitutionReason,
        replacedVoiceName,
        audioUnsupported,
        startCall,
        endCall,
        bargeIn,
        mute,
        unmute,
        resumePlayback,
        dismissError,
    }
}

function buildVoiceStartFrame({ clientCallId, voice, llm, streaming }: { clientCallId: string; streaming: boolean; voice: StoredCharacterVoice | null; llm: VoiceStartFrame['llm'] }): VoiceStartFrame {
    const audioWorklet = canUseAudioWorklet()
    return {
        type: 'voice_start',
        client_call_id: clientCallId,
        ...(voice ? { voice } : {}),
        llm,
        audio: {
            preferred_encoding: streaming ? 'audio/pcm;codec=pcm_s16le' : 'audio/wav;codec=pcm_s16le',
            sample_rate: 16000,
            channels: 1,
            vad: streaming ? { source: 'silero' } : { source: 'audio_worklet', aggressiveness: 'balanced' },
        },
        capabilities: {
            ...(streaming ? { input_pcm_v1: true } : {}),
            audio_receipts: true,
            media_source_mp3: canStreamMp3(),
            audio_worklet: audioWorklet,
            media_recorder: false,
        },
    }
}

function canStreamMp3(): boolean {
    const managed = (globalThis as typeof globalThis & { ManagedMediaSource?: typeof MediaSource }).ManagedMediaSource
    return [globalThis.MediaSource, managed].some((ctor) => typeof ctor !== 'undefined' && ctor.isTypeSupported?.('audio/mpeg') === true)
}

function canUseAudioWorklet(): boolean {
    return Boolean((globalThis.AudioContext || (globalThis as typeof globalThis & { webkitAudioContext?: typeof AudioContext }).webkitAudioContext) && typeof AudioWorkletNode !== 'undefined')
}

function createClientCallId(): string {
    return makeRequestId('voice')
}


const VOICE_ERROR_CATEGORIES = new Set<string>([
    'disabled',
    'consent_required',
    'consent_stale',
    'permission_denied',
    'quota_exceeded',
    'busy',
    'conflict',
    'unsupported_media',
    'no_speech',
    'stt_rate_limited',
    'stt_timeout',
    'stt_failed',
    'tts_unavailable',
    'tts_stream_interrupted',
    'tts_timeout',
    'llm_timeout',
    'provider_submission',
    'upstream_contract',
    'auth',
    'not_found',
    'internal',
])

function isVoiceErrorCategory(value: unknown): value is VoiceErrorCategory {
    return typeof value === 'string' && VOICE_ERROR_CATEGORIES.has(value)
}
