import { useFeatureFlags } from '@/shared/hooks/useFeatureFlags'
/**
 * Chatroom — start a conversation or return to a saved character chat.
 * `?mode=group-chat` shows the group chooser in its place.
 */

import { useEffect, useEffectEvent, useMemo, useRef, useState } from 'react'
import { useTranslation } from 'react-i18next'
import type { TFunction } from 'i18next'
import { MessageCircle, MessageCirclePlus, Search, Users, X } from 'lucide-react'
import { useAuth, useData, useNavigation } from '@/app/hooks'
import { useFreshCharacters } from '@/app/hooks/useFreshCharacters'
import { isPageFocused, usePageFocus } from '@/app/hooks/usePageFocus'
import type { Character, CharacterChatSession } from '@/shared'
import { EmptyState, ConfirmDialog, LoadingSpinner } from '@/ui/components'
import { Button, Icon, IconButton, IconTile, Input, PageHeader, Toast } from '@/ui/primitives'
import { ResumeCard } from '@/features/landing/components/ResumeCard'
import { toResumeSessions, type ResumeSession } from '@/features/landing/components/resumeModel'
import { buildGroupChatHash, buildOwnedCardsHash, buildPersonaCreatorHash, isGroupChatHash } from '@/features/gallery/galleryLinks'
import { useVoiceAvailability } from '@/features/interaction/hooks/useVoiceAvailability'
import { apiService } from '@/infrastructure/api'
import { isCallsFeatureEnabled } from '@/shared/featureFlags'
import { isGroupChatsFeatureEnabled } from '@/shared/featureFlags'
import { useWorkspaceReadOnly } from '@/shared/hooks/useWorkspaceReadOnly'
import { chatDisplayTitle } from '@/utils/chatTitle'
import { searchableText } from '@/features/landing/components/resumeModel'
import { GroupChatChooser } from './GroupChatChooser'
import { NewCharacterChatDialog } from './NewCharacterChatDialog'

interface ActionNotice {
    tone: 'success' | 'error'
    title: string
    message?: string
}

function chatTitle(chat: CharacterChatSession | null, t: TFunction): string {
    return chatDisplayTitle(chat) || t('characterChat.room.thisChat')
}

export function ChatroomPage() {
    const { currentHash } = useNavigation()
    return isGroupChatHash(currentHash) ? <GroupChatChooser /> : <ChatroomChats />
}

function ChatroomChats() {
    useFeatureFlags()
    const { t } = useTranslation()
    const { setPage } = useNavigation()
    const { isAuthenticated, openLoginModal } = useAuth()
    const pageFocused = usePageFocus()
    const entryRefreshStartedRef = useRef(false)
    const {
        characters,
        characterChats,
        startCharacterChat,
        resumeCharacterChat,
        deleteCharacterChat,
        loadData,
        ensurePlayCatalog, hasMoreChats,
        loadingState,
        setEditingCharacter,
    } = useData()
    const [query, setQuery] = useState('')
    const searching = Boolean(query.trim())
    const completeSearch = useEffectEvent(() => loadData({ silent: true, completePage: 'chatroom' }))
    useEffect(() => {
        if (searching && hasMoreChats) void completeSearch()
    }, [searching, hasMoreChats])

    const [newChatOpen, setNewChatOpen] = useState(false)
    const charactersRefreshing = useFreshCharacters(newChatOpen, ensurePlayCatalog)
    const [refreshing, setRefreshing] = useState(isAuthenticated)
    const [pendingDelete, setPendingDelete] = useState<CharacterChatSession | null>(null)
    const [deletingId, setDeletingId] = useState<string | null>(null)
    const [actionNotice, setActionNotice] = useState<ActionNotice | null>(null)
    const mountedRef = useRef(false)
    const voiceModeEnabled = isCallsFeatureEnabled()
    const groupChatsEnabled = isGroupChatsFeatureEnabled()
    // Workspace R1: an archived workspace's chats stay readable; starting, calling and deleting are new work.
    const readOnly = useWorkspaceReadOnly()
    // 09 §7: calls switched off for this account (`capabilities.status.calls_available`) hide
    // the call start; fails open.
    const callsUnavailable = !useVoiceAvailability(apiService, voiceModeEnabled && isAuthenticated && !readOnly).calls_available

    useEffect(() => {
        mountedRef.current = true
        return () => { mountedRef.current = false }
    }, [])

    useEffect(() => {
        if (!isAuthenticated) {
            entryRefreshStartedRef.current = false
            return
        }
        if (!pageFocused || !isPageFocused() || entryRefreshStartedRef.current) return
        entryRefreshStartedRef.current = true
        // The started ref stops a re-run (StrictMode replay, focus change) from
        // retrying, so settle on the page's mounted ref rather than the effect run.
        void loadData({ silent: true, entryPage: 'chatroom' }).finally(() => {
            if (mountedRef.current) setRefreshing(false)
        })
        // Refresh the gallery on entry without swapping the whole app to loading.
        // eslint-disable-next-line react-hooks/exhaustive-deps
    }, [isAuthenticated, pageFocused])

    const refreshLibrary = async () => {
        setRefreshing(true)
        try {
            await loadData({ silent: true, entryPage: 'chatroom' })
        } finally {
            setRefreshing(false)
        }
    }

    const requireAuth = (action: () => void) => {
        if (!isAuthenticated) {
            openLoginModal()
            return
        }
        action()
    }

    const visibleChats = useMemo(
        () => groupChatsEnabled ? characterChats : characterChats.filter((chat) => chat.kind !== 'character_group'),
        [characterChats, groupChatsEnabled],
    )
    const sessions = useMemo(() => toResumeSessions([], visibleChats), [visibleChats])
    const normalizedQuery = query.trim().toLowerCase()
    const filteredSessions = useMemo(() => {
        if (!normalizedQuery) return sessions
        return sessions.filter((session) => searchableText(session).includes(normalizedQuery))
    }, [normalizedQuery, sessions])

    const openChat = (session: ResumeSession) => {
        requireAuth(() => {
            resumeCharacterChat(session.source as CharacterChatSession)
            setPage('character-chat')
        })
    }

    const openVoiceChat = (session: ResumeSession) => {
        requireAuth(() => {
            // The item is hidden while calls are off; a click that raced the availability read
            // says why instead of opening a call screen that would refuse to start.
            if (callsUnavailable) {
                setActionNotice({ tone: 'error', title: t('call.page.unavailable') })
                return
            }
            resumeCharacterChat(session.source as CharacterChatSession, { mode: 'voice' })
            setPage('character-chat')
        })
    }

    const startGroupChat = () => {
        if (!groupChatsEnabled) return
        requireAuth(() => setPage('chatroom', { hash: buildGroupChatHash() }))
    }

    const openNewChat = () => requireAuth(() => setNewChatOpen(true))

    const startNewChat = async (character: Character, persona: Character) => {
        await startCharacterChat(character, persona)
        if (!mountedRef.current) return
        setNewChatOpen(false)
        setPage('character-chat')
    }

    const confirmDelete = async () => {
        const target = pendingDelete
        setPendingDelete(null)
        if (!target) return
        setDeletingId(target.id)
        setActionNotice(null)
        try {
            await deleteCharacterChat(target.id)
            setActionNotice({
                tone: 'success',
                title: t('characterChat.room.chatDeleted'),
                message: chatTitle(target, t),
            })
        } catch (error) {
            console.error('Failed to delete character chat:', error)
            setActionNotice({
                tone: 'error',
                title: t('characterChat.room.deleteFailed'),
                message: error instanceof Error && error.message.trim() ? error.message : t('characterChat.room.tryAgain'),
            })
        } finally {
            setDeletingId(null)
        }
    }

    const hasQuery = query.trim().length > 0
    const emptyAction = hasQuery ? (
        <Button variant="secondary" size="sm" onClick={() => setQuery('')}>
            {t('characterChat.room.clearSearch')}
        </Button>
    ) : isAuthenticated ? (
        readOnly ? null : <Button variant="primary" size="sm" iconLeft={<Icon icon={MessageCirclePlus} size={15} />} onClick={openNewChat}>
            {t('characterChat.room.newChat')}
        </Button>
    ) : (
        <Button
            variant="primary"
            size="sm"
            iconLeft={<Icon icon={Users} size={15} />}
            onClick={() => setPage('library', { hash: buildOwnedCardsHash('character') })}
        >
            {t('characterChat.room.findCharacters')}
        </Button>
    )

    return (
        <div className="mx-auto flex w-full max-w-[1160px] flex-col gap-6 px-5 py-8 sm:px-8 sm:py-10" data-testid="chatroom-page">
            <PageHeader
                eyebrow={t('characterChat.room.eyebrow')}
                eyebrowTone="arcane"
                icon={<IconTile icon={MessageCircle} tone="arcane" />}
                title={t('characterChat.room.title')}
                subtitle={t('characterChat.room.subtitle')}
                size="lg"
                actions={
                    <div className="flex flex-wrap items-center gap-3">
                        <Button
                            variant="primary"
                            iconLeft={<Icon icon={MessageCirclePlus} size={16} />}
                            onClick={openNewChat}
                            disabled={readOnly}
                            aria-haspopup="dialog"
                        >
                            {t('characterChat.room.newChat')}
                        </Button>
                        {groupChatsEnabled && (
                            <Button
                                variant="secondary"
                                iconLeft={<Icon icon={Users} size={16} />}
                                onClick={startGroupChat}
                                disabled={readOnly}
                                className="shrink-0"
                            >
                                {t('characterChat.room.newGroupChat')}
                            </Button>
                        )}
                    </div>
                }
            />

            <div className="relative flex w-full items-center sm:max-w-sm">
                <span className="pointer-events-none absolute left-3 flex items-center text-parchment-400">
                    <Icon icon={Search} size={16} />
                </span>
                <Input
                    type="search"
                    value={query}
                    onChange={(event) => setQuery(event.target.value)}
                    onKeyDown={(event) => {
                        if (event.key === 'Escape') setQuery('')
                    }}
                    placeholder={t('characterChat.room.searchPlaceholder')}
                    aria-label={t('characterChat.room.searchLabel')}
                    className="rounded-full pl-10 pr-12"
                />
                {hasQuery && (
                    <IconButton
                        size="sm"
                        label={t('characterChat.room.clearSearch')}
                        onClick={() => setQuery('')}
                        className="absolute right-2"
                    >
                        <Icon icon={X} size={16} />
                    </IconButton>
                )}
            </div>

            <Toast
                open={Boolean(actionNotice)}
                tone={actionNotice?.tone ?? 'success'}
                title={actionNotice?.title}
                message={actionNotice?.message}
                autoCloseMs={actionNotice?.tone === 'success' ? 3200 : false}
                onClose={() => setActionNotice(null)}
            />

            {filteredSessions.length > 0 ? (
                <div className="grid gap-4 md:grid-cols-2" data-testid="chatroom-gallery">
                    {filteredSessions.map((session) => (
                        <ResumeCard
                            key={session.id}
                            session={session}
                            onContinue={() => openChat(session)}
                            onCall={voiceModeEnabled && !session.isGroupChat && !readOnly && !callsUnavailable ? () => openVoiceChat(session) : undefined}
                            onDelete={readOnly ? undefined : () => requireAuth(() => setPendingDelete(session.source as CharacterChatSession))}
                            deleting={deletingId === session.id}
                        />
                    ))}
                </div>
            ) : isAuthenticated && refreshing && !hasQuery ? (
                <LoadingSpinner message={t('characterChat.room.loading')} />
            ) : loadingState.error && !hasQuery ? (
                // An empty list during a load failure is a misleading "false empty" —
                // show an error with a retry instead of "no chats yet".
                <EmptyState
                    icon={<Icon icon={MessageCircle} size={44} />}
                    message={t('common.loadError')}
                    button={{ label: t('common.tryAgain'), onClick: () => void refreshLibrary() }}
                />
            ) : (
                <EmptyState
                    icon={<Icon icon={MessageCircle} size={44} />}
                    message={hasQuery ? t('characterChat.room.noMatch', { query: query.trim() }) : t('characterChat.room.empty')}
                    secondaryText={hasQuery ? t('characterChat.room.emptyMatchHint') : t('characterChat.room.emptyHint')}
                >
                    {emptyAction}
                </EmptyState>
            )}

            {newChatOpen && isAuthenticated && !readOnly && (
                <NewCharacterChatDialog
                    characters={characters}
                    loading={refreshing || loadingState.isLoading}
                    refreshing={charactersRefreshing}
                    // Other library endpoints can fail independently. Keep usable
                    // character cards available when their cached list is populated.
                    loadError={characters.length === 0 ? loadingState.error : undefined}
                    onRetry={() => void ensurePlayCatalog('characters')}
                    onStart={startNewChat}
                    onClose={() => setNewChatOpen(false)}
                    onCreatePersona={() => {
                        setNewChatOpen(false)
                        setEditingCharacter(null)
                        setPage('character', { hash: buildPersonaCreatorHash() })
                    }}
                    onBrowseCharacters={() => {
                        setNewChatOpen(false)
                        setPage('library', { hash: buildOwnedCardsHash('character') })
                    }}
                />
            )}

            {hasMoreChats && <Button variant="secondary" onClick={() => void loadData({ silent: true, nextPage: 'chatroom' })}>{t('playPage.loadMore')}</Button>}
            <ConfirmDialog
                visible={pendingDelete !== null}
                title={t('characterChat.room.deleteTitle')}
                message={t('characterChat.room.deleteConfirm', { name: chatTitle(pendingDelete, t) })}
                confirmLabel={t('common.delete')}
                variant="danger"
                onConfirm={() => void confirmDelete()}
                onCancel={() => setPendingDelete(null)}
            />
        </div>
    )
}
