import { useFeatureFlags } from '@/shared/hooks/useFeatureFlags'
import { isVoicesFeatureEnabled } from '@/shared/featureFlags'
import { useEffect, useMemo, useRef, useState } from 'react'
import type { ChatImageRequest, ChatSocketCapabilities, ChatSocketServerMessage, ForwardOption, ImageProvider } from '../../../shared'
import { apiService, ChatSocket, type ChatSocketStatus } from '../../../infrastructure/api'
import { authSession } from '@/infrastructure/api/authSession'
import { notifyTaskHistoryChanged } from '@/infrastructure/api/resourceTaskEvents'
import { prepareLlmDispatch } from '@/infrastructure/api/llmPreparation'
import { isLlmRequestSpent, llmIntents } from '@/infrastructure/api/llmIntent'
import type { LlmFeature, LlmRequest, LlmSelection } from '@/shared/types/llm.types'
import { generateUUID } from '@/utils/uuid'
import { i18n } from '@/app/i18n'
import { useWorkspace } from '@/app/hooks/useWorkspace'
import { imageKeyEndpoint, providerKeyVault } from '@/infrastructure/api/providerKeyVault'
import { llmRecoveryCode, llmRecoveryMessage } from '@/features/llmProfiles/llmRecovery'

function bindPreparedTarget(materialize: () => LlmRequest, target: NonNullable<AdventureChatSocketErrorDetail['llmRetry']>): LlmRequest {
    const value = materialize()
    if (target.expected_revision_id && value.expected_revision_id !== target.expected_revision_id
        || value.credentials && !target.expected_revision_id
        || target.selection?.mode === 'profile' && (value.selection?.mode !== 'profile' || value.selection.profile_id !== target.selection.profile_id)) {
        delete value.credentials
        throw new Error('LLM_EXECUTION_INTENT_CHANGED')
    }
    return { selection: target.selection ? { ...target.selection } : { mode: 'inherit' },
        ...(target.expected_revision_id ? { expected_revision_id: target.expected_revision_id } : {}),
        ...(target.retry_of_execution_id ? { retry_of_execution_id: target.retry_of_execution_id } : {}),
        ...(value.credentials ? { credentials: value.credentials } : {}) }
}

export interface AdventureChatHandlers {
    onTurnStarted?: (frame: Extract<ChatSocketServerMessage, { type: 'turn_started' }>) => void
    onConnectionLost?: () => void
    /** Transient speaker roster + narrator identity, sent once before the first delta. */
    onSpeakers?: (frame: Extract<ChatSocketServerMessage, { type: 'speakers' }>) => void
    /** A narrative text chunk arrived. */
    onDelta?: (content: string) => void
    /** Validated turn metadata (suggested actions + image prompt) arrived. */
    onMetadata?: (meta: { forwardOptions?: ForwardOption[]; imagePrompt?: string }) => void
    /** Validated roleplay response segments arrived after the narrative stream completed. */
    onSegments?: (frame: Extract<ChatSocketServerMessage, { type: 'segments' }>) => void
    /**
     * The turn finished streaming (`interrupted` when stopped early).
     * `partial` (with `interrupted`): the server kept the text the reader saw with the stopped turn.
     * `imageScheduled` (newer servers) says a scene image is on its way.
     */
    onDone?: (done: { interrupted: boolean; partial?: boolean; userMessageId?: number; assistantMessageId?: number; turnId?: string; imageScheduled?: boolean }) => void
    onImageOmitted?: () => void
    onReferenceUnavailable?: () => void
    onImageJob?: (frame: Extract<ChatSocketServerMessage, { type: 'image_job' }>) => void
    onImageComplete?: (frame: Extract<ChatSocketServerMessage, { type: 'image_complete' }>) => void
    onImageFailed?: (frame: Extract<ChatSocketServerMessage, { type: 'image_failed' }>) => void
    onTtsDismissed?: (messageId: number, requestId: string) => void
    onTtsJob?: (frame: Extract<ChatSocketServerMessage, { type: 'tts_job' }>) => void
    onTtsComplete?: (frame: Extract<ChatSocketServerMessage, { type: 'tts_complete' }>) => void
    onTtsFailed?: (frame: Extract<ChatSocketServerMessage, { type: 'tts_failed' }>) => void
    /** WN-3: a self-harm signal paused voice; sent once per pause. */
    onVoiceSafetyNotice?: (frame: Extract<ChatSocketServerMessage, { type: 'voice_safety_notice' }>) => void
    /** The backend reported an error for this turn. `detail` carries the
     *  server's fixed error category and the ids needed to find the matching
     *  backend log line. */
    onError?: (message: string, detail: AdventureChatSocketErrorDetail) => void
}

export interface AdventureChatSocketErrorDetail {
    category?: string
    /** Stable server code (e.g. `LLM_EXECUTION_RECOVERY_REQUIRED`) when the turn was rejected or needs recovery. */
    code?: string
    requestId?: string
    turnId?: string
    retryPending?: boolean
    llmRetry?: Pick<LlmRequest, 'retry_of_execution_id' | 'selection' | 'expected_revision_id'>
    /** The server kept the text the reader saw with the failed turn. */
    partial?: boolean
}

/**
 * The image choice a turn is sent with, kept for resends of the same request.
 * Never holds a key: a personal (BYOK) profile names its provider, and the key
 * held for that provider is attached only when the frame leaves.
 */
export interface ChatImageChoice {
    reference_limit?: number
    generate: boolean
    subjects?: ChatImageRequest['subjects']
    max_credits?: number
    profile_version?: number
    offering_revision?: string
    image_profile_id?: string
    byok_provider?: ImageProvider
}

export interface AdventureChatSocketApi {
    status: ChatSocketStatus
    /** What the server named on its last `ready` frame; null until then. */
    capabilities: ChatSocketCapabilities | null
    /**
     * Sending a request ID again resumes that turn with the target it first froze.
     * A resend that leaves `image` out keeps the turn's first choice.
     */
    sendChat: (content: string, requestId?: string, existingUserMessageId?: number, llmRetry?: AdventureChatSocketErrorDetail['llmRetry'], resumeExisting?: boolean, image?: ChatImageChoice) => void
    sendTts: (assistantMessageId: number, turnId: string, requestId?: string, trigger?: 'auto' | 'manual', ceiling?: number) => void
    cancel: () => void
}

/**
 * Owns one per-session adventure chat WebSocket for the lifetime of the
 * interaction screen. Pass `null` to keep it disconnected (e.g. while
 * unauthenticated or before a session id is known). Handlers are read through a
 * ref so the socket isn't torn down when callbacks change between renders.
 *
 * Workspace R1: `sessionWorkspaceId` is the session's own workspace (see
 * `useSessionWorkspace`); omitted, the committed workspace is used. The socket
 * and its recovery reads always carry that workspace, and the socket only runs
 * while it is the committed one: a switch closes it (late frames are dropped
 * with the detached socket) and never reconnects it into the new workspace.
 */
export function useAdventureChatSocket(
    sessionId: number | null,
    handlers: AdventureChatHandlers,
    authKey?: string | null,
    basePath: string = 'adventure-sessions',
    feature: LlmFeature = basePath === 'adventure-sessions' ? 'chat_adventure' : 'chat_character',
    sessionWorkspaceId?: string | null,
    /** The text model this chat keeps for itself. A new turn names it; without one the turn follows the activity's model. */
    chatSelection?: LlmSelection,
): AdventureChatSocketApi {
    useFeatureFlags()
    const handlersRef = useRef(handlers)
    const chatSelectionRef = useRef(chatSelection)
    useEffect(() => {
        handlersRef.current = handlers
        chatSelectionRef.current = chatSelection
    })

    const { selectedWorkspaceId } = useWorkspace()
    const workspaceId = sessionWorkspaceId === undefined ? selectedWorkspaceId : sessionWorkspaceId
    // Recovery reads and retained-profile reads stay in the session's workspace.
    const scopedApi = useMemo(() => (workspaceId ? apiService.withWorkspace(workspaceId) : null), [workspaceId])

    const socketRef = useRef<ChatSocket | null>(null)
    const requestRef = useRef<string | undefined>(undefined)
    const preparation = useRef<AbortController | null>(null)
    const preparing = useRef(false)
    // The frame of the turn in flight, so a key the server asks for can resend it unchanged.
    const turnRef = useRef<{ requestId: string; content: string; existingUserMessageId?: number; keyed: boolean; rejectCredential?: () => void; target?: LlmRequest; turnId?: string; image?: ChatImageChoice } | null>(null)
    const [status, setStatus] = useState<ChatSocketStatus>('closed')
    // Kept across reconnects of one socket, so a frame flushed on reopen still knows the server's features.
    const [capabilities, setCapabilities] = useState<ChatSocketCapabilities | null>(null)
    const capabilitiesRef = useRef<ChatSocketCapabilities | null>(null)
    const intentKey = (id: string) => JSON.stringify([basePath, sessionId, id])

    // Dispatch one frame; `check` vets the materialized target (with any key) before it leaves.
    // The image field is built as the frame leaves, so a key is read then and never kept.
    const dispatch = (socket: ChatSocket, turn: NonNullable<typeof turnRef.current>, materialize: () => LlmRequest, check?: (llm: LlmRequest) => void) => {
        const llm = () => {
            const value = materialize()
            check?.(value)
            llmIntents.retain(feature, intentKey(turn.requestId), value)
            turn.target = { selection: value.selection ? { ...value.selection } : { mode: 'inherit' },
                ...(value.expected_revision_id ? { expected_revision_id: value.expected_revision_id } : {}),
                ...(value.retry_of_execution_id ? { retry_of_execution_id: value.retry_of_execution_id } : {}) }
            turn.keyed = Boolean(value.credentials)
            turn.rejectCredential = providerKeyVault.rejectionHandler(feature)
            return value
        }
        const choice = turn.image
        if (choice) socket.sendChat(turn.content, turn.requestId, turn.existingUserMessageId, llm, () => {
            if (choice.generate && choice.offering_revision && (!capabilitiesRef.current?.chat_images || capabilitiesRef.current.image_selection_version !== 2)) {
                handlersRef.current.onImageOmitted?.()
                return { generate: false }
            }
            return imageRequest(choice)
        })
        else socket.sendChat(turn.content, turn.requestId, turn.existingUserMessageId, llm)
    }

    const prepare = (socket: ChatSocket | null, id: string, run: (signal: AbortSignal) => Promise<(() => void) | null>) => {
        preparation.current?.abort()
        const controller = new AbortController()
        preparation.current = controller
        preparing.current = true
        void run(controller.signal).then(send => {
            if (preparation.current === controller) preparing.current = false
            if (send && socket && socketRef.current === socket && !controller.signal.aborted) send()
        }).catch(failure => {
            if (preparation.current === controller) preparing.current = false
            if (controller.signal.aborted || socket !== socketRef.current) return
            if (requestRef.current === id) requestRef.current = undefined
            if (failure instanceof DOMException && failure.name === 'AbortError') handlersRef.current.onDone?.({ interrupted: true })
            else if (failure instanceof Error && failure.message === 'LLM_EXECUTION_INTENT_CHANGED') {
                llmIntents.settle(feature, intentKey(id))
                handlersRef.current.onError?.(i18n.t('llmProfiles.recovery.LLM_EXECUTION_INTENT_CHANGED'), { category: 'conflict', code: 'LLM_EXECUTION_INTENT_CHANGED', requestId: id })
            } else {
                const code = llmRecoveryCode(failure)
                handlersRef.current.onError?.(llmRecoveryMessage(failure, i18n.t) ?? i18n.t('llmProfiles.failed'), {
                    category: 'request', ...(code ? { code } : {}), requestId: id })
            }
        })
    }

    // An unkeyed platform request may resolve to BYOK on the server. Supply
    // credentials only after preparing that same retained profile revision.
    const resendWithKey = (socket: ChatSocket, requestId: string | undefined): boolean => {
        const turn = turnRef.current
        const target = turn && requestId === turn.requestId && !turn.keyed ? llmIntents.retained(feature, intentKey(turn.requestId)) : null
        if (!turn || !target?.expected_revision_id) return false
        const matches = (llm: LlmRequest) => {
            if (llm.credentials && llmIntents.matches(target, llm)) return
            delete llm.credentials
            throw new Error('LLM_EXECUTION_INTENT_CHANGED')
        }
        prepare(socket, turn.requestId, async signal => {
            const prepared = await prepareLlmDispatch(feature, signal, target.selection, target.retry_of_execution_id, turn.requestId, workspaceId)
            const materialize = () => bindPreparedTarget(prepared, target)
            const probe = materialize()
            try { matches(probe) } finally { delete probe.credentials }
            return () => dispatch(socket, turn, materialize, matches)
        })
        return true
    }

    const confirmTerminal = (socket: ChatSocket, message: string, detail: AdventureChatSocketErrorDetail) => {
        const turn = turnRef.current
        const target = turn?.target
        if (!turn || !target || detail.requestId !== turn.requestId
            || (basePath !== 'adventure-sessions' && basePath !== 'character-chats') || sessionId === null || !scopedApi) return false
        const owner = authSession.getSnapshot()
        const signal = preparation.current?.signal
        handlersRef.current.onError?.(message, { ...detail, retryPending: true })
        void scopedApi.reconcileChatTurn(basePath, sessionId, turn.requestId, signal).then(state => {
            if (signal?.aborted || turnRef.current !== turn || socketRef.current !== socket || !authSession.isCurrent(owner)) return
            const original = state.dispatch
            const terminal = ['failed', 'cancelled'].includes(state.status) && state.recovery_required && original
                && original.content === turn.content && (original.existing_user_message_id ?? undefined) === turn.existingUserMessageId
                && (!turn.turnId || state.execution_id === turn.turnId)
            handlersRef.current.onError?.(message, { ...detail, retryPending: false,
                ...(terminal ? { llmRetry: { retry_of_execution_id: state.execution_id,
                    selection: original!.llm.selection ? { ...original!.llm.selection } : { mode: 'inherit' },
                    ...(original!.llm.expected_revision_id ? { expected_revision_id: original!.llm.expected_revision_id } : {}) } } : {}) })
        }).catch(() => {
            if (!signal?.aborted && turnRef.current === turn && socketRef.current === socket && authSession.isCurrent(owner)) {
                handlersRef.current.onError?.(message, { ...detail, retryPending: false })
            }
        })
        return true
    }

    // The socket effect outlives renders; it reads the current feature and resend through this ref.
    const latest = useRef({ feature, resendWithKey, confirmTerminal, intentKey })
    useEffect(() => {
        latest.current = { feature, resendWithKey, confirmTerminal, intentKey }
    })

    // Only auth *availability* gates the socket. The token value itself must not
    // be an effect dependency: the socket reads the stored token fresh on every
    // (re)connect and owns its own refresh recovery, so recreating it on each
    // `auth:refreshed` would drop a chat frame queued behind that very refresh.
    const authDisabled = authKey === null
    // Workspace R1: the socket carries the session's workspace (`workspace_id`
    // query) and only runs while that workspace is the committed one.
    const socketWorkspaceId = workspaceId && workspaceId === selectedWorkspaceId ? workspaceId : null

    useEffect(() => {
        // Disabled (no session / unauthenticated / no workspace yet / switched away): stay
        // disconnected. The prior effect's cleanup already emitted 'closed' via onStatusChange.
        if (sessionId === null || Number.isNaN(sessionId) || authDisabled || !socketWorkspaceId) {
            return
        }

        const socket = new ChatSocket(sessionId, socketWorkspaceId, {
            onStatusChange: setStatus,
            onStreamInterrupted: () => handlersRef.current.onConnectionLost?.(),
            onTtsDismissed: (messageId, requestId) => handlersRef.current.onTtsDismissed?.(messageId, requestId),
            onMessage: (message: ChatSocketServerMessage) => {
                // A frame that arrives after this socket was torn down (session or
                // workspace switch) belongs to work this view no longer shows.
                if (socketRef.current !== socket) return
                if (message.request_id && message.request_id !== requestRef.current && !message.type.startsWith('tts_') && !message.type.startsWith('image_') && message.type !== 'voice_safety_notice') return
                const current = handlersRef.current
                switch (message.type) {
                    case 'turn_started':
                        if (message.execution_attempt || turnRef.current?.target?.retry_of_execution_id) {
                            const attempt = message.execution_attempt
                            if (!attempt || Object.keys(attempt).sort().join(',') !== 'accepted_conversation_version,parent_execution_id,user_message_id'
                                || attempt.parent_execution_id !== turnRef.current?.target?.retry_of_execution_id
                                || attempt.user_message_id !== message.user_message_id || !Number.isSafeInteger(attempt.user_message_id) || attempt.user_message_id < 1
                                || !Number.isSafeInteger(attempt.accepted_conversation_version) || attempt.accepted_conversation_version < 1) {
                                requestRef.current = undefined
                                current.onError?.(i18n.t('llmProfiles.failed'), { category: 'upstream_contract', code: 'CHAT_EXECUTION_RECORD_INVALID', requestId: message.request_id })
                                break
                            }
                        }
                        if (turnRef.current && message.request_id === turnRef.current.requestId) turnRef.current.turnId = message.turn_id
                        current.onTurnStarted?.(message)
                        break
                    case 'speakers':
                        current.onSpeakers?.(message)
                        break
                    case 'delta':
                        current.onDelta?.(message.content)
                        break
                    case 'metadata':
                        current.onMetadata?.({
                            forwardOptions: message.forwardOptions,
                            imagePrompt: message.imagePrompt,
                        })
                        break
                    case 'segments':
                        current.onSegments?.(message)
                        break
                    case 'ready': {
                        const next = readCapabilities(message.capabilities)
                        capabilitiesRef.current = next
                        setCapabilities(next)
                        break
                    }
                    case 'done':
                        // Completed or stopped, the request is spent. `interrupted` only
                        // answers this client's own cancel, after the server settled the
                        // turn: nothing to recover, and no dropped connection to report.
                        if (message.request_id) llmIntents.settle(latest.current.feature, latest.current.intentKey(message.request_id))
                        if (message.reference_unavailable) current.onReferenceUnavailable?.()
                        current.onDone?.({
                            interrupted: Boolean(message.interrupted),
                            ...(message.interrupted && message.partial === true ? { partial: true } : {}),
                            userMessageId: message.user_message_id,
                            assistantMessageId: message.assistant_message_id,
                            turnId: message.turn_id,
                            ...(typeof message.image_scheduled === 'boolean' ? { imageScheduled: message.image_scheduled } : {}),
                        })
                        break
                    case 'image_job':
                        notifyTaskHistoryChanged(socketWorkspaceId)
                        current.onImageJob?.(message)
                        break
                    case 'image_complete':
                        notifyTaskHistoryChanged(socketWorkspaceId)
                        current.onImageComplete?.(message)
                        break
                    case 'image_failed':
                        notifyTaskHistoryChanged(socketWorkspaceId)
                        current.onImageFailed?.(message)
                        break
                    case 'tts_job':
                        notifyTaskHistoryChanged(socketWorkspaceId)
                        current.onTtsJob?.(message)
                        break
                    case 'tts_complete':
                        notifyTaskHistoryChanged(socketWorkspaceId)
                        current.onTtsComplete?.(message)
                        break
                    case 'tts_failed':
                        notifyTaskHistoryChanged(socketWorkspaceId)
                        current.onTtsFailed?.(message)
                        break
                    case 'voice_safety_notice':
                        current.onVoiceSafetyNotice?.(message)
                        break
                    case 'error': {
                        if (['BYOK_CREDENTIAL_REJECTED', 'PROVIDER_AUTHENTICATION_REJECTED'].includes(message.code || '')) turnRef.current?.rejectCredential?.()
                        if (message.code === 'BYOK_CREDENTIAL_REQUIRED' && latest.current.resendWithKey(socket, message.request_id)) break
                        // The server kept the text the reader saw with the failed turn.
                        const kept = message.partial === true ? { partial: true } : {}
                        if (['LLM_EXECUTION_UPSTREAM_FAILED', 'LLM_EXECUTION_FINISHED', 'BYOK_CREDENTIAL_REJECTED', 'PROVIDER_AUTHENTICATION_REJECTED', 'PROVIDER_PERMISSION_DENIED', 'PROVIDER_RATE_LIMITED', 'PROVIDER_QUOTA_EXCEEDED', 'PROVIDER_UNAVAILABLE', 'BYOK_TRANSPORT_UNSUPPORTED'].includes(message.code || '') && turnRef.current?.target) {
                            // The request is spent either way; a linked retry reads the turn's own target.
                            if (message.request_id) llmIntents.settle(latest.current.feature, latest.current.intentKey(message.request_id))
                            if (latest.current.confirmTerminal(socket, message.message, { category: message.category, code: message.code,
                                requestId: message.request_id, turnId: message.turn_id, ...kept })) break
                        }
                        if (message.request_id && isLlmRequestSpent(message)) llmIntents.settle(latest.current.feature, latest.current.intentKey(message.request_id))
                        current.onError?.(message.message, {
                            category: message.category,
                            code: message.code,
                            requestId: message.request_id,
                            turnId: message.turn_id,
                            ...kept,
                        })
                        break
                    }
                    // 'pong' | 'image' | 'action': ignored (forward-compatible).
                }
            },
        }, basePath)
        socketRef.current = socket
        socket.connect()

        return () => {
            preparation.current?.abort()
            preparation.current = null
            socket.close()
            socketRef.current = null
            turnRef.current = null
            requestRef.current = undefined
            capabilitiesRef.current = null
            setCapabilities(null)
        }
        // basePath/workspace in deps so switching session kinds tears down + reconnects cleanly,
        // and a workspace switch tears the session's socket down.
    }, [sessionId, authDisabled, basePath, socketWorkspaceId])

    const sendChat = (content: string, requestId?: string, existingUserMessageId?: number, llmRetry?: AdventureChatSocketErrorDetail['llmRetry'], resumeExisting = false, image?: ChatImageChoice) => {
        const socket = socketRef.current
        const id = requestId ?? generateUUID()
        const previous = turnRef.current
        if (previous?.requestId === id && (previous.content !== content || previous.existingUserMessageId !== existingUserMessageId)) {
            handlersRef.current.onError?.(i18n.t('llmProfiles.recovery.LLM_EXECUTION_INTENT_CHANGED'), {
                category: 'conflict', code: 'LLM_EXECUTION_INTENT_CHANGED', requestId: id })
            return
        }
        requestRef.current = id
        // A resend of the same request keeps its first image choice.
        const previousChoice = previous?.requestId === id ? previous.image : undefined
        const choice = previousChoice?.offering_revision || !image ? previousChoice : imageChoiceSnapshot(image)
        const turn = { requestId: id, content, existingUserMessageId, keyed: false, ...(choice ? { image: choice } : {}) }
        turnRef.current = turn
        // Reconnect/recovery keeps the frozen target and supplies BYOK credentials again.
        const frozen = llmIntents.retained(feature, intentKey(id)) ?? (previous?.requestId === id ? previous.target : undefined)
        // A new turn runs on the chat's own model as it is now, named in the request so its key and revision
        // travel with it. A turn that is retried, resumed or recovered keeps what it was first sent with.
        const own = !frozen && !llmRetry && chatSelectionRef.current ? { ...chatSelectionRef.current } : undefined
        prepare(socket, id, async signal => {
            const retained = frozen ?? (resumeExisting || !llmRetry?.retry_of_execution_id ? llmRetry : undefined)
            const prepared = retained ? await prepareLlmDispatch(feature, signal, retained.selection, retained.retry_of_execution_id, id, workspaceId)
                : await prepareLlmDispatch(feature, signal, llmRetry?.selection ?? own, llmRetry?.retry_of_execution_id, undefined, workspaceId)
            const target = retained ?? llmRetry
            const materialize = target ? () => bindPreparedTarget(prepared, target) : prepared
            return () => { if (socket) dispatch(socket, turn, materialize) }
        })
    }
    const sendTts = (assistantMessageId: number, turnId: string, requestId?: string, trigger: 'auto' | 'manual' = 'manual', ceiling?: number) =>
        isVoicesFeatureEnabled() && socketRef.current?.sendTts(assistantMessageId, turnId, requestId, trigger, undefined, ceiling)
    const cancel = () => {
        const wasPreparing = preparing.current
        preparing.current = false
        preparation.current?.abort()
        if (wasPreparing) handlersRef.current.onDone?.({ interrupted: true })
        else socketRef.current?.cancel()
    }

    return { status, capabilities, sendChat, sendTts, cancel }
}

function readCapabilities(value: unknown): ChatSocketCapabilities | null {
    if (!value || typeof value !== 'object') return null
    const raw = value as Record<string, unknown>
    return { chat_images: raw.chat_images === true, ...(raw.image_selection_version === 2 && { image_selection_version: 2 }) }
}

/** The stored copy of a choice: only the known fields, never a key. */
function imageChoiceSnapshot(choice: ChatImageChoice): ChatImageChoice {
    return {
        generate: choice.generate === true,
        ...(choice.subjects?.length ? { subjects: choice.subjects.map(({ card_id, revision, variant_asset_id, pose, expression }) => ({
            card_id, revision, ...(variant_asset_id && { variant_asset_id }),
            ...(pose && { pose: { asset_id: pose.asset_id, position: pose.position } }),
            ...(expression && { expression: { asset_id: expression.asset_id, position: expression.position } }),
        })) } : {}),
        ...(choice.image_profile_id ? { image_profile_id: choice.image_profile_id } : {}),
        ...(choice.reference_limit !== undefined ? { reference_limit: choice.reference_limit } : {}),
        ...(choice.max_credits !== undefined ? { max_credits: choice.max_credits } : {}),
        ...(choice.profile_version !== undefined ? { profile_version: choice.profile_version } : {}),
        ...(choice.offering_revision && { offering_revision: choice.offering_revision }),
        ...(choice.byok_provider ? { byok_provider: choice.byok_provider } : {}),
    }
}

/** The frame's `image` field, built as it leaves. */
function imageRequest(choice: ChatImageChoice | undefined): ChatImageRequest | undefined {
    if (!choice) return undefined
    if (!choice.generate) return { generate: false }
    const credentials = choice.byok_provider ? providerKeyVault.credentials(imageKeyEndpoint(choice.byok_provider)) : undefined
    return {
        generate: true,
        ...(choice.subjects?.length ? { subjects: choice.subjects } : {}),
        ...(choice.image_profile_id ? { image_profile_id: choice.image_profile_id } : {}),
        ...(choice.reference_limit !== undefined ? { reference_limit: choice.reference_limit } : {}),
        ...(choice.max_credits !== undefined ? { max_credits: choice.max_credits } : {}),
        ...(choice.profile_version !== undefined ? { profile_version: choice.profile_version } : {}),
        ...(choice.offering_revision && { offering_revision: choice.offering_revision }),
        ...(credentials ? { credentials } : {}),
    }
}
