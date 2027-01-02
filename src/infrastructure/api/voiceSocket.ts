/**
 * VoiceSocket — per-character-chat WebSocket transport for live voice calls.
 *
 * This is intentionally separate from ChatSocket. It carries voice lifecycle,
 * transcript/status, barge-in and assistant MP3 chunks. Only an explicitly
 * negotiated PCM connection accepts binary microphone packets.
 *
 * After `voice_ready`, an abnormal close does not end the call: the server keeps
 * it alive for a short grace period, so the socket reconnects with
 * `voice_resume` until `voice_state_snapshot` confirms the call is back, and only
 * gives up once RESUME_WINDOW_MS has passed.
 */

import { INPUT_BACKLOG_BYTES, INPUT_PACKET_BYTES, isPcmInput, isSegmentInput } from '@/shared/voice/voiceInput'
import type { VoiceInputControl, VoiceAudioCursor, VoiceErrorCategory, VoiceSocketClientFrame, VoiceSocketServerFrame } from '../../shared/types/voice.types'
import { CREDIT_POLICY } from '@/shared/types/credits.types'
import { creditsChanged } from './creditTransport'
import { API_BASE_URL } from './baseUrl'
import { authSession, type AuthSessionSnapshot } from './authSession'
import { isWorkspaceUuid } from './workspaceContract'

const WS_BEARER_SUBPROTOCOL = 'mw.bearer.v1'
const HEARTBEAT_MS = 25_000
const LIVENESS_TIMEOUT_MS = HEARTBEAT_MS * 2
const MAX_RECONNECT_MS = 30_000
/** Must stay below the server's VOICE_RESUME_GRACE_SECONDS (20 s). */
const RESUME_WINDOW_MS = 15_000
const MAX_RESUME_BACKOFF_MS = 4_000

/** Stable, greppable code for a voice error category — mirrors the backend `VOICE_<CATEGORY>`. */
export function voiceErrorCode(category: string): string {
    return `VOICE_${category.toUpperCase()}`
}

/** Human label for a WS close code, for traceable logs. */
function voiceCloseLabel(code: number): string {
    switch (code) {
        case 1000:
            return 'NORMAL'
        case 4401:
            return 'AUTH'
        case 4403:
            return 'ORIGIN'
        case 4408:
            return 'NOT_ADMITTED'
        case 4404:
            return 'CHAT_SESSION_NOT_FOUND'
        case 4422:
            return 'WORKSPACE_REQUIRED'
        default:
            return 'ABNORMAL'
    }
}

const SERVER_FRAME_TYPES = new Set([
    'voice_ready',
    'voice_input_ack',
    'voice_input_activity',
    'voice_input_text',
    'voice_state_snapshot',
    'voice_status',
    'voice_segment_ack',
    'transcript_final',
    'voice_turn_start',
    'voice_assistant_delta',
    'voice_audio_chunk',
    'voice_audio_final',
    'voice_turn_end',
    'voice_cancelled',
    'voice_error',
    'voice_ended',
    'voice_pong',
])

const FORBIDDEN_CLIENT_PAYLOAD_KEYS = new Set([
    'raw_audio',
    'audio_bytes',
    'audio_blob',
    'audio_base64',
    'audio_b64',
    'data_b64',
    'provider_url',
    'provider_key',
    'authorization',
    'api_key',
    'access_token',
    'bearer_token',
    // Provider credentials never come from the browser (09 §2.3, 07 hardening).
    'xi_api_key',
    'xi-api-key',
    'single_use_token',
])

let refreshAccessTokenForVoiceSocket: (() => Promise<string>) | null = null

type RefreshFailureShape = {
    status?: unknown
    message?: unknown
    retryable?: unknown
}

type VoiceStartFrame = Extract<VoiceSocketClientFrame, { type: 'voice_start' }>
type VoiceResumeFrame = Extract<VoiceSocketClientFrame, { type: 'voice_resume' }>
type VoiceBargeInFrame = Extract<VoiceSocketClientFrame, { type: 'voice_barge_in' }>

export type VoiceSocketStatus = 'connecting' | 'open' | 'closed'

export interface VoiceSocketHandlers {
    onMessage: (message: VoiceSocketServerFrame) => void
    onStatusChange?: (status: VoiceSocketStatus) => void
    getAudioCursor?: (voiceSessionId: string) => VoiceAudioCursor | undefined
}

export function configureVoiceSocketAuthRefresh(handler: (() => Promise<string>) | null): void {
    refreshAccessTokenForVoiceSocket = handler
}

/** Derive the ws(s):// origin from the http(s):// API base URL. */
function toWsUrl(base: string): string {
    if (base.startsWith('https://')) return `wss://${base.slice('https://'.length)}`
    if (base.startsWith('http://')) return `ws://${base.slice('http://'.length)}`
    return base
}


function turnKey(voiceSessionId: string, turnId: string): string {
    return `${voiceSessionId}:${turnId}`
}

function isRecord(value: unknown): value is Record<string, unknown> {
    return typeof value === 'object' && value !== null
}

function containsForbiddenClientPayload(value: unknown, seen = new Set<unknown>()): boolean {
    if (!isRecord(value)) return false
    if (seen.has(value)) return false
    seen.add(value)
    if (typeof Blob !== 'undefined' && value instanceof Blob) return true
    if (value instanceof ArrayBuffer) return true
    if (ArrayBuffer.isView(value)) return true
    for (const [key, nested] of Object.entries(value)) {
        if (FORBIDDEN_CLIENT_PAYLOAD_KEYS.has(key.toLowerCase())) return true
        if (containsForbiddenClientPayload(nested, seen)) return true
    }
    return false
}

export class VoiceSocket {
    private ws: WebSocket | null = null
    private readonly sessionId: number
    private readonly workspaceId: string
    private readonly handlers: VoiceSocketHandlers
    private readonly basePath: string
    private heartbeat: ReturnType<typeof setInterval> | null = null
    private reconnectTimer: ReturnType<typeof setTimeout> | null = null
    private reconnectAttempts = 0
    private closedByUser = false
    private authRecoveryAttempted = false
    private terminalAuthReported = false
    private lastFrameAt = 0
    private socketOwner: Pick<AuthSessionSnapshot, 'authEpoch' | 'accountKey' | 'userHash'> | null = null
    private startFrame: VoiceStartFrame | null = null
    private inputGeneration = 0
    private finalInputSeq = 0
    private readonly inputRevisions = new Map<number, number>()
    private voiceSessionId: string | null = null
    private lastSegmentSeq = 0
    /** Set while a post-ready connection is being resumed; the deadline ends the call. */
    private resumeDeadline: number | null = null
    private resumeTimer: ReturnType<typeof setTimeout> | null = null
    private generation = 0
    private readonly cancelledTurns = new Set<string>()

    /** `workspaceId` is the caller's captured workspace, sent as the `workspace_id` query (Workspace R1). */
    constructor(sessionId: number, workspaceId: string, handlers: VoiceSocketHandlers, basePath: string = 'character-chats') {
        if (!isWorkspaceUuid(workspaceId)) throw new Error('A voice socket needs a lowercase workspace UUID.')
        this.sessionId = sessionId
        this.workspaceId = workspaceId
        this.handlers = handlers
        this.basePath = basePath
    }

    connect(startFrame?: VoiceStartFrame): void {
        this.generation += 1
        if (startFrame) {
            // A new start is a new call: forget the previous call's identity so the
            // handshake is `voice_start`, never a `voice_resume` of an ended call.
            this.startFrame = startFrame
            this.inputGeneration = this.finalInputSeq = 0
            this.inputRevisions.clear()
            this.voiceSessionId = null
            this.lastSegmentSeq = 0
            this.clearResume()
            this.reconnectAttempts = 0
            this.authRecoveryAttempted = false
            this.terminalAuthReported = false
            this.cancelledTurns.clear()
        }
        if (this.reconnectTimer) {
            clearTimeout(this.reconnectTimer)
            this.reconnectTimer = null
        }
        this.closedByUser = false
        this.openSocket()
    }

    /** Highest segment seq the client has uploaded; sent in `voice_resume`. */
    noteSegmentSeq(seq: number): void {
        if (Number.isInteger(seq) && seq > this.lastSegmentSeq) this.lastSegmentSeq = seq
    }

    get isResuming(): boolean {
        return this.resumeDeadline !== null
    }

    /**
     * Barge-in. Pass the frame, or the interrupted turn and how much of it
     * played (WS-C1). Without a turn the frame is the bare `voice_barge_in`.
     */
    sendBargeIn(frameOrTurnId?: VoiceBargeInFrame | string, playedMs?: number): boolean {
        if (typeof frameOrTurnId === 'object' && frameOrTurnId !== null) return this.sendFrame(frameOrTurnId)
        const frame: VoiceBargeInFrame = { type: 'voice_barge_in', reason: 'barge_in' }
        if (typeof frameOrTurnId === 'string' && frameOrTurnId) {
            frame.turn_id = frameOrTurnId
            const played = wholeMs(playedMs)
            if (played !== null) frame.played_ms = played
        }
        return this.sendFrame(frame)
    }

    /**
     * Playback progress of the turn that is playing (WS-C2), at most every 500 ms
     * (R-22); the server answers nothing. Returns false (and sends nothing) for a
     * bad turn or time.
     */
    sendPlayback(turnId: string, playedMs: number): boolean {
        const played = wholeMs(playedMs)
        if (!turnId || played === null) return false
        return this.sendFrame({ type: 'voice_playback', turn_id: turnId, played_ms: played })
    }

    /** `voice_end`. `navigation` means the caller left the call screen. */
    end(reason: 'user' | 'navigation' = 'user'): boolean {
        if (!this.voiceSessionId) return false
        const sent = this.sendFrame({ type: 'voice_end', reason })
        this.closedByUser = true
        this.clearResume()
        return sent
    }

    ping(): boolean {
        return this.sendFrame({ type: 'voice_ping', voice_session_id: this.voiceSessionId ?? undefined })
    }

    /** One bounded binary path. No send queue or reconnect replay at this layer. */
    sendInput(frame: ArrayBuffer | VoiceInputControl): boolean {
        const socket = this.ws
        if (!this.isOpen || !socket || !this.inputGeneration || this.closedByUser || this.isResuming) return false
        try {
            if (!(frame instanceof ArrayBuffer)) {
                return frame.generation === this.inputGeneration && this.sendFrame(frame)
            }
            if (frame.byteLength !== INPUT_PACKET_BYTES || new DataView(frame).getUint32(0) !== this.inputGeneration
                || socket.bufferedAmount > INPUT_BACKLOG_BYTES - INPUT_PACKET_BYTES) return false
            socket.send(frame)
            return true
        } catch {
            return false
        }
    }

    sendFrame(frame: VoiceSocketClientFrame): boolean {
        if (containsForbiddenClientPayload(frame)) {
            this.emitError('unsupported_media', 'Voice control frames cannot include raw audio or provider payloads.', false)
            return false
        }
        if (!this.isOpen || (this.isResuming && frame.type !== 'voice_resume' && frame.type !== 'voice_end')) return false
        this.ws!.send(JSON.stringify(frame))
        return true
    }

    close(code = 1000): void {
        this.closedByUser = true
        this.generation += 1
        this.clearResume()
        this.stopHeartbeat()
        if (this.reconnectTimer) {
            clearTimeout(this.reconnectTimer)
            this.reconnectTimer = null
        }
        if (this.ws) {
            this.detach(this.ws)
            try {
                this.ws.close(code)
            } catch {
                // ignore
            }
            this.ws = null
        }
        this.setStatus('closed')
    }

    get isOpen(): boolean {
        return this.ws?.readyState === WebSocket.OPEN && this.isSocketOwnerCurrent()
    }

    private openSocket(): void {
        if (this.closedByUser || this.expireResumeIfDue()) return
        const owner = authSession.getSnapshot()
        const token = owner.token
        if (!token || (this.socketOwner && !authSession.isCurrent(this.socketOwner))) {
            this.close()
            if (this.voiceSessionId) this.emitError('auth', 'The account for this call changed.', true)
            return
        }
        this.socketOwner = owner

        this.setStatus('connecting')
        const url = `${toWsUrl(API_BASE_URL)}/${this.basePath}/${this.sessionId}/ws-voice?workspace_id=${encodeURIComponent(this.workspaceId)}&credits=${CREDIT_POLICY}`
        let ws: WebSocket
        try {
            ws = new WebSocket(url, [WS_BEARER_SUBPROTOCOL, token])
        } catch {
            this.reconnectAfterFailure()
            return
        }

        this.detach(this.ws)
        this.ws = ws
        let opened = false

        ws.onopen = () => {
            if (this.ws !== ws || this.expireResumeIfDue()) return
            if (!this.isSocketOwnerCurrent()) {
                this.retireSocket()
                return
            }
            opened = true
            if (!this.isResuming) this.reconnectAttempts = 0
            this.lastFrameAt = Date.now()
            this.setStatus('open')
            this.startHeartbeat()
            const handshake = this.buildHandshakeFrame()
            if (handshake) this.sendFrame(handshake)
        }

        ws.onmessage = (event) => {
            if (this.ws !== ws || this.expireResumeIfDue()) return
            if (!this.isSocketOwnerCurrent()) {
                this.retireSocket()
                return
            }
            this.handleIncoming(event.data)
        }

        ws.onclose = (event) => {
            if (this.ws !== ws) return
            this.stopHeartbeat()
            this.ws = null
            this.setStatus('closed')

            const label = voiceCloseLabel(event.code)
            // Quiet for clean/user closes; warn on abnormal closes for tracing.
            if (event.code !== 1000 && !this.closedByUser) {
                console.warn(`[voice-call][CLOSE_${label}_${event.code}] voice socket closed`, { voiceSessionId: this.voiceSessionId })
            }

            if (event.code === 4401) {
                if (!this.isSocketOwnerCurrent()) return
                // Before ready, or while resuming, the token may simply have expired:
                // refresh once and reconnect (a resume keeps the same call).
                if (!this.voiceSessionId || this.isResuming) {
                    void this.recoverFromAuthClose()
                } else {
                    this.emitError('auth', 'The voice connection ended after authentication changed. Start a new call.', true)
                }
                return
            }

            if (event.code === 4403) {
                this.clearResume()
                this.emitError('auth', 'Voice connection was rejected by the origin policy.', true)
                return
            }

            if (event.code === 4408) {
                // The server also sent a typed voice_error frame (with its real category/code/
                // message) just before this close; this is the fallback if that didn't arrive.
                this.clearResume()
                this.emitError('busy', 'The call could not start. Please try again.', true)
                return
            }

            // Workspace R1 handshake rejections: the chat is missing or belongs to
            // another workspace (4404), or no workspace was named (4422, a stale
            // build). Neither a resume nor a reconnect can succeed: end the call once.
            if (event.code === 4404 || event.code === 4422) {
                this.clearResume()
                if (event.code === 4422) {
                    // Same signal as an HTTP WORKSPACE_REQUIRED (WORKSPACE_REQUIRED_EVENT) and chatSocket's 4422.
                    if (typeof window !== 'undefined') window.dispatchEvent(new CustomEvent('workspace:required'))
                    this.emitError('internal', 'This page is out of date. Reload to continue.', true, 'WORKSPACE_REQUIRED')
                } else {
                    this.emitError('not_found', 'This conversation is not available in this workspace.', true, 'CHAT_SESSION_NOT_FOUND')
                }
                return
            }

            // A clean close the client did not ask for. A `voice_ended` or fatal `voice_error`
            // before it would already have closed this socket and detached this handler, so
            // the server dropped the call without saying why: end it rather than look live (S-3).
            if (event.code === 1000 && !this.closedByUser) {
                this.clearResume()
                this.closedByUser = true
                this.emitError('internal', 'The voice server closed the connection. Start a new call.', true, 'VOICE_CONNECTION_LOST')
                return
            }

            if (!this.closedByUser && event.code !== 1000) {
                if (this.voiceSessionId) {
                    this.beginResume()
                } else if (!opened && event.code === 1006 && !this.authRecoveryAttempted && refreshAccessTokenForVoiceSocket) {
                    // A rejected handshake (expired token, older servers closing before
                    // accept) reaches the browser as a bare 1006: refresh once first.
                    void this.recoverFromAuthClose()
                } else {
                    this.scheduleReconnect()
                }
            }
        }

        ws.onerror = () => {}
    }

    private buildHandshakeFrame(): VoiceStartFrame | VoiceResumeFrame | null {
        if (this.voiceSessionId) {
            const cursor = this.handlers.getAudioCursor?.(this.voiceSessionId)
            return { type: 'voice_resume', voice_session_id: this.voiceSessionId, last_segment_seq: this.lastSegmentSeq, ...cursor }
        }
        return this.startFrame
    }

    private reconnectAfterFailure(): void {
        if (this.voiceSessionId) this.beginResume()
        else this.scheduleReconnect()
    }

    private clearResume(): void {
        if (this.resumeTimer !== null) clearTimeout(this.resumeTimer)
        this.resumeTimer = null
        this.resumeDeadline = null
    }

    private expireResumeIfDue(): boolean {
        if (this.resumeDeadline === null || Date.now() < this.resumeDeadline) return false
        this.close()
        this.emitError('internal', 'The voice connection was lost. Start a new call.', true, 'VOICE_CONNECTION_LOST')
        return true
    }

    /** One deadline includes opening, authentication refresh and waiting for the snapshot. */
    private beginResume(): void {
        if (this.closedByUser || !this.voiceSessionId) return
        if (this.resumeDeadline === null) {
            this.resumeDeadline = Date.now() + RESUME_WINDOW_MS
            this.resumeTimer = setTimeout(() => this.expireResumeIfDue(), RESUME_WINDOW_MS)
            this.reconnectAttempts = 0
            console.warn('[voice-call][RESUMING] voice socket dropped; resuming the call', { voiceSessionId: this.voiceSessionId })
        }
        if (!this.expireResumeIfDue()) this.scheduleReconnect(MAX_RESUME_BACKOFF_MS, 500)
    }

    private handleIncoming(data: unknown): void {
        if (typeof data !== 'string') return
        let parsed: unknown
        try {
            parsed = JSON.parse(data)
        } catch {
            return
        }
        if (!isRecord(parsed) || typeof parsed.type !== 'string' || !SERVER_FRAME_TYPES.has(parsed.type)) return

        const message = parsed as VoiceSocketServerFrame
        this.lastFrameAt = Date.now()
        if (this.shouldDropStaleFrame(message)) return
        if (message.type === 'voice_ready' || message.type === 'voice_state_snapshot') {
            const wantsPcm = this.startFrame?.capabilities.input_pcm_v1 === true
            const pcm = isPcmInput(message.input) ? message.input : undefined
            const wrongGeneration = pcm && this.inputGeneration > 0
                && (this.isResuming ? pcm.generation <= this.inputGeneration : pcm.generation !== this.inputGeneration)
            if ((wantsPcm ? !pcm : !isSegmentInput(message.input)) || wrongGeneration) {
                this.close()
                this.emitError('upstream_contract', 'The microphone settings changed.', true, 'asr_config_mismatch')
                return
            }
            if (this.inputGeneration !== pcm?.generation) this.inputRevisions.clear()
            this.inputGeneration = pcm?.generation ?? 0
        }
        this.trackServerFrame(message)
        // The server announces a rejected token with a typed frame and then closes 4401.
        // The close owns the outcome (refresh-and-retry, or a terminal auth error), so the
        // frame must not reach the call first and tear it down mid-recovery.
        if (['voice_turn_end', 'voice_error', 'voice_ended', 'voice_ready', 'voice_state_snapshot'].includes(message.type)) creditsChanged()
        if (message.type === 'voice_error' && message.category === 'auth' && message.code === 'auth_required') return
        if (message.type === 'voice_error') {
            const code = message.code || voiceErrorCode(message.category)
            console.error(`[voice-call][${code}] ${message.message}`, { category: message.category, fatal: message.fatal === true, voiceSessionId: this.voiceSessionId })
        }
        this.handlers.onMessage(message)
    }

    private shouldDropStaleFrame(message: VoiceSocketServerFrame): boolean {
        if (this.voiceSessionId && 'voice_session_id' in message && message.voice_session_id !== this.voiceSessionId) return true
        if (this.isResuming) {
            if (message.type === 'voice_state_snapshot') {
                // A missing identity must not clear the reconnect deadline.
                if (message.voice_session_id !== this.voiceSessionId) return true
                if (!['active', 'starting'].includes(message.status)) {
                    this.close()
                    this.emitError('internal', 'The call is no longer active.', true, 'VOICE_CONNECTION_LOST')
                    return true
                }
                return !['connecting', 'listening', 'assistant_thinking', 'assistant_speaking'].includes(message.state)
                    || !Number.isSafeInteger(message.last_segment_seq) || message.last_segment_seq < 0
                    || (message.confirmed_segment_seq !== undefined
                        && (!Number.isSafeInteger(message.confirmed_segment_seq) || message.confirmed_segment_seq < 0))
                    || (message.turn_id !== undefined && (typeof message.turn_id !== 'string' || !message.turn_id.trim()))
                    || [message.audio_interrupted, message.audio_final, message.turn_finished]
                        .some(flag => flag !== undefined && typeof flag !== 'boolean')
                    || !Number.isSafeInteger(message.last_audio_seq) || message.last_audio_seq < 0
            }
            return message.type !== 'voice_error' && message.type !== 'voice_ended'
        }
        if (message.type === 'voice_input_ack' || message.type === 'voice_input_text' || message.type === 'voice_input_activity') {
            if (!this.inputGeneration || message.generation !== this.inputGeneration) return true
            if (message.type === 'voice_input_ack') return !Number.isSafeInteger(message.frame_seq) || message.frame_seq < 1
            if (message.type === 'voice_input_activity') return !Number.isSafeInteger(message.from_seq)
                || message.from_seq < 1 || !['voice', 'quiet'].includes(message.state)
            if (typeof message.text !== 'string' || !Number.isSafeInteger(message.turn_seq)
                || message.turn_seq <= this.finalInputSeq || !Number.isSafeInteger(message.revision)
                || message.revision <= (this.inputRevisions.get(message.turn_seq) ?? 0)
                || !['draft', 'final', 'discarded'].includes(message.state)) return true
            if (message.state === 'final') {
                this.finalInputSeq = message.turn_seq
                for (const seq of this.inputRevisions.keys()) if (seq <= message.turn_seq) this.inputRevisions.delete(seq)
            } else {
                this.inputRevisions.set(message.turn_seq, message.revision)
            }
            return false
        }
        if (message.type === 'voice_segment_ack') {
            return message.voice_session_id !== this.voiceSessionId
                || !Number.isSafeInteger(message.seq) || message.seq < 1
                || !['received', 'accepted', 'rejected'].includes(message.status)
        }
        if (message.type === 'voice_assistant_delta') {
            return message.voice_session_id !== this.voiceSessionId || this.cancelledTurns.has(turnKey(message.voice_session_id, message.turn_id))
        }
        if (message.type === 'voice_audio_chunk') {
            // Only the playback buffer knows whether earlier chunks were
            // accepted. A lower seq may fill a gap in its pending queue.
            return this.cancelledTurns.has(turnKey(message.voice_session_id, message.turn_id))
        }
        if (message.type === 'voice_audio_final' || message.type === 'voice_turn_end') {
            const key = turnKey(message.voice_session_id, message.turn_id)
            return this.cancelledTurns.has(key) && message.type === 'voice_audio_final'
        }
        return false
    }

    private trackServerFrame(message: VoiceSocketServerFrame): void {
        switch (message.type) {
            case 'voice_ready':
                this.voiceSessionId = message.voice_session_id
                this.authRecoveryAttempted = false
                break
            case 'voice_state_snapshot':
                this.voiceSessionId = message.voice_session_id
                this.clearResume()
                this.reconnectAttempts = 0
                this.authRecoveryAttempted = false
                break
            case 'voice_segment_ack':
                break
            case 'voice_audio_final':
                break
            case 'voice_cancelled':
                if (message.turn_id) this.cancelledTurns.add(turnKey(message.voice_session_id, message.turn_id))
                break
            case 'voice_turn_end':
                if (message.status !== 'completed') this.cancelledTurns.add(turnKey(message.voice_session_id, message.turn_id))
                break
            case 'voice_ended':
                this.clearResume()
                this.closedByUser = true
                break
            case 'voice_error':
                if (message.fatal && message.code !== 'auth_required') {
                    this.clearResume()
                    this.closedByUser = true
                }
                break
        }
    }

    private detach(ws: WebSocket | null): void {
        if (!ws) return
        ws.onopen = ws.onmessage = ws.onclose = ws.onerror = null
    }

    private async recoverFromAuthClose(): Promise<void> {
        if (this.closedByUser) return
        if (!this.isSocketOwnerCurrent()) return
        if (!refreshAccessTokenForVoiceSocket) {
            this.expireAuth()
            return
        }
        if (this.authRecoveryAttempted) {
            this.reportRejectedAfterRefresh()
            return
        }

        this.authRecoveryAttempted = true
        const generation = this.generation
        try {
            await refreshAccessTokenForVoiceSocket()
        } catch (error) {
            if (this.closedByUser || generation !== this.generation || this.expireResumeIfDue()) return
            if (this.isTerminalRefreshError(error)) {
                if (!this.closedByUser) this.expireAuth()
                return
            }

            if (this.isTransientRefreshFailure(error)) {
                this.authRecoveryAttempted = false
                this.reconnectAfterFailure()
            } else {
                this.reportRejectedAfterRefresh()
            }
            return
        }

        if (!this.closedByUser && generation === this.generation) this.openSocket()
    }

    private isTerminalRefreshError(error: unknown): boolean {
        const status = this.refreshFailureStatus(error)
        const message = this.refreshFailureMessage(error)
        return status === 401 || (status === 403 && !/origin not allowed/i.test(message))
    }

    private isTransientRefreshFailure(error: unknown): boolean {
        const status = this.refreshFailureStatus(error)
        const retryable = typeof error === 'object'
            && error !== null
            && (error as RefreshFailureShape).retryable === true
        return retryable || status === null || status === 0 || status >= 500
    }

    private refreshFailureStatus(error: unknown): number | null {
        if (typeof error !== 'object' || error === null) return null
        const rawStatus = (error as RefreshFailureShape).status
        const status = typeof rawStatus === 'number' ? rawStatus : Number(rawStatus)
        return Number.isFinite(status) ? status : null
    }

    private refreshFailureMessage(error: unknown): string {
        if (typeof error !== 'object' || error === null) return ''
        const message = (error as RefreshFailureShape).message
        return typeof message === 'string' ? message : ''
    }

    private reportRejectedAfterRefresh(): void {
        this.emitError('auth', 'This voice connection was rejected after refreshing your session.', true)
    }

    private expireAuth(): void {
        if (this.terminalAuthReported) return
        this.terminalAuthReported = true
        const hadReadableAuthState = this.isSocketOwnerCurrent() && !!authSession.getSnapshot().token
        if (hadReadableAuthState) authSession.expire()
        if (hadReadableAuthState) window.dispatchEvent(new CustomEvent('auth:expired'))
        this.emitError('auth', 'Your session has expired. Please log in again.', true)
    }

    private emitError(category: VoiceErrorCategory, message: string, fatal: boolean, code = voiceErrorCode(category)): void {
        if (fatal) this.clearResume()
        console.error(`[voice-call][${code}] ${message}`, { category, fatal, voiceSessionId: this.voiceSessionId })
        this.handlers.onMessage({ type: 'voice_error', category, code, message, fatal })
    }

    private setStatus(status: VoiceSocketStatus): void {
        this.handlers.onStatusChange?.(status)
    }

    private startHeartbeat(): void {
        this.stopHeartbeat()
        this.heartbeat = setInterval(() => {
            if (!this.isOpen) return
            if (Date.now() - this.lastFrameAt >= LIVENESS_TIMEOUT_MS) {
                // A silently dead connection (no pong): drop it and reconnect —
                // resuming the call when one is established.
                this.retireSocket()
                if (this.voiceSessionId) this.beginResume()
                else if (!this.closedByUser) this.scheduleReconnect()
                return
            }
            this.ping()
        }, HEARTBEAT_MS)
    }

    private retireSocket(): void {
        this.stopHeartbeat()
        const ws = this.ws
        this.detach(ws)
        try {
            ws?.close()
        } catch {
            // ignore
        }
        this.ws = null
        this.setStatus('closed')
    }

    private isSocketOwnerCurrent(): boolean {
        return this.socketOwner !== null && authSession.isCurrent(this.socketOwner)
    }

    private stopHeartbeat(): void {
        if (this.heartbeat) {
            clearInterval(this.heartbeat)
            this.heartbeat = null
        }
    }

    private scheduleReconnect(maxDelayMs = MAX_RECONNECT_MS, baseDelayMs = 1_000): void {
        if (this.closedByUser || this.reconnectTimer) return
        const delay = Math.min(maxDelayMs, baseDelayMs * 2 ** this.reconnectAttempts)
        this.reconnectAttempts += 1
        this.setStatus('connecting')
        this.reconnectTimer = setTimeout(() => {
            this.reconnectTimer = null
            this.openSocket()
        }, delay)
    }
}

/** A non-negative whole number of milliseconds, or null. */
function wholeMs(value: number | undefined): number | null {
    return typeof value === 'number' && Number.isFinite(value) && value >= 0 ? Math.round(value) : null
}
