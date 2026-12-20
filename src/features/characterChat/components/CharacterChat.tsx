import { useFeatureFlags } from '@/shared/hooks/useFeatureFlags'
/**
 * 1:1 character chat screen.
 *
 * Reuses the adventure chat engine (InteractionCenterPanel) via a character-mode
 * ChatSessionConfig, collapsed to two panels: a single-character sidebar + the chat.
 * No card-management or adventure-log panels. The active chat is read from DataProvider
 * (mirrors `editingInProgress` for adventures).
 */

import { useCallback, useEffect, useEffectEvent, useMemo, useState } from 'react'
import { useTranslation } from 'react-i18next'
import type { CharacterChatCodexCard, CharacterChatSession, TurnEntry, VisualSelection } from '../../../shared'
import { ApiError } from '@/infrastructure/api'
import { readCharacterVisual } from '@/infrastructure/api/characterVisualContract'
import { visualIdentity } from '@/shared/visualReferences'
import type { CodexLibraryCardSelection } from '@/features/codex'
import { useNavigation, useData, useAuth } from '../../../app/hooks'
import { characterChatConfig } from '../../interaction/chatSessionConfig'
import { characterChatHash, characterChatIdFromHash, readHashWorkspace, splitAppHash } from '@/features/gallery/galleryLinks'
import { useWorkspace } from '@/app/hooks/useWorkspace'
import { useSessionWorkspace } from '../../interaction/hooks/useSessionWorkspace'
import { organizationWorkspaceId } from '@/shared/hooks/useScopedApi'
import { LoadingSpinner } from '../../../ui/components'
import { isCallsFeatureEnabled } from '@/shared/featureFlags'
import { InteractionCenterPanel, InteractionTopBar, SidePanelDrawer } from '../../interaction/components'
import { CallScreen } from '../../call'
import { chatDisplayTitle } from '@/utils/chatTitle'
import { CharacterChatSidebar } from './CharacterChatSidebar'
import { SessionSceneNarration } from '@/features/interaction/components/SceneNarrationPanel'
import { ReferenceList, RefreshReferences } from '@/features/interaction/components/SceneReferences'
import { Eyebrow } from '@/ui/primitives'
import { useWorkspaceReadOnly } from '@/shared/hooks/useWorkspaceReadOnly'

export function CharacterChat() {
    useFeatureFlags()
    const { goBack, setPage, replaceHash, currentHash } = useNavigation()
    const { selectedWorkspaceId, status } = useWorkspace()
    const routeId = characterChatIdFromHash(currentHash)
    const invalidSession = splitAppHash(currentHash).params.has('session') && routeId === null
    const routeWorkspace = readHashWorkspace(currentHash)
    const {
        activeCharacterChat,
        activeCharacterChatMode,
        loadCharacterChatById,
        editCharacter,
        resumeCharacterChat,
        ensureCharacterChatSession,
        addCharacterChatCodexCards,
        toggleCharacterChatCodexCard,
        removeCharacterChatCodexCard,
    } = useData()
    const { isAuthenticated } = useAuth()
    const activeCast = activeCharacterChat?.characters?.length
        ? activeCharacterChat.characters
        : activeCharacterChat?.character
          ? [activeCharacterChat.character]
          : []
    const hasActiveChat = Boolean(activeCharacterChat && activeCast.length > 0)

    const loadRoute = useEffectEvent((id: string, signal: AbortSignal) => loadCharacterChatById(id, { signal }))
    const workspaceReady = status === 'ready' && (!routeWorkspace || routeWorkspace === selectedWorkspaceId)
    const activeId = activeCharacterChat?.id
    const activeWorkspace = organizationWorkspaceId(activeCharacterChat)
    const matches = hasActiveChat && !invalidSession && (!routeId || (activeId === routeId
        && (!activeWorkspace || activeWorkspace === selectedWorkspaceId)))
    useEffect(() => {
        if (!isAuthenticated) { setPage('chatroom'); return }
        if (!workspaceReady || !selectedWorkspaceId) return
        if (matches) {
            if (!activeCharacterChat?.isDraft && activeId && !routeId && (!activeWorkspace || activeWorkspace === selectedWorkspaceId)) {
                replaceHash(characterChatHash(selectedWorkspaceId, activeId))
            }
            return
        }
        if (!routeId) { setPage('chatroom'); return }
        const controller = new AbortController()
        void loadRoute(routeId, controller.signal).then(ok => {
            if (!ok && !controller.signal.aborted) setPage('chatroom', { replace: true })
        })
        return () => controller.abort()
    }, [isAuthenticated, workspaceReady, matches, activeId, activeWorkspace, activeCharacterChat?.isDraft, selectedWorkspaceId, routeId, replaceHash, setPage])

    if (routeId && isAuthenticated && (!workspaceReady || !matches)) return <LoadingSpinner />
    if (!isAuthenticated || !workspaceReady || !matches || !activeCharacterChat) {
        return null
    }

    const handleBack = () => goBack('landing')
    const handleEditCharacter = (character: CharacterChatSession['character']) => {
        if (!character) return
        editCharacter(character)
        setPage('character')
    }
    const voiceEnabled = isCallsFeatureEnabled()
    // Calls are 1:1 (group calls are planned): a group chat always opens as text,
    // even when a stale voice intent survives.
    const isGroupChat = activeCharacterChat.kind === 'character_group' || activeCast.length > 1
    const mode = activeCharacterChatMode === 'voice' && voiceEnabled && !isGroupChat ? 'voice' : 'text'
    // Flip the active chat between text and voice — text renders the chat engine, voice
    // renders the immersive CallScreen (below), each keyed so they mount/unmount cleanly.
    const handleSetMode = (next: 'text' | 'voice') => resumeCharacterChat(activeCharacterChat, { mode: next })

    // Voice mode is its own immersive, hands-free surface — it never mounts the text
    // chat engine or socket. Keyed by id so changing character remounts cleanly.
    if (mode === 'voice') {
        return (
            <CallScreen
                key={`${activeCharacterChat.draftId ?? activeCharacterChat.id}:voice`}
                character={activeCast[0]}
                sessionId={Number(activeCharacterChat.id)}
                workspaceId={organizationWorkspaceId(activeCharacterChat)}
                ensureSession={activeCharacterChat.isDraft ? () => ensureCharacterChatSession(activeCharacterChat) : undefined}
                onSwitchToText={() => handleSetMode('text')}
            />
        )
    }

    // Keyed by chat id: switching characters remounts the view so its `turns` seed
    // (and the socket) reset cleanly — no derived-state effect needed.
    return (
        <CharacterChatView
            key={`${activeCharacterChat.draftId ?? activeCharacterChat.id}:text`}
            chat={activeCharacterChat}
            voiceEnabled={voiceEnabled}
            ensureSession={activeCharacterChat.isDraft ? () => ensureCharacterChatSession(activeCharacterChat) : undefined}
            onAddCodexCards={(cards) => addCharacterChatCodexCards(activeCharacterChat.id, cards)}
            onToggleCodexCard={(card, enabled) => toggleCharacterChatCodexCard(activeCharacterChat.id, card.id, enabled)}
            onRemoveCodexCard={(card) => removeCharacterChatCodexCard(activeCharacterChat.id, card.id)}
            onSetMode={handleSetMode}
            onBack={handleBack}
            onEditCharacter={handleEditCharacter}
        />
    )
}

interface CharacterChatViewProps {
    chat: CharacterChatSession
    voiceEnabled: boolean
    ensureSession?: () => Promise<number>
    onAddCodexCards: (cards: CodexLibraryCardSelection[]) => Promise<unknown>
    onToggleCodexCard: (card: CharacterChatCodexCard, enabled: boolean) => Promise<unknown>
    onRemoveCodexCard: (card: CharacterChatCodexCard) => Promise<unknown>
    onSetMode: (mode: 'text' | 'voice') => void
    onBack: () => void
    onEditCharacter: (character: CharacterChatSession['character']) => void
}

function CharacterChatView({
    chat,
    voiceEnabled,
    ensureSession,
    onAddCodexCards,
    onToggleCodexCard,
    onRemoveCodexCard,
    onSetMode,
    onBack,
    onEditCharacter,
}: CharacterChatViewProps) {
    useFeatureFlags()
    const { t } = useTranslation()
    const cast = useMemo(
        () => (chat.characters?.length ? chat.characters : chat.character ? [chat.character] : []),
        [chat.characters, chat.character],
    )
    const isGroup = chat.kind === 'character_group' || cast.length > 1
    const chatTitle = chatDisplayTitle(chat) || t('characterChat.fallbackTitle')
    // Seed from the chat the provider built (greeting + history); the center panel
    // re-hydrates from the server on socket open too.
    const [turns, setTurns] = useState<TurnEntry[]>(chat.turns ?? [])
    const [sidebarOpen, setSidebarOpen] = useState(false)
    // Workspace R1: the chat keeps its own workspace (this view remounts per chat).
    const { workspaceId: sessionWorkspaceId, api: sessionApi } = useSessionWorkspace(organizationWorkspaceId(chat))
    const readOnly = useWorkspaceReadOnly(sessionWorkspaceId)
    // A history read started before a refresh must not undo the new selection.
    const [pinned, setVisual] = useState<VisualSelection>()
    const [initialScene] = useState(chat.studioScene)
    // New conversations have no room ID yet. Estimate from this cast's owned cards,
    // then use only the server-pinned selection after the room is created.
    const [preview, setPreview] = useState<VisualSelection>()
    useEffect(() => {
        if (!chat.isDraft || !sessionApi || !sessionWorkspaceId || readOnly || !sessionApi.getCharacter) return
        let active = true
        const members = [...cast, ...(chat.persona ? [chat.persona] : [])]
        void Promise.all(members.map(async member => {
            const card = await sessionApi.getCharacter(member.id)
            if (card?.id !== member.id || card.organization?.workspace_id && card.organization.workspace_id !== sessionWorkspaceId)
                throw new Error('Character is unavailable')
            const library = readCharacterVisual(card.visual)
            if (!library) throw new Error('Invalid visual references')
            const identity = visualIdentity(library, card.image_url)
            if (!identity) return
            const role: 'persona' | 'character' = member.id === chat.persona?.id ? 'persona' : 'character'
            return { name: member.name, card_id: member.id, role, asset_id: identity,
                views: library.resources?.map(({ asset_id, label, kind, cells, reference_labels }) =>
                    ({ asset_id, label, kind, cells, reference_labels })) }
        })).then(rows => {
            if (active) setPreview({ revision: 0, references: rows.flatMap(row => row ? [row] : []) })
        }).catch(() => { if (active) setPreview(undefined) })
        return () => { active = false }
    }, [cast, chat.persona, chat.isDraft, sessionApi, sessionWorkspaceId, readOnly])
    const { setActiveCharacterChat } = useData()
    useEffect(() => {
        if (chat.studioScene) setActiveCharacterChat({ ...chat, studioScene: undefined })
    }, [chat, setActiveCharacterChat])
    const [stale, setStale] = useState(false)
    const visual = useMemo(() => {
        if (!pinned) return undefined
        const enabled = new Set(chat.codexCards?.filter(card => card.enabled && card.kind === 'character').map(card => card.cardId))
        return { ...pinned, references: pinned.references.filter(ref => ref.role !== 'codex' || enabled.has(ref.card_id)) }
    }, [pinned, chat.codexCards])
    const acceptVisual = useCallback((next: VisualSelection) => {
        setVisual(previous => previous && (previous.revision > next.revision ||
            previous.revision === next.revision && previous.automatic_references === next.automatic_references) ? previous : next)
        setStale(false)
    }, [])
    const syncCodex = async (change: Promise<unknown>) => {
        const result = await change
        if (!sessionApi || chat.isDraft) return result
        try {
            acceptVisual(await sessionApi.getCharacterChatImages(Number(chat.id)))
        } catch {
            // The Codex write succeeded. Offer a new read, never a second write.
            setStale(true)
        }
        return result
    }
    const refreshImages = !readOnly && sessionApi && visual && !chat.isDraft ? async () => {
        try {
            acceptVisual(await sessionApi.refreshCharacterChatImages(Number(chat.id), visual.revision))
        } catch (error) {
            if (error instanceof ApiError && error.code === 'VISUAL_REVISION_CONFLICT') {
                acceptVisual(await sessionApi.getCharacterChatImages(Number(chat.id)))
            }
            throw error
        }
    } : undefined

    // Text-only here — voice is its own CallScreen surface. Stable config per character.
    const chatConfig = useMemo(
        () => (sessionWorkspaceId && sessionApi
            ? characterChatConfig({ workspaceId: sessionWorkspaceId, api: sessionApi }, chatTitle, { group: isGroup, t, onVisualSelection: acceptVisual })
            : null),
        [chatTitle, isGroup, sessionApi, sessionWorkspaceId, t, acceptVisual],
    )
    // Cast identities for segment attribution: persisted turns only keep
    // speaker_id/speaker_name, so portraits resolve from this roster (segment
    // speaker_id is the card id on both sides).
    const speakerRoster = useMemo(
        () => cast.map((character) => ({
            speaker_id: character.id,
            name: character.name,
            image_url: character.image_url ?? null,
        })),
        [cast],
    )

    return (
        <div className="relative flex min-h-0 flex-1 flex-col overflow-hidden bg-ink-800 lg:flex-row">
            <InteractionTopBar
                title={chatTitle}
                character={isGroup ? undefined : cast[0]}
                mode="chat"
                onToggleLeft={() => setSidebarOpen((v) => !v)}
                leftOpen={sidebarOpen}
            />

            <div className="flex min-h-0 flex-1 overflow-hidden lg:flex-row">
                {/* Left: single-character sidebar */}
                <SidePanelDrawer side="left" open={sidebarOpen} onClose={() => setSidebarOpen(false)} label={t('characterChat.sidebarLabel')}>
                    <CharacterChatSidebar
                        sessionId={chat.isDraft ? undefined : chat.id}
                        sessionWorkspaceId={sessionWorkspaceId}
                        character={cast[0]}
                        characters={cast}
                        title={chatTitle}
                        isGroup={isGroup}
                        persona={chat.persona}
                        mode="text"
                        voiceEnabled={voiceEnabled}
                        codexCards={chat.codexCards ?? []}
                        onAddCodexCards={cards => cards.some(card => card.kind === 'character')
                            ? syncCodex(onAddCodexCards(cards)) : onAddCodexCards(cards)}
                        onToggleCodexCard={(card, enabled) => card.kind === 'character'
                            ? syncCodex(onToggleCodexCard(card, enabled)) : onToggleCodexCard(card, enabled)}
                        onRemoveCodexCard={card => card.kind === 'character'
                            ? syncCodex(onRemoveCodexCard(card)) : onRemoveCodexCard(card)}
                        codexReferences={visual?.references.filter(ref => ref.role === 'codex')}
                        onSetMode={onSetMode}
                        onBack={onBack}
                        onEditCharacter={onEditCharacter}
                        sceneReferences={visual && <section className="space-y-2">
                            <Eyebrow tone="muted">{t('chatImages.visual.active')}</Eyebrow>
                            {visual.references.some(ref => ref.role !== 'codex') &&
                                <ReferenceList references={visual.references.filter(ref => ref.role !== 'codex')} />}
                            {!visual.references.length && <p className="text-caption text-parchment-300">{t('chatImages.visual.noSelection')}</p>}
                            {stale && <p role="status" className="text-caption text-amber-500">{t('chatImages.visual.refreshError')}</p>}
                            {refreshImages && <RefreshReferences onRefresh={refreshImages} />}
                        </section>}
                        sceneNarration={sessionApi && !chat.isDraft ? <SessionSceneNarration api={sessionApi} basePath="character-chats"
                            sessionId={Number(chat.id)} turns={turns} revision={JSON.stringify(cast.map(card => [card.id, card.voice]))} readOnly={readOnly} /> : null}
                    />
                </SidePanelDrawer>

                {/* Center: the shared chat engine, in character mode */}
                <div className="min-w-0 flex-1">
                    {chatConfig ? <InteractionCenterPanel
                        sessionId={Number(chat.id)}
                        ensureSession={ensureSession}
                        turns={turns}
                        setTurns={setTurns}
                        config={chatConfig}
                        visual={visual ?? (chat.isDraft ? preview : undefined)}
                        initialScene={initialScene}
                        onRefreshImages={refreshImages}
                        llmFeature={chat.kind === 'character_group' ? 'chat_group' : 'chat_character'}
                        speakerRoster={speakerRoster}
                        persona={chat.persona}
                        isGroupChat={chat.kind === 'character_group'}
                    /> : <LoadingSpinner />}
                </div>
            </div>
        </div>
    )
}
