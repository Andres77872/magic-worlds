/**
 * useAssistant — conversation + streaming state for every assistant kind.
 *
 * The adapter supplies what differs per kind (scope, conversation title, turn
 * body); the hook owns the rest: optimistic user bubble, frame-batched deltas,
 * request-scoped ownership, the CAS snapshot of a bound target, a retry that
 * resumes the same request with its frozen body, and reconciliation after a
 * dropped stream.
 */
import { useCallback, useEffect, useLayoutEffect, useMemo, useRef, useState } from 'react'
import { useTranslation } from 'react-i18next'
import type { TFunction } from 'i18next'
import { apiService, ApiError, type ApiService } from '@/infrastructure/api'
import { isLlmRequestSpent } from '@/infrastructure/api/llmIntent'
import { isOrganizationWarnings } from '@/infrastructure/api/workspaceContract'
import { isCardProposal } from '@/infrastructure/api/assistantContract'
import { isAppAssistantRun } from '@/infrastructure/api/appAssistantToolsContract'
import type { AppAssistantRun } from '@/shared/types/appAssistantTools.types'
import { useWorkspace } from '@/app/hooks/useWorkspace'
import { llmRecoveryMessage } from '@/features/llmProfiles/llmRecovery'
import { frameBatch } from '@/utils/frameBatch'
import { makeRequestId } from '@/utils/uuid'
import type {
    AssistantChatMessage,
    AssistantConversation,
    AssistantConversationCreate,
    AssistantConversationScope,
    AssistantKind,
    AssistantTargetOf,
    AssistantTurnRequest,
    CopilotAsk,
} from '@/shared/types/assistant.types'
import type { LlmRequest } from '@/shared/types/llm.types'
import type { OrganizationWarning } from '@/shared/types/workspace.types'
import { attachAppliedChanges, parseAppliedActions, type AppliedChangeSummary } from './appliedActions'
import {
    ASSISTANT_REVIEW_STALE,
    conversationKey,
    conversationTargetId,
    proposesChanges,
    scopeTargetId,
    type AssistantActivity,
    type AssistantAdapter,
    type AssistantBindings,
    type AssistantBoundTarget,
    type AssistantNotice,
    type AssistantProposal,
    type AssistantStatus,
    type AssistantTurn,
} from './assistantModel'

const DEFAULT_TIMEOUT_MS = 180_000
const META_TIMEOUT_MS = 15_000

/** What came with a saved target besides its body. */
export interface AssistantTargetMeta {
    /** Workspace R1: initial collections removed before the first card was created (normally empty). */
    organizationWarnings: OrganizationWarning[]
}

export interface UseAssistantOptions<K extends AssistantKind, T extends AssistantTargetOf<K> = AssistantTargetOf<K>> {
    adapter: AssistantAdapter<K>
    binding: AssistantBindings[K]
    /** Applies a target the assistant saved (or the reader chose to apply). */
    onTarget?: (target: T, meta: AssistantTargetMeta) => void
    /**
     * A turn that proposes finished: what it would change belongs to the form on
     * screen. A turn read back after a cut counts; opening history does not.
     */
    onProposal?: (proposal: AssistantProposal) => void
    /** A live turn (including recovery) committed; opening history does not invoke it. */
    onAppRun?: (run: AppAssistantRun) => void
    /**
     * A turn the server never took: it was not sent, or was refused before it was
     * admitted. Nothing of that request exists to check, stop or resume.
     */
    onRefused?: (refusal: { requestId: string; code: string | null }) => void
    /**
     * Workspace R1: the workspace this surface's conversations belong to — a
     * creator's captured origin, an edited card's or lorebook's own workspace.
     * Defaults to the committed workspace. Every request of a conversation uses
     * the workspace it started in; a change resets the panel (a turn already
     * admitted keeps running on the server and is never applied here).
     */
    workspaceId?: string | null
    /**
     * Card kind only: the creation origin's initial collections, sent
     * (`X-Initial-Collection-Ids`) solely on the unbound turn that creates the
     * first card and on that same request's replays — never on bound edits.
     */
    initialCollectionIds?: readonly string[]
    isAuthenticated: boolean
    onAuthRequired: () => void
    /** The conversation to open first: a page's deep link, or a panel handed off from the assistant page (opens the panel). */
    initialConversationId?: number | null
    /** A draft-owning surface restores its selected conversation explicitly. */
    resumeNewest?: boolean
    readOnly?: boolean
    dirty?: boolean
    /** Reports the active conversation, e.g. so a page can mirror it into the URL. */
    onActiveConversationChange?: (id: number | null) => void
    /** Unbound conversations may still belong to a different local draft. */
    canContinueConversation?: (conversationId: number) => boolean
    timeoutMs?: number
}

export interface AssistantSendOptions {
    llm?: LlmRequest
    requestId?: string
    /** What a button of the editor asks for beside the visible message. */
    ask?: CopilotAsk
    /** Handed back with the turn's proposal, so the surface knows what it had asked for. */
    tag?: unknown
}

export interface UseAssistantResult<T> {
    open: boolean
    openPanel: () => void
    closePanel: () => void
    /** True once the conversation list has been fetched (or failed) for this opening. */
    ready: boolean
    /** The server answered `503 ASSISTANT_DISABLED` for this kind. */
    unavailable: boolean
    /** Asks the server again (reloads the history). */
    recheck: () => void
    status: AssistantStatus
    activity?: AssistantActivity
    conversations: AssistantConversation[]
    activeConversation: AssistantConversation | null
    turns: AssistantTurn[]
    notice: AssistantNotice | null
    /** A saved target staged for an explicit Apply (after switching or a manual reload). */
    pendingTarget: T | null
    applyPendingTarget: () => void
    dismissPendingTarget: () => void
    send: (text: string, options?: AssistantSendOptions) => Promise<void>
    /** Allocate a named conversation before inspecting a profile/history-bound prompt. */
    prepareConversation: (title: string, requestId: string) => Promise<AssistantConversation | null>
    /** A durable owner may restore an interrupted request without inventing another execution. */
    resumeRetainedTurn: (request: { conversationId: number; requestId: string; body: AssistantTurnRequest; llm: LlmRequest }) => Promise<void>
    stop: () => void
    retry: () => void
    newConversation: () => void
    /** `quiet`: one that is gone leaves the thread as it is, without a notice. */
    selectConversation: (id: number, options?: { quiet?: boolean }) => Promise<void>
    /** Resolves true once the conversation is deleted. */
    deleteConversation: (id: number) => Promise<boolean>
    reloadConversation: (options?: { applyTarget?: boolean; currentHead?: boolean }) => Promise<boolean>
    clearNotice: () => void
}

type RetainedTurn<K extends AssistantKind> = {
    text: string
    requestId: string
    body?: AssistantTurnRequest<K>
    /** The conversation the body was built for; it is never resent to another one. */
    conversationId?: number
    llm?: ApiError['llmRetry']
    /** The initial collections the request was admitted with; a replay must carry the same set. */
    collections?: readonly string[]
}

/** The request a reconcile reads back: its ID, the collections it was sent with and what the surface attached to it. */
type SentTurn = { requestId: string; collections: readonly string[]; tag?: unknown }

const STALE_TARGET = 'ASSISTANT_TARGET_SNAPSHOT_STALE'
const requiresCurrentHead = (code: unknown) => code === STALE_TARGET || code === 'ASSISTANT_RUN_CHANGED'
/** The server could not use the turn's input or the model's action; it sends no further detail. */
const ACTION_INVALID = 'ASSISTANT_ACTION_INVALID'
/**
 * Conflicts with what a turn was built from (a reviewed prompt, its novel or
 * conversation): the same request can never pass, so it is built again.
 */
const SUPERSEDED: ReadonlySet<unknown> = new Set([
    ASSISTANT_REVIEW_STALE, 'STORY_ASSISTANT_SOURCE_CHANGED', 'ASSISTANT_CONVERSATION_CHANGED', 'NOVEL_ASSISTANT_PROMPT_CHANGED',
    'STORY_ASSISTANT_PRESET_CHANGED', 'STORY_ASSISTANT_PRESET_MISMATCH', 'STORY_READ_ONLY',
])
/** The conversation and the editor's target no longer describe the same document. */
const TARGET_MISMATCH: ReadonlySet<unknown> = new Set([
    'ASSISTANT_TARGET_CAS_REQUIRED', 'ASSISTANT_TARGET_CAS_UNEXPECTED', 'ASSISTANT_TARGET_BINDING_MISMATCH',
])
const NOTICE_KEYS: Record<string, string> = {
    ASSISTANT_TOOLSET_DISABLED: 'creation.common.assistant.notices.toolsChanged',
    ASSISTANT_TOOL_UNAVAILABLE: 'creation.common.assistant.notices.toolUnavailable',
    ASSISTANT_RUN_CHANGED: 'creation.common.assistant.notices.runChanged',
    ASSISTANT_CONTENT_NOT_FOUND: 'creation.common.assistant.notices.contentMissing',
    MODEL_CONTEXT_INSUFFICIENT: 'creation.common.assistant.notices.contextTooLarge',
    // The turn needed more model steps, reads or tool-result text than one answer allows.
    ASSISTANT_TOOL_LIMIT: 'creation.common.assistant.notices.toolLimit',
    PROFILE_REQUEST_INVALID: 'creation.common.assistant.notices.requestInvalid',
    ASSISTANT_CONVERSATION_BUSY: 'creation.common.assistant.notices.busy',
    ASSISTANT_CONVERSATION_DELETED: 'creation.common.assistant.notices.conversationDeleted',
    STORY_READ_ONLY: 'creation.common.assistant.notices.readOnly',
    STORY_CONTEXT_OUTPUT_RESERVE_TOO_SMALL: 'novelEditor.assistant.reserveTooSmall',
    STORY_CONTEXT_BUDGET_EXCEEDED: 'novelEditor.assistant.budgetExceeded',
    STORY_ASSISTANT_PRESET_CHANGED: 'novelEditor.assistant.presetChanged',
    STORY_ASSISTANT_PRESET_MISMATCH: 'novelEditor.assistant.presetChanged',
    [STALE_TARGET]: 'creation.common.assistant.notices.stale',
    [ACTION_INVALID]: 'creation.common.assistant.notices.invalid',
    // The assistant tried to create a card with a blank name or description: nothing was created.
    CARD_NAME_REQUIRED: 'creatorAids.minimum.assistantName',
    CARD_DESCRIPTION_REQUIRED: 'creatorAids.minimum.assistantDescription',
}

/** Copy for the assistant's own failure codes; null for codes without one. */
function assistantCodeMessage(code: unknown, t: TFunction, turn?: AssistantTurnRequest): string | null {
    if (typeof code !== 'string') return null
    if (code === 'ASSISTANT_TOOL_UNAVAILABLE' && turn?.kind === 'app' && turn.tools.mode === 'ask') {
        return t('creation.common.assistant.notices.toolUnavailableInAsk')
    }
    // Beside an editor, what a turn points at is what the author asked it to read.
    if (code === 'ASSISTANT_CONTENT_NOT_FOUND' && turn && 'sources' in turn) return t('copilot.sources.missing')
    if (NOTICE_KEYS[code]) return t(NOTICE_KEYS[code])
    if (SUPERSEDED.has(code)) return t('creation.common.assistant.notices.reviewStale')
    if (TARGET_MISMATCH.has(code)) return t('creation.common.assistant.notices.targetMismatch')
    return null
}

/**
 * An answer that refuses the turn as it was built. Unlike a conflict with a
 * running request, a timeout or a rate limit, sending it again cannot pass.
 */
function isRefusal(status: number | undefined, code: unknown): boolean {
    if (SUPERSEDED.has(code) || code === ACTION_INVALID) return true
    return status !== undefined && status >= 400 && status < 500 && ![408, 409, 425, 429].includes(status)
}

function assistantErrorMessage(error: unknown, t: TFunction, turn?: AssistantTurnRequest): string {
    const recovery = llmRecoveryMessage(error, t)
    if (recovery) return recovery
    const coded = error instanceof ApiError ? assistantCodeMessage(error.code, t, turn) : null
    if (coded) return coded
    if (error instanceof ApiError) {
        if (error.category === 'quota_exceeded') return t('llmProfiles.recovery.CREDIT_OPERATION_LIMIT')
        if (error.isTransient) return t('creation.common.assistant.notices.transient')
        // A failure that only carries a code has no sentence of its own to show.
        if (error.message && error.message !== error.code) return error.message
    }
    return t('creation.common.assistant.notices.generic')
}

function isAbortError(error: unknown): boolean {
    // DOMException does not extend Error in every runtime.
    if (typeof DOMException !== 'undefined' && error instanceof DOMException) return error.name === 'AbortError'
    return error instanceof Error && error.name === 'AbortError'
}

/** The server switched this assistant kind off: a state of the surface, not an error to dismiss. */
function isAssistantDisabled(error: unknown): boolean {
    return error instanceof ApiError && error.status === 503 && error.code === 'ASSISTANT_DISABLED'
}

/** The saved target a response carries; turns of the app kind have none. */
function targetOf(value: object): unknown {
    if ('conversation' in value && value.conversation && typeof value.conversation==='object' && 'kind' in value.conversation && value.conversation.kind==='novel') return null
    return 'target' in value ? value.target : null
}

/** What a turn that proposes would change; null when its reply changes nothing. */
function proposalOf(turn: object) {
    return 'proposal' in turn && isCardProposal(turn.proposal) ? turn.proposal.changes : null
}

function appliedActionsOf(turn: object): unknown {
    return 'applied_actions' in turn ? turn.applied_actions : undefined
}

/** Card turns report initial collections that disappeared before the card was created. */
function organizationWarningsOf(turn: object): OrganizationWarning[] {
    const warnings = 'organization_warnings' in turn ? turn.organization_warnings : undefined
    return isOrganizationWarnings(warnings) ? warnings : []
}

/** A conversation's client; a turn creating the first card may add its initial collections. */
function workspaceClient(workspaceId: string, collections: readonly string[] = []): ApiService {
    return apiService.withWorkspace(workspaceId, collections.length ? { initialCollectionIds: collections } : {})
}

/** The server list, keeping the open conversation listed when the scope no longer includes it. */
function withActive(list: AssistantConversation[], active: AssistantConversation | null): AssistantConversation[] {
    const id = conversationKey(active)
    return !active || !id || list.some((item) => conversationKey(item) === id) ? list : [active, ...list]
}

export function useAssistant<K extends AssistantKind, T extends AssistantTargetOf<K> = AssistantTargetOf<K>>({
    adapter,
    binding,
    onTarget,
    onProposal,
    onAppRun,
    onRefused,
    isAuthenticated,
    onAuthRequired,
    initialConversationId = null,
    resumeNewest = true,
    readOnly = false,
    dirty = false,
    onActiveConversationChange,
    canContinueConversation,
    timeoutMs = DEFAULT_TIMEOUT_MS,
    workspaceId: requestedWorkspaceId,
    initialCollectionIds,
}: UseAssistantOptions<K, T>): UseAssistantResult<T> {
    const { t } = useTranslation()
    const { selectedWorkspaceId } = useWorkspace()
    const workspaceId = requestedWorkspaceId ?? selectedWorkspaceId
    const [open, setOpen] = useState(() => initialConversationId != null)
    const [ready, setReady] = useState(false)
    const [unavailable, setUnavailable] = useState(false)
    const [loadAttempt, setLoadAttempt] = useState(0)
    const [rawStatus, setStatus] = useState<AssistantStatus>('idle')
    const [activity, setActivity] = useState<AssistantActivity>()
    const [conversations, setConversations] = useState<AssistantConversation[]>([])
    const [activeConversation, setActiveConversationState] = useState<AssistantConversation | null>(null)
    const [messages, setMessages] = useState<AssistantChatMessage[]>([])
    const [notice, setNotice] = useState<AssistantNotice | null>(null)
    const [pendingTarget, setPendingTarget] = useState<T | null>(null)
    const [liveActions, setLiveActions] = useState<Map<number, AppliedChangeSummary[]>>(() => new Map())
    const [streamingMessageId, setStreamingMessageId] = useState<number | null>(null)
    const [interruptedIds, setInterruptedIds] = useState<Set<number>>(() => new Set())

    const { kind, lifecycle } = adapter
    // A page is always open; a panel only while the reader has it open.
    const active = lifecycle === 'page' || open
    const targetId = scopeTargetId(adapter.scope(binding))
    const proposing = proposesChanges(binding)

    // Prop mirrors so long-lived callbacks always read the latest values.
    const bindingRef = useRef(binding)
    const editor = useRef({ readOnly, dirty })
    const onTargetRef = useRef(onTarget)
    const onProposalRef = useRef(onProposal)
    const onAppRunRef = useRef(onAppRun)
    const reportedAppRuns = useRef(new Set<string>())
    useLayoutEffect(() => { onAppRunRef.current = onAppRun }, [onAppRun])
    const reportAppRun = useCallback((message: AssistantChatMessage, requestId: string | undefined, workspace: string) => {
        const run = message.metadata?.app_run
        if (!isAppAssistantRun(run, requestId, message.content)) return
        const key = workspace + ':' + run.request_id
        if (reportedAppRuns.current.has(key)) return
        reportedAppRuns.current.add(key)
        onAppRunRef.current?.(run)
    }, [])
    const onActiveChangeRef = useRef(onActiveConversationChange)
    const canContinueRef = useRef(canContinueConversation)
    const onRefusedRef = useRef(onRefused)
    const tRef = useRef<TFunction>(t)
    const workspaceRef = useRef(workspaceId)
    const initialCollectionsRef = useRef<readonly string[]>(initialCollectionIds ?? [])
    useLayoutEffect(() => {
        editor.current = { readOnly, dirty }
        bindingRef.current = binding
        onTargetRef.current = onTarget
        onProposalRef.current = onProposal
        onActiveChangeRef.current = onActiveConversationChange
        canContinueRef.current = canContinueConversation
        onRefusedRef.current = onRefused
        tRef.current = t
        initialCollectionsRef.current = initialCollectionIds ?? []
    })

    // A page lists every assistant's history; a panel only its own scope.
    const listScope = useCallback(
        () => (lifecycle === 'page' ? null : adapter.scope(bindingRef.current)),
        [lifecycle, adapter],
    )

    const activeConversationRef = useRef<AssistantConversation | null>(null)
    const localIdRef = useRef(0)
    const streamControllerRef = useRef<AbortController | null>(null)
    const activeRequestRef = useRef<string | null>(null)
    // Why the running turn was aborted: the reader pressed Stop, or the editor moved to another target.
    const abortReasonRef = useRef<'stopped' | 'target' | null>(null)
    const appStopRef = useRef<{ controller: AbortController; confirmed: Promise<boolean> } | null>(null)
    const lastSentRef = useRef<{ text: string; ask?: CopilotAsk; tag?: unknown } | null>(null)
    const lastRequestIdRef = useRef<SentTurn | null>(null)
    // An unfinished turn's request ID and frozen body; Retry resumes that request instead of starting another.
    const retryRequestRef = useRef<RetainedTurn<K> | null>(null)
    const retryingRef = useRef(false)
    const initialIdRef = useRef(initialConversationId)
    const freshThread = useRef(false)
    const matchesEditor = useCallback((conversation: AssistantConversation) => {
        if (lifecycle === 'page') return true
        const scope = adapter.scope(bindingRef.current)
        return conversation.kind === scope.kind && conversationTargetId(conversation) === scopeTargetId(scope)
            && (scope.kind !== 'card' || scope.card_type === conversation.card_type)
            && (!conversation.organization?.workspace_id || conversation.organization.workspace_id === workspaceRef.current)
    }, [lifecycle, adapter])
    const previousTargetRef = useRef(targetId)
    const previousWorkspaceRef = useRef(workspaceId)

    const nextLocalId = () => {
        localIdRef.current -= 1
        return localIdRef.current
    }

    const turns = useMemo<AssistantTurn[]>(
        () => attachAppliedChanges(messages, liveActions).map((turn) => ({
            ...turn,
            isStreaming: turn.message.message_id === streamingMessageId,
            isInterrupted: interruptedIds.has(turn.message.message_id)
                || (turn.message.status === 'failed' && turn.message.metadata?.partial === true),
        })),
        [messages, liveActions, streamingMessageId, interruptedIds],
    )

    const setActiveConversation = useCallback((conversation: AssistantConversation | null) => {
        activeConversationRef.current = conversation
        setActiveConversationState(conversation)
        onActiveChangeRef.current?.(conversationKey(conversation))
    }, [])

    const upsertConversation = useCallback((conversation: AssistantConversation) => {
        setConversations((prev) => [
            conversation,
            ...prev.filter((item) => conversationKey(item) !== conversationKey(conversation)),
        ])
    }, [])

    const reportError = useCallback((error: unknown, extra: Partial<AssistantNotice> = {}) => {
        if (isAssistantDisabled(error)) {
            retryRequestRef.current = null
            setUnavailable(true)
            return
        }
        setNotice({ kind: 'error', message: assistantErrorMessage(error, tRef.current), ...extra })
    }, [])

    const resetConversationState = useCallback(() => {
        lastRequestIdRef.current = null
        retryRequestRef.current = null
        setActiveConversation(null)
        setMessages([])
        setActivity(undefined)
        setPendingTarget(null)
        setLiveActions(new Map())
        setInterruptedIds(new Set())
    }, [setActiveConversation])

    // Workspace R1: conversations belong to one workspace. When the surface's
    // workspace changes (a committed switch, another origin), drop this thread
    // and history; a turn already admitted finishes on the server in its own
    // workspace, and its result is never applied to this surface.
    useEffect(() => {
        workspaceRef.current = workspaceId
        if (previousWorkspaceRef.current === workspaceId) return
        previousWorkspaceRef.current = workspaceId
        freshThread.current = false
        initialIdRef.current = null
        activeRequestRef.current = null
        streamControllerRef.current?.abort(new DOMException('Assistant workspace changed', 'AbortError'))
        streamControllerRef.current = null
        abortReasonRef.current = null
        setStreamingMessageId(null)
        setStatus('idle')
        setNotice(null)
        setUnavailable(false)
        setReady(false)
        setConversations([])
        resetConversationState()
    }, [workspaceId, resetConversationState])

    // Load the history when the surface becomes active: a panel on each open
    // (resuming its newest conversation, or the one handed to it), a page once
    // per signed-in session (opening its deep link once). The initial load
    // never stages a target.
    useEffect(() => {
        if (!active || !isAuthenticated || !workspaceId) return
        let cancelled = false
        const client = workspaceClient(workspaceId)
        // The composer stays usable during this load; if the reader already
        // started chatting, only refresh the list — never clobber their thread.
        const userIsChatting = () => Boolean(streamControllerRef.current || activeConversationRef.current)
        client
            .listAssistantConversations(listScope(), { timeoutMs: META_TIMEOUT_MS })
            .then(async ({ conversations: loaded }) => {
                if (cancelled) return
                setUnavailable(false)
                const relevant = loaded.filter(matchesEditor)
                setConversations(withActive(relevant, activeConversationRef.current))
                const requested = initialIdRef.current
                const id = requested ?? (!freshThread.current && lifecycle === 'panel' && resumeNewest
                    ? conversationKey(relevant.find(c => canContinueRef.current?.(c.conversation_id) !== false)) : null)
                if (!id || userIsChatting()) return
                const listedKind = loaded.find((item) => conversationKey(item) === id)?.kind ?? kind
                const detail = await client.getAssistantConversation(listedKind, id, { timeoutMs: META_TIMEOUT_MS })
                if (cancelled || userIsChatting() || freshThread.current) return
                // A panel only resumes its own kind; the page opens any assistant's conversation.
                initialIdRef.current = null
                if (!matchesEditor(detail.conversation) || detail.conversation.conversation_id !== id) {
                    setNotice({ kind: 'error', message: tRef.current('appAssistant.handoff.missing') })
                    return
                }
                setActiveConversation(detail.conversation)
                setConversations((prev) => withActive(prev, detail.conversation))
                setMessages(detail.messages ?? [])
            })
            .catch((err) => {
                if (!cancelled) reportError(err)
            })
            .finally(() => {
                if (!cancelled) setReady(true)
            })
        return () => {
            cancelled = true
        }
    }, [active, isAuthenticated, workspaceId, loadAttempt, listScope, kind, lifecycle, resumeNewest, matchesEditor, setActiveConversation, reportError])

    /**
     * The form an unbound conversation was about is a saved document now: it goes on
     * over it. Null when the server refuses, and the next message starts another one.
     */
    const bindConversation = useCallback(async (conversation: AssistantConversation, signal?: AbortSignal): Promise<AssistantConversation | null> => {
        const workspace = workspaceRef.current
        const scope: AssistantConversationScope = adapter.scope(bindingRef.current)
        const target = scope.kind === 'card' && scope.card_id ? { kind: scope.kind, card_type: scope.card_type, card_id: scope.card_id }
            : scope.kind === 'lorebook' && scope.lorebook_id ? { kind: scope.kind, lorebook_id: scope.lorebook_id } : null
        if (!workspace || !target) return null
        try {
            const { conversation: bound } = await workspaceClient(workspace).bindAssistantConversation(conversation.conversation_id, target,
                { timeoutMs: META_TIMEOUT_MS, signal })
            if (workspaceRef.current !== workspace || conversationKey(activeConversationRef.current) !== bound.conversation_id) return null
            setActiveConversation(bound)
            upsertConversation(bound)
            return bound
        } catch {
            return null
        }
    }, [adapter, setActiveConversation, upsertConversation])
    useEffect(() => {
        if (!proposing || !targetId || rawStatus !== 'idle' || !isAuthenticated || !activeConversation
            || activeConversation.kind !== kind || conversationTargetId(activeConversation)) return
        const controller = new AbortController()
        void bindConversation(activeConversation, controller.signal)
        return () => controller.abort()
    }, [proposing, targetId, rawStatus, isAuthenticated, activeConversation, kind, bindConversation])

    // When the bound target changes, refresh the list for the new scope but keep
    // the conversation the reader is in. A different target supersedes a turn
    // started for the old one (the aborted send resets the thread); a final that
    // binds its own new target updates the conversation first, so it survives. A
    // form saved for the first time is still the one a proposing turn is about.
    useEffect(() => {
        if (previousTargetRef.current === targetId) return
        const firstSave = proposesChanges(bindingRef.current) && previousTargetRef.current === null
        previousTargetRef.current = targetId
        const controller = streamControllerRef.current
        if (controller && !firstSave && conversationTargetId(activeConversationRef.current) !== targetId) {
            abortReasonRef.current = 'target'
            controller.abort(new DOMException('Assistant target changed', 'AbortError'))
        }
        const workspace = workspaceRef.current
        if (!active || !isAuthenticated || !workspace) return
        let cancelled = false
        workspaceClient(workspace)
            .listAssistantConversations(listScope(), { timeoutMs: META_TIMEOUT_MS })
            .then(({ conversations: loaded }) => {
                if (!cancelled && workspaceRef.current === workspace) setConversations(withActive(loaded.filter(matchesEditor), activeConversationRef.current))
            })
            .catch(() => {
                // Non-fatal: the open conversation keeps working either way.
            })
        return () => {
            cancelled = true
        }
    }, [targetId, active, isAuthenticated, listScope, matchesEditor])

    // Abort any in-flight stream on unmount; the server finishes and persists.
    useEffect(() => () => {
        activeRequestRef.current = null
        streamControllerRef.current?.abort(new DOMException('Assistant unmounted', 'AbortError'))
        streamControllerRef.current = null
    }, [])

    const createConversation = useCallback(async (client: ApiService, scope: AssistantConversationScope<K>, title: string, signal: AbortSignal, creationRequestId?: string): Promise<AssistantConversation> => {
        if (scope.kind === 'novel' && !creationRequestId) throw new Error('A retained request identity is required before preparing a novel conversation.')
        const body = { ...scope, title, ...(scope.kind === 'novel' ? { creation_request_id: creationRequestId } : {}) } as AssistantConversationCreate<K>
        const response = await client.createAssistantConversation<K>(body, { timeoutMs: META_TIMEOUT_MS, signal })
        // Does NOT touch `messages`: send() may already hold an optimistic user
        // message that must survive the lazy creation.
        signal.throwIfAborted()
        setActiveConversation(response.conversation)
        upsertConversation(response.conversation)
        return response.conversation
    }, [setActiveConversation, upsertConversation])

    const prepareConversation = useCallback(async (title: string, requestId: string): Promise<AssistantConversation | null> => {
        if (!isAuthenticated) { onAuthRequired(); return null }
        const workspace = workspaceRef.current
        if (!workspace || unavailable || streamControllerRef.current) return null
        const scope = adapter.scope(bindingRef.current)
        const controller = new AbortController()
        // Use the same ownership/abort barrier as a send, without dispatching a turn.
        const owner = makeRequestId('mw-assistant-prepare')
        activeRequestRef.current = owner
        streamControllerRef.current = controller
        setStatus('switching')
        setNotice(null)
        try {
            return await createConversation(workspaceClient(workspace), scope, title, controller.signal, requestId)
        } catch (error) {
            if (activeRequestRef.current !== owner || workspaceRef.current !== workspace || controller.signal.aborted) return null
            reportError(error)
            // The novel draft owns the creation request. It must distinguish
            // a rejected title from an acknowledgement lost in transit.
            throw error
        } finally {
            if (activeRequestRef.current === owner) {
                activeRequestRef.current = null
                streamControllerRef.current = null
                setStatus('idle')
            }
        }
    }, [adapter, createConversation, isAuthenticated, onAuthRequired, reportError, unavailable])

    const reloadConversation = useCallback(async (options: { applyTarget?: boolean; currentHead?: boolean } = {}): Promise<boolean> => {
        const current = activeConversationRef.current
        const id = conversationKey(current)
        const workspace = workspaceRef.current
        if (!current || !id || !workspace) return false
        const sent = options.currentHead ? null : lastRequestIdRef.current
        const requestId = sent?.requestId ?? null
        const owner = activeRequestRef.current
        const moved = () => owner !== activeRequestRef.current || id !== conversationKey(activeConversationRef.current)
            || workspaceRef.current !== workspace
        try {
            // A reconcile reads the request back exactly as it was sent.
            const turn = sent
                ? await workspaceClient(workspace, sent.collections)
                    .getAssistantTurn(current.kind, id, sent.requestId, { timeoutMs: META_TIMEOUT_MS })
                    .catch((err: unknown) => {
                        // A request the server never took has no turn to read back.
                        if (!options.applyTarget && err instanceof ApiError && err.status === 404) return null
                        throw err
                    })
                : null
            if (moved()) return false
            // Recovering a dropped stream needs that turn's result. A reader who asks
            // to check the conversation is shown its saved state instead.
            if (sent && !turn && options.applyTarget) return false
            let detail = turn ?? await workspaceClient(workspace).getAssistantConversation(current.kind, id, { timeoutMs: META_TIMEOUT_MS })
            if (moved()) return false
            const lastAssistant = [...(detail.messages ?? [])].reverse().find((message) => message.role === 'assistant')
            const settled = lastAssistant?.status === 'completed' && !detail.conversation.active_request_id
            const recovered = Boolean(settled && (turn ? lastAssistant.metadata?.request_id === requestId : !sent))
            if (turn && !recovered) {
                console.warn('text_stream_recovery_failed', { requestId, surface: `${current.kind}_assistant` })
                return false
            }
            if (sent && !turn) {
                // The request did not finish (stopped, failed, still running or never
                // admitted): the thread shows what the server holds, and nothing is staged.
                const running = Boolean(detail.conversation.active_request_id)
                if (!running) {
                    lastRequestIdRef.current = null
                    retryRequestRef.current = null
                }
                setActiveConversation(detail.conversation)
                upsertConversation(detail.conversation)
                setMessages(detail.messages ?? [])
                setInterruptedIds(new Set())
                setNotice(running
                    ? { kind: 'info', message: tRef.current('creation.common.assistant.notices.busy'), canReload: true }
                    : null)
                return false
            }
            if ((current.kind === 'novel' || current.kind === 'lorebook') &&
                (detail.conversation.conversation_version ?? 0) < (activeConversationRef.current?.conversation_version ?? 0)) {
                // A terminal snapshot is historical. Never replace a known newer
                // conversation/head with that request's older frozen history.
                detail = await workspaceClient(workspace).getAssistantConversation(current.kind, id, { timeoutMs: META_TIMEOUT_MS })
                if (moved()) return false
            }
            setActiveConversation(detail.conversation)
            upsertConversation(detail.conversation)
            setMessages(detail.messages ?? [])
            setInterruptedIds(new Set())
            setNotice(null)
            if (options.applyTarget && lastAssistant) reportAppRun(lastAssistant, requestId ?? undefined, workspace)
            if (proposesChanges(bindingRef.current)) {
                // The answer to a cut stream reaches the form as its `final` would have.
                if (options.applyTarget && sent && turn && lastAssistant) {
                    onProposalRef.current?.({ requestId: sent.requestId, tag: sent.tag, changes: proposalOf(turn), reply: lastAssistant })
                }
                return recovered
            }
            // Cards may restore the saved target. Lorebook receipts are
            // historical, including a replay from before a proposal's Apply.
            const unchanged = Boolean(turn) && !parseAppliedActions(appliedActionsOf(detail)).length
                && conversationTargetId(current) === conversationTargetId(detail.conversation)
            const target = kind !== 'lorebook' && detail.conversation.kind === kind && !unchanged ? targetOf(detail) as T | null : null
            if (target) {
                if (options.applyTarget && !editor.current.readOnly && !editor.current.dirty) {
                    onTargetRef.current?.(target, { organizationWarnings: organizationWarningsOf(detail) })
                    setPendingTarget(null)
                } else {
                    setPendingTarget(target)
                }
            }
            return recovered
        } catch (err) {
            if (owner !== activeRequestRef.current || id !== conversationKey(activeConversationRef.current)) return false
            reportError(err, { canReload: true })
            return false
        }
    }, [kind, setActiveConversation, upsertConversation, reportError, reportAppRun])

    const send = useCallback(async (rawText: string, options: AssistantSendOptions = {}) => {
        const retrying = retryingRef.current
        retryingRef.current = false
        if (!isAuthenticated) {
            onAuthRequired()
            return
        }
        const text = rawText.trim()
        const workspace = workspaceRef.current
        if (editor.current.readOnly || !text || unavailable || streamControllerRef.current || !workspace) return

        lastSentRef.current = { text, ask: options.ask, tag: options.tag }
        const kept = retrying && retryRequestRef.current?.text === text ? retryRequestRef.current : null
        const sentBinding = bindingRef.current
        const scopeNow = adapter.scope(sentBinding)
        const proposes = proposesChanges(sentBinding)
        const openNow = activeConversationRef.current
        const reusable = openNow && openNow.kind === kind && conversationTargetId(openNow) === scopeTargetId(scopeNow)
            && canContinueRef.current?.(openNow.conversation_id) !== false
            ? conversationKey(openNow) : null
        // Begun over a form that has been saved since: the same chat goes on over the saved card.
        const adoptable = !reusable && proposes && openNow && openNow.kind === kind && !conversationTargetId(openNow) ? openNow : null
        // A retained request belongs to the conversation it was built for: once the editor
        // moved on (a draft form was saved meanwhile), the turn is asked again from scratch.
        const retryIntent = kept && (kept.conversationId === undefined || kept.conversationId === reusable) ? kept : null
        setNotice(null)
        setActivity(undefined)
        setStatus('streaming')
        abortReasonRef.current = null

        const optimisticId = nextLocalId()
        const placeholderId = nextLocalId()
        // A linked retry re-asks the question the server kept, without a second bubble.
        setMessages((prev) => retryIntent?.llm?.retry_of_execution_id ? prev : [
            ...prev,
            {
                message_id: optimisticId,
                conversation_id: conversationKey(activeConversationRef.current) ?? -1,
                sequence_no: prev.length + 1,
                role: 'user',
                status: 'completed',
                content: text,
            },
        ])

        let receivedFinal = false
        let receivedError = false
        let receivedText = false
        const keepPartial = (reason: 'failed' | 'stopped') => {
            // Only a delta since the last reset belongs to the visible reply.
            // Error text belongs to the notice, never to the conversation.
            if (!receivedText) return
            if (reason === 'failed') {
                setMessages(prev => prev.map(item => item.message_id === placeholderId ? { ...item, status: 'failed' } : item))
            }
            setInterruptedIds(prev => new Set(prev).add(placeholderId))
        }
        // The stream may close before the stop response arrives. Only the server
        // knows whether cancellation or the atomic save won the race.
        const stoppedByServer = async () => {
            const pending = appStopRef.current
            if (pending?.controller !== controller || receivedFinal || !(await pending.confirmed)) return false
            if (streamControllerRef.current !== controller || activeRequestRef.current !== requestId) return true
            retryRequestRef.current = null
            lastRequestIdRef.current = null
            keepPartial('stopped')
            setNotice({ kind: 'info', message: tRef.current('creation.common.assistant.notices.appStopped'), canReload: true })
            return true
        }
        let userAcknowledged = false
        const retained = retryIntent && !retryIntent.llm?.retry_of_execution_id ? retryIntent.requestId : null
        retryRequestRef.current = null
        const requestId = retained ?? options.requestId ?? makeRequestId(`mw-${kind}-assistant`)
        // Built once the conversation is resolved, then frozen so a retry asks with the same body.
        let turnBody: AssistantTurnRequest<K> | undefined = retryIntent?.body ? structuredClone(retryIntent.body) : undefined
        // Initial collections ride only on the unbound card turn that creates the first
        // card; a replay of that same request (same ID) must carry the same set.
        let collections: readonly string[] = retryIntent?.body ? retryIntent.collections ?? [] : []
        const sent: SentTurn = { requestId, collections, tag: options.tag }
        let sentTo: number | undefined
        const keepForRetry = (llm?: ApiError['llmRetry']) => {
            const frozenLlm = llm ?? retryIntent?.llm ?? options.llm
            retryRequestRef.current = {
                text, requestId, ...(turnBody ? { body: structuredClone(turnBody) } : {}), ...(frozenLlm ? { llm: structuredClone(frozenLlm) } : {}),
                ...(sentTo === undefined ? {} : { conversationId: sentTo }),
                ...(collections.length ? { collections } : {}),
            }
        }
        // Without a retained request there is nothing a reviewed turn could resend.
        const retryable = () => !adapter.reviewed || retryRequestRef.current !== null
        const refuse = (code: unknown) => onRefusedRef.current?.({ requestId, code: typeof code === 'string' ? code : null })
        const controller = new AbortController()
        const client = workspaceClient(workspace)
        lastRequestIdRef.current = sent
        activeRequestRef.current = requestId
        streamControllerRef.current = controller
        const updates = frameBatch<string>((chunks) => {
            if (activeRequestRef.current !== requestId) return
            const delta = chunks.join('')
            setStreamingMessageId(placeholderId)
            setMessages((prev) => {
                if (prev.some((message) => message.message_id === placeholderId)) {
                    return prev.map((message) => message.message_id === placeholderId
                        ? { ...message, content: message.content + delta } : message)
                }
                return [...prev, {
                    message_id: placeholderId,
                    conversation_id: conversationKey(activeConversationRef.current) ?? -1,
                    sequence_no: prev.length + 1,
                    role: 'assistant', status: 'pending', content: delta,
                }]
            })
        })

        try {
            // Reuse the open conversation only while it is this kind's and bound to the current target.
            const scope = scopeNow
            const existing = activeConversationRef.current
            const conversation = existing && existing.conversation_id === reusable
                ? existing
                : (adoptable && await bindConversation(adoptable, controller.signal))
                    || await createConversation(client, scope, adapter.title(sentBinding, text), controller.signal)
            controller.signal.throwIfAborted()
            if (activeRequestRef.current !== requestId) return
            const id = conversationKey(conversation)
            if (!id) throw new Error('Missing assistant conversation id')
            sentTo = id
            if (!turnBody) {
                const boundId = conversationTargetId(conversation)
                let bound: AssistantBoundTarget<K> | null = null
                if (boundId) {
                    // Saves, publishes, restores and assistant turns can all advance the
                    // saved snapshot. Fetch it on each send without hydrating the editor
                    // or losing unsaved changes. The server checks these CAS values
                    // before generation and again before committing the result.
                    const detail = await client.getAssistantConversation(kind, id, { timeoutMs: META_TIMEOUT_MS, signal: controller.signal })
                    controller.signal.throwIfAborted()
                    if (activeRequestRef.current !== requestId) return
                    if (conversationTargetId(detail.conversation) !== boundId || !detail.target_cas) {
                        throw new Error('Missing assistant target snapshot')
                    }
                    bound = { target: detail.target, cas: detail.target_cas, conversation: detail.conversation }
                }
                turnBody = adapter.turnBody(sentBinding, text, bound, options.ask)
                // A turn that proposes creates no card, so it has nothing to place in a collection.
                if (kind === 'card' && !boundId && !proposes) collections = [...initialCollectionsRef.current]
                sent.collections = collections
            }
            const firstSave = proposes && !conversationTargetId(conversation)
            if (editor.current.readOnly || (!firstSave && !matchesEditor(conversation))) {
                abortReasonRef.current = 'target'
                controller.abort()
                controller.signal.throwIfAborted()
            }
            await workspaceClient(workspace, collections).streamAssistantMessage<K>(
                id,
                turnBody,
                (event) => {
                    if (activeRequestRef.current !== requestId || controller.signal.aborted || (event.request_id && event.request_id !== requestId)) return
                    if (event.type === 'assistant_reset') {
                        // What streamed was the model talking before it used its tools, not the reply.
                        updates.cancel()
                        receivedText = false
                        setMessages((prev) => prev.filter((message) => message.message_id !== placeholderId))
                        setStreamingMessageId(null)
                        return
                    }
                    if (event.type !== 'assistant_delta') updates.flush()
                    if (event.type === 'progress') {
                        if (kind === 'app') setActivity(prev => ({ ...prev, current: event, steps: prev?.steps ?? [] }))
                        else setNotice({ kind: 'info', message: tRef.current(`streaming.${event.stage}`) })
                        return
                    }
                    if (event.type === 'user_message') {
                        const acknowledged = event.user_message
                        if (!acknowledged) return
                        userAcknowledged = true
                        setMessages((prev) => {
                            const remaining = prev.filter((message) => message.message_id !== optimisticId)
                            return remaining.some((message) => message.message_id === acknowledged.message_id)
                                ? remaining : [...remaining, acknowledged]
                        })
                        return
                    }
                    if (event.type === 'assistant_delta') {
                        const delta = event.delta || ''
                        if (!delta) return
                        receivedText = true
                        updates.push(delta)
                        return
                    }
                    if (event.type === 'tool_progress') {
                        if (kind !== 'app' || typeof event.tool !== 'string' || !Number.isSafeInteger(event.step) || event.step < 1) return
                        // A batch can announce several calls before the first one runs. Update by
                        // step, not by name (two searches can use the same tool). The answer is
                        // already streaming as text and is never another entry in the activity log.
                        setActivity(prev => {
                            const steps = prev?.steps ?? []
                            if (event.tool === 'app_reply') return { ...prev, current: event, steps }
                            const next = steps.filter(item => item.step !== event.step)
                            next.push(event)
                            return { ...prev, current: event, steps: next.sort((a, b) => a.step - b.step) }
                        })
                        return
                    }
                    if (event.type === 'final') {
                        receivedFinal = true
                        setNotice(null)
                        setActiveConversation(event.conversation)
                        upsertConversation(event.conversation)
                        const summaries = parseAppliedActions(appliedActionsOf(event))
                        if (summaries.length) {
                            const assistantId = event.assistant_message.message_id
                            setLiveActions((prev) => new Map(prev).set(assistantId, summaries))
                        }
                        setMessages(event.messages)
                        setStreamingMessageId(null)
                        const target = targetOf(event) as T | null
                        // A turn that changed nothing still carries the saved target; applying it
                        // would replace the reader's unsaved edits with the version they started from.
                        // A target the turn just created is always the form's new document.
                        const created = !conversationTargetId(conversation) && Boolean(conversationTargetId(event.conversation))
                        // The target belongs to the conversation's workspace; never hand it to another one's form.
                        if (proposes) {
                            // Nothing was saved. The author's form decides what goes in.
                            if (workspaceRef.current === workspace) {
                                onProposalRef.current?.({ requestId, tag: options.tag, changes: proposalOf(event), reply: event.assistant_message })
                            }
                        } else if (kind !== 'lorebook' && target && (summaries.length || created) && workspaceRef.current === workspace) {
                            if (editor.current.dirty || editor.current.readOnly) setPendingTarget(target)
                            else onTargetRef.current?.(target, { organizationWarnings: organizationWarningsOf(event) })
                        }
                        if (workspaceRef.current === workspace) reportAppRun(event.assistant_message, requestId, workspace)
                        return
                    }
                    if (event.type === 'error') {
                        receivedError = true
                        const code = event.error?.code
                        const staleTarget = requiresCurrentHead(code)
                        // Refused before the server accepted the message: nothing was
                        // admitted, so another try rebuilds its body from the editor as
                        // it is then instead of resending the input that was refused.
                        const refused = !userAcknowledged && !staleTarget && !isLlmRequestSpent(event.error)
                            && isRefusal(event.status_code, code)
                        const superseded = refused && SUPERSEDED.has(code)
                        // A rejected turn has no completed result to recover. Reload
                        // must instead stage the current saved target for review.
                        if (staleTarget || refused) lastRequestIdRef.current = null
                        else if (!isLlmRequestSpent(event.error)) keepForRetry()
                        if (refused) refuse(code)
                        const message = llmRecoveryMessage(event.error, tRef.current) || assistantCodeMessage(code, tRef.current, turnBody)
                            || (event.error?.category === 'quota_exceeded' && tRef.current('llmProfiles.recovery.CREDIT_OPERATION_LIMIT'))
                            || event.detail || event.error?.message || tRef.current('creation.common.assistant.notices.generic')
                        keepPartial('failed')
                        setStreamingMessageId(null)
                        setNotice({
                            kind: 'error', message,
                            canRetry: !staleTarget && !superseded && event.error?.retryable !== false && retryable(),
                            canReload: staleTarget || superseded,
                        })
                    }
                },
                { requestId, timeoutMs, signal: controller.signal, ...(retryIntent?.llm || options.llm ? { llm: retryIntent?.llm ?? options.llm } : {}) },
            )
            if (appStopRef.current && await stoppedByServer()) return
            // A stream that resolves after an abort still ends the turn as aborted.
            controller.signal.throwIfAborted()
            if (activeRequestRef.current !== requestId) return
            if (!receivedFinal && !receivedError) {
                // The stream closed without a result. The server may still
                // have persisted the turn — pick up its truth before erroring.
                const recovered = await reloadConversation({ applyTarget: true })
                if (activeRequestRef.current !== requestId) return
                if (!recovered) {
                    keepPartial('failed')
                    keepForRetry()
                    setNotice({
                        kind: 'error',
                        message: tRef.current('creation.common.assistant.notices.streamEnded'),
                        canRetry: retryable(),
                        canReload: true,
                    })
                }
            }
        } catch (err) {
            updates.flush()
            if (appStopRef.current && await stoppedByServer()) return
            if (activeRequestRef.current !== requestId) return
            if (abortReasonRef.current === 'target') {
                // The editor moved to another target: this thread belongs to the old one.
                resetConversationState()
                return
            }
            if (!userAcknowledged && !receivedText) setMessages((prev) => prev.filter((item) => item.message_id !== optimisticId))
            // A deliberate stop, a stale target, a disabled assistant, or a spent
            // request starts fresh; anything else may still finish.
            const stopped = isAbortError(err) && abortReasonRef.current === 'stopped'
            const stale = err instanceof ApiError && requiresCurrentHead(err.code) ? err : null
            // A request the server refused as built was never admitted; like an unsent
            // turn, the next try is built again from the editor as it is then.
            const refused = err instanceof ApiError && !err.llmRetry && !userAcknowledged && !stale
                && !isLlmRequestSpent(err) && isRefusal(err.status, err.code) ? err : null
            const superseded = refused && SUPERSEDED.has(refused.code) ? refused : null
            if (err instanceof ApiError && err.llmRetry) keepForRetry(err.llmRetry)
            else if (!stopped && !stale && !refused && !isAssistantDisabled(err) && !isLlmRequestSpent(err)) keepForRetry()
            if (refused) refuse(refused.code)
            if (isAbortError(err)) {
                if (stopped) {
                    keepPartial('stopped')
                    setNotice({
                        kind: 'info',
                        message: tRef.current('creation.common.assistant.notices.stopped'),
                        canReload: true,
                    })
                }
                // Otherwise the panel closed/unmounted — nothing to surface.
            } else if (isAssistantDisabled(err)) {
                reportError(err)
            } else if (stale) {
                lastRequestIdRef.current = null
                setNotice({ kind: 'error', message: assistantErrorMessage(stale, tRef.current), canReload: true })
            } else if (superseded) {
                // What the turn was built from changed; it has to be prepared again.
                lastRequestIdRef.current = null
                setNotice({ kind: 'error', message: assistantErrorMessage(superseded, tRef.current), canReload: true })
            } else if (err instanceof ApiError && err.status === 409) {
                keepPartial('failed')
                setNotice({
                    kind: 'error',
                    message: llmRecoveryMessage(err, tRef.current) ?? tRef.current('creation.common.assistant.notices.busy'),
                    canRetry: retryable(),
                    canReload: true,
                })
            } else if (err instanceof ApiError && err.action === 'reload_conversation') {
                if (err.code === 'stream_incomplete' && await reloadConversation({ applyTarget: true })) return
                if (activeRequestRef.current !== requestId) return
                keepPartial('failed')
                setNotice({ kind: 'error', message: err.message, canReload: true })
            } else {
                if (refused) lastRequestIdRef.current = null
                keepPartial('failed')
                setNotice({
                    kind: 'error',
                    message: assistantErrorMessage(err, tRef.current, turnBody),
                    canRetry: (err instanceof ApiError ? err.retryable !== false : true) && retryable(),
                })
            }
        } finally {
            updates.flush()
            updates.cancel()
            if (appStopRef.current?.controller === controller) appStopRef.current = null
            if (activeRequestRef.current === requestId) {
                activeRequestRef.current = null
                streamControllerRef.current = null
                abortReasonRef.current = null
                setActivity(undefined)
                setStreamingMessageId(null)
                setStatus('idle')
            }
        }
    }, [isAuthenticated, onAuthRequired, unavailable, kind, adapter, timeoutMs, createConversation, bindConversation, reloadConversation, matchesEditor,
        setActiveConversation, upsertConversation, resetConversationState, reportError, reportAppRun])

    const stop = useCallback(() => {
        if (!streamControllerRef.current || activity?.stopping) return
        const controller = streamControllerRef.current
        const conversation = activeConversationRef.current
        const requestId = activeRequestRef.current
        const workspace = workspaceRef.current
        const abort = () => {
            if (streamControllerRef.current !== controller) return
            abortReasonRef.current = 'stopped'
            controller.abort(new DOMException('Stopped by user', 'AbortError'))
        }
        // A completed turn still owns its receipt. Let its final frame or reconciliation deliver it.
        if (kind === 'app' && conversation && requestId && workspace) {
            if (appStopRef.current?.controller === controller) return
            setActivity(prev => ({ ...prev, steps: prev?.steps ?? [], stopping: true }))
            const confirmed = workspaceClient(workspace).stopAppAssistantTurn(conversation.conversation_id, requestId).then(stopping => {
                if (stopping) abort()
                return stopping
            }).catch((err: unknown) => {
                if (streamControllerRef.current !== controller) return false
                appStopRef.current = null
                // A turn the server has not admitted yet has nothing to stop there: ending
                // the stream is all a stop can do. Any other failure leaves the turn running.
                if (err instanceof ApiError && err.status === 404) abort()
                else {
                    setActivity(prev => prev && { ...prev, stopping: false })
                    reportError(err)
                }
                return false
            })
            appStopRef.current = { controller, confirmed }
        } else abort()
    }, [kind, reportError, activity?.stopping])

    const resumeRetainedTurn = useCallback(async (request: { conversationId: number; requestId: string; body: AssistantTurnRequest; llm: LlmRequest }) => {
        const current = activeConversationRef.current
        if (streamControllerRef.current || current?.kind !== kind || conversationKey(current) !== request.conversationId || request.body.kind !== kind) return
        retryRequestRef.current = { text: request.body.message, requestId: request.requestId, conversationId: request.conversationId,
            body: structuredClone(request.body) as unknown as AssistantTurnRequest<K>, llm: structuredClone(request.llm) }
        lastSentRef.current = { text: request.body.message }
        retryingRef.current = true
        await send(request.body.message)
    }, [kind, send])

    const retry = useCallback(() => {
        const last = lastSentRef.current
        if (!last) return
        setNotice(null)
        retryingRef.current = true
        void send(last.text, { ask: last.ask, tag: last.tag })
    }, [send])

    const openPanel = useCallback(() => {
        if (!isAuthenticated) {
            onAuthRequired()
            return
        }
        if (lifecycle === 'page' || open) return
        setReady(false)
        setOpen(true)
    }, [isAuthenticated, onAuthRequired, lifecycle, open])

    // Closing hides the surface. Stop remains the explicit way to interrupt a turn.
    const closePanel = useCallback(() => setOpen(false), [])

    const recheck = useCallback(() => {
        if (streamControllerRef.current) return
        setNotice(null)
        setReady(false)
        setLoadAttempt((attempt) => attempt + 1)
    }, [])

    const newConversation = useCallback(() => {
        if (!isAuthenticated) {
            onAuthRequired()
            return
        }
        if (streamControllerRef.current) return
        freshThread.current = true
        initialIdRef.current = null
        setNotice(null)
        resetConversationState()
    }, [isAuthenticated, onAuthRequired, resetConversationState])

    const selectConversation = useCallback(async (id: number, { quiet = false }: { quiet?: boolean } = {}) => {
        if (conversationKey(activeConversationRef.current) === id) return
        const workspace = workspaceRef.current
        if (streamControllerRef.current || !workspace) return
        setNotice(null)
        setStatus('switching')
        const selectionId = makeRequestId(`mw-${kind}-assistant`)
        activeRequestRef.current = selectionId
        try {
            const listedKind = conversations.find((item) => conversationKey(item) === id)?.kind ?? kind
            const detail = await workspaceClient(workspace).getAssistantConversation(listedKind, id, { timeoutMs: META_TIMEOUT_MS })
            if (activeRequestRef.current !== selectionId) return
            if (!matchesEditor(detail.conversation) || detail.conversation.conversation_id !== id) {
                if (!quiet) setNotice({ kind: 'error', message: tRef.current('appAssistant.handoff.missing') })
                return
            }
            lastRequestIdRef.current = null
            retryRequestRef.current = null
            setActiveConversation(detail.conversation)
            setMessages(detail.messages ?? [])
            setLiveActions(new Map())
            setInterruptedIds(new Set())
            // Never silently overwrite the editor: surface the snapshot and let
            // the reader choose to apply it. Another assistant's target is not ours.
            // Beside a form that takes proposals, each past turn offers its own changes.
            setPendingTarget(kind !== 'lorebook' && detail.conversation.kind === kind && !proposesChanges(bindingRef.current)
                ? targetOf(detail) as T | null : null)
        } catch (err) {
            if (activeRequestRef.current !== selectionId || quiet) return
            reportError(err)
        } finally {
            if (activeRequestRef.current === selectionId) {
                activeRequestRef.current = null
                setStatus('idle')
            }
        }
    }, [kind, conversations, setActiveConversation, reportError, matchesEditor])

    const deleteConversation = useCallback(async (id: number): Promise<boolean> => {
        const workspace = workspaceRef.current
        if (streamControllerRef.current || !workspace) return false
        try {
            const listedKind = conversations.find((item) => conversationKey(item) === id)?.kind ?? kind
            await workspaceClient(workspace).deleteAssistantConversation(listedKind, id, { timeoutMs: META_TIMEOUT_MS })
        } catch (err) {
            if (err instanceof ApiError && err.status === 409) {
                setNotice({ kind: 'error', message: tRef.current('creation.common.assistant.notices.deleteBusy') })
            } else {
                reportError(err)
            }
            return false
        }
        if (workspaceRef.current !== workspace) return true
        setConversations((prev) => prev.filter((item) => conversationKey(item) !== id))
        if (conversationKey(activeConversationRef.current) === id) resetConversationState()
        return true
    }, [kind, conversations, reportError, resetConversationState])

    const applyPendingTarget = useCallback(() => {
        if (editor.current.readOnly || !pendingTarget) return
        // An explicitly applied snapshot is the saved card as it is now; it carries no creation warnings.
        onTargetRef.current?.(pendingTarget, { organizationWarnings: [] })
        setPendingTarget(null)
    }, [pendingTarget])

    const dismissPendingTarget = useCallback(() => {
        setPendingTarget(null)
    }, [])

    const clearNotice = useCallback(() => {
        setNotice(null)
    }, [])

    // Until the history arrives the thread is "initializing", unless the reader already started typing.
    const waitingForHistory = rawStatus === 'idle' && isAuthenticated && active && !ready
    const status: AssistantStatus = waitingForHistory
        ? initialConversationId != null && !activeConversation ? 'switching' : 'initializing'
        : rawStatus

    return {
        open: active,
        openPanel,
        closePanel,
        ready,
        unavailable,
        recheck,
        status,
        activity: status === 'streaming' ? activity : undefined,
        conversations,
        activeConversation,
        turns,
        notice,
        pendingTarget,
        applyPendingTarget,
        dismissPendingTarget,
        send,
        prepareConversation,
        resumeRetainedTurn,
        stop,
        retry,
        newConversation,
        selectConversation,
        deleteConversation,
        reloadConversation,
        clearNotice,
    }
}
