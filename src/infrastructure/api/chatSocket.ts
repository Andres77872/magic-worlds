/**
 * ChatSocket — per-session WebSocket transport for adventure and character chat.
 *
 * Replaces the old SSE `POST /chat` reader. One socket per adventure carries the
 * full typed envelope (see `ChatSocketServerMessage`): narrative `delta` frames,
 * a `metadata` frame (forwardOptions + imagePrompt), `done`/`error`, the
 * `image_*` and `tts_*` media frames, plus reserved `image`/`action` frames for
 * the future. The client sends `chat` (with an optional `image` choice),
 * `cancel`, and `ping` frames. Auth rides the handshake via the
 * `Sec-WebSocket-Protocol` subprotocol since browsers can't set headers on a WS.
 */
import { validCompactCredit } from './creditsContract'
import { noteModelRefusal } from './aiContext'
import { isVoicesFeatureEnabled } from '@/shared/featureFlags'
import { featureFlagRuntime } from '@/shared/featureFlagRuntime'

import type { LlmRequest } from '@/shared/types/llm.types'
import type { ChatImageRequest, ChatSocketServerMessage } from '../../shared/types/interaction.types'
import { CREDIT_POLICY } from '@/shared/types/credits.types'
import { chooseFunding, chooseNarration, creditsChanged } from './creditTransport'
import { API_BASE_URL } from './baseUrl'
import { assertLlmCredentialTransport } from './llmCredentialTransport'
import { authSession, type AuthSessionSnapshot } from './authSession'
import { generateUUID } from '@/utils/uuid'
import { isWorkspaceUuid } from './workspaceContract'

const WS_BEARER_SUBPROTOCOL = 'mw.bearer.v1'
const HEARTBEAT_MS = 25_000
// A healthy server answers every ping with a pong, so two heartbeat intervals
// (plus grace) with no inbound frame at all means the connection is half-open:
// the browser may never fire onclose on its own, so we tear it down ourselves.
const LIVENESS_TIMEOUT_MS = HEARTBEAT_MS * 2 + 5_000
const MAX_RECONNECT_MS = 30_000
const CHAT_AUTH_REFRESH_SKEW_MS = 60_000

let refreshAccessTokenForSocket: (() => Promise<string>) | null = null

type RefreshFailureShape = {
    status?: unknown
    message?: unknown
    retryable?: unknown
}

export function configureChatSocketAuthRefresh(handler: (() => Promise<string>) | null): void {
    refreshAccessTokenForSocket = handler
}

/** Derive the ws(s):// origin from the http(s):// API base URL. */
function toWsUrl(base: string): string {
    if (base.startsWith('https://')) return `wss://${base.slice('https://'.length)}`
    if (base.startsWith('http://')) return `ws://${base.slice('http://'.length)}`
    return base
}


function decodeBase64UrlJson(value: string): unknown {
    const base64 = value.replace(/-/g, '+').replace(/_/g, '/')
    const padded = base64.padEnd(Math.ceil(base64.length / 4) * 4, '=')
    return JSON.parse(atob(padded))
}

function accessTokenExpiresAtMs(token: string): number | null {
    const payload = token.split('.')[1]
    if (!payload) return null
    try {
        const decoded = decodeBase64UrlJson(payload)
        if (typeof decoded !== 'object' || decoded === null) return null
        const exp = (decoded as { exp?: unknown }).exp
        const seconds = typeof exp === 'number' ? exp : Number(exp)
        return Number.isFinite(seconds) ? seconds * 1_000 : null
    } catch {
        return null
    }
}

function shouldRefreshBeforeChat(token: string, nowMs: number = Date.now()): boolean {
    const expiresAt = accessTokenExpiresAtMs(token)
    return expiresAt !== null && expiresAt - nowMs <= CHAT_AUTH_REFRESH_SKEW_MS
}

export type ChatSocketStatus = 'connecting' | 'open' | 'closed'

export interface ChatSocketHandlers {
    onMessage: (message: ChatSocketServerMessage) => void
    onStatusChange?: (status: ChatSocketStatus) => void
    onStreamInterrupted?: () => void
    /** A manual voice request ended at the local prompt before any job was admitted. */
    onTtsDismissed?: (messageId: number, requestId: string) => void
}

export class ChatSocket {
    private ws: WebSocket | null = null
    private readonly sessionId: number
    private readonly workspaceId: string
    private readonly handlers: ChatSocketHandlers
    // API path segment for the session kind: 'adventure-sessions' or 'character-chats'.
    // Both serve the identical frame protocol, so only the URL differs.
    private readonly basePath: string
    private heartbeat: ReturnType<typeof setInterval> | null = null
    private reconnectTimer: ReturnType<typeof setTimeout> | null = null
    private reconnectAttempts = 0
    private closedByUser = false
    private authRecoveryAttempted = false
    private terminalAuthReported = false
    private socketOwner: Pick<AuthSessionSnapshot, 'authEpoch' | 'accountKey' | 'userHash'> | null = null
    // Timestamp of the last inbound frame (any type); drives the liveness check.
    private lastFrameAt = 0
    // A chat frame requested before the socket is OPEN; flushed on connect.
    private fundingRetry: ((quote: string) => void) | null = null
    private fundingAbort: AbortController | null = null
    private readonly narrations = new Map<string, {
        messageId: number; turnId: string; segments?: number[]; abort: AbortController; timer: ReturnType<typeof setTimeout>
    }>()
    private pendingChat: string | null = null
    private pendingLlm: (() => LlmRequest) | null = null
    private pendingImage: (() => ChatImageRequest | undefined) | null = null
    private pendingExpiry: ReturnType<typeof setTimeout> | null = null
    // The current socket's `ready` frame arrived: the server named what the chat frame accepts.
    private readyReceived = false
    private sentChat = false
    private sentRequestId: string | undefined

    /**
     * `workspaceId` is the caller's captured workspace (Workspace R1): browsers
     * cannot set WebSocket headers, so it rides the `workspace_id` query while
     * the bearer token keeps riding the subprotocol. It never changes for the
     * life of the socket; a workspace switch opens a new socket.
     */
    constructor(sessionId: number, workspaceId: string, handlers: ChatSocketHandlers, basePath: string = 'adventure-sessions') {
        if (!isWorkspaceUuid(workspaceId)) throw new Error('A chat socket needs a lowercase workspace UUID.')
        this.sessionId = sessionId
        this.workspaceId = workspaceId
        this.handlers = handlers
        this.basePath = basePath
    }

    connect(): void {
        this.closedByUser = false
        const owner = authSession.getSnapshot()
        const token = owner.token
        if (!token || (this.socketOwner && !authSession.isCurrent(this.socketOwner))) {
            // No token yet — stay closed; the UI gates sending behind login.
            this.setStatus('closed')
            return
        }
        this.socketOwner = owner

        this.setStatus('connecting')
        this.readyReceived = false
        const url = `${toWsUrl(API_BASE_URL)}/${this.basePath}/${this.sessionId}/ws?workspace_id=${encodeURIComponent(this.workspaceId)}&credits=${CREDIT_POLICY}&selection_version=2`
        let ws: WebSocket
        try {
            ws = new WebSocket(url, [WS_BEARER_SUBPROTOCOL, token])
        } catch {
            this.scheduleReconnect()
            return
        }
        // Make any prior socket inert before adopting the new one, so a stale
        // (e.g. StrictMode-discarded) socket can't race shared state below.
        this.detach(this.ws)
        this.ws = ws

        ws.onopen = () => {
            if (this.ws !== ws) return
            if (!this.isSocketOwnerCurrent()) {
                this.retireCurrentSocketForAuthRefresh()
                return
            }
            this.reconnectAttempts = 0
            this.lastFrameAt = Date.now()
            this.setStatus('open')
            this.startHeartbeat()
            this.flushPendingChat(ws)
        }

        ws.onmessage = (event) => {
            if (this.ws !== ws) return
            if (!this.isSocketOwnerCurrent()) {
                this.retireCurrentSocketForAuthRefresh()
                return
            }
            let message: ChatSocketServerMessage
            try {
                message = JSON.parse(event.data)
            } catch {
                return
            }
            if (message && typeof (message as { type?: unknown }).type === 'string') {
                this.lastFrameAt = Date.now()
                if (message.type === 'ready') {
                    // Only a server-authenticated ready frame proves the recovered
                    // socket is healthy. A mere TCP/WebSocket open is insufficient.
                    this.authRecoveryAttempted = false
                    this.terminalAuthReported = false
                    this.readyReceived = true
                    creditsChanged()
                }
                // An admission refusal must precede all visible output.
                if (message.type === 'delta' || message.type === 'metadata') {
                    this.fundingRetry = null
                }
                if (message.type === 'tts_complete' || message.type === 'tts_failed' || message.type === 'image_complete'
                    || message.type === 'image_failed') creditsChanged()
                if ((message.type === 'tts_failed' || message.type === 'tts_job' || message.type === 'tts_complete')
                    && message.request_id) {
                    const id = message.request_id
                    const attempt = this.narrations.get(id)
                    if (attempt && attempt.messageId === message.assistant_message_id && attempt.turnId === message.turn_id) {
                        if (message.type === 'tts_failed' && 'credit' in message && !attempt.abort.signal.aborted) {
                            const selection = !attempt.segments && chooseNarration(message.credit, attempt.abort.signal)
                            if (selection) {
                                void selection.then(indices => {
                                    if (this.narrations.get(id) !== attempt) return
                                    this.clearNarration(id)
                                    if (this.ws !== ws || !this.isOpen) return
                                    if (indices) this.sendTts(attempt.messageId, attempt.turnId, id, 'manual', undefined, undefined, indices)
                                    else this.handlers.onTtsDismissed?.(attempt.messageId, id)
                                })
                                return
                            }
                            const funding = chooseFunding(message.credit as Parameters<typeof chooseFunding>[0], attempt.abort.signal)
                            if (funding) {
                                void funding.then(quote => {
                                    if (this.narrations.get(id) !== attempt) return
                                    this.clearNarration(id)
                                    if (this.ws !== ws || !this.isOpen) return
                                    if (quote) this.sendTts(attempt.messageId, attempt.turnId, id, 'manual', quote, undefined, attempt.segments)
                                    else this.handlers.onTtsDismissed?.(attempt.messageId, id)
                                })
                                return
                            }
                        }
                        this.clearNarration(id)
                    }
                }
                if ((message.type === 'done' || message.type === 'metadata') && !validCompactCredit(message.credit_receipt)) {
                    // An optional accounting hint cannot invalidate already streamed text.
                    delete message.credit_receipt
                }
                if (message.type === 'done' || message.type === 'error') {
                    creditsChanged(message.type === 'done' && !message.replayed && message.request_id === this.sentRequestId
                        ? message.credit_receipt : undefined)
                    if (message.request_id === this.sentRequestId) {
                        const retry = this.fundingRetry
                        this.fundingRetry = null
                        if (message.type === 'error' && 'credit' in message && retry) {
                            const abort = new AbortController()
                            const funding = chooseFunding(message.credit as Parameters<typeof chooseFunding>[0], abort.signal)
                            if (funding) {
                                this.fundingAbort = abort
                                void funding.then(quote => {
                                    if (this.fundingAbort !== abort || this.ws !== ws || !this.isOpen || this.sentRequestId !== message.request_id) return
                                    this.fundingAbort = null
                                    if (quote) retry(quote)
                                    else {
                                        this.sentChat = false
                                        this.handlers.onMessage({ type: 'done', interrupted: true, request_id: message.request_id })
                                    }
                                })
                                return
                            }
                        }
                    }
                }
                if ((message.type === 'done' || message.type === 'error') && (!message.request_id || message.request_id === this.sentRequestId)) this.sentChat = false
                if (message.type === 'error' && typeof message.code === 'string' && message.code.startsWith('FEATURE_FLAG_')) {
                    featureFlagRuntime.invalidate()
                    window.dispatchEvent(new Event('feature-flags:invalidate'))
                }
                // A turn refused because the model this tab showed is not what the server would run.
                if (message.type === 'error') noteModelRefusal(message.code)
                this.handlers.onMessage(message)
                // A frame with an image choice waited for the capabilities the handler just read.
                if (message.type === 'ready' && this.ws === ws) this.flushPendingChat(ws)
            }
        }

        ws.onclose = (event) => {
            if (this.ws !== ws) return
            this.stopHeartbeat()
            this.ws = null
            this.setStatus('closed')

            if (event.code === 4401) {
                if (!this.isSocketOwnerCurrent()) return
                void this.recoverFromAuthClose()
                return
            }

            if (event.code === 4453) {
                this.clearPendingChat()
                featureFlagRuntime.invalidate()
                window.dispatchEvent(new Event('feature-flags:invalidate'))
                return
            }

            if (event.code === 4403) {
                // Origin rejected by the server (CORS_ORIGINS misconfiguration).
                // No amount of reconnecting can succeed — surface a terminal
                // error instead of looping on backoff forever.
                this.clearPendingChat()
                this.handlers.onMessage({
                    type: 'error',
                    message: 'This chat connection was rejected by the server. Please reload; if the problem persists, contact support.',
                    category: 'forbidden',
                })
                return
            }

            // Workspace R1 handshake rejections: the session is missing or belongs to
            // another workspace (4404), or no workspace was named (4422, a stale
            // build). Reconnecting cannot succeed, so report once and stay closed.
            if (event.code === 4404 || event.code === 4422) {
                this.clearPendingChat()
                if (event.code === 4422 && typeof window !== 'undefined') {
                    // Same signal as an HTTP WORKSPACE_REQUIRED (WORKSPACE_REQUIRED_EVENT).
                    window.dispatchEvent(new CustomEvent('workspace:required'))
                }
                this.handlers.onMessage(event.code === 4404
                    ? { type: 'error', category: 'not_found', code: 'CHAT_SESSION_NOT_FOUND', message: 'This conversation is not available in this workspace.' }
                    : { type: 'error', category: 'client_stale', code: 'WORKSPACE_REQUIRED', message: 'This page is out of date. Reload to continue.' })
                return
            }

            if (!this.closedByUser) {
                this.scheduleReconnect()
            }
        }

        // Connection failures surface through onclose, which handles reconnect.
        ws.onerror = () => {}
    }

    /**
     * Sends the queued chat frame on an open socket. A frame with an image
     * choice waits for the server's `ready` frame, which says whether scene
     * images are available (`capabilities.chat_images`).
     */
    private flushPendingChat(ws: WebSocket): void {
        if (!this.pendingChat || ws.readyState !== WebSocket.OPEN) return
        if (this.pendingImage && !this.readyReceived) return
        const pendingFrame = this.pendingChat
        const storedToken = authSession.getSnapshot().token
        if (!storedToken) {
            this.clearPendingChat()
            this.expireAuth()
            return
        }
        if (shouldRefreshBeforeChat(storedToken)) {
            void this.refreshBeforeSendingPendingChat(pendingFrame)
            return
        }
        this.sendChatFrame(ws, pendingFrame, this.pendingLlm ?? (() => ({ selection: { mode: 'inherit' } })), this.pendingImage ?? undefined)
        this.clearPendingChat()
    }

    private clearPendingChat(): void {
        this.pendingChat = null
        this.pendingLlm = null
        this.pendingImage = null
        if (this.pendingExpiry !== null) clearTimeout(this.pendingExpiry)
        this.pendingExpiry = null
    }

    private queueChat(frame: string, materialize: () => LlmRequest, materializeImage?: () => ChatImageRequest | undefined): void {
        this.clearPendingChat()
        this.pendingChat = frame
        this.pendingLlm = materialize
        this.pendingImage = materializeImage ?? null
        this.pendingExpiry = setTimeout(() => {
            if (this.pendingChat !== frame) return
            const requestId = JSON.parse(frame).request_id
            this.clearPendingChat()
            this.handlers.onMessage({ type: 'error', category: 'request', message: 'Chat connection wait expired.', request_id: requestId })
        }, 30_000)
    }

    // Keys (`llm.credentials`, `image.credentials`) are read at this moment, sent once and dropped.
    private sendChatFrame(ws: WebSocket, frame: string, materialize: () => LlmRequest, materializeImage?: () => ChatImageRequest | undefined, authorization?: string): void {
        let llm: LlmRequest | null = null
        let image: ChatImageRequest | undefined
        const request = JSON.parse(frame)
        if (!this.isSocketOwnerCurrent()) return
        try {
            llm = materialize()
            if (llm.credentials) assertLlmCredentialTransport()
            // An omitted field used to ask the server for its current default.
            // A reply with no approved image must also be safe on older replicas.
            image = materializeImage?.() ?? { generate: false }
            if (image?.credentials && !API_BASE_URL.startsWith('https://')) delete image.credentials
            ws.send(JSON.stringify({ ...request, llm, image,
                ...(authorization ? { credit_authorization: authorization } : {}) }))
            // Keep only the command and factories. Credentials are materialized afresh for the accepted offer.
            this.fundingRetry = authorization ? null : quote => this.sendChatFrame(ws, frame, materialize, materializeImage, quote)
            this.sentChat = true
            this.sentRequestId = request.request_id
        } catch (failure) {
            const code = failure instanceof Error && failure.message === 'LLM_CREDENTIAL_HTTPS_REQUIRED' ? 'LLM_CREDENTIAL_HTTPS_REQUIRED' : undefined
            this.handlers.onMessage({ type: 'error', category: 'request', message: 'Chat profile or credential is unavailable.', request_id: request.request_id,
                ...(code ? { code } : {}) })
        } finally {
            if (llm) delete llm.credentials
            if (image) delete image.credentials
        }
    }

    /**
     * Request a generation. Queues until the socket is OPEN, (re)connecting if needed.
     * `materializeImage` is read when the frame leaves; undefined sends no `image`
     * field, and the server then follows its default.
     */
    sendChat(content: string, requestId?: string, existingUserMessageId?: number, materializeLlm: () => LlmRequest = () => ({ selection: { mode: 'inherit' } }),
        materializeImage?: () => ChatImageRequest | undefined): void {
        const id = requestId ?? generateUUID()
        const frame = JSON.stringify({
            type: 'chat',
            content,
            request_id: id,
            ...(existingUserMessageId !== undefined ? { existing_user_message_id: existingUserMessageId } : {}),
        })
        const token = authSession.getSnapshot().token
        if (!token) {
            this.expireAuth()
            return
        }
        if (shouldRefreshBeforeChat(token)) {
            this.queueChat(frame, materializeLlm, materializeImage)
            void this.refreshBeforeSendingPendingChat(frame)
            return
        }
        if (this.isOpen) {
            if (materializeImage && !this.readyReceived) {
                // Open but not ready yet: the ready frame flushes it with the server's capabilities.
                this.queueChat(frame, materializeLlm, materializeImage)
                return
            }
            this.sendChatFrame(this.ws!, frame, materializeLlm, materializeImage)
            return
        }
        this.queueChat(frame, materializeLlm, materializeImage)
        // CONNECTING: the in-flight onopen will flush pendingChat.
        if (this.ws?.readyState === WebSocket.CONNECTING) return
        // null / CLOSING / CLOSED: drop the dead socket and (re)connect so the
        // queued frame is flushed once a fresh socket opens.
        if (this.ws) {
            this.detach(this.ws)
            try {
                this.ws.close()
            } catch {
                // ignore
            }
            this.ws = null
        }
        this.closedByUser = false
        if (!this.reconnectTimer) this.connect()
    }

    /**
     * Request narration (TTS) for a finished assistant turn. Best-effort: no-op if
     * the socket isn't OPEN (like `cancel`) — the turn is normally just-finished so
     * the socket is open, and hydration/polling recovers the job after a reconnect.
     * `requestId` is stored server-side for tracing; dedupe itself is content-hash
     * based (an in-flight or completed job for the same turn + text + voice is
     * reused rather than re-enqueued).
     */
    sendTts(assistantMessageId: number, turnId: string, requestId?: string, trigger: 'manual' | 'auto' = 'manual', authorization?: string, ceiling?: number, segments?: number[]): void {
        if (!isVoicesFeatureEnabled() || !this.isOpen) return
        const frame: Record<string, unknown> = { type: 'tts', assistant_message_id: assistantMessageId, turn_id: turnId, trigger }
        if (trigger === 'manual' && segments) frame.segment_indexes = segments
        if (trigger === 'manual' && authorization) frame.credit_authorization = authorization
        if (trigger === 'auto' && ceiling !== undefined) frame.max_credits = ceiling
        if (requestId) frame.request_id = requestId
        if (requestId && trigger === 'manual' && !authorization) {
            this.clearNarration(requestId)
            // Only a fresh manual request on this socket can authorize a retry.
            // Expire unanswered attempts with the server's five-minute offer.
            this.narrations.set(requestId, { messageId: assistantMessageId, turnId, segments, abort: new AbortController(),
                timer: setTimeout(() => this.clearNarration(requestId), 5 * 60 * 1000) })
        }
        this.ws!.send(JSON.stringify(frame))
    }

    private clearNarration(id: string): void {
        const attempt = this.narrations.get(id)
        if (!attempt) return
        this.narrations.delete(id)
        clearTimeout(attempt.timer)
        attempt.abort.abort()
    }

    /** Cancel the in-flight generation (no-op if the socket isn't open). */
    cancel(): void {
        if (this.fundingAbort) {
            this.fundingAbort.abort()
            return
        }
        const pendingRequest = this.pendingChat ? JSON.parse(this.pendingChat).request_id : null
        this.clearPendingChat()
        if (pendingRequest) {
            this.handlers.onMessage({ type: 'done', interrupted: true, request_id: pendingRequest })
            return
        }
        if (this.isOpen) this.ws!.send(JSON.stringify({ type: 'cancel' }))
    }

    close(): void {
        this.closedByUser = true
        this.clearPendingChat()
        this.stopHeartbeat()
        if (this.reconnectTimer) {
            clearTimeout(this.reconnectTimer)
            this.reconnectTimer = null
        }
        const ws = this.ws
        if (ws) {
            if (ws.readyState === WebSocket.CONNECTING) {
                // Closing a CONNECTING socket triggers the browser's noisy
                // "WebSocket is closed before the connection is established" warning
                // (e.g. the text→voice mode toggle remount). Make every handler inert,
                // then close cleanly once it actually opens — no warning.
                this.detach(ws)
                ws.onopen = () => {
                    try {
                        ws.close(1000)
                    } catch {
                        // ignore
                    }
                }
                console.info('[chat-socket][CLOSED_WHILE_CONNECTING] deferring close until open', { sessionId: this.sessionId })
            } else {
                this.detach(ws)
                try {
                    ws.close(1000)
                } catch {
                    // ignore
                }
            }
            this.ws = null
        }
        this.setStatus('closed')
    }

    /** Detach a socket's handlers so its async callbacks become inert. */
    private detach(ws: WebSocket | null): void {
        if (!ws) return
        ws.onopen = ws.onmessage = ws.onclose = ws.onerror = null
    }

    private retireCurrentSocketForAuthRefresh(): void {
        this.stopHeartbeat()
        const ws = this.ws
        if (!ws) return
        this.detach(ws)
        if (ws.readyState === WebSocket.CONNECTING) {
            ws.onopen = () => {
                try {
                    ws.close(1000)
                } catch {
                    // ignore
                }
            }
        } else {
            try {
                ws.close(1000)
            } catch {
                // ignore
            }
        }
        this.ws = null
        this.setStatus('closed')
    }

    private async refreshBeforeSendingPendingChat(expectedFrame: string): Promise<void> {
        if (this.closedByUser || this.pendingChat !== expectedFrame) return
        this.retireCurrentSocketForAuthRefresh()
        if (!refreshAccessTokenForSocket) {
            this.clearPendingChat()
            this.expireAuth()
            return
        }

        try {
            await refreshAccessTokenForSocket()
        } catch (error) {
            if (this.closedByUser || this.pendingChat !== expectedFrame) return
            if (this.pendingChat === expectedFrame) {
                this.clearPendingChat()
            }
            if (this.isTerminalRefreshError(error)) {
                if (!this.closedByUser) this.expireAuth()
                return
            }
            if (!this.closedByUser) this.reportRecoverableAuthFailure()
            return
        }

        if (!this.closedByUser && this.pendingChat === expectedFrame) {
            this.connect()
        }
    }

    private async recoverFromAuthClose(): Promise<void> {
        if (this.closedByUser) return
        if (!this.isSocketOwnerCurrent()) return
        if (!refreshAccessTokenForSocket) {
            this.expireAuth()
            return
        }
        if (this.authRecoveryAttempted) {
            this.reportRejectedAfterRefresh()
            return
        }

        this.authRecoveryAttempted = true
        try {
            await refreshAccessTokenForSocket()
        } catch (error) {
            if (this.isTerminalRefreshError(error)) {
                if (!this.closedByUser) this.expireAuth()
                return
            }

            if (!this.closedByUser) {
                this.reportRecoverableAuthFailure()
                if (this.isTransientRefreshFailure(error)) {
                    this.authRecoveryAttempted = false
                    this.scheduleReconnect()
                }
            }
            return
        }

        if (!this.closedByUser) {
            this.connect()
        }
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

    private reportRecoverableAuthFailure(): void {
        this.handlers.onMessage({
            type: 'error',
            message: 'Authentication service is temporarily unavailable. Please try again shortly.',
            category: 'auth_service_unavailable',
        })
    }

    private reportRejectedAfterRefresh(): void {
        this.handlers.onMessage({
            type: 'error',
            message: 'This chat connection was rejected after refreshing your session.',
            category: 'auth',
        })
    }

    private expireAuth(): void {
        if (this.terminalAuthReported) return
        this.terminalAuthReported = true
        const hadReadableAuthState = this.isSocketOwnerCurrent() && !!authSession.getSnapshot().token
        if (hadReadableAuthState) authSession.expire()
        if (hadReadableAuthState) {
            window.dispatchEvent(new CustomEvent('auth:expired'))
        }
        this.handlers.onMessage({
            type: 'error',
            message: 'Your session has expired. Please log in again.',
            category: 'auth',
        })
    }

    private isSocketOwnerCurrent(): boolean {
        return this.socketOwner !== null && authSession.isCurrent(this.socketOwner)
    }

    get isOpen(): boolean {
        return this.ws?.readyState === WebSocket.OPEN && this.isSocketOwnerCurrent()
    }

    private setStatus(status: ChatSocketStatus): void {
        if (status === 'closed') {
            for (const key of this.narrations.keys()) this.clearNarration(key)
            this.fundingAbort?.abort()
            this.fundingAbort = null
            this.fundingRetry = null
        }
        if (status === 'closed' && this.sentChat) {
            this.sentChat = false
            if (!this.closedByUser) this.handlers.onStreamInterrupted?.()
        }
        this.handlers.onStatusChange?.(status)
    }

    private startHeartbeat(): void {
        this.stopHeartbeat()
        this.heartbeat = setInterval(() => {
            if (!this.isOpen) return
            if (Date.now() - this.lastFrameAt > LIVENESS_TIMEOUT_MS) {
                // Half-open socket: not even a pong has arrived within the
                // liveness window. Emulate a close and reconnect — waiting on
                // the browser's own onclose can take minutes on a dead link.
                const ws = this.ws
                this.stopHeartbeat()
                this.detach(ws)
                try {
                    ws?.close()
                } catch {
                    // ignore
                }
                this.ws = null
                this.setStatus('closed')
                if (!this.closedByUser) this.scheduleReconnect()
                return
            }
            this.ws!.send(JSON.stringify({ type: 'ping' }))
        }, HEARTBEAT_MS)
    }

    private stopHeartbeat(): void {
        if (this.heartbeat) {
            clearInterval(this.heartbeat)
            this.heartbeat = null
        }
    }

    private scheduleReconnect(): void {
        if (this.closedByUser || this.reconnectTimer) return
        const delay = Math.min(MAX_RECONNECT_MS, 1_000 * 2 ** this.reconnectAttempts)
        this.reconnectAttempts += 1
        this.reconnectTimer = setTimeout(() => {
            this.reconnectTimer = null
            this.connect()
        }, delay)
    }
}
