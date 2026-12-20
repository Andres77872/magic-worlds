import { useFeatureFlags } from '@/shared/hooks/useFeatureFlags'
import { SessionContinuity } from '@/features/lorebook/components/SessionContinuity'
import { isLorebooksFeatureEnabled, isVoicesFeatureEnabled } from '@/shared/featureFlags'
import { frameBatch } from '@/utils/frameBatch'
import {Fragment, useCallback, useEffect, useId, useMemo, useRef, useState} from 'react'
import {useTranslation} from 'react-i18next'
import type {ChatNarratorIdentity, ChatResponseSegment, ChatSpeakerRosterEntry, ForwardOption, TurnEntry, VisualSelection, StudioScene} from '../../../shared'
import {ApiError, type TtsJobPublicResponse} from '../../../infrastructure/api'
import {useAuth, useData} from '../../../app/hooks'
import {useWorkspace} from '@/app/hooks/useWorkspace'
import {isPageFocused, usePageFocus} from '@/app/hooks/usePageFocus'
import {Archive, ArrowDown, Eraser, Loader2, PauseCircle, RotateCcw, Sparkles, VolumeX, X} from 'lucide-react'
import {Button, Callout, Field, Input, Icon, IconButton, cx} from '../../../ui/primitives'
import { useCredits } from '@/features/credits/context'
import {ConfirmDialog} from '@/ui/components'
import {ChatComposer} from './ChatComposer'
import {ChatTurn} from './ChatTurn'
import {CallDivider} from './CallDivider'
import type {VoiceRefreshTarget} from './NarrationVoiceNotes'
import {UnsavedReplyNotice} from './UnsavedReplyNotice'
import {useSessionLorebookEntries} from '@/features/lorebook'
import {generateUUID} from '../../../utils/uuid'
import type {ChatSessionConfig} from '../chatSessionConfig'
import {useAdventureChatSocket, type AdventureChatSocketErrorDetail, type ChatImageChoice} from '../hooks/useAdventureChatSocket'
import {isChatImageBasePath, useChatImages, type ChatImageRegenerateOptions} from '../hooks/useChatImages'
import {ChatImageActionsContext, type ChatImageActions, type ChatImageKeyRequest} from './chatImageActions'
import { useQuickScene } from '../hooks/useQuickScene'
import {ChatImageControl} from './ChatImageControl'
import {ChatImageDetailsDialog} from './ChatImageDetailsDialog'
import { automaticReferenceLimit, prepareScene, quickSceneOptions, sameSceneReferences, sceneProfile, sceneSubjects } from '../utils/manualScene'
import { chatReferenceHint, supportsReference } from '@/features/imageProfiles/imageProfileModel'
import {chatImageChoice, useChatImageSettings} from '../hooks/useChatImageSettings'
import {useChatImageProfiles} from '../hooks/useChatImageProfiles'
import {ImageKeyDialog} from '@/features/imageProfiles/ImageKeyDialog'
import {imageKeyEndpoint, providerKeyVault} from '@/infrastructure/api/providerKeyVault'
import { authSession } from '@/infrastructure/api/authSession'
import {hasNonTerminalTtsJob, mergeHydratedTtsTurns, nonTerminalTtsJobIds, upsertChatTtsFrame, upsertTtsJobResult} from '../utils/chatTtsTurnState'
import {mergeHydratedChatTurns} from '../utils/chatTurnMerge'
import {isUnsavedReply, lastUserIndex, latestExchangeReply, transcriptItems, unsavedReplyReason} from '../utils/chatTurnVisibility'
import {isCallReply, isCallTurn, turnVoiceSessionId} from '../utils/callTurnMarkup'
import {buildCallTranscriptHash} from '@/features/call/callLinks'
import {ChatJsonPreview, finalizeResponseSegments, resolveSegmentIdentity, segmentsToPlainText} from '@/utils/chatSegments'
import { scrollBehavior } from '@/utils/motion'
import { isSessionPersonaError } from '@/utils/characterRoles'
import type { LlmFeature, LlmSelection } from '@/shared/types/llm.types'
import { chatModels, useChatModels, type ChatRef } from '@/shared/ai/chatModels'
import { useRefusalReason } from '@/ui/components/ai/refusalReason'
import { KeyBar } from '@/features/llmProfiles/KeyBar'
import { ModelPicker } from '@/features/llmProfiles/ModelPicker'
import { useKeyGate } from '@/shared/ai/keyGate'
import { llmRecoveryMessage } from '@/features/llmProfiles/llmRecovery'
import { isLlmRequestSpent } from '@/infrastructure/api/llmIntent'
import { chatWorkspaceErrorMessage } from '../utils/chatWorkspaceErrors'
import { narrationErrorKey } from '../utils/narrationQueue'
import { useAttestation } from '@/features/legal/attestation/attestationContext'
import { useNarrationAllowance } from '../hooks/useNarrationAllowance'
import { useAutoNarrationPause } from '../hooks/useAutoNarrationPause'
import { useVoiceAvailability } from '../hooks/useVoiceAvailability'
import { useVoiceCapabilitiesSnapshot } from '../hooks/useVoiceCapabilitiesSnapshot'
import { NarrationAllowanceNote } from './NarrationAllowanceNote'
import { BreakNudge, SafetyPauseNotice, useSafetyPause } from '@/features/safety'
import { readSafeguards } from '@/shared/voice/voiceCapabilities'

// Extend TurnEntry with the live-only fields this panel adds while streaming
interface ExtendedTurnEntry extends TurnEntry {
    forwardOptions?: ForwardOption[]
    segments?: ChatResponseSegment[]
    isStreaming?: boolean
    narratorIdentity?: ChatNarratorIdentity | null
}

interface InteractionCenterPanelProps {
    /** Numeric session id (adventure_id or character-chat id). */
    sessionId: number
    /** Resolve a local draft only after a non-empty message is submitted. */
    ensureSession?: () => Promise<number>
    turns: TurnEntry[]
    setTurns: (turns: TurnEntry[]) => void
    /** The parent loaded this session's turns and model choices before mounting the panel. */
    initialHistoryLoaded?: boolean
    /** Mode-specific wiring (stored history endpoints, copy, forward options, basePath). */
    config: ChatSessionConfig
    llmFeature?: LlmFeature
    /**
     * Known AI cast for the session (speaker_id = card id). Persisted segments only
     * carry speaker_id/speaker_name — portraits live in the transient `speakers`
     * frame — so without this seed, group-turn avatars vanish on hydration/reload.
     */
    speakerRoster?: ChatSpeakerRosterEntry[]
    /** The role the player chose for this character chat. */
    persona?: { name: string; image_url?: string | null }
    /**
     * Opens the narrator voice picker (adventures only). The "Voice replaced"
     * note on a narrator clip calls it, because the narrator is edited through
     * the template snapshot rather than refreshed (R1-FE-04, ER-G1).
     */
    onEditNarratorVoice?: () => void
    /**
     * A group character chat: the chat voice refresh (EP-2) serves 1:1 chats
     * only, so "Voice replaced" offers no refresh here.
     */
    isGroupChat?: boolean
    visual?: VisualSelection
    initialScene?: StudioScene
    onRefreshImages?: () => Promise<void>
    /**
     * Overrides the scene-image choice new turns are sent with (on or off, and
     * the profile). Omitted, the composer's image control decides. Resends of a
     * request keep the choice it was first sent with.
     */
    imageRequest?: ChatImageChoice
}

interface ChatAttempt {
    requestId: string
    content: string
    existingUserMessageId?: number
    aiTurnId: string
    accountKey: string
    sessionKey: string
    target?: AdventureChatSocketErrorDetail['llmRetry']
    /** Set once the hook confirmed the request is spent: a retry starts a fresh reply. */
    llmRetry?: AdventureChatSocketErrorDetail['llmRetry']
    image?: ChatImageChoice
    narration?: { maximum: number; scope: string }
}

// Cleared TTS lifecycle fields, applied whenever an AI turn is (re)generated or
// edited so the new text never keeps the prior text's stale narration audio.
const RESET_TTS_FIELDS = {
    ttsJobId: undefined,
    ttsStatus: undefined,
    ttsStatusUrl: undefined,
    ttsResultUrl: undefined,
    ttsAssets: undefined,
    ttsUrl: undefined,
    ttsError: undefined,
} satisfies Partial<ExtendedTurnEntry>

// Clear an optimistic `pending` that never received its `tts_job` ack (socket
// dropped right after the request, or the server rejected it while we were
// offline). Without this the speaker control spins forever: polling skips turns
// with no job id and hydration won't overwrite a non-terminal local status.
const TTS_PENDING_WATCHDOG_MS = 15_000
// Recover from a generation whose `done`/`error` frame never arrives (server
// stall, half-open or torn-down socket): without this the composer is stuck on
// "Stop" forever. Every streaming frame re-arms the timer, so it only measures
// silence. BFF chat roles are bounded to 30s preflight + 120s primary + 120s
// metadata. Allow that whole interval plus 30s for transport, including filtered
// provider output; socket loss and server deadlines still apply.
const GENERATION_WATCHDOG_MS = 300_000
// Stable request key per (assistantMessageId, turnId), stored server-side for
// tracing. Dedupe itself is content-hash based on the server (an in-flight or
// completed job for the same turn + text + voice is reused).
function ttsRequestId(assistantMessageId: number, turnId: string): string {
    return `tts-${assistantMessageId}-${turnId}`
}

// A reply that never became part of the conversation: the server keeps failed
// and stopped replies out of the model's context. Unless their terminal frame
// says the server kept the text the reader saw (`partialReply`), it kept none,
// so the streamed text is dropped and the turn renders as a notice.
function unsavedReply(turn: ExtendedTurnEntry, category?: 'cancelled'): ExtendedTurnEntry {
    return {
        ...turn,
        isStreaming: false,
        content: '',
        segments: undefined,
        forwardOptions: undefined,
        imagePrompt: undefined,
        narratorIdentity: undefined,
        metadata: { ...turn.metadata, interrupted: true, ...(category ? { error_category: category } : {}) },
    }
}

// A failed or stopped reply whose terminal frame says the server kept the text
// the reader saw with it (`partial`): that text stays, marked incomplete, and is
// still out of the model's context. Nothing shown, nothing to keep: a notice.
function partialReply(turn: ExtendedTurnEntry, category: 'cancelled' | 'execution_failed'): ExtendedTurnEntry {
    const segments = finalizeResponseSegments(turn.segments)?.filter((segment) => segment.content.trim())
    if (!segments?.length) return unsavedReply(turn, category === 'cancelled' ? category : undefined)
    return {
        ...turn,
        isStreaming: false,
        content: segmentsToPlainText(segments),
        segments,
        forwardOptions: undefined,
        imagePrompt: undefined,
        metadata: { ...turn.metadata, interrupted: true, partial: true, error_category: category },
    }
}

// Mirror the server's version bookkeeping: one stored reply per player message
// is active, the rest are kept as inactive versions.
function withVersionState(turn: TurnEntry, inactive: boolean): TurnEntry {
    const metadata = { ...turn.metadata }
    delete metadata.inactive_variant
    if (inactive) metadata.inactive_variant = true
    return { ...turn, metadata }
}

function storedMessageId(turn?: TurnEntry | null): number | undefined {
    if (!turn) return undefined
    const direct = Number(turn.id)
    if (Number.isInteger(direct) && direct > 0) return direct
    if (turn.type === 'ai' && Number.isInteger(turn.assistantMessageId) && turn.assistantMessageId! > 0) {
        return turn.assistantMessageId
    }
    return undefined
}

export function InteractionCenterPanel({sessionId: initialSessionId, ensureSession, turns, setTurns, config, initialHistoryLoaded = false, speakerRoster, persona, llmFeature, onEditNarratorVoice, isGroupChat = false, imageRequest: imageRequestOverride, visual, initialScene, onRefreshImages}: InteractionCenterPanelProps) {
    // Render on permission changes. Long-lived socket handlers read the current grant at invocation.
    useFeatureFlags()
    const { t } = useTranslation()
    const voicesEnabled = isVoicesFeatureEnabled()
    const [createdSessionId, setCreatedSessionId] = useState<number | null>(null)
    const sessionId = createdSessionId ?? initialSessionId
    const firstMessageRef = useRef<{ content: string; image?: ChatImageChoice; omitted?: boolean } | null>(null)
    const creatingSessionRef = useRef<{ stopped: boolean } | null>(null)
    // Session-attached lorebook triggers: underline matching words in the composer and
    // transcript, Ctrl/Cmd-click to open the entry's floating card.
    const loreTargetKind = config.kind === 'adventure' ? 'adventure_session' : 'character_chat'
    const { matcher: loreMatcher } = useSessionLorebookEntries(
        loreTargetKind,
        Number.isNaN(sessionId) ? '' : String(sessionId),
        config.workspaceId,
    )
    const [input, setInput] = useState('')
    /** The activity this chat's replies run on. */
    const chatFeature: LlmFeature = llmFeature ?? (config.kind === 'adventure' ? 'chat_adventure' : 'chat_character')
    // The models this chat keeps for itself (the shared `chatModels` store). A draft has no server id yet: what
    // is picked for it is held under the draft's own key and becomes the chat's when the chat exists.
    const draftKey = useId()
    const hasSession = Number.isSafeInteger(sessionId) && sessionId > 0
    const firstChat = !hasSession && !!ensureSession && chatFeature === 'chat_character' && !isGroupChat
    const chatRef = useMemo((): ChatRef | null => isChatImageBasePath(config.basePath)
        ? { basePath: config.basePath, sessionId: hasSession ? sessionId : null, draftKey, workspaceId: config.workspaceId } : null,
    [config.basePath, config.workspaceId, draftKey, hasSession, sessionId])
    const chatKept = useChatModels(chatRef)
    const chatLlmProfileId = chatKept.llmProfileId
    /** The chat's own text model, when it keeps one: new turns name it; without one they follow the activity's. */
    const chatSelection = useMemo((): LlmSelection | undefined => chatLlmProfileId
        ? { mode: 'profile', profile_id: chatLlmProfileId } : undefined, [chatLlmProfileId])
    const keyGate = useKeyGate(chatFeature, chatSelection)
    const refusalReason = useRefusalReason()
    const [isLoading, setIsLoading] = useState(false)
    const { isAuthenticated, openLoginModal, token } = useAuth()
    const pageFocused = usePageFocus()
    // Workspace R1: every request of this session rides `config.api` (the session's
    // own workspace). Live refreshes (hydration, media polls) only run while that
    // workspace is the committed one; after a switch their results are dropped.
    const { selectedWorkspaceId, workspaces } = useWorkspace()
    const sessionActive = config.workspaceId === selectedWorkspaceId
    // Workspace R1: an archived workspace (or a session the server no longer
    // finds there) leaves the conversation readable but not writable. The notice
    // belongs to this session in this workspace, so another one never inherits it.
    const workspaceNoticeKey = `${config.workspaceId}:${sessionId}`
    const [reportedNotice, setReportedNotice] = useState<{ key: string; message: string } | null>(null)
    const sessionWorkspaceArchived = Boolean(workspaces.find((workspace) => workspace.id === config.workspaceId)?.archived_at)
    const workspaceNotice = reportedNotice?.key === workspaceNoticeKey
        ? reportedNotice.message
        : sessionWorkspaceArchived ? t('workspaceActivity.chat.workspaceArchived') : null
    const readOnly = workspaceNotice !== null
    const sessionActiveRef = useRef(sessionActive)
    useEffect(() => {
        sessionActiveRef.current = sessionActive
    }, [sessionActive])
    // Read by the socket `onDone` callback: a read-only session never auto-narrates.
    const readOnlyRef = useRef(readOnly)
    useEffect(() => {
        readOnlyRef.current = readOnly
    }, [readOnly])
    // Scene images live beside the turns, keyed by assistant message: frames,
    // job polls and every server projection fold in there (see useChatImages).
    const chatImages = useChatImages({ api: config.api, basePath: config.basePath, sessionId, workspaceId: config.workspaceId,
        active: sessionActive, enabled: config.showImages })
    const { adoptHydrated: adoptHydratedImages, applyFrame: applyImageFrame, markScheduled: markImageScheduled, regenerate: regenerateImage, recover: recoverImage, select: selectImage } = chatImages
    // The composer's image choice for this chat (kept in this browser) and the profiles it can pick.
    const imageSettings = useChatImageSettings(config.kind, hasSession ? String(sessionId) : null, chatRef)
    const imageProfiles = useChatImageProfiles(config.showImages && isAuthenticated && !readOnly)
    const composerImageChoice = config.showImages ? chatImageChoice(imageSettings, imageProfiles.loaded ? imageProfiles.profiles : null) : undefined
    const { balance: creditBalance, failed: creditUnavailable } = useCredits()
    const [prepared, setPrepared] = useState(initialScene)
    const [draftVisual, setDraftVisual] = useState<VisualSelection>()
    const roomImages = visual ?? draftVisual ?? prepared?.selection
    const requestedImage = imageRequestOverride ?? (prepared && composerImageChoice?.generate
        ? { generate: true, image_profile_id: prepared.profileId } : composerImageChoice)
    const imageSaving = imageSettings.saving || (!imageSettings.profileId && !!imageProfiles.saving)
    const chosenProfileId = imageRequestOverride?.image_profile_id ?? prepared?.profileId ?? imageSettings.profileId
    const autoProfile = sceneProfile(imageProfiles.profiles, chosenProfileId, imageProfiles.defaultId)
    const manualOnly = roomImages?.automatic_references === false && supportsReference(autoProfile)
    const visualMode = config.kind === 'character' && supportsReference(autoProfile) && !!roomImages && !manualOnly
    // Streaming text changes on every frame. Revisit the visual plan only when its inputs change.
    const { subjects, referenceLimit, automatic } = useMemo(() => {
        // Authorize the pinned identities, never ask the player to direct the agent's scene.
        const subjects = visualMode ? roomImages.references.map(ref => ({ card_id: ref.card_id, revision: roomImages.revision })) : []
        const referenceLimit = visualMode && autoProfile && subjects.length
            ? automaticReferenceLimit(roomImages, autoProfile) : undefined
        const automatic = prepareScene({
            profile: autoProfile, balance: creditBalance, selection: roomImages, chosen: subjects, automaticLimit: referenceLimit,
            allowed: requestedImage?.generate === true && !readOnly &&
                (config.kind !== 'character' || !!referenceLimit), allowReferences: config.kind === 'character',
            saving: imageSaving || chatKept.status === 'loading', failed: creditUnavailable, stale: imageProfiles.stale,
        })
        return { subjects, referenceLimit, automatic }
    }, [visualMode, roomImages, autoProfile, creditBalance, requestedImage?.generate,
        readOnly, config.kind, imageSaving, chatKept.status, creditUnavailable, imageProfiles.stale])
    const approved = automatic.options
    // A studio handoff belongs to that profile, route and set of private files.
    const stalePrepared = !!prepared && (autoProfile?.profile_id !== prepared.profileId ||
        autoProfile.row_version !== prepared.profileVersion || autoProfile.offer?.offering_revision !== prepared.offeringRevision ||
        (approved && approved.maxCredits > prepared.maximum || prepared.subjects.some(s =>
            s.revision !== roomImages?.revision ||
            prepared.selection.references.find(r => r.card_id === s.card_id)?.asset_id !== roomImages?.references.find(r => r.card_id === s.card_id)?.asset_id)))
    const scenePrice = stalePrepared || (automatic.action === 'review' && automatic.reason === 'funding')
        ? undefined : approved?.maxCredits
    const imageRequest: ChatImageChoice | undefined = approved && scenePrice !== undefined
        ? { generate: true, image_profile_id: approved.imageProfileId, profile_version: approved.profileVersion,
            ...(approved.offeringRevision && { offering_revision: approved.offeringRevision }),
            max_credits: scenePrice, ...(approved.provider && { byok_provider: approved.provider }),
            ...(subjects.length ? { subjects, reference_limit: referenceLimit } : {}) }
        // Omission asks older servers for their own default. Explicitly skip any
        // requested scene we could not price, including while the balance loads.
        : requestedImage ? { generate: false } : undefined
    // `generation` errors belong to the reply at the tail and render inline in its
    // notice; `retryable` ones offer a one-tap retry there. Everything else
    // (edit, delete, clear, narration) uses the banner.
    const [errorState, setErrorState] = useState<{ message: string; retryable: boolean; generation: boolean; narrationId?: number } | null>(null)
    const setError = useCallback((message: string | null, retryable = false, generation = retryable) => {
        setErrorState(message === null ? null : { message, retryable, generation })
    }, [])
    const setNarrationError = useCallback((narrationId: number, message: string) => {
        setErrorState({ message, retryable: false, generation: false, narrationId })
    }, [])
    const [pendingDeleteTurn, setPendingDeleteTurn] = useState<TurnEntry | null>(null)
    const [isDeletingTurn, setIsDeletingTurn] = useState(false)
    const [resetConfirmOpen, setResetConfirmOpen] = useState(false)
    const [isClearingTurns, setIsClearingTurns] = useState(false)
    const [isSwitchingVersion, setIsSwitchingVersion] = useState(false)
    const messagesEndRef = useRef<HTMLDivElement>(null)
    // Screen-reader announcement of the just-finished AI turn. Streaming mutates a
    // turn in place token-by-token, so the visual log can't be `aria-live` (it would
    // read every partial token); instead we announce the completed text once, here.
    const [liveAnnouncement, setLiveAnnouncement] = useState('')

    // Per-session "auto-narrate" toggle: when on, each finished AI turn auto-requests
    // TTS narration. Persisted so it survives remounts/reloads. Key prefix is namespaced
    // per kind so adventure id 7 and character-chat id 7 don't share a preference.
    const autoNarrateKey = `${config.autoNarrateKeyPrefix}${sessionId}`
    const [autoNarrate, setAutoNarrate] = useState<boolean>(() => {
        try {
            return voicesEnabled && localStorage.getItem(autoNarrateKey) === '1'
        } catch {
            return false
        }
    })
    // Refs let the long-lived socket callbacks read the latest turns and target
    // the in-flight AI turn without being recreated every render.
    const turnsRef = useRef<TurnEntry[]>(turns)
    const streamingIdRef = useRef<string | null>(null)
    const jsonPreviewRef = useRef<ChatJsonPreview | null>(null)
    const recoveryRef = useRef<{ assistantMessageId?: number; turnId?: string; requestId?: string; until: number } | null>(null)
    // The last request this panel sent, kept until it settles so Retry can resume
    // it by the same request ID (and frame) instead of running the turn twice.
    const attemptRef = useRef<ChatAttempt | null>(null)
    const retryLookupRef = useRef<AbortController | null>(null)
    const mountedRef = useRef(true)
    useEffect(() => { mountedRef.current = true; return () => { mountedRef.current = false; retryLookupRef.current?.abort() } }, [])
    // A draft became a chat: the models picked for the draft are written to it. The first turn already names the
    // text model, so a write that fails changes nothing about that turn; it is said, because later turns follow
    // the choice for every chat of this kind again.
    const adoptDraftModels = useCallback((draft: ChatRef, id: number) => {
        void chatModels.adopt(draft, { ...draft, sessionId: id }).catch((error: unknown) => {
            if (!mountedRef.current) return
            const code = error instanceof ApiError ? error.code : undefined
            setError(code ? t('aiModels.scope.notSaved', { reason: refusalReason({ code }) }) : t('aiModels.scope.notSavedOffline'))
        })
    }, [refusalReason, setError, t])
    // The same when the chat was created somewhere else (a call started from the draft) and only its id arrives.
    const draftRef = useRef<ChatRef | null>(null)
    useEffect(() => {
        const draft = draftRef.current
        draftRef.current = chatRef && chatRef.sessionId === null ? chatRef : null
        if (draft && chatRef && chatRef.sessionId !== null) adoptDraftModels(draft, chatRef.sessionId)
    }, [adoptDraftModels, chatRef])
    // A draft that is left without becoming a chat takes its picks with it.
    useEffect(() => () => { if (draftRef.current) chatModels.forget(draftRef.current) }, [])
    const deltaBatchRef = useRef<ReturnType<typeof frameBatch<string>> | null>(null)
    // Speaker roster + narrator identity (seeded from the session cast, refreshed by
    // the `speakers` frame). Read inside the long-lived socket callbacks to resolve
    // speaker_id → name/portrait for live attribution, and on hydration to restore
    // portraits the persisted projection strips. Reset to the seed each generation.
    const speakerRosterRef = useRef(speakerRoster)
    useEffect(() => {
        speakerRosterRef.current = speakerRoster
    }, [speakerRoster])
    const seededRosterMap = useCallback(
        () => new Map((speakerRosterRef.current ?? []).map((entry) => [entry.speaker_id, entry] as const)),
        [],
    )
    const rosterRef = useRef<{ map: Map<string, ChatSpeakerRosterEntry>; narrator: ChatNarratorIdentity | null }>({
        map: seededRosterMap(),
        narrator: null,
    })
    // A regeneration between its server sync and its socket request. Stop flags
    // it; hydration waits for it so the optimistic reply slot isn't dropped.
    const regeneratingRef = useRef<{ stopped: boolean } | null>(null)
    // Read by the long-lived socket `onDone` callback (which fires from a WS event,
    // not a render) so it always sees the latest toggle value.
    // This approval is local to this visit. A persisted switch from an old
    // session never authorizes any amount in a later session.
    const narrationScope = JSON.stringify([authSession.getSnapshot().accountKey, config.workspaceId, autoNarrateKey,
        creditBalance?.policy_revision, creditBalance?.policy_hash, creditBalance?.activation_revision,
        creditBalance?.day.id, creditBalance?.cycle.id])
    const [limit, setLimit] = useState<{ scope: string; value: string }>()
    if (limit && limit.scope !== narrationScope) setLimit(undefined)
    const autoMaximum = limit?.scope === narrationScope ? limit.value : ''
    const autoCost = Number(autoMaximum)
    const approvedAuto = creditBalance?.mode === 'active' && !creditUnavailable && Number.isSafeInteger(autoCost)
        && autoCost > 0 && autoCost <= creditBalance.day.allocation
    const autoNarrateRef = useRef(autoNarrate)
    useEffect(() => {
        autoNarrateRef.current = voicesEnabled && autoNarrate
        if (!voicesEnabled) return
        try {
            localStorage.setItem(autoNarrateKey, autoNarrate ? '1' : '0')
        } catch {
            // ignore storage failures (private mode / quota)
        }
    }, [autoNarrate, autoNarrateKey, voicesEnabled])
    // Stable composer-toolbar callbacks (memoized ChatComposer props).
    const handleToggleAutoNarrate = useCallback(() => {
        if (isVoicesFeatureEnabled()) {
            setLimit(undefined)
            setAutoNarrate((on) => !on)
        }
    }, [])
    // Today's narration allowance (D24), read only once narration is in use here.
    const [narrationRequested, setNarrationRequested] = useState(false)
    const narrationAllowance = useNarrationAllowance(turns, voicesEnabled && isAuthenticated && (autoNarrate || narrationRequested))
    // D37: the server can pause auto-narration (budget circuit, operator). Auto sends stop and a
    // notice shows; manual play is untouched (09 §4.5).
    const autoNarrationPause = useAutoNarrationPause(config.api, voicesEnabled && isAuthenticated && autoNarrate && !readOnly, turns.length)
    // Companion safeguards (EP-11): always sent; all off when the read fails or is pending.
    const voiceCapabilities = useVoiceCapabilitiesSnapshot(config.api, voicesEnabled && isAuthenticated && !readOnly, turns.length)
    // R2-BE-01 (ER-H1): the chat socket's `voice_safety_notice` pauses voice. While
    // paused, narration controls are disabled and nothing new is requested; the
    // notice modal shows until dismissed. A pause the server already reports (`safeguards.paused_until`) seeds it without
    // reopening the notice; readSafeguards(null) is SAFEGUARDS_OFF, so no seed.
    const safetyPause = useSafetyPause(readSafeguards(voiceCapabilities).paused_until)
    // 09 §7 (I-12, D37): narration switched off for this account (`capabilities.status`,
    // fail open). Narrate buttons are disabled with copy and nothing new is requested,
    // auto or manual; stored clips still play. The server reports an active safety pause
    // as switched off too, so the reading is refreshed when the pause starts or ends.
    const narrationUnavailable = !useVoiceAvailability(
        config.api,
        voicesEnabled && isAuthenticated && !readOnly,
        `${turns.length}:${safetyPause.isPaused}`,
    ).narration_available
    const narrationBlocked = !voicesEnabled || narrationUnavailable || safetyPause.isPaused
    // R1-FE-04: "Voice replaced" actions on narrated turns. Refreshes ride the session's
    // client and store the returned DTO through DataProvider; they are offered disabled
    // while read-only, while a reply streams, and until the capabilities read succeeds.
    const { refreshAdventureVoices, refreshCharacterChatVoice } = useData()
    const refreshVoiceDisabled = readOnly || isLoading || !voiceCapabilities
    const handleRefreshVoice = useMemo(() => {
        if (!voicesEnabled || Number.isNaN(sessionId)) return undefined
        if (config.kind === 'adventure' && typeof refreshAdventureVoices === 'function') {
            // A targeted refresh sends the clip's speaker card (R-30).
            return (target: VoiceRefreshTarget) => refreshAdventureVoices(String(sessionId), target.cardId ? [target.cardId] : null, config.api)
        }
        if (config.kind === 'character' && !isGroupChat && typeof refreshCharacterChatVoice === 'function') {
            return () => refreshCharacterChatVoice(String(sessionId), config.api)
        }
        return undefined
    }, [config.api, config.kind, isGroupChat, refreshAdventureVoices, refreshCharacterChatVoice, sessionId, voicesEnabled])
    // The break nudge counts time while narration plays here (13 §2.7): the turns
    // report each playing stretch.
    const playingTurnsRef = useRef(new Set<string>())
    const [narrationPlaying, setNarrationPlaying] = useState(false)
    const handleNarrationPlayingChange = useCallback((turnId: string, playing: boolean) => {
        if (playing) playingTurnsRef.current.add(turnId)
        else playingTurnsRef.current.delete(turnId)
        setNarrationPlaying(playingTurnsRef.current.size > 0)
    }, [])
    const autoPausedRef = useRef(autoNarrationPause.paused || narrationBlocked)
    useEffect(() => {
        autoPausedRef.current = autoNarrationPause.paused || narrationBlocked
    }, [autoNarrationPause.paused, narrationBlocked])
    const reportAutoNarrationPaused = autoNarrationPause.reportPaused
    // "Stop" is only armed a frame after loading begins. React 19 commits the Send
    // click's setIsLoading synchronously, swapping Send → Stop under the cursor, so
    // without this the same click would land on Stop and cancel the turn it just
    // started (same class of phantom-click bug as the card-drawer footer).
    const stopArmedRef = useRef(false)
    // Pending-narration watchdog timers, keyed by assistantMessageId; cleared when
    // any TTS frame for that message arrives (see TTS_PENDING_WATCHDOG_MS).
    const ttsWatchdogsRef = useRef(new Map<number, { requestId: string; timer: number }>())
    useEffect(() => {
        const watchdogs = ttsWatchdogsRef.current
        return () => {
            for (const { timer } of watchdogs.values()) window.clearTimeout(timer)
            watchdogs.clear()
        }
    }, [])

    // Keep the ref in sync with externally-driven turn changes (parent loads,
    // edits, deletes). Event handlers also set it inline before streaming so the
    // socket callbacks never read a stale list.
    useEffect(() => {
        turnsRef.current = turns
    }, [turns])

    useEffect(() => {
        if (!isLoading) {
            stopArmedRef.current = false
            return
        }
        const id = requestAnimationFrame(() => {
            stopArmedRef.current = true
        })
        return () => cancelAnimationFrame(id)
    }, [isLoading])

    const setTurnState = useCallback((next: TurnEntry[]) => {
        turnsRef.current = next
        setTurns(next)
    }, [setTurns])

    // Apply a mutation to the AI turn currently being streamed.
    const updateStreamingTurn = useCallback((mutate: (turn: ExtendedTurnEntry) => ExtendedTurnEntry) => {
        const id = streamingIdRef.current
        if (!id) return
        const next = turnsRef.current.map((t) => (t.id === id ? mutate(t as ExtendedTurnEntry) : t))
        setTurnState(next)
    }, [setTurnState])

    const generationWatchdogRef = useRef<number | null>(null)
    const clearGenerationWatchdog = useCallback(() => {
        if (generationWatchdogRef.current !== null) {
            window.clearTimeout(generationWatchdogRef.current)
            generationWatchdogRef.current = null
        }
    }, [])

    // Finalize the in-flight AI turn after a failure (server `error` frame, lost
    // connection, or the generation watchdog). The failed reply never reaches
    // the model. When the server kept the text the reader saw (`partial` on its
    // `error` frame) the transcript keeps it too; otherwise the turn becomes a notice.
    const failStreamingTurn = useCallback((message: string, retryable = true, partial = false) => {
        clearGenerationWatchdog()
        const id = streamingIdRef.current
        if (id) {
            setTurnState(turnsRef.current.map((t) => {
                if (t.id !== id) return t
                const entry = t as ExtendedTurnEntry
                if (!partial) return unsavedReply(entry)
                // Keyed by its stored id, as `done` does, so the history re-read updates it in place.
                return { ...partialReply(entry, 'execution_failed'), ...(entry.assistantMessageId ? { id: String(entry.assistantMessageId) } : {}) }
            }))
        }
        streamingIdRef.current = null
        jsonPreviewRef.current = null
        setIsLoading(false)
        setError(retryable ? message : null, retryable)
    }, [clearGenerationWatchdog, setError, setTurnState])

    const armGenerationWatchdog = useCallback(() => {
        clearGenerationWatchdog()
        if (!streamingIdRef.current) return
        generationWatchdogRef.current = window.setTimeout(() => {
            generationWatchdogRef.current = null
            if (!streamingIdRef.current) return
            failStreamingTurn(t('interaction.center.generationTimeout'))
        }, GENERATION_WATCHDOG_MS)
    }, [clearGenerationWatchdog, failStreamingTurn, t])

    useEffect(() => () => { clearGenerationWatchdog(); deltaBatchRef.current?.cancel() }, [clearGenerationWatchdog])

    // Persisted segments only carry speaker_id/speaker_name (portraits are stripped
    // server-side), so hydrated AI turns re-resolve identity against the roster.
    const resolveTurnIdentities = useCallback((list: TurnEntry[]): TurnEntry[] => {
        const roster = rosterRef.current.map
        if (roster.size === 0) return list
        return list.map((turn) => {
            const entry = turn as ExtendedTurnEntry
            if (turn.type !== 'ai' || !entry.segments?.length) return turn
            return { ...entry, segments: resolveSegmentIdentity(entry.segments, roster) }
        })
    }, [])

    // Adopt a server projection. Hydration owns ordering/deletions, while the live
    // stream may temporarily be the only source with parsed response segments;
    // TTS state folds in with a terminal-precedence merge and scene images with a
    // union per job, so a staler response can't clobber live socket state.
    const adoptServerTurns = useCallback((hydrated: TurnEntry[]): TurnEntry[] => {
        const textMerged = mergeHydratedChatTurns(turnsRef.current, hydrated)
        adoptHydratedImages(textMerged)
        const next = resolveTurnIdentities(mergeHydratedTtsTurns(textMerged, textMerged))
        setTurnState(next)
        return next
    }, [adoptHydratedImages, resolveTurnIdentities, setTurnState])
    // Edits, deletes and clears answer with the server's projection as it is;
    // its scene images are adopted all the same.
    const adoptProjection = useCallback((list: TurnEntry[]) => {
        adoptHydratedImages(list)
        setTurnState(list)
    }, [adoptHydratedImages, setTurnState])
    // Turns the parent seeds or reloads carry their server snapshot too.
    useEffect(() => {
        adoptHydratedImages(turns)
    }, [adoptHydratedImages, turns])

    const hydrateTurnsFromApi = useCallback(async () => {
        if (!isAuthenticated || Number.isNaN(sessionId) || !isPageFocused() || !sessionActiveRef.current) return
        // Never hydrate over an in-flight stream: the server projection can't
        // contain the streaming turn yet, so applying it would orphan
        // streamingIdRef and silently drop the rest of the generation. A
        // regeneration still syncing is in the same position.
        if (streamingIdRef.current || regeneratingRef.current) return
        try {
            const hydrated = await config.loadTurns(sessionId)
            // A generation may have started while the projection was loading
            // (rapid follow-up send) — that projection is stale; drop it. So is
            // one that lands after a workspace switch.
            if (!mountedRef.current || !sessionActiveRef.current || streamingIdRef.current || regeneratingRef.current) return
            const recovery = recoveryRef.current
            if (recovery && hydrated.some((turn) => turn.type === 'ai' && !turn.isStreaming &&
                ((recovery.assistantMessageId && turn.assistantMessageId === recovery.assistantMessageId) || (recovery.turnId && turn.turnId === recovery.turnId) || (recovery.requestId && turn.metadata?.request_id === recovery.requestId)))) {
                recoveryRef.current = null
                setError(null)
            }
            adoptServerTurns(hydrated)
        } catch (err) {
            console.warn('Failed to hydrate chat media state:', err)
        }
    }, [adoptServerTurns, config, isAuthenticated, sessionId, setError])

    const ttsPollInFlightRef = useRef(false)
    const pollNonTerminalTtsJobs = useCallback(async (snapshot: TurnEntry[] = turnsRef.current) => {
        if (!isVoicesFeatureEnabled() || !isPageFocused() || ttsPollInFlightRef.current || !sessionActiveRef.current) return
        ttsPollInFlightRef.current = true
        try {
            const jobs = snapshot.filter(hasNonTerminalTtsJob)
            for (const turn of jobs) {
                // A multi-voice turn has one job per clip; poll each non-terminal one.
                for (const jobId of nonTerminalTtsJobIds(turn)) {
                    if (!isPageFocused()) return
                    try {
                        const result: TtsJobPublicResponse = await config.api.getTtsJob(jobId)
                        if (!mountedRef.current || !sessionActiveRef.current) return
                        const next = upsertTtsJobResult(turnsRef.current, result)
                        if (next !== turnsRef.current) setTurnState(next)
                    } catch (err) {
                        console.warn('Failed to poll tts job:', err)
                    }
                }
            }
        } finally {
            ttsPollInFlightRef.current = false
        }
    }, [config.api, setTurnState])

    // A dismissed quote has no server job. Roll back only the spinner for
    // this attempt, never an admitted job or a newer request on the same reply.
    const dismissNarration = useCallback((messageId: number, requestId: string) => {
        const attempt = ttsWatchdogsRef.current.get(messageId)
        if (attempt?.requestId !== requestId) return
        window.clearTimeout(attempt.timer)
        ttsWatchdogsRef.current.delete(messageId)
        let changed = false
        const next = turnsRef.current.map(turn => {
            const entry = turn as ExtendedTurnEntry
            if (entry.assistantMessageId !== messageId || entry.ttsJobId || entry.ttsStatus !== 'pending') return turn
            changed = true
            return { ...entry, ttsStatus: undefined }
        })
        if (changed) setTurnState(next)
    }, [setTurnState])

    const applyTtsFrame = useCallback((frame: Parameters<typeof upsertChatTtsFrame>[1]) => {
        if (!isVoicesFeatureEnabled()) return
        if (frame.assistant_message_id) {
            const attempt = ttsWatchdogsRef.current.get(frame.assistant_message_id)
            if (attempt) {
                window.clearTimeout(attempt.timer)
                ttsWatchdogsRef.current.delete(frame.assistant_message_id)
            }
        }
        // Failures are otherwise only visible in the speaker button's hover
        // tooltip — too quiet for auto-narrate, where nobody is watching it.
        if (frame.type === 'tts_failed' && frame.error?.code === 'auto_narration_paused') {
            // Only a tap sets the optimistic `pending`; auto sends from onDone never do.
            const assistantMessageId = frame.assistant_message_id
            let rolledBack = false
            const idle = turnsRef.current.map((turn) => {
                const entry = turn as ExtendedTurnEntry
                if (entry.assistantMessageId !== assistantMessageId || entry.ttsJobId || entry.ttsStatus !== 'pending') return turn
                rolledBack = true
                return { ...entry, ttsStatus: undefined }
            })
            if (!rolledBack) {
                // An auto request refused while auto-narration is paused (D37): not a failure.
                reportAutoNarrationPaused()
                return
            }
            // A tapped request refused with the auto code (no `trigger` is sent, so the BFF
            // should read it as manual). Say so, with the generic copy: "You can still play
            // turns" would be wrong here. The turn goes back to idle so it can be tried again.
            setTurnState(idle)
            setNarrationError(assistantMessageId, t('interaction.center.narrationFailed', { detail: frame.error.detail || t('interaction.center.unknownError') }))
            return
        }
        if (frame.type === 'tts_failed') {
            if (frame.error?.code === 'workspace_archived') {
                // Workspace R1: the session's workspace was archived. Same read-only
                // state and copy as an archived chat turn, not a narration failure.
                setReportedNotice({ key: workspaceNoticeKey, message: t('workspaceActivity.chat.workspaceArchived') })
            } else {
                const knownKey = narrationErrorKey(frame.error)
                setNarrationError(frame.assistant_message_id, llmRecoveryMessage(frame.error, t) ?? (knownKey ? t(knownKey)
                    : t('interaction.center.narrationFailed', { detail: frame.error?.detail || t('interaction.center.unknownError') })))
            }
        }
        const next = upsertChatTtsFrame(turnsRef.current, frame)
        if (next !== turnsRef.current) {
            setTurnState(next)
            if (isPageFocused()) void pollNonTerminalTtsJobs(next)
        }
    }, [pollNonTerminalTtsJobs, reportAutoNarrationPaused, setNarrationError, setTurnState, t, workspaceNoticeKey])

    // The conversation + all turn metadata stream over one per-session WebSocket.
    // Gate the connection behind auth (and a valid session id).
    const { status: socketStatus, capabilities: socketCapabilities, sendChat, sendTts, cancel } = useAdventureChatSocket(
        isAuthenticated && token && !Number.isNaN(sessionId) ? sessionId : null,
        {
            onSpeakers: ({ roster, narrator }) => {
                // Live entries win over the seeded cast (fresher name/portrait),
                // but seeded speakers absent from the frame stay resolvable.
                const map = seededRosterMap()
                for (const entry of roster) map.set(entry.speaker_id, entry)
                rosterRef.current = { map, narrator: narrator ?? null }
                // Stamp narrator identity so ChatTurn's eyebrow + the live status line
                // can name the narrator (Game Master / scene-setting).
                updateStreamingTurn((t) => ({ ...t, narratorIdentity: narrator ?? null }))
            },
            onTurnStarted: (frame) => {
                const index = turnsRef.current.findIndex((turn) => turn.id === streamingIdRef.current)
                if (!frame.execution_attempt && index > 0 && turnsRef.current[index - 1].type === 'user') {
                    setTurnState(turnsRef.current.map((turn, i) => i === index - 1
                        ? { ...turn, id: String(frame.user_message_id), turnId: frame.turn_id } : turn))
                }
                updateStreamingTurn((turn) => ({ ...turn, assistantMessageId: frame.assistant_message_id, turnId: frame.turn_id,
                    ...(frame.execution_attempt ? { metadata: { ...turn.metadata, execution_attempt: { ...frame.execution_attempt } } } : {}) }))
            },
            onConnectionLost: () => {
                const active = turnsRef.current.find((turn) => turn.id === streamingIdRef.current)
                if (active) recoveryRef.current = { assistantMessageId: active.assistantMessageId, turnId: active.turnId, requestId: typeof active.metadata?.request_id === 'string' ? active.metadata.request_id : undefined, until: Date.now() + 30_000 }
                deltaBatchRef.current?.flush()
                failStreamingTurn(t('streaming.reconnecting'))
                if (isPageFocused()) void hydrateTurnsFromApi()
            },
            onDelta: (content) => {
                if (!streamingIdRef.current) return
                armGenerationWatchdog()
                if (!deltaBatchRef.current) deltaBatchRef.current = frameBatch<string>((chunks) => {
                    if (!streamingIdRef.current) return
                    const content = chunks.join('')
                    try {
                        jsonPreviewRef.current ??= new ChatJsonPreview(rosterRef.current.map)
                        const segments = jsonPreviewRef.current.feed(content)
                        updateStreamingTurn((turn) => ({ ...turn, segments, content: segmentsToPlainText(segments, t) }))
                    } catch {
                        failStreamingTurn(t('interaction.center.generateFailed'))
                    }
                })
                deltaBatchRef.current.push(content)
            },
            onMetadata: ({ forwardOptions, imagePrompt }) => {
                updateStreamingTurn((t) => ({
                    ...t,
                    ...(forwardOptions !== undefined ? { forwardOptions } : {}),
                    ...(imagePrompt !== undefined ? { imagePrompt } : {}),
                }))
            },
            onSegments: ({ segments }) => {
                deltaBatchRef.current?.flush()
                armGenerationWatchdog()
                const resolved = resolveSegmentIdentity(segments, rosterRef.current.map)
                const content = segmentsToPlainText(resolved, t)
                updateStreamingTurn((t) => ({ ...t, segments: resolved, content: content || t.content }))
            },
            onDone: ({ interrupted, partial, userMessageId, assistantMessageId, turnId, imageScheduled }) => {
                deltaBatchRef.current?.flush()
                if (!streamingIdRef.current) return
                clearGenerationWatchdog()
                const narration = attemptRef.current?.narration
                if (!interrupted) {
                    if (attemptRef.current?.image?.generate && imageScheduled !== false) {
                        setPrepared(undefined)
                    }
                    attemptRef.current = null
                }
                const id = streamingIdRef.current
                const streamingIndex = turnsRef.current.findIndex((turn) => turn.id === id)
                let userIndex = streamingIndex - 1
                while (userIndex >= 0 && turnsRef.current[userIndex].type !== 'user') {
                    userIndex--
                }
                const next = turnsRef.current.map((t, index) => {
                    if (t.id === id) {
                        const entry = t as ExtendedTurnEntry
                        const ids = { id: assistantMessageId ? String(assistantMessageId) : t.id, assistantMessageId, turnId }
                        // A stopped reply never reaches the model; the server kept what the reader saw of it only when `partial`.
                        if (interrupted) return { ...(partial ? partialReply(entry, 'cancelled') : unsavedReply(entry, 'cancelled')), ...ids }
                        return {
                            ...entry,
                            ...ids,
                            isStreaming: false,
                            metadata: { ...entry.metadata, interrupted },
                            segments: finalizeResponseSegments(entry.segments),
                        }
                    }
                    if (userMessageId && index === userIndex && !storedMessageId(t)) {
                        return { ...t, id: String(userMessageId), turnId }
                    }
                    // A finished reply becomes the active version; the earlier
                    // replies to the same message stay stored, out of context.
                    if (!interrupted && index > userIndex && t.type === 'ai' && !t.isStreaming && !isUnsavedReply(t)) {
                        return withVersionState(t, true)
                    }
                    return t
                })
                setTurnState(next)
                // "Starting" shows from the end of the reply until the image's first frame.
                if (!interrupted && assistantMessageId && imageScheduled !== undefined) markImageScheduled(assistantMessageId, imageScheduled)
                // Announce the finished AI turn to assistive tech (once, on done).
                // The streaming turn's id is reassigned to the assistant message id
                // in `next`, so look it up by that — not the old streaming id.
                const finishedId = assistantMessageId ? String(assistantMessageId) : id
                const finished = next.find((turn) => turn.id === finishedId) as ExtendedTurnEntry | undefined
                const announceText = finished && !interrupted
                    ? finished.segments?.length
                        ? segmentsToPlainText(finished.segments, t)
                        : finished.content ?? ''
                    : ''
                if (announceText.trim()) setLiveAnnouncement(announceText.trim())
                streamingIdRef.current = null
                jsonPreviewRef.current = null
                setIsLoading(false)
                if (isPageFocused()) void hydrateTurnsFromApi()
                // Auto-narrate: request TTS for the just-finished GM turn. The audio
                // streams back over the same socket; playback still needs a tap (see
                // TurnNarration) because WS callbacks have no user-gesture context.
                if (isVoicesFeatureEnabled() && !interrupted && autoNarrateRef.current && !autoPausedRef.current && !readOnlyRef.current && assistantMessageId && turnId) {
                    // A later balance read or a changed setting cannot approve this turn retroactively.
                    if (approvedAuto && narration?.scope === narrationScope && creditBalance.included_available > 0) {
                        sendTts(assistantMessageId, turnId, ttsRequestId(assistantMessageId, turnId), 'auto',
                            Math.min(narration.maximum, autoCost))
                    } else setNarrationError(assistantMessageId, t('accountCredits.narrationSkipped'))
                }
            },
            onImageJob: applyImageFrame,
            onImageComplete: applyImageFrame,
            onImageFailed: applyImageFrame,
            onImageOmitted: () => setError(t('accountCredits.sceneOmitted')),
            onReferenceUnavailable: () => setError(t('charaStudio.labels.omitted')),
            onTtsDismissed: dismissNarration,
            onTtsJob: applyTtsFrame,
            onTtsComplete: applyTtsFrame,
            onTtsFailed: applyTtsFrame,
            onVoiceSafetyNotice: (notice) => { if (isVoicesFeatureEnabled()) safetyPause.onNotice(notice) },
            onError: (message, detail) => {
                // The UI copy is deliberately generic; the category + request id
                // are what correlate this failure with the backend log line.
                console.warn('chat_stream_error', {
                    surface: config.basePath,
                    sessionId,
                    category: detail.category,
                    requestId: detail.requestId,
                    turnId: detail.turnId,
                })
                deltaBatchRef.current?.flush()
                // The server stored the kept text as of its last successful send, so this
                // view may hold a chunk it never stored: re-read the history, as `done` does.
                const kept = detail.partial === true && streamingIdRef.current !== null
                const settle = () => { if (kept && isPageFocused()) void hydrateTurnsFromApi() }
                // Workspace R1: a missing/foreign session or an archived/removed workspace
                // cannot be retried from here; explain it without offering Try again.
                // The socket closes for good on those (no reconnect); the panel turns read-only.
                const workspaceMessage = chatWorkspaceErrorMessage(detail.code, t)
                if (workspaceMessage) {
                    attemptRef.current = null
                    failStreamingTurn(workspaceMessage, false, kept)
                    setReportedNotice({ key: workspaceNoticeKey, message: workspaceMessage })
                    settle()
                    return
                }
                if (isLlmRequestSpent(detail) && !['LLM_EXECUTION_UPSTREAM_FAILED', 'LLM_EXECUTION_FINISHED'].includes(detail.code || '')) attemptRef.current = null
                if (attemptRef.current && (!detail.requestId || detail.requestId === attemptRef.current.requestId)) attemptRef.current.llmRetry = detail.llmRetry
                failStreamingTurn(llmRecoveryMessage(detail, t) ?? (message || t('interaction.center.generateFailed')), true, kept)
                // While the hook confirms the request is spent, the notice explains
                // without offering a retry that could race the confirmation.
                if (detail.retryPending) setError(llmRecoveryMessage(detail, t) ?? message, false, true)
                settle()
            },
        },
        token,
        config.basePath,
        llmFeature,
        config.workspaceId,
        chatSelection,
    )

    // Surface the connection state once a real connection has existed — the
    // socket also reports closed→connecting transiently on first mount, which
    // must not flash a "reconnecting" notice.
    const [hasEverConnected, setHasEverConnected] = useState(false)
    useEffect(() => {
        if (socketStatus === 'open') setHasEverConnected(true)
    }, [socketStatus])
    // A workspace close is terminal (no reconnect), so it never reads as reconnecting.
    const isReconnecting = hasEverConnected && socketStatus !== 'open' && !readOnly

    // `turns` gets a new identity on every streamed chunk, so the follow-the-stream
    // effect below must scroll instantly: a 'smooth' scroll restarted many times a
    // second never settles and the log lurches for the whole generation. Smooth is
    // reserved for the one deliberate jump, and even that yields to reduced motion
    // (the global CSS rule in theme.css cannot reach a JS ScrollBehavior).
    const scrollToBottom = (behavior: ScrollBehavior = 'auto') => {
        messagesEndRef.current?.scrollIntoView({ behavior, block: 'end' })
    }

    // Auto-scroll policy: follow the stream only while the reader is already at
    // (or near) the bottom, or right after they send/request something. A reader
    // who scrolled up to re-read must not be yanked down by every delta — they
    // get a floating "new messages" pill instead.
    const panelRef = useRef<HTMLDivElement | null>(null)
    const scrollContainerRef = useRef<HTMLDivElement | null>(null)
    const nearBottomRef = useRef(true)
    const forceScrollRef = useRef(false)
    const [readingFrom, setReadingFrom] = useState<{ count: number; last?: TurnEntry } | null>(null)

    const handleMessagesScroll = () => {
        const el = scrollContainerRef.current
        if (!el) return
        const remaining = el.scrollHeight - el.scrollTop - el.clientHeight
        const nearBottom = remaining <= Math.min(120, el.clientHeight / 5)
        if (nearBottom === nearBottomRef.current) return
        nearBottomRef.current = nearBottom
        const current = turnsRef.current
        setReadingFrom(nearBottom ? null : { count: current.length, last: current[current.length - 1] })
    }

    // Some mobile keyboards shrink only the visual viewport. Keep the bottom
    // controls above the keyboard without changing the app shell or pinch zoom.
    useEffect(() => {
        const panel = panelRef.current
        const viewport = window.visualViewport
        if (!viewport || !panel) return
        const fitViewport = () => {
            const covered = window.innerHeight - viewport.height - viewport.offsetTop
            panel.style.maxHeight = viewport.scale === 1 && covered > 0 ? `calc(100% - ${covered}px)` : ''
        }
        fitViewport()
        viewport.addEventListener('resize', fitViewport)
        viewport.addEventListener('scroll', fitViewport)
        return () => {
            viewport.removeEventListener('resize', fitViewport)
            viewport.removeEventListener('scroll', fitViewport)
        }
    }, [])

    // Keep the last line in view as the composer grows or the viewport shrinks.
    // Only follow resizes for someone who was already following the conversation.
    useEffect(() => {
        const el = scrollContainerRef.current
        if (!el) return
        const observer = new ResizeObserver(() => {
            if (nearBottomRef.current) el.scrollTop = el.scrollHeight
            else handleMessagesScroll()
        })
        observer.observe(el)
        return () => observer.disconnect()
    }, [])

    const jumpToLatest = () => {
        nearBottomRef.current = true
        setReadingFrom(null)
        scrollContainerRef.current?.focus({ preventScroll: true })
        scrollToBottom(scrollBehavior())
    }

    useEffect(() => {
        if (turns.length === 0) return
        if (forceScrollRef.current || nearBottomRef.current) {
            forceScrollRef.current = false
            scrollToBottom()
        }
    }, [turns])

    // Reconcile after a connection opens or the reader returns to this tab.
    const hasPendingTtsJob = voicesEnabled && turns.some(hasNonTerminalTtsJob)
    const lastPresenceRef = useRef({ socketStatus: 'closed' as typeof socketStatus, pageFocused })
    useEffect(() => {
        const previous = lastPresenceRef.current
        lastPresenceRef.current = { socketStatus, pageFocused }
        const resumed = pageFocused && !previous.pageFocused
        const connected = pageFocused && socketStatus === 'open' && previous.socketStatus !== 'open'
        if (resumed && recoveryRef.current) recoveryRef.current.until = Date.now() + 30_000
        if (resumed || (connected && (!initialHistoryLoaded || hasEverConnected))) void hydrateTurnsFromApi()
        if (resumed && hasPendingTtsJob) void pollNonTerminalTtsJobs()
    }, [hasPendingTtsJob, hydrateTurnsFromApi, pageFocused, pollNonTerminalTtsJobs, socketStatus, initialHistoryLoaded, hasEverConnected])

    // Hydrate once on mount over REST (e.g. right after leaving a voice call) so
    // saved call turns and audio appear immediately without waiting for WS open.
    useEffect(() => {
        if (initialHistoryLoaded || !isAuthenticated || Number.isNaN(sessionId) || !sessionActive) return
        void hydrateTurnsFromApi()
    }, [hydrateTurnsFromApi, initialHistoryLoaded, isAuthenticated, sessionActive, sessionId])

    // When a turn is still streaming from a foreign source (such as a voice call
    // that is finishing its post-end truncation), poll briefly until it settles.
    const hasForeignStreamingTurn = !isLoading && turns.some((turn) => Boolean(turn.isStreaming))
    useEffect(() => {
        if (!pageFocused || !hasForeignStreamingTurn) return
        const startedAt = Date.now()
        const timer = window.setInterval(() => {
            if (!isPageFocused() || Date.now() - startedAt > 15_000) return
            void hydrateTurnsFromApi()
        }, 2_500)
        return () => window.clearInterval(timer)
    }, [hasForeignStreamingTurn, hydrateTurnsFromApi, pageFocused])

    // Reconnect may race the server's interrupted-turn commit. Re-read briefly,
    // without replaying the chat or replacing visible partial text with a spinner.
    useEffect(() => {
        if (!pageFocused) return
        const timer = window.setInterval(() => {
            if (!isPageFocused() || !recoveryRef.current) return
            if (Date.now() > recoveryRef.current.until) {
                console.warn('text_stream_recovery_failed', { requestId: recoveryRef.current.requestId, surface: 'chat' })
                recoveryRef.current = null
                return
            }
            void hydrateTurnsFromApi()
        }, 2_000)
        return () => window.clearInterval(timer)
    }, [hydrateTurnsFromApi, pageFocused])

    // The parent-seeded turns render before the first hydration, so attach
    // roster portraits to them once at mount (both callbacks are stable).
    useEffect(() => {
        if (!speakerRosterRef.current?.length) return
        setTurnState(resolveTurnIdentities(turnsRef.current))
    }, [resolveTurnIdentities, setTurnState])

    // Depend on the derived boolean, not on `turns`: the array is replaced on every
    // streamed chunk, so an interval keyed on it was cleared and recreated many times
    // a second and never reached its 3s tick — precisely during the stream the poller
    // exists to recover from. The callback reads the latest turns through a ref.
    // Scene images poll on their own (useChatImages), while the page is visible.
    useEffect(() => {
        if (!pageFocused || !hasPendingTtsJob) return
        const timer = window.setInterval(() => {
            if (!isPageFocused()) return
            void pollNonTerminalTtsJobs()
        }, 3_000)
        return () => window.clearInterval(timer)
    }, [hasPendingTtsJob, pageFocused, pollNonTerminalTtsJobs])

    useEffect(() => {
        const recover = () => {
            if (isPageFocused()) void hydrateTurnsFromApi()
        }
        window.addEventListener('online', recover)
        return () => {
            window.removeEventListener('online', recover)
        }
    }, [hydrateTurnsFromApi])

    // Check if we can generate an AI response (last message is from user)
    const isMutatingTurns = isDeletingTurn || isClearingTurns || isSwitchingVersion
    const canGenerateResponse = turns.length > 0 && turns[turns.length - 1].type === 'user' && !isLoading && !isMutatingTurns

    // The transcript shows what the model sees: inactive versions and unsaved
    // replies collapse, except the text a failed or stopped reply kept, shown
    // marked incomplete. Only the latest reply can be regenerated or switched —
    // every later turn was written against the reply an older message kept.
    const transcript = useMemo(() => transcriptItems(turns), [turns])
    const tail = turns[turns.length - 1] as ExtendedTurnEntry | undefined
    // Background refreshes (audio, images, metadata) are not new messages.
    const hasNewBelow = readingFrom && (turns.length > readingFrom.count ||
        ((readingFrom.last?.isStreaming || tail?.isStreaming) && tail?.content !== readingFrom.last?.content))
    const tailIsUnsaved = isUnsavedReply(tail)
    // A greeting answers no player message (no latest exchange), so there is
    // nothing to regenerate it from. A failed tail offers its own retry.
    const latestShown = latestExchangeReply(turns).shown
    const latestReplyId = latestShown && !latestShown.isStreaming && !tailIsUnsaved ? latestShown.id : undefined
    // A failed request is explained where its reply would be; the banner keeps the rest.
    const inlineError = errorState?.generation && (tailIsUnsaved || tail?.type === 'user') ? errorState : null
    const bannerError = inlineError ? null : errorState
    // A 1:1 chat's single character speaks every reply: its portrait replaces the
    // GM glyph and its speech skips the repeated per-segment name.
    const aiSpeaker = useMemo(() => {
        const solo = config.kind === 'character' && speakerRoster?.length === 1 ? speakerRoster[0] : undefined
        return solo ? { id: solo.speaker_id, name: solo.name, imageUrl: solo.image_url } : undefined
    }, [config.kind, speakerRoster])

    const handleReset = () => {
        if (isLoading || turnsRef.current.length === 0 || isMutatingTurns) return
        setResetConfirmOpen(true)
    }

    const confirmReset = async () => {
        if (isClearingTurns) return
        const previousTurns = turnsRef.current
        setIsClearingTurns(true)
        setTurnState([])
        setError(null)
        try {
            const storedTurns = await config.clearMessages(sessionId)
            adoptProjection(storedTurns)
        } catch (error) {
            console.error('Failed to clear turns:', error)
            setTurnState(previousTurns)
            const conflictMsg = (typeof ApiError === 'function' && error instanceof ApiError && error.status === 409 && error.message)
                ? error.message
                : (error !== null && typeof error === 'object' && 'status' in error && error.status === 409 && 'message' in error && typeof error.message === 'string')
                    ? error.message
                    : ''
            setError(conflictMsg || t('interaction.center.clearFailed'))
        } finally {
            setIsClearingTurns(false)
            setResetConfirmOpen(false)
        }
    }

    const composerRef = useRef<HTMLTextAreaElement | null>(null)
    const handleForwardOptionClick = useCallback((message: string) => {
        setInput(message)
        composerRef.current?.focus()
    }, [])

    // Request (or retry) TTS narration for a finished GM turn. Optimistically marks
    // the turn pending so the speaker control shows a spinner before the first
    // `tts_job` frame arrives; the WS frames then drive the real lifecycle.
    const handleRequestNarration = useCallback((assistantMessageId?: number, turnId?: string) => {
        if (!isVoicesFeatureEnabled() || !assistantMessageId || !turnId || narrationBlocked) return
        const targetTurn = turnsRef.current.find((t) => t.assistantMessageId === assistantMessageId || t.turnId === turnId)
        if (isCallReply(targetTurn)) return
        if (!isAuthenticated) {
            openLoginModal()
            return
        }
        if (socketStatus !== 'open') {
            setNarrationError(assistantMessageId, t('interaction.center.narrationUnavailable'))
            return
        }
        // A retry supersedes the warning for this message only.
        setErrorState(current => current?.narrationId === assistantMessageId ? null : current)
        setNarrationRequested(true)
        const requestId = generateUUID()
        sendTts(assistantMessageId, turnId, requestId)
        let changed = false
        const next = turnsRef.current.map((t) => {
            const entry = t as ExtendedTurnEntry
            const matches = entry.assistantMessageId === assistantMessageId || entry.turnId === turnId
            if (!matches || entry.ttsUrl || hasNonTerminalTtsJob(entry)) return t
            changed = true
            // The old terminal job cannot acknowledge a new quote. Keeping its
            // ID would poll the failed request and block cancellation of this one.
            return { ...entry, ttsJobId: undefined, ttsStatusUrl: undefined, ttsResultUrl: undefined,
                ttsStatus: 'pending' as const, ttsError: undefined }
        })
        if (changed) setTurnState(next)
        // Arm the ack watchdog: if no tts_job/tts_failed frame names this message
        // within the window, roll the optimistic `pending` back to idle.
        const watchdogs = ttsWatchdogsRef.current
        const existing = watchdogs.get(assistantMessageId)
        if (existing) window.clearTimeout(existing.timer)
        const timer = window.setTimeout(() => dismissNarration(assistantMessageId, requestId), TTS_PENDING_WATCHDOG_MS)
        watchdogs.set(assistantMessageId, { requestId, timer })
    }, [dismissNarration, isAuthenticated, narrationBlocked, openLoginModal, sendTts, setNarrationError, setTurnState, socketStatus, t])

    // A clip refused with `attestation_required` (D26): open the prompt, then
    // request that clip once more if the user attested.
    const attestation = useAttestation()
    const requestNarrationRef = useRef(handleRequestNarration)
    useEffect(() => {
        requestNarrationRef.current = handleRequestNarration
    }, [handleRequestNarration])
    const handleAttestNarration = useCallback((assistantMessageId?: number, turnId?: string) => {
        if (!isVoicesFeatureEnabled() || !attestation) return
        void attestation.requestAttestation().then((attested) => {
            if (attested && mountedRef.current) requestNarrationRef.current(assistantMessageId, turnId)
        })
    }, [attestation])

    // Put the targeted AI turn into a clean streaming state and request a
    // generation over the socket. `history` is everything before that AI turn.
    // `resume` resends an unsettled request under its own ID and frame.
    const startGeneration = (history: TurnEntry[], aiTurn: ExtendedTurnEntry,
        resume?: ChatAttempt, target?: AdventureChatSocketErrorDetail['llmRetry'], draftImage?: ChatImageChoice) => {
        if (Number.isNaN(sessionId)) {
            setError(t('interaction.center.invalidSession'))
            setIsLoading(false)
            return
        }

        deltaBatchRef.current?.cancel()
        recoveryRef.current = null
        streamingIdRef.current = aiTurn.id
        jsonPreviewRef.current = null
        rosterRef.current = { map: seededRosterMap(), narrator: null }

        const requestId = resume?.requestId ?? generateUUID()
        const precedingUser = [...history].reverse().find((turn) => turn.type === 'user')
        const streamingTurns = turnsRef.current.map((t) =>
            t.id === aiTurn.id
                ? {
                    ...(t as ExtendedTurnEntry),
                    isStreaming: true,
                    metadata: { ...t.metadata, request_id: requestId, interrupted: false, error_category: undefined },
                    content: '',
                    forwardOptions: undefined,
                    segments: undefined,
                    narratorIdentity: undefined,
                    imagePrompt: undefined,
                    imageGenerations: undefined,
                    assistantMessageId: undefined,
                    turnId: undefined,
                    ...RESET_TTS_FIELDS,
                }
                : !resume && t.id === precedingUser?.id ? { ...t, metadata: { ...t.metadata, request_id: requestId } } : t
        )
        setTurnState(streamingTurns)

        // The server owns the durable history and prompt construction. A chat
        // request carries the latest input and, for a retry, its durable id.
        // Sending stored text as new input would append a duplicate user row.
        // A resumed request resends its original frame so the server recognizes it.
        const content = resume ? resume.content : precedingUser?.content.trim()
        if (!content) {
            failStreamingTurn(t('interaction.center.generateFailed'))
            return
        }
        const existingUserMessageId = resume ? resume.existingUserMessageId : storedMessageId(precedingUser)
        // A resumed request keeps the image choice it was first sent with.
        const image = resume ? resume.image : draftImage ?? imageRequest
        const narration = resume ? resume.narration
            : autoNarrate && approvedAuto && creditBalance.included_available > 0
                ? { maximum: autoCost, scope: narrationScope } : undefined
        attemptRef.current = { requestId, content, existingUserMessageId, aiTurnId: aiTurn.id, narration,
            accountKey: authSession.getSnapshot().accountKey, sessionKey: JSON.stringify([config.basePath, sessionId]),
            ...(target ? { target } : {}), ...(image ? { image } : {}) }
        if (resume && target) {
            if (image) sendChat(content, requestId, existingUserMessageId, target, true, image)
            else sendChat(content, requestId, existingUserMessageId, target, true)
        } else if (image) sendChat(content, requestId, existingUserMessageId, undefined, false, image)
        else if (existingUserMessageId !== undefined) sendChat(content, requestId, existingUserMessageId)
        else sendChat(content, requestId)
        armGenerationWatchdog()
    }

    // Ref mirror so stable callbacks (regenerate) always invoke the latest
    // closure without depending on its (render-scoped) identity.
    const startGenerationRef = useRef(startGeneration)
    useEffect(() => {
        startGenerationRef.current = startGeneration
    })

    // Answer the latest player message again as a new version. Nothing is
    // deleted: the server keeps every earlier reply, builds the model's history
    // up to the player message, and makes the new reply the active version only
    // once it completes — a failed or stopped one leaves the current reply in
    // place. The list comes from a fresh projection so a request still running
    // elsewhere is seen before another starts.
    const regenerateLatestReply = async () => {
        if (streamingIdRef.current || regeneratingRef.current) return
        const fence = { stopped: false }
        regeneratingRef.current = fence
        setIsLoading(true)
        setError(null)
        try {
            let list: TurnEntry[]
            try {
                list = adoptServerTurns(await config.loadTurns(sessionId))
            } catch (err) {
                console.error('Failed to read the conversation before regenerating:', err)
                setIsLoading(false)
                setError(t('interaction.center.regenerateFailed'))
                return
            }
            const userIndex = lastUserIndex(list)
            if (fence.stopped || userIndex < 0) {
                setIsLoading(false)
                return
            }
            if (list.slice(userIndex + 1).some((turn) => turn.isStreaming)) {
                setIsLoading(false)
                setError(t('llmProfiles.recovery.LLM_EXECUTION_IN_PROGRESS'), true)
                return
            }
            const aiTurn: ExtendedTurnEntry = { id: generateUUID(), type: 'ai', content: '', timestamp: new Date().toISOString(), isStreaming: true }
            const next = [...list, aiTurn]
            forceScrollRef.current = true
            setTurnState(next)
            startGenerationRef.current(list, aiTurn)
        } finally {
            if (regeneratingRef.current === fence) regeneratingRef.current = null
        }
    }

    // Show (and send to the model) another stored version of the latest reply.
    // The switch is optimistic; the server's projection then confirms it.
    const switchingVersionRef = useRef(false)
    const selectReplyVersion = async (turnId: string) => {
        if (streamingIdRef.current || regeneratingRef.current || switchingVersionRef.current || isDeletingTurn || isClearingTurns) return
        const previousTurns = turnsRef.current
        const start = lastUserIndex(previousTurns)
        const target = previousTurns.find((turn) => turn.id === turnId)
        const messageId = storedMessageId(target)
        if (!target || messageId === undefined || start < 0 || previousTurns.indexOf(target) < start) return
        setTurnState(previousTurns.map((turn, index) => index > start && turn.type === 'ai' && !turn.isStreaming && !isUnsavedReply(turn)
            ? withVersionState(turn, turn.id !== turnId) : turn))
        switchingVersionRef.current = true
        setIsSwitchingVersion(true)
        setError(null)
        try {
            adoptServerTurns(await config.selectReply(sessionId, messageId))
        } catch (error) {
            console.error('Failed to switch reply version:', error)
            setTurnState(previousTurns)
            setError(t('interaction.center.versionFailed'))
        } finally {
            switchingVersionRef.current = false
            setIsSwitchingVersion(false)
        }
    }
    const selectReplyVersionRef = useRef(selectReplyVersion)
    useEffect(() => {
        selectReplyVersionRef.current = selectReplyVersion
    })
    const handleSelectVersion = useCallback((turnId: string) => {
        void selectReplyVersionRef.current(turnId)
    }, [])

    const handleDeleteTurn = useCallback((turnId: string) => {
        if (isMutatingTurns) return
        const target = turnsRef.current.find((turn) => turn.id === turnId)
        if (target) setPendingDeleteTurn(target)
    }, [isMutatingTurns])

    const confirmDeleteTurn = async () => {
        if (!pendingDeleteTurn || isDeletingTurn) return
        const previousTurns = turnsRef.current
        const target = previousTurns.find((turn) => turn.id === pendingDeleteTurn.id)
        if (!target) {
            setPendingDeleteTurn(null)
            return
        }

        setIsDeletingTurn(true)
        try {
            const updatedTurns = previousTurns.filter((turn) => turn.id !== pendingDeleteTurn.id)
            setTurnState(updatedTurns)
            setError(null)

            const messageId = storedMessageId(target)
            if (messageId) {
                const storedTurns = await config.deleteMessage(sessionId, messageId)
                adoptProjection(storedTurns)
            }
        } catch (error) {
            console.error('Failed to delete turn:', error)
            setTurnState(previousTurns)
            const conflictMsg = (typeof ApiError === 'function' && error instanceof ApiError && error.status === 409 && error.message)
                ? error.message
                : (error !== null && typeof error === 'object' && 'status' in error && error.status === 409 && 'message' in error && typeof error.message === 'string')
                    ? error.message
                    : ''
            setError(conflictMsg || t('interaction.center.deleteFailed'))
        } finally {
            setIsDeletingTurn(false)
            setPendingDeleteTurn(null)
        }
    }

    // Stable per-turn delete-confirmation callbacks (memoized ChatTurn props).
    const confirmDeleteTurnRef = useRef(confirmDeleteTurn)
    useEffect(() => {
        confirmDeleteTurnRef.current = confirmDeleteTurn
    })
    const handleConfirmDeleteTurn = useCallback(() => {
        void confirmDeleteTurnRef.current()
    }, [])
    const handleCancelDeleteTurn = useCallback(() => setPendingDeleteTurn(null), [])
    const handleOpenCallTranscript = useCallback((voiceSessionId: string) => {
        window.location.hash = buildCallTranscriptHash(voiceSessionId)
    }, [])

    const handleEditTurn = useCallback(async (turnId: string, newContent: string) => {
        const previousTurns = turnsRef.current
        const updatedTurns = turnsRef.current.map((turn) => {
            if (turn.id !== turnId) return turn
            const edited = { ...turn, content: newContent, timestamp: new Date().toISOString() }
            // Drop narration of the prior assistant text so stale audio is never
            // replayed while the stored edit is in flight. Scene images stay: they
            // belong to the message, not to its wording.
            return turn.type === 'ai' ? { ...edited, segments: undefined, ...RESET_TTS_FIELDS } : edited
        })
        setTurnState(updatedTurns)
        const target = previousTurns.find((turn) => turn.id === turnId)
        const messageId = storedMessageId(target)
        if (!messageId) return
        try {
            const storedTurns = await config.updateMessage(sessionId, messageId, newContent)
            adoptProjection(storedTurns)
        } catch (error) {
            console.error('Failed to edit turn:', error)
            setTurnState(previousTurns)
            // A reply that failed or was stopped is not part of the conversation and cannot be edited.
            const notCompleted = error instanceof ApiError && error.code === 'CHAT_MESSAGE_NOT_COMPLETED'
            setError(t(notCompleted ? 'interaction.center.editNotCompleted' : 'interaction.center.editFailed'))
        }
    }, [adoptProjection, config, sessionId, setError, setTurnState, t])

    // Scene-image actions reach the memoized turns through context. A personal
    // (BYOK) profile asks for the provider key once per tab, then generates.
    const [imageKeyPrompt, setImageKeyPrompt] = useState<(ChatImageKeyRequest & { messageId: number }) | null>(null)
    // The image whose prompt, model and metadata are open; it follows the live job (status, assets).
    const [imageDetails, setImageDetails] = useState<{ messageId: number; jobId?: string; prompt?: string; retry?: ChatImageRegenerateOptions; inspectOnly?: boolean } | null>(null)
    const detailsGeneration = imageDetails
        ? chatImages.views.get(imageDetails.messageId)?.generations.find(generation => generation.job_id === imageDetails.jobId) ?? null
        : null
    const canGenerateImages = config.showImages && !readOnly && isAuthenticated && sessionActive && socketCapabilities?.chat_images !== false
    const manualProfile = sceneProfile(imageProfiles.profiles, prepared?.profileId ?? imageSettings.profileId, imageProfiles.defaultId)
    const reviewScene = useCallback((messageId: number, retry?: ChatImageRegenerateOptions) => {
        const turn = turnsRef.current.find(turn => turn.assistantMessageId === messageId)
        setImageDetails({ messageId, prompt: retry?.prompt ?? turn?.imagePrompt, jobId: retry?.sourceJobId, retry })
    }, [setImageDetails])
    const runQuickScene = useQuickScene({
        api: config.api, profile: manualProfile, balance: creditBalance, sessionId, workspaceId: config.workspaceId,
        enabled: canGenerateImages && !imageSaving && !creditUnavailable && !imageProfiles.stale,
        visualRevision: roomImages?.revision, generate: regenerateImage, review: reviewScene,
    })
    const imageActions = useMemo<ChatImageActions>(() => ({
        canGenerate: canGenerateImages,
        canCompose: config.kind === 'character',
        regenerate: (messageId, options) => {
            if (options?.offeringRevision) {
                void runQuickScene(messageId, options)
                return
            }
            if (options?.provider && !providerKeyVault.has(imageKeyEndpoint(options.provider))) {
                setImageKeyPrompt({ messageId, provider: options.provider, imageProfileId: options.imageProfileId, options })
                return
            }
            void regenerateImage(messageId, options)
        },
        select: selectImage,
        addKeyAndGenerate: (messageId, request) => {
            if (providerKeyVault.has(imageKeyEndpoint(request.provider))) {
                void regenerateImage(messageId, request.options ?? { imageProfileId: request.imageProfileId ?? undefined, provider: request.provider })
                return
            }
            setImageKeyPrompt({ messageId, ...request })
        },
        openDetails: (messageId, jobId, inspectOnly) => setImageDetails({ messageId, jobId, inspectOnly }),
        recover: messageId => { void recoverImage(messageId) },
        openScene: reviewScene,
        prepare: (source, failure) => quickSceneOptions({
            profile: manualProfile, balance: creditBalance, source, failure, selection: roomImages,
            allowed: canGenerateImages, allowReferences: config.kind === 'character',
            saving: imageSaving, stale: imageProfiles.stale, failed: creditUnavailable,
        }),
    }), [canGenerateImages, regenerateImage, recoverImage, selectImage, config.kind, manualProfile, creditBalance,
        creditUnavailable, imageSaving, imageProfiles.stale, roomImages, reviewScene, runQuickScene, setImageDetails, setImageKeyPrompt])
    // The composer's toggle and model chip: hidden where new turns cannot carry an image choice.
    const showImageControl = config.showImages && isAuthenticated && !readOnly && !imageProfiles.unavailable
        && socketCapabilities?.chat_images !== false
    const { saving: imageModelSaving, setEnabled: setImagesEnabled, setProfileId: storeImageProfileId } = imageSettings
    const imagesEnabled = imageSettings.enabled
    const imageProfileId = prepared?.profileId ?? imageSettings.profileId
    const imageStatus = !showImageControl ? undefined : !imagesEnabled ? 'off'
        : imageProfiles.failed ? 'failed'
        : imageProfiles.loaded && !composerImageChoice?.image_profile_id && !imageProfiles.defaultId ? 'unavailable' : 'on'
    // The chat's image model is stored with the chat. A refusal is said here; the control already shows the previous model again.
    const setImageProfileId = useCallback((profileId: string | null) => {
        setPrepared(undefined)
        storeImageProfileId(profileId).catch((error: unknown) => {
            if (!mountedRef.current) return
            const code = error instanceof ApiError ? error.code : undefined
            setError(code ? t('aiModels.image.notSaved', { reason: t(`aiModels.image.reason.${code}`, { defaultValue: t('aiModels.image.reason.other') }) })
                : t('aiModels.image.notSavedOffline'))
        })
    }, [storeImageProfileId, setError, t])
    const imageControl = useMemo(() => (showImageControl ? (
        <ChatImageControl
            forCharacterScene={config.kind === 'character'}
            enabled={imagesEnabled}
            profileId={imageProfileId}
            profiles={imageProfiles.profiles}
            known={imageProfiles.known}
            defaultId={imageProfiles.defaultId}
            follows={imageProfiles.follows}
            problem={imageProfiles.problem}
            loading={imageProfiles.loading}
            failed={imageProfiles.failed}
            saving={imageModelSaving}
            onToggle={() => setImagesEnabled(!imagesEnabled)}
            onSelectProfile={setImageProfileId}
            onRetry={imageProfiles.reload}
        />
    ) : undefined), [showImageControl, config.kind, imagesEnabled, imageProfileId, imageModelSaving, imageProfiles.profiles, imageProfiles.known, imageProfiles.defaultId,
        imageProfiles.follows, imageProfiles.problem, imageProfiles.loading, imageProfiles.failed, imageProfiles.reload, setImagesEnabled, setImageProfileId])
    const submitImageKey = (key: string) => {
        const prompt = imageKeyPrompt
        if (!prompt) return
        // Throws the session's key errors back to the dialog, which shows them.
        providerKeyVault.remember(imageKeyEndpoint(prompt.provider), key)
        setImageKeyPrompt(null)
        void regenerateImage(prompt.messageId, prompt.options ?? { imageProfileId: prompt.imageProfileId ?? undefined, provider: prompt.provider })
    }

    const handleGenerateResponse = () => {
        if (!canGenerateResponse) return
        if (!isAuthenticated) {
            openLoginModal()
            return
        }

        const aiTurn: ExtendedTurnEntry = {
            id: generateUUID(),
            type: 'ai',
            content: '',
            timestamp: new Date().toISOString(),
            isStreaming: false,
            forwardOptions: undefined,
            segments: undefined,
        }
        const newTurns = [...turns, aiTurn]
        forceScrollRef.current = true
        setTurnState(newTurns)
        setIsLoading(true)
        setError(null)
        startGeneration(newTurns.slice(0, -1), aiTurn)
    }

    // Before anything new runs, read what the server committed for the tail's
    // request, including after a reload. Returns true when that settled the
    // retry: the result was recovered or adopted, the request is still running,
    // or the retry has to stop. False means the request is spent (failed or
    // stopped) or unknown, and the caller starts a fresh reply in its place.
    const resumeUnsettledAttempt = async (last: ExtendedTurnEntry): Promise<boolean> => {
        const active = attemptRef.current
        const attempt = active && (last.id === active.aiTurnId || last.metadata?.request_id === active.requestId) ? active : null
        const basePath = config.basePath
        const requestId = attempt?.requestId ?? last.metadata?.request_id
        if (basePath !== 'adventure-sessions' && basePath !== 'character-chats') return false
        if (typeof requestId !== 'string') return false
        const owner = authSession.getSnapshot()
        const sessionKey = JSON.stringify([basePath, sessionId])
        if (attempt && (attempt.accountKey !== owner.accountKey || attempt.sessionKey !== sessionKey)) {
            setError(t('llmProfiles.recovery.LLM_EXECUTION_INTENT_CHANGED'))
            return true
        }
        if (turnsRef.current[turnsRef.current.length - 1]?.id !== last.id) {
            setError(t('llmProfiles.recovery.LLM_EXECUTION_INTENT_CHANGED'))
            return true
        }
        // The hook already confirmed this request ended without a result.
        if (attempt?.llmRetry) return false
        // Resend the same request in the same slot; the server recovers it
        // instead of running it again.
        const begin = (original: ChatAttempt, target?: AdventureChatSocketErrorDetail['llmRetry']) => {
            const index = turnsRef.current.findIndex(turn => turn.id === last.id)
            if (index !== turnsRef.current.length - 1 || index < 0) { setIsLoading(false); return }
            const response: ExtendedTurnEntry = { ...last, isStreaming: true }
            const updated = [...turnsRef.current.slice(0, index), response]
            setTurnState(updated)
            setIsLoading(true)
            setError(null)
            forceScrollRef.current = true
            startGenerationRef.current(updated.slice(0, -1), response, original, target)
        }
        retryLookupRef.current?.abort()
        const controller = new AbortController()
        retryLookupRef.current = controller
        setIsLoading(true)
        try {
            const state = await config.api.reconcileChatTurn(basePath, sessionId, requestId, controller.signal)
            if (controller.signal.aborted || !mountedRef.current || !authSession.isCurrent(owner) || !sessionActiveRef.current) return true
            setIsLoading(false)
            if (state.status === 'completed') {
                attemptRef.current = null
                void hydrateTurnsFromApi()
                return true
            }
            if (state.status === 'failed' || state.status === 'cancelled') return false
            if (!state.recovery_required) {
                recoveryRef.current = { requestId, until: Date.now() + 30_000 }
                setError(t('llmProfiles.recovery.LLM_EXECUTION_IN_PROGRESS'), true)
                void hydrateTurnsFromApi()
                return true
            }
            const command = state.dispatch
            if (!command || attempt && (command.content !== attempt.content || (command.existing_user_message_id ?? undefined) !== attempt.existingUserMessageId)) {
                setError(t('llmProfiles.recovery.LLM_EXECUTION_INTENT_CHANGED'))
                return true
            }
            begin({ requestId, content: command.content, existingUserMessageId: command.existing_user_message_id ?? undefined,
                aiTurnId: last.id, accountKey: owner.accountKey, sessionKey, target: command.llm }, command.llm)
            return true
        } catch (error) {
            if (controller.signal.aborted || !mountedRef.current || !authSession.isCurrent(owner) || !sessionActiveRef.current) return true
            setIsLoading(false)
            if ((error as { code?: unknown })?.code === 'LLM_EXECUTION_NOT_FOUND' && attempt) {
                // No admitted command exists. Resend only the exact unsatisfied frame.
                begin(attempt, attempt.target)
                return true
            }
            // The record can't be proven (edited, deleted, or unreadable). A fresh
            // reply re-reads the conversation and refuses while a row is in flight.
            return false
        } finally {
            if (retryLookupRef.current === controller) retryLookupRef.current = null
        }
    }

    // Regenerate the latest reply, or Try again on the attempt at the tail. An
    // unsettled request (dropped mid-stream, still running) is recovered by its
    // own ID so it never runs twice; otherwise a new version is written.
    const replaceLatestReply = async (turnId: string) => {
        if (streamingIdRef.current || regeneratingRef.current || retryLookupRef.current) return
        if (!isAuthenticated) {
            openLoginModal()
            return
        }
        const list = turnsRef.current
        const tail = list[list.length - 1] as ExtendedTurnEntry | undefined
        if (tail?.id === turnId && tail.type === 'ai') {
            const attempt = attemptRef.current
            const unsettled = isUnsavedReply(tail) || tail.isStreaming
                || (attempt !== null && attempt.requestId === tail.metadata?.request_id)
            if (unsettled && await resumeUnsettledAttempt(tail)) return
        } else if (latestExchangeReply(list).shown?.id !== turnId) return
        await regenerateLatestReply()
    }
    const replaceLatestReplyRef = useRef(replaceLatestReply)
    useEffect(() => {
        replaceLatestReplyRef.current = replaceLatestReply
    })
    const handleRegenerateResponse = useCallback((turnId: string) => {
        void replaceLatestReplyRef.current(turnId)
    }, [])

    // Try again from the tail: answer a trailing player message, or replace the
    // trailing reply (unsaved notice, or the banner after a failed request).
    const handleRetryGeneration = () => {
        if (isLoading || isMutatingTurns) return
        const last = turnsRef.current[turnsRef.current.length - 1]
        if (!last) return
        setError(null)
        if (last.type === 'user') handleGenerateResponse()
        else if (last.type === 'ai') void replaceLatestReply(last.id)
    }

    const submitMessage = (userInput: string, draftImage?: ChatImageChoice) => {
        const userTurn: TurnEntry = {
            id: generateUUID(),
            type: 'user',
            content: userInput,
            timestamp: new Date().toISOString(),
        }

        const aiTurn: ExtendedTurnEntry = {
            id: generateUUID(), type: 'ai', content: '', timestamp: new Date().toISOString(),
            isStreaming: false, forwardOptions: undefined, segments: undefined,
        }
        const newTurns = [...turns, userTurn, aiTurn]

        forceScrollRef.current = true
        setTurnState(newTurns)
        setInput('')
        setIsLoading(true)
        setError(null)
        startGeneration(newTurns.slice(0, -1), aiTurn, undefined, undefined, draftImage)
    }

    // The socket hook's effect runs first, so the first message can queue on the
    // newly created socket without waiting for a second click or an open event.
    const submitMessageRef = useRef(submitMessage)
    useEffect(() => { submitMessageRef.current = submitMessage })
    useEffect(() => {
        const first = firstMessageRef.current
        if (!first || Number.isNaN(sessionId)) return
        firstMessageRef.current = null
        submitMessageRef.current(first.content, first.image)
        if (first.omitted) setError(t('charaStudio.labels.omitted'))
    }, [createdSessionId, sessionId, t, setError])

    const sendTyped = () => {
        if (!input.trim() || isLoading || isMutatingTurns || creatingSessionRef.current) return
        const content = input.trim()
        if (!Number.isNaN(sessionId)) { submitMessage(content); return }
        if (!ensureSession) { setError(t('interaction.center.invalidSession')); return }
        const fence = { stopped: false }
        creatingSessionRef.current = fence
        setIsLoading(true)
        setError(null)
        void ensureSession().then(async id => {
            if (!mountedRef.current || fence.stopped) return
            if (!Number.isSafeInteger(id) || id < 1) throw new Error('Invalid session id')
            let firstImage = !prepared && imageSettings.profileId && !imageRequest?.subjects ? imageRequest : undefined
            if (config.kind === 'character' && (prepared?.subjects.length || requestedImage?.generate)) {
                // A new room's model store may still be hydrating on its first render.
                // Freeze only the approved draft price and recheck the pinned files.
                firstImage = { generate: false }
                try {
                    const verified = await config.api.getCharacterChatImages(id)
                    if (!mountedRef.current || fence.stopped) return
                    setDraftVisual(verified)
                    if (imageRequest?.generate && verified.automatic_references && imageRequest.reference_limit &&
                        sameSceneReferences(roomImages, verified)) {
                        firstImage = { ...imageRequest,
                            subjects: verified.references.map(ref => ({ card_id: ref.card_id, revision: verified.revision })) }
                    }
                } catch {
                    if (!mountedRef.current || fence.stopped) return
                }
            }
            firstMessageRef.current = { content, image: firstImage,
                omitted: config.kind === 'character' && !!requestedImage?.generate && firstImage?.generate === false }
            // Before the chat's first render: the first turn then already runs on the model picked for the draft.
            if (chatRef && chatRef.sessionId === null) adoptDraftModels(chatRef, id)
            setCreatedSessionId(id)
        }).catch((error: unknown) => {
            if (mountedRef.current && !fence.stopped) {
                setIsLoading(false)
                setError(t(isSessionPersonaError(error) ? 'ui.personaPicker.invalidPersona' : 'interaction.center.generateFailed'))
            }
        }).finally(() => {
            if (creatingSessionRef.current === fence) creatingSessionRef.current = null
        })
    }
    const sendTypedRef = useRef(sendTyped)
    useEffect(() => { sendTypedRef.current = sendTyped })

    const handleSubmit = () => {
        if (!input.trim() || isLoading || isMutatingTurns || creatingSessionRef.current || keyGate.waiting) return
        if (!isAuthenticated) { openLoginModal(); return }
        // A model on the player's own key whose key is not held: it is asked in the bar above the composer
        // first, and the message stays typed until it is entered.
        const ready = keyGate.ensure()
        if (ready === true) { sendTyped(); return }
        void ready.then(go => { if (go && mountedRef.current) sendTypedRef.current() })
    }

    const handleStop = () => {
        if (!stopArmedRef.current) return
        if (creatingSessionRef.current) {
            creatingSessionRef.current.stopped = true
            setIsLoading(false)
            return
        }
        if (retryLookupRef.current) {
            retryLookupRef.current.abort(); retryLookupRef.current = null; setIsLoading(false)
            return
        }
        // A regeneration still syncing/deleting has sent nothing yet: it checks
        // this flag before its request goes out.
        if (regeneratingRef.current) {
            regeneratingRef.current.stopped = true
            return
        }
        deltaBatchRef.current?.flush()
        cancel()
        // With no open socket the cancel can't reach the server and no `done`
        // will ever arrive for this stream — recover the composer right away
        // instead of leaving the user to wait out the generation watchdog.
        if (socketStatus !== 'open' && streamingIdRef.current) {
            failStreamingTurn(t('interaction.center.generateFailed'))
        }
    }

    return (
        <ChatImageActionsContext.Provider value={imageActions}>
        <div ref={panelRef} className="flex h-full min-w-0 flex-col bg-ink-800 [container-type:size]">
            {/* Polite live region: announces each completed AI turn once to screen readers. */}
            <div className="sr-only" aria-live="polite" aria-atomic="true">
                {liveAnnouncement}
            </div>
            {bannerError && (
                <div role="alert" className="mx-4 mt-3 flex items-center justify-between gap-3 rounded-md border border-blood-500/30 bg-blood-500/10 px-4 py-2 text-[14px] text-blood-500">
                    <span>{bannerError.message}</span>
                    <div className="flex shrink-0 items-center gap-2">
                        {bannerError.retryable && !isLoading && !isMutatingTurns && turns.length > 0 && (
                            <Button
                                size="sm"
                                variant="primary"
                                iconLeft={<RotateCcw size={13} />}
                                onClick={handleRetryGeneration}
                            >
                                {t('interaction.center.retry')}
                            </Button>
                        )}
                        <IconButton
                            label={t('interaction.center.closeError')}
                            size="sm"
                            tone="danger"
                            onClick={() => setError(null)}
                        >
                            <X size={16} strokeWidth={1.75} />
                        </IconButton>
                    </div>
                </div>
            )}
            <div className="relative flex min-h-0 flex-1 flex-col">
            {!readOnly && turns.length > 0 && (
                <button
                    type="button"
                    className="absolute left-3 top-2 z-10 rounded-md bg-ink-600 font-ui text-sm text-fg shadow-md not-focus:sr-only focus:px-4 focus:py-2"
                    onClick={() => composerRef.current?.focus()}
                >
                    {t('interaction.center.skipToComposer')}
                </button>
            )}
            <div
                ref={scrollContainerRef}
                onScroll={handleMessagesScroll}
                role="region"
                aria-label={t('interaction.center.history')}
                tabIndex={0}
                className="min-h-0 flex-1 scroll-pb-16 overflow-y-auto overscroll-contain focus-visible:-outline-offset-2"
            >
                <div className="mx-auto w-full max-w-[760px] px-[min(4%,1.5rem)] pt-4 md:pt-6">
                    {turns.length === 0 ? (
                        <div className={cx('flex flex-col items-center text-center', firstChat ? 'gap-3 sm:gap-4 [@media(min-height:44rem)]:py-16' : 'gap-4 py-16')}>
                            <h3 className="font-display text-[28px] font-semibold text-parchment-50">
                                {config.copy.emptyTitle}
                            </h3>
                            <p className="max-w-md font-narrative text-[17px] leading-relaxed text-parchment-200">
                                {firstChat ? t('interaction.center.draftIntro') : config.copy.emptyBody}
                            </p>
                            <div className="mt-2 flex items-center gap-2 text-label text-parchment-300">
                                <Sparkles size={15} strokeWidth={1.75} className="shrink-0 text-arcane-300" aria-hidden />
                                <span>{firstChat ? t('interaction.center.draftUsage') : config.copy.emptyHint}</span>
                            </div>
                            {firstChat && !readOnly && !input && !isLoading && (
                                <Button variant="secondary" className="max-w-full whitespace-normal!"
                                    onClick={() => handleForwardOptionClick(t('interaction.center.draftGreeting'))}>
                                    {t('interaction.center.draftExample')}
                                </Button>
                            )}
                        </div>
                    ) : (
                        <>
                            {transcript.map((item, idx) => {
                                const { turn } = item
                                const prevTurn = idx > 0 ? transcript[idx - 1].turn : undefined
                                const currentCallSessionId = turnVoiceSessionId(turn)
                                const prevCallSessionId = prevTurn ? turnVoiceSessionId(prevTurn) : null
                                const showCallDivider = isCallTurn(turn) && (!prevTurn || !isCallTurn(prevTurn) || (currentCallSessionId !== null && currentCallSessionId !== prevCallSessionId))
                                const turnKey = item.kind === 'message' && item.versions ? 'latest-reply-versions' : turn.id
                                if (item.kind === 'unsaved') {
                                    return (
                                        <Fragment key={turnKey}>
                                            {showCallDivider && (
                                                <CallDivider
                                                    voiceSessionId={currentCallSessionId}
                                                    onViewTranscript={handleOpenCallTranscript}
                                                />
                                            )}
                                            <UnsavedReplyNotice
                                                reason={unsavedReplyReason(turn)}
                                                aiLabel={config.aiLabel}
                                                detail={readOnly ? workspaceNotice : inlineError?.message}
                                                onRetry={readOnly ? undefined : handleRetryGeneration}
                                                retrying={isLoading || isMutatingTurns || Boolean(inlineError && !inlineError.retryable)}
                                            />
                                        </Fragment>
                                    )
                                }
                                const isDeleteTarget = pendingDeleteTurn?.id === turn.id
                                if (item.kind === 'partial') {
                                    // The text the reader saw of a failed or stopped reply: copy and delete only.
                                    return (
                                        <Fragment key={turnKey}>
                                            {showCallDivider && (
                                                <CallDivider
                                                    voiceSessionId={currentCallSessionId}
                                                    onViewTranscript={handleOpenCallTranscript}
                                                />
                                            )}
                                            <ChatTurn
                                                turn={turn}
                                                aiLabel={config.aiLabel}
                                                aiSpeaker={aiSpeaker}
                                                persona={persona}
                                                showForwardOptions={false}
                                                showImage={false}
                                                onForwardOptionClick={handleForwardOptionClick}
                                                onDeleteClick={handleDeleteTurn}
                                                onConfirmDeleteClick={handleConfirmDeleteTurn}
                                                onCancelDeleteClick={handleCancelDeleteTurn}
                                                loreMatcher={loreMatcher}
                                                confirmingDelete={isDeleteTarget}
                                                deleting={isDeleteTarget && isDeletingTurn}
                                                actionsDisabled={readOnly || isLoading || isClearingTurns || isSwitchingVersion || (isDeletingTurn && !isDeleteTarget)}
                                                incomplete={{
                                                    reason: unsavedReplyReason(turn),
                                                    detail: item.tail ? (readOnly ? workspaceNotice : inlineError?.message) : undefined,
                                                    onRetry: item.tail && !readOnly ? handleRetryGeneration : undefined,
                                                    retrying: isLoading || isMutatingTurns || Boolean(inlineError && !inlineError.retryable),
                                                }}
                                            />
                                        </Fragment>
                                    )
                                }
                                return (
                                    <Fragment key={turnKey}>
                                        {showCallDivider && (
                                            <CallDivider
                                                voiceSessionId={currentCallSessionId}
                                                onViewTranscript={handleOpenCallTranscript}
                                            />
                                        )}
                                        <ChatTurn
                                            // Switching versions swaps the turn in one slot; a
                                            // stable key keeps focus on the switcher.
                                            turn={turn}
                                            versions={item.versions}
                                            onSelectVersion={item.versions ? handleSelectVersion : undefined}
                                            versionsDisabled={readOnly || isLoading || isClearingTurns || isDeletingTurn}
                                            aiLabel={config.aiLabel}
                                            aiSpeaker={aiSpeaker}
                                            persona={persona}
                                            showForwardOptions={config.showForwardOptions}
                                            showImage={config.showImages}
                                            images={turn.assistantMessageId ? chatImages.views.get(turn.assistantMessageId) : undefined}
                                            onForwardOptionClick={handleForwardOptionClick}
                                            onRegenerateClick={turn.id === latestReplyId && !readOnly ? handleRegenerateResponse : undefined}
                                            onDeleteClick={handleDeleteTurn}
                                            onConfirmDeleteClick={handleConfirmDeleteTurn}
                                            onCancelDeleteClick={handleCancelDeleteTurn}
                                            onEditClick={handleEditTurn}
                                            onOpenCallTranscript={handleOpenCallTranscript}
                                            // Read-only (archived workspace): stored clips still play, nothing new is requested.
                                            onRequestNarration={!voicesEnabled || readOnly ? undefined : handleRequestNarration}
                                            onAttestNarration={!voicesEnabled || readOnly ? undefined : handleAttestNarration}
                                            narrationUnavailable={narrationBlocked}
                                            onRefreshVoice={handleRefreshVoice}
                                            onEditNarratorVoice={config.kind === 'adventure' ? onEditNarratorVoice : undefined}
                                            refreshDisabled={refreshVoiceDisabled}
                                            onNarrationPlayingChange={handleNarrationPlayingChange}
                                            confirmingDelete={isDeleteTarget}
                                            deleting={isDeleteTarget && isDeletingTurn}
                                            actionsDisabled={readOnly || isLoading || isClearingTurns || isSwitchingVersion || (isDeletingTurn && !isDeleteTarget)}
                                            loreMatcher={loreMatcher}
                                        />
                                        {isLorebooksFeatureEnabled() && !!turn.assistantMessageId && sessionId > 0 &&
                                            <SessionContinuity key={turn.assistantMessageId} sessionId={sessionId}
                                                messageId={turn.assistantMessageId} readOnly={readOnly}
                                                workspaceId={config.workspaceId}
                                                family={config.kind === 'adventure' ? 'adventure-sessions' : 'character-chats'} />}
                                    </Fragment>
                                )
                            })}
                            {canGenerateResponse && !readOnly && (
                                <div className="my-4 flex flex-wrap items-center gap-3 border-t border-parchment-50/10 py-4">
                                    <Sparkles size={18} strokeWidth={1.75} className="shrink-0 text-arcane-300" aria-hidden />
                                    <div className="flex min-w-0 flex-1 basis-40 flex-col gap-1">
                                        <span className="text-body font-semibold text-parchment-50">
                                            {config.copy.waitingTitle}
                                        </span>
                                        <span className="text-label text-parchment-300">
                                            {config.copy.waitingHint}
                                        </span>
                                        {inlineError && (
                                            <span role="alert" className="text-label text-blood-500">
                                                {inlineError.message}
                                            </span>
                                        )}
                                    </div>
                                    <Button
                                        onClick={handleGenerateResponse}
                                        disabled={isLoading}
                                        iconLeft={isLoading ? <Loader2 size={16} className="animate-spin" /> : undefined}
                                    >
                                        {isLoading ? t('interaction.center.generating') : t('interaction.center.generateResponse')}
                                    </Button>
                                </div>
                            )}
                        </>
                    )}
                    <div ref={messagesEndRef} className="h-1" />
                </div>
            </div>
            {turns.length > 0 && readingFrom && (
                <div className="pointer-events-none absolute inset-x-0 bottom-[min(0.75rem,12px)] z-10 flex justify-center">
                    <Button
                        variant="secondary"
                        size="sm"
                        className="pointer-events-auto min-h-[44px] max-w-full whitespace-normal! bg-ink-700! shadow-md"
                        iconLeft={<ArrowDown size={14} />}
                        onClick={jumpToLatest}
                    >
                        {t(hasNewBelow ? 'interaction.center.newMessages' : 'interaction.center.jumpToLatest')}
                    </Button>
                </div>
            )}
            </div>

            <div className="max-h-[75%] shrink-0 overflow-y-auto overscroll-contain bg-ink-800 pb-[env(safe-area-inset-bottom)]">
                {readOnly ? (
                    <div className="mx-auto w-full max-w-[760px] px-4 pb-4 pt-2 md:px-6">
                        <Callout tone="warning" role="status" icon={<Icon icon={Archive} size={16} />} data-testid="chat-read-only">
                            {workspaceNotice}
                        </Callout>
                    </div>
                ) : (
                <ChatComposer
                    inputRef={composerRef}
                    value={input}
                    onValueChange={setInput}
                    onSubmit={handleSubmit}
                    onStop={handleStop}
                    isLoading={isLoading}
                    isMutating={isMutatingTurns}
                    autoNarrate={autoNarrate}
                    onToggleAutoNarrate={handleToggleAutoNarrate}
                    onReset={handleReset}
                    canReset={turns.length > 0}
                    imageControl={imageControl}
                    imageStatus={imageStatus}
                    accessory={<ModelPicker feature={chatFeature} chat={chatRef ?? undefined} disabled={isLoading || isMutatingTurns} />}
                    notice={<>
                        <KeyBar features={chatFeature} className="mb-2" />
                        {prepared && showImageControl && !imagesEnabled && <p role="status" className="text-label text-parchment-200">
                            {t('charaStudio.autoOff')}
                            <Button size="sm" variant="ghost" onClick={() => setPrepared(undefined)}>{t('charaStudio.resetScene')}</Button>
                        </p>}
                        {config.kind === 'character' && showImageControl && imagesEnabled && autoProfile &&
                            <div className="mb-1 flex flex-wrap items-center gap-2 text-caption text-parchment-300">
                                {manualOnly ? <p role="status">{t('charaStudio.manualOnly')}</p>
                                    : visualMode ? <p role="status">{t(roomImages.references.length
                                        ? 'charaStudio.autoHelp' : 'charaStudio.labels.needsFace')}</p>
                                    : !roomImages && supportsReference(autoProfile) ? <p role="status">{t('chatImages.visual.loading')}</p>
                                    : <p role="status">{t(chatReferenceHint(autoProfile), { count: autoProfile.reference_scene_credits ?? 0 })}</p>}
                                {stalePrepared && <p role="alert">{t('charaStudio.stale')}</p>}
                                {prepared && (!visualMode || stalePrepared) && <Button size="sm" variant="ghost" onClick={() => setPrepared(undefined)}>{t('charaStudio.resetScene')}</Button>}
                            </div>}
                        {showImageControl && requestedImage?.generate && !(config.kind === 'character' && (!roomImages || isLoading)) &&
                            <p role="status" className="mb-1 text-caption text-parchment-300">
                                {scenePrice === undefined ? t('chatImages.visual.autoOmitted') : subjects.length
                                    ? t('charaStudio.visibleMax', { n: scenePrice }) : t('accountCredits.autoImage', { amount: scenePrice })}
                            </p>}
                        {creditBalance && autoNarrate && voicesEnabled &&
                            <div className="mb-2">
                                <Field label={t('accountCredits.autoLimit')}
                                    helper={approvedAuto ? undefined : t('accountCredits.setLimit', { max: creditBalance.day.allocation })}>
                                    <Input type="number" min={1} max={creditBalance.day.allocation} step={1}
                                        value={autoMaximum} disabled={isLoading || creditUnavailable}
                                        onChange={event => setLimit({ scope: narrationScope, value: event.target.value })} />
                                </Field>
                            </div>}
                    </>}
                    placeholder={config.copy.placeholder}
                    loreMatcher={loreMatcher}
                />
                )}
                {/* Narration switched off server-side (09 §7): buttons are disabled, this says why. The
                    live region stays mounted so a switch-off that lands mid-session is announced. */}
                {voicesEnabled && !readOnly && (
                    <div role="status" aria-live="polite" className="mx-auto w-full max-w-[760px] px-4 md:px-6" data-testid="narration-availability-status">
                        {/* A safety pause says so rather than the generic switch-off (09 §4.7). */}
                        {safetyPause.isPaused ? (
                            <Callout tone="info" icon={<Icon icon={VolumeX} size={16} />} className="mb-3" data-testid="narration-safety-paused">
                                {t('voiceSafety.narrationPaused')}
                            </Callout>
                        ) : narrationUnavailable && (
                            <Callout tone="info" icon={<Icon icon={VolumeX} size={16} />} className="mb-3" data-testid="narration-unavailable">
                                {t('interaction.narration.unavailableNotice')}
                            </Callout>
                        )}
                    </div>
                )}
                {/* The live region stays mounted while auto-narrate is on, so a pause that starts mid-session is announced. */}
                {voicesEnabled && !readOnly && autoNarrate && (
                    <div role="status" aria-live="polite" className="mx-auto w-full max-w-[760px] px-4 md:px-6" data-testid="auto-narration-status">
                        {autoNarrationPause.paused && !narrationUnavailable && (
                            <Callout tone="info" icon={<Icon icon={PauseCircle} size={16} />} className="mb-3" data-testid="auto-narration-paused">
                                {t('interaction.narration.autoPaused')}
                            </Callout>
                        )}
                    </div>
                )}
                {voicesEnabled && !readOnly && <NarrationAllowanceNote {...narrationAllowance} />}
                {voicesEnabled && !readOnly && (
                    <BreakNudge
                        minutes={readSafeguards(voiceCapabilities).break_nudge_minutes}
                        active={narrationPlaying}
                        className="mx-auto mb-3 w-full max-w-[760px] px-4 md:px-6"
                    />
                )}
                {isLoading && !tail?.isStreaming && (
                    <div className="mx-auto flex w-full max-w-[760px] items-center gap-2 px-4 pb-3 text-[13px] text-arcane-300 md:px-6">
                        <Loader2 size={14} className="animate-spin" />
                        <span>{config.copy.loadingHint}</span>
                    </div>
                )}
                {isReconnecting && (
                    <div
                        role="status"
                        className="mx-auto flex w-full max-w-[760px] items-center gap-2 px-4 pb-3 text-[13px] text-parchment-400 md:px-6"
                    >
                        <Loader2 size={14} className="animate-spin" />
                        <span>{t('interaction.center.reconnecting')}</span>
                    </div>
                )}
            </div>

            <ConfirmDialog
                visible={resetConfirmOpen}
                title={t('interaction.center.resetTitle')}
                icon={<Icon icon={Eraser} size={21} className="text-blood-500" />}
                message={
                    <div className="flex flex-col gap-3">
                        <p>{config.copy.resetConfirm}</p>
                        <p className="text-parchment-400">{t('interaction.center.resetBody')}</p>
                    </div>
                }
                confirmLabel={t('interaction.center.resetTitle')}
                cancelLabel={t('interaction.center.resetCancel')}
                variant="danger"
                isProcessing={isClearingTurns}
                processingLabel={t('interaction.center.clearing')}
                onConfirm={() => void confirmReset()}
                onCancel={() => setResetConfirmOpen(false)}
            />
            <SafetyPauseNotice
                open={voicesEnabled && safetyPause.noticeOpen}
                retryAfterSeconds={safetyPause.retryAfterSeconds}
                onClose={safetyPause.dismiss}
            />
            <ImageKeyDialog provider={imageKeyPrompt?.provider ?? null} onSubmit={submitImageKey} onCancel={() => setImageKeyPrompt(null)} />
            <ChatImageDetailsDialog
                generation={detailsGeneration}
                scene={imageDetails && !detailsGeneration ? { messageId: imageDetails.messageId, prompt: imageDetails.prompt ?? '' } : undefined}
                retry={imageDetails?.retry}
                initialSubjects={imageDetails?.retry && sceneSubjects(imageDetails.retry)}
                failure={imageDetails ? chatImages.views.get(imageDetails.messageId)?.startFailure : undefined}
                onRecover={imageDetails ? () => recoverImage(imageDetails.messageId) : undefined}
                allowReferences={config.kind === 'character'}
                stale={imageProfiles.stale}
                onReloadModels={imageProfiles.reload}
                visual={roomImages}
                group={isGroupChat}
                onRefreshImages={onRefreshImages}
                chatProfileId={imageProfileId}
                profiles={imageProfiles.profiles}
                defaultId={imageProfiles.defaultId}
                canGenerate={canGenerateImages && !imageSaving && !imageDetails?.inspectOnly}
                onClose={() => setImageDetails(null)}
                onRegenerate={options => imageDetails ? regenerateImage(imageDetails.messageId, options) : undefined}
            />
        </div>
        </ChatImageActionsContext.Provider>
    )
}
