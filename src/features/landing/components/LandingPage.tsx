import { useContext, useDeferredValue, useEffect, useEffectEvent, useMemo, useRef, useState } from 'react'
import { BookOpenText, Gem, Globe, MessageCircle, Swords, Wand2 } from 'lucide-react'
import { useTranslation } from 'react-i18next'
import { useNavigation, useData, useAuth } from '@/app/hooks'
import { useFreshCharacters } from '@/app/hooks/useFreshCharacters'
import { WorkspaceContext } from '@/app/providers/workspaceContext'
import { useAttestation } from '@/features/legal/attestation/attestationContext'
import { useFeatureFlags } from '@/shared/hooks/useFeatureFlags'
import { isPageFocused, usePageFocus } from '@/app/hooks/usePageFocus'
import type { Adventure, Character, CharacterChatSession, Item, Lorebook, Story, StoryCreateRequest, World } from '@/shared'
import { MODE_META } from '@/shared/modes'
import { NovelCreateDialog as NovelCreateModal } from '@/features/novel/components/NovelCreateDialog'
import { NovelPendingCreations } from '@/features/novel/components/NovelPendingCreations'
import { PersonaPickerDialog } from '@/ui/components'
import { CallStartErrorToast, useStartCall } from '@/features/call'
import { buildOwnedCardsHash, buildPersonaCreatorHash } from '@/features/gallery/galleryLinks'
import type { GalleryType } from '@/features/gallery/galleryConfig'
import { newLorebookDraftHash } from '@/features/lorebook/lorebookDraftJournal'
import { isAdventuresFeatureEnabled, isCallsFeatureEnabled, isLorebooksFeatureEnabled, isNovelsFeatureEnabled } from '@/shared/featureFlags'
import { chatDisplayTitle } from '@/utils/chatTitle'
import { ConfirmDialog } from '@/ui/components/ConfirmDialog'
import { Toast } from '@/ui/primitives'
import { ARCHIVED_WORKSPACE_MESSAGE_KEY, useWorkspaceReadOnly } from '@/shared/hooks/useWorkspaceReadOnly'
import { LandingLoading } from './LandingLoading'
import { GreetingHeader } from './GreetingHeader'
import { HeroScene, type HeroSceneProps } from './HeroScene'
import { HeroSessionGallery } from './HeroSessionGallery'
import { CreateBand } from './CreateBand'
import { ContinueRail } from './ContinueRail'
import { ContinueCard } from './ContinueCard'
import { BeginZone } from './BeginZone'
import { CastRail } from './CastRail'
import { LibraryRail } from './LibraryRail'
import { LorebookRail } from './LorebookRail'
import { SearchResults } from './SearchResults'
import { EmptyHome } from './EmptyHome'
import { FirstChatSetup } from './FirstChatSetup'
import { LandingFooter } from './LandingFooter'
import { toScene, sceneMatchesFilter, genresFromScenes } from './sceneModel'
import { type ResumeSession } from './resumeModel'
import { searchDashboard, type DashboardSearchGroup } from './searchModel'
import { itemCardProps, worldCardProps } from './libraryCards'
import { CREATE_ACTIONS, isCreateActionEnabled, type CreateAction } from './landingContent'
import { useDashboardModel } from '../hooks/useDashboardModel'
import { takeGuestIntent } from '../guestIntent'
import { defaultPersonaForCharacter } from '@/utils/characterRoles'
import { scrollBehavior } from '@/utils/motion'
import { errorMessage } from '@/utils/errors'

/** The Library type filter a search group's "view all" opens (novels have a page of their own). */
const LIBRARY_TYPE_BY_GROUP: Partial<Record<DashboardSearchGroup['key'], GalleryType>> = {
    adventures: 'adventure',
    cast: 'character',
    personas: 'persona',
    worlds: 'world',
    items: 'item',
}

const BEGIN_ZONE_ID = 'begin-zone'

const EMPTY_ADVENTURES: Adventure[] = []

/** Authenticated home. The public reader is a separate, lighter route. */
export function LandingPage() {
    const { phase } = useFeatureFlags()
    const attestation = useAttestation()
    const workspace = useContext(WorkspaceContext)
    const workspaceBlocked = !!workspace && workspace.status !== 'ready'
    const { t } = useTranslation()
    const { setPage } = useNavigation()
    /** "View all" of one card type: the Library with that type filter. */
    const openOwnedCards = (type: GalleryType) => setPage('library', { hash: buildOwnedCardsHash(type) })
    const { isAuthenticated, isLoginModalOpen, openLoginModal } = useAuth()
    const pageFocused = usePageFocus()
    const entryRefreshStartedRef = useRef(false)
    const [entrySettled, setEntrySettled] = useState(false)
    const {
        characters,
        worlds,
        items,
        templateAdventures,
        inProgressAdventures,
        isLoading,
        loadingState,
        editCharacter,
        setEditingCharacter,
        deleteCharacter,
        editWorld,
        setEditingWorld,
        deleteWorld,
        editItem,
        setEditingItem,
        deleteItem,
        editTemplate,
        setEditingTemplate,
        startTemplate,
        deleteTemplate,
        editInProgress,
        deleteInProgress,
        startCharacterChat,
        characterChats,
        resumeCharacterChat,
        deleteCharacterChat,
        stories,
        openStory,
        createStory,
        novelCreations,
        lorebooks,
        editLorebook,
        setEditingLorebook,
        deleteLorebook,
        loadData,
        ensurePlayCatalog,
    } = useData()

    const {
        resumeSessions,
        searchSessions,
        activeAdventureSessions,
        activeChatSessions,
        activeNovelSessions,
        personaCards,
        aiCharacters,
        railWorlds,
        railItems,
        railLorebooks,
        counts,
    } = useDashboardModel()

    // Refresh the dashboard in the background each time it's shown. AppRouter
    // unmounts/remounts this page on navigation, so returning from a creator
    // re-fetches and picks up media (theme/portrait) the creators persisted
    // without a loadData. Silent → no full-screen spinner, no unmount loop.
    useEffect(() => {
        if (!pageFocused || !isPageFocused() || entryRefreshStartedRef.current) return
        entryRefreshStartedRef.current = true
        // After sign-in the first workspace read can be silent. Do not infer
        // an empty library from the signed-out arrays while it is in flight.
        void loadData({ silent: true, entryPage: 'landing' }).then(() => setEntrySettled(true))
        // eslint-disable-next-line react-hooks/exhaustive-deps
    }, [pageFocused])

    const [query, setQuery] = useState('')
    const [filter, setFilter] = useState('All')
    const [pendingDelete, setPendingDelete] = useState<Adventure | null>(null)
    const [pendingSessionDelete, setPendingSessionDelete] = useState<Adventure | null>(null)
    const [pendingChatDelete, setPendingChatDelete] = useState<CharacterChatSession | null>(null)
    const [deletingId, setDeletingId] = useState<string | null>(null)
    const [novelModalOpen, setNovelModalOpen] = useState(false)
    const [creatingNovel, setCreatingNovel] = useState(false)
    const [personaPick, setPersonaPick] = useState<
        | { kind: 'adventure'; template: Adventure }
        | { kind: 'chat'; character: Character }
        | null
    >(null)
    const [personaPickError, setPersonaPickError] = useState<string | null>(null)
    const [isPersonaPickConfirming, setIsPersonaPickConfirming] = useState(false)
    const [setupOpen, setSetupOpen] = useState(false)
    const [unavailableNotice, setUnavailableNotice] = useState(false)
    // Voice-call entry from character cards (mirrors the gallery). Gated by the
    // voice flag; the hook carries its own persona-picker for callers w/o a default.
    const voiceEnabled = isCallsFeatureEnabled()
    const lorebooksEnabled = isLorebooksFeatureEnabled()
    const novelsEnabled = isNovelsFeatureEnabled()
    const adventuresEnabled = isAdventuresFeatureEnabled()
    const callControls = useStartCall()
    // Workspace R1: an archived workspace's dashboard stays browsable; starting,
    // creating and deleting are new work there, so those entries are hidden and
    // any that stay reachable explain why instead of failing on the server.
    const readOnly = useWorkspaceReadOnly() || workspaceBlocked
    const [archivedNotice, setArchivedNotice] = useState(false)

    // Every action that mutates or starts requires auth — open the modal if not.
    const requireAuth = (action: () => void) => {
        if (!isAuthenticated) {
            openLoginModal()
            return
        }
        action()
    }
    const requireWritable = (action: () => void) => requireAuth(() => {
        if (readOnly) {
            setArchivedNotice(true)
            return
        }
        action()
    })

    const loadCatalog = useEffectEvent(() => ensurePlayCatalog())
    useEffect(() => {
        if (novelModalOpen) void loadCatalog()
    }, [novelModalOpen])
    const personaPickLoading = useFreshCharacters(personaPick !== null, ensurePlayCatalog)

    const handleTemplateStart = (t: Adventure) => requireWritable(() => {
        if (!adventuresEnabled) return
        setPersonaPickError(null)
        setPersonaPick({ kind: 'adventure', template: t })
    })
    const handleTemplateEdit = (t: Adventure) => requireAuth(() => {
        if (!adventuresEnabled) return
        editTemplate(t)
        setPage('adventure')
    })
    const handleCharacterEdit = (c: Character) => requireAuth(() => { editCharacter(c); setPage('character') })
    const handleCharacterChat = (c: Character) => requireWritable(() => {
        const persona = defaultPersonaForCharacter(c, characters)
        if (persona) {
            if (isPersonaPickConfirming) return
            setPersonaPickError(null)
            setIsPersonaPickConfirming(true)
            void startCharacterChat(c, persona)
                .then(() => setPage('character-chat'))
                .catch((error) => {
                    console.error('Failed to start character chat:', error)
                    setPersonaPick({ kind: 'chat', character: c })
                    setPersonaPickError(errorMessage(error, t('landing.persona.startChatError')))
                })
                .finally(() => setIsPersonaPickConfirming(false))
            return
        }
        setPersonaPickError(null)
        setPersonaPick({ kind: 'chat', character: c })
    })
    const handleWorldEdit = (w: World) => requireAuth(() => { editWorld(w); setPage('world') })
    const handleItemEdit = (item: Item) => requireAuth(() => { editItem(item); setPage('item') })
    const handleLorebookOpen = (lorebook: Lorebook) => requireAuth(() => {
        if (!lorebooksEnabled) return
        editLorebook(lorebook)
        setPage('lorebook')
    })
    const handleStoryOpen = (story: Story) => requireAuth(() => {
        if (!novelsEnabled) return
        void openStory(story)
            .then(() => setPage('story'))
            .catch((error) => console.error('Failed to open story:', error))
    })

    const openSession = (session: ResumeSession) => requireAuth(() => {
        if (session.kind === 'adventure') {
            if (!adventuresEnabled) return
            editInProgress(session.source as Adventure)
            setPage('interaction')
        } else if (session.kind === 'chat') {
            resumeCharacterChat(session.source as CharacterChatSession)
            setPage('character-chat')
        } else if (novelsEnabled) {
            void openStory(session.source as Story)
                .then(() => setPage('story'))
                .catch((error) => console.error('Failed to open story:', error))
        }
    })

    const createAdventure = () => requireWritable(() => {
        if (!adventuresEnabled) return
        setEditingTemplate(null)
        setPage('adventure')
    })
    const createCharacter = () => requireWritable(() => { setEditingCharacter(null); setPage('character') })
    const createWorld = () => requireWritable(() => { setEditingWorld(null); setPage('world') })
    const createItem = () => requireWritable(() => { setEditingItem(null); setPage('item') })
    const createLorebook = () => requireWritable(() => {
        if (!lorebooksEnabled) return
        setEditingLorebook(null)
        setPage('lorebook', { hash: newLorebookDraftHash() })
    })
    const openNovelCreate = () => requireWritable(() => {
        if (novelsEnabled) setNovelModalOpen(true)
    })
    const handleCreate = (key: CreateAction['key']) => {
        if (key === 'character') createCharacter()
        else if (key === 'world') createWorld()
        else if (key === 'item') createItem()
        else if (key === 'adventure') createAdventure()
        else if (key === 'novel') openNovelCreate()
        else if (key === 'lorebook') createLorebook()
    }

    // Resolve a guest's explicit choice once the account, grants and workspace
    // have settled. An unavailable Terms version can leave the gate 'required'
    // with no blocking prompt, so only wait for the actual login flow.
    const waitingForAccount = attestation?.gate === 'checking' || attestation?.loginPromptOpen
    const resumeInvitation = useEffectEvent(() => {
        const intent = takeGuestIntent()
        if (!intent) return
        const action = CREATE_ACTIONS.find(item => item.key === intent)
        if (!action || !isCreateActionEnabled(action) || loadingState.error || workspaceBlocked) {
            setUnavailableNotice(true)
            return
        }
        handleCreate(intent)
    })
    useEffect(() => {
        if (!isAuthenticated || isLoginModalOpen || isLoading || !entrySettled || waitingForAccount || phase === 'loading') return
        // Navigation or StrictMode may discard this mount. Leave the record for
        // the committed destination instead of consuming it in that case.
        let current = true
        queueMicrotask(() => { if (current) resumeInvitation() })
        return () => { current = false }
    }, [isAuthenticated, isLoginModalOpen, isLoading, entrySettled, waitingForAccount, phase])

    const handleNovelCreate = async (request: StoryCreateRequest) => {
        if (!novelsEnabled) return
        if (creatingNovel) return
        setCreatingNovel(true)
        try {
            await createStory(request)
            setNovelModalOpen(false)
            setPage('story')
        } catch (error) {
            console.error('Failed to create novel:', error)
            throw error
        } finally {
            setCreatingNovel(false)
        }
    }

    const confirmTemplateDelete = () => {
        const target = pendingDelete
        setPendingDelete(null)
        if (!target) return
        requireAuth(() => {
            const index = templateAdventures.indexOf(target)
            if (index >= 0) deleteTemplate(index)
        })
    }

    const confirmSessionDelete = async () => {
        const target = pendingSessionDelete
        setPendingSessionDelete(null)
        if (!target) return
        setDeletingId(target.id)
        try {
            const index = inProgressAdventures.indexOf(target)
            if (index >= 0) await deleteInProgress(index)
        } catch (error) {
            console.error('Failed to delete adventure session:', error)
        } finally {
            setDeletingId(null)
        }
    }

    const confirmChatDelete = async () => {
        const target = pendingChatDelete
        setPendingChatDelete(null)
        if (!target) return
        setDeletingId(target.id)
        try {
            await deleteCharacterChat(target.id)
        } catch (error) {
            console.error('Failed to delete character chat:', error)
        } finally {
            setDeletingId(null)
        }
    }

    const visibleTemplates = adventuresEnabled ? templateAdventures : EMPTY_ADVENTURES
    const scenes = useMemo(() => visibleTemplates.map(toScene), [visibleTemplates])
    const genres = useMemo(() => genresFromScenes(scenes), [scenes])
    // Chips scope the Begin zone only; the search field sweeps everything.
    const chipFiltered = useMemo(
        () => scenes.filter((scene) => sceneMatchesFilter(scene, filter)),
        [scenes, filter],
    )
    // Defer the search recompute + result render off the keystroke so typing in
    // a content-heavy account stays responsive (the input value stays live).
    const deferredQuery = useDeferredValue(query)
    useEffect(() => {
        if (deferredQuery.trim()) void loadCatalog()
    }, [deferredQuery])

    const search = useMemo(
        () =>
            searchDashboard(deferredQuery, {
                sessions: searchSessions,
                scenes,
                cast: aiCharacters,
                personas: personaCards,
                worlds,
                items,
                stories: novelsEnabled ? stories : [],
            }),
        [deferredQuery, searchSessions, scenes, aiCharacters, personaCards, worlds, items, stories, novelsEnabled],
    )

    // Only visible content belongs on the dashboard.
    const hasScenes = visibleTemplates.length > 0
    const hasContent = hasScenes || (adventuresEnabled && inProgressAdventures.length > 0) || characters.length > 0 || worlds.length > 0 || items.length > 0 || characterChats.length > 0 || (novelsEnabled && stories.length > 0) || (lorebooksEnabled && lorebooks.length > 0)

    const closePersonaPick = () => {
        if (isPersonaPickConfirming) return
        setPersonaPick(null)
        setPersonaPickError(null)
    }

    const createPersona = () => {
        if (readOnly || isPersonaPickConfirming || callControls.personaPickConfirming) return
        closePersonaPick()
        callControls.closePersonaPick()
        setEditingCharacter(null)
        setPage('character', { hash: buildPersonaCreatorHash() })
    }

    const confirmPersonaPick = async (persona: Character) => {
        const pending = personaPick
        if (!pending || isPersonaPickConfirming) return
        setPersonaPickError(null)
        setIsPersonaPickConfirming(true)
        try {
            if (pending.kind === 'adventure') {
                await startTemplate(pending.template, persona)
                setPersonaPick(null)
                setPage('interaction')
            } else {
                await startCharacterChat(pending.character, persona)
                setPersonaPick(null)
                setPage('character-chat')
            }
        } catch (error) {
            const fallback = pending.kind === 'adventure'
                ? t('landing.persona.beginAdventureError')
                : t('landing.persona.startChatError')
            setPersonaPickError(errorMessage(error, fallback))
        } finally {
            setIsPersonaPickConfirming(false)
        }
    }

    // By id, not ref: the hero captures this callback, and a ref read inside it
    // would trip the React Compiler's render-safety analysis on the hero object.
    const scrollToBegin = () => {
        document.getElementById(BEGIN_ZONE_ID)?.scrollIntoView({
            behavior: scrollBehavior(),
            block: 'start',
        })
    }

    if (isLoading || (!hasContent && !entrySettled && !workspaceBlocked)) {
        return <LandingLoading />
    }

    const archivedToast = (
        <Toast
            open={archivedNotice}
            tone="error"
            title={t(ARCHIVED_WORKSPACE_MESSAGE_KEY)}
            onClose={() => setArchivedNotice(false)}
        />
    )

    // Section 1 hero falls back to a featured "begin" scene only when there are
    // no resumable threads at all; otherwise the carousel is the opener.
    const heroScene = resumeSessions.length === 0 ? chipFiltered[0] : undefined
    const gridScenes = heroScene ? chipFiltered.slice(1) : chipFiltered

    const hero: HeroSceneProps | null = heroScene
          ? {
                mode: 'begin',
                eyebrow: heroScene.location
                    ? t('landing.heroScene.featuredWithLocation', { location: heroScene.location })
                    : t('landing.heroScene.featured'),
                title: heroScene.title,
                description: heroScene.description,
                imageUrl: heroScene.template.image_url,
                seed: heroScene.title,
                monogram: heroScene.monogram,
                tags: heroScene.tags,
                primary: {
                    label: MODE_META.adventure.beginLabel,
                    icon: Wand2,
                    onClick: () => handleTemplateStart(heroScene.template),
                },
                secondary: { label: t('landing.heroScene.viewAllAdventures'), onClick: () => openOwnedCards('adventure') },
            }
          : null

    const hasDiscreteShelf = railLorebooks.length > 0 || railWorlds.length > 0 || railItems.length > 0

    const home = !hasContent ? (
        <EmptyHome
            unavailable={!!loadingState.error || workspaceBlocked}
            readOnly={readOnly}
            onSetup={() => setSetupOpen(true)}
            onAction={handleCreate}
        />
    ) : (
        <>
            {/* ZONE 1 — hero: greeting + global search + the cinematic opener.
                Ambient candlelight comes from the app shell (AppRouter), not a
                section-scoped glow, so it never crops at this boundary. */}
            <section className="relative">
                <div className="relative mx-auto w-full max-w-[1240px] px-5 pt-8 sm:px-8 sm:pt-10">
                    <div className="pb-6">
                        <GreetingHeader
                            query={query}
                            onQueryChange={setQuery}
                            resultsCount={search.active ? search.total : undefined}
                        />
                    </div>
                    {!search.active && resumeSessions.length > 0 && (
                        <HeroSessionGallery
                            sessions={resumeSessions}
                            onOpen={openSession}
                            onBeginNew={adventuresEnabled && !readOnly ? scrollToBegin : undefined}
                        />
                    )}
                    {!search.active && hero && <HeroScene {...hero} />}
                </div>
            </section>

            {search.active ? (
                <div className="mx-auto w-full max-w-[1160px] px-5 pb-16 pt-10 sm:px-8">
                    <SearchResults
                        results={search}
                        onClear={() => setQuery('')}
                        onOpenSession={openSession}
                        onBeginTemplate={handleTemplateStart}
                        onChatCharacter={handleCharacterChat}
                        onCallCharacter={voiceEnabled && !readOnly ? callControls.startCall : undefined}
                        callsUnavailable={callControls.callsUnavailable}
                        onEditCharacter={handleCharacterEdit}
                        onEditWorld={handleWorldEdit}
                        onEditItem={handleItemEdit}
                        onOpenStory={handleStoryOpen}
                        onCreateAdventure={adventuresEnabled && !readOnly ? createAdventure : undefined}
                        onViewGallery={(key) => {
                            const type = LIBRARY_TYPE_BY_GROUP[key]
                            if (type) openOwnedCards(type)
                            else if (key === 'novels') setPage('gallery-stories')
                        }}
                    />
                </div>
            ) : (
                <div className="mx-auto flex w-full max-w-[1160px] flex-col gap-12 px-5 pb-16 pt-12 sm:gap-14 sm:px-8">
                    {/* 2 — fast creation access */}
                    {!readOnly && (
                        <CreateBand onAction={handleCreate}
                            onSetup={!loadingState.error && !characterChats.length ? () => setSetupOpen(true) : undefined}
                        />
                    )}

                    {/* 3 — continue active adventures */}
                    {adventuresEnabled && (
                        <ContinueRail
                            title={t('landing.continue.adventures')}
                            icon={Swords}
                            tone="ember"
                            items={activeAdventureSessions}
                            total={counts.adventures}
                            getItemKey={(session) => session.id}
                            onViewAll={() => openOwnedCards('adventure')}
                            data-testid="active-adventures"
                            renderCard={(session) => (
                                <ContinueCard
                                    session={session}
                                    onContinue={() => openSession(session)}
                                    onDelete={readOnly ? undefined : () => setPendingSessionDelete(session.source as Adventure)}
                                    deleting={deletingId === session.id}
                                />
                            )}
                        />
                    )}

                    {/* 4 — pick up a conversation (1:1 + group) */}
                    <ContinueRail
                        title={t('landing.continue.conversation')}
                        icon={MessageCircle}
                        tone="arcane"
                        items={activeChatSessions}
                        viewAllLabel={t('landing.continue.openChatroom')}
                        getItemKey={(session) => session.id}
                        onViewAll={() => setPage('chatroom')}
                        data-testid="active-chats"
                        renderCard={(session) => (
                            <ContinueCard
                                session={session}
                                onContinue={() => openSession(session)}
                                onDelete={readOnly ? undefined : () => setPendingChatDelete(session.source as CharacterChatSession)}
                                deleting={deletingId === session.id}
                            />
                        )}
                    />

                    {novelsEnabled && (
                        <ContinueRail
                            title={t('landing.continue.writing')}
                            icon={BookOpenText}
                            tone="ember"
                            items={activeNovelSessions}
                            total={counts.novels}
                            getItemKey={(session) => session.id}
                            onViewAll={() => setPage('gallery-stories')}
                            data-testid="active-novels"
                            renderCard={(session) => (
                                <ContinueCard session={session} onContinue={() => openSession(session)} />
                            )}
                        />
                    )}

                    {/* 6 — start a new adventure */}
                    {adventuresEnabled && (
                        <div id={BEGIN_ZONE_ID}>
                            <BeginZone
                                scenes={gridScenes}
                                totalCount={visibleTemplates.length}
                                genres={genres}
                                filter={filter}
                                onFilterChange={setFilter}
                                onBegin={handleTemplateStart}
                                onEdit={handleTemplateEdit}
                                onDelete={readOnly ? undefined : setPendingDelete}
                                onViewAll={() => openOwnedCards('adventure')}
                                onCreate={createAdventure}
                            />
                        </div>
                    )}

                    {/* 7 — your cast (1:1 chat entry point) */}
                    {aiCharacters.length > 0 && (
                        <CastRail
                            cast={aiCharacters}
                            onChat={handleCharacterChat}
                            onCall={voiceEnabled && !readOnly ? callControls.startCall : undefined}
                            callsUnavailable={callControls.callsUnavailable}
                            onEdit={handleCharacterEdit}
                            onDelete={readOnly ? undefined : (character) => deleteCharacter(character.id)}
                            onViewAll={() => openOwnedCards('character')}
                        />
                    )}

                    {/* 8–10 — the quiet reference shelves: lore, worlds, items */}
                    {hasDiscreteShelf && (
                        <div className="flex flex-col gap-10 border-t border-parchment-50/[.06] pt-10">
                            {lorebooksEnabled && (
                                <LorebookRail
                                    lorebooks={railLorebooks}
                                    total={counts.lorebooks ?? null}
                                    onOpen={handleLorebookOpen}
                                    onDelete={readOnly ? undefined : (lorebook) => deleteLorebook(lorebook.id)}
                                    onViewAll={() => setPage('gallery-lorebooks')}
                                />
                            )}
                            <LibraryRail
                                title={t('landing.rail.worldsTitle')}
                                icon={Globe}
                                tone="ember"
                                items={railWorlds}
                                total={counts.worlds ?? null}
                                cardType="world"
                                deleteTitle={t('landing.rail.deleteWorldTitle')}
                                toCard={worldCardProps}
                                onEdit={handleWorldEdit}
                                onDelete={readOnly ? undefined : (world) => deleteWorld(world.id)}
                                onViewAll={() => openOwnedCards('world')}
                                data-testid="worlds-rail"
                            />
                            <LibraryRail
                                title={t('landing.rail.itemsTitle')}
                                icon={Gem}
                                tone="ember"
                                items={railItems}
                                total={counts.items ?? null}
                                cardType="item"
                                deleteTitle={t('landing.rail.deleteItemTitle')}
                                toCard={itemCardProps}
                                onEdit={handleItemEdit}
                                onDelete={readOnly ? undefined : (item) => deleteItem(item.id)}
                                onViewAll={() => openOwnedCards('item')}
                                data-testid="items-rail"
                            />
                        </div>
                    )}
                </div>
            )}
        </>
    )

    return (
        <div className="flex w-full flex-col">
            {home}
            {/* Saving the first card replaces the empty home (including the opener)
                with the dashboard. Keep the dialog mounted across that change. */}
            {setupOpen && !readOnly && <FirstChatSetup onClose={() => {
                setSetupOpen(false)
                requestAnimationFrame(() => {
                    if (document.activeElement === document.body) document.getElementById('landing-chat-setup')?.focus()
                })
            }} />}
            {archivedToast}
            <Toast open={unavailableNotice} tone="error" title={t('landing.access.creatorUnavailable')}
                onClose={() => setUnavailableNotice(false)} />
            <LandingFooter onNavigate={setPage} />

            {novelsEnabled && <NovelPendingCreations/>}
            {novelsEnabled && (
                <NovelCreateModal
                    open={novelModalOpen}
                    creating={creatingNovel}
                    onClose={() => setNovelModalOpen(false)}
                    onCreate={handleNovelCreate}
                    blocked={novelCreations?.items.some((item)=>!item.write.ack&&!item.write.rejected)}
                    recovery={<NovelPendingCreations/>}
                />
            )}

            {adventuresEnabled && (
                <ConfirmDialog
                    visible={pendingDelete !== null}
                    title={t('landing.delete.adventureTitle')}
                    message={
                        pendingDelete
                            ? t('landing.delete.adventureMessage', { name: pendingDelete.scenario?.slice(0, 80) || t('landing.delete.thisAdventure') })
                            : ''
                    }
                    confirmLabel={t('gallery.delete')}
                    variant="danger"
                    onConfirm={confirmTemplateDelete}
                    onCancel={() => setPendingDelete(null)}
                />
            )}

            {adventuresEnabled && (
                <ConfirmDialog
                    visible={pendingSessionDelete !== null}
                    title={t('landing.delete.inProgressTitle')}
                    message={
                        pendingSessionDelete
                            ? t('landing.delete.adventureMessage', { name: pendingSessionDelete.scenario?.slice(0, 80) || t('landing.delete.thisAdventure') })
                            : ''
                    }
                    confirmLabel={t('gallery.delete')}
                    variant="danger"
                    onConfirm={() => void confirmSessionDelete()}
                    onCancel={() => setPendingSessionDelete(null)}
                />
            )}

            <ConfirmDialog
                visible={pendingChatDelete !== null}
                title={t('landing.delete.chatTitle')}
                message={
                    pendingChatDelete
                        ? t('landing.delete.chatMessage', { name: chatDisplayTitle(pendingChatDelete).slice(0, 80) || t('landing.delete.thisChat') })
                        : ''
                }
                confirmLabel={t('gallery.delete')}
                variant="danger"
                onConfirm={() => void confirmChatDelete()}
                onCancel={() => setPendingChatDelete(null)}
            />

            <PersonaPickerDialog
                open={personaPick !== null}
                title={personaPick?.kind === 'chat' ? t('landing.persona.chatTitle') : t('landing.persona.adventureTitle')}
                actionLabel={personaPick?.kind === 'chat' ? t('landing.persona.startChat') : t('landing.persona.beginAdventure')}
                description={
                    personaPick?.kind === 'chat'
                        ? t('landing.persona.chatDescription')
                        : t('landing.persona.adventureDescription')
                }
                error={personaPickError}
                isConfirming={isPersonaPickConfirming}
                loading={personaPickLoading}
                characters={characters}
                onConfirm={confirmPersonaPick}
                onClose={closePersonaPick}
                onCreateCharacter={createPersona}
            />

            <PersonaPickerDialog
                open={callControls.personaPickOpen}
                title={t('landing.persona.chatTitle')}
                actionLabel={t('landing.resume.startCall')}
                description={t('landing.persona.chatDescription')}
                error={callControls.personaPickError}
                isConfirming={callControls.personaPickConfirming}
                loading={callControls.personaPickLoading}
                characters={characters}
                onConfirm={callControls.confirmPersonaPick}
                onClose={callControls.closePersonaPick}
                onCreateCharacter={createPersona}
            />
            <CallStartErrorToast error={callControls.error} onClose={callControls.clearError} />
        </div>
    )
}
