import { useBrowserConnectivity } from '@/features/novel/hooks/useBrowserConnectivity'
import type { DeviceLibraryHandle } from '@/features/novel/components/NovelDeviceLibrary'
import { useFeatureFlags } from '@/shared/hooks/useFeatureFlags'
/**
 * Application routing logic
 */

import { AssistantDock, AssistantDrafts, createMessageDrafts } from '@/features/creation/common/components/assistant/assistantSession'
import { lazy, Suspense, useContext, useEffect, useMemo, useRef, useState } from 'react'
import { useNavigation, useData, useAuth, useWorkspace } from '../hooks'
import { NavigationCoordinatorContext } from '../providers/NavigationProvider'
import { Sidebar } from '../../ui/components/Sidebar'
import { MobileTopBar } from '../../ui/components/MobileTopBar'
import { SidebarNavDrawer } from '../../ui/components/SidebarNavDrawer'
import { LoginModal } from '../../ui/components/LoginModal'
import { GuestLandingPage } from '@/features/landing/components/GuestLandingPage'
import { clearGuestIntent } from '@/features/landing/guestIntent'
import { hasAcceptedPreview, isPreviewPublicPage, rememberPreviewAcceptance } from '@/features/legal/previewAccess'
import { AppWarningModal } from '../../ui/components/AppWarningModal'
import { CookieConsentBanner } from '../../ui/components/CookieConsentBanner'
import { ServicesDownBanner } from '../../ui/components/ServicesDownBanner'
import { AppUpdateBanner } from '../../ui/components/AppUpdateBanner'
import { DataLoadErrorBanner } from '../../ui/components/DataLoadErrorBanner'
import { SidebarTasksMenu, TasksDrawer } from '../../features/tasks'
import { CardPreviewModal, useCardPreviewModal } from '../../features/cards'
import { FloatingWindowsLayer } from '../../features/floatingWindows'
import { LoadingSpinner } from '../../ui/components/LoadingSpinner'
import { PlaylistDock } from '../../ui/components/audio/PlaylistDock'
import { GlowBackdrop, cx } from '../../ui/primitives'
import { ErrorBoundary } from '../ErrorBoundary'
import { isPageFeatureEnabled } from '../../shared/featureFlags'
import { useAppChromeHidden } from '../../shared/appChrome'
import { FeatureAccessGate } from '@/features/errorPages/components/FeatureAccessGate'
import { WorkspaceNavigationBridge } from '../../features/workspaces/WorkspaceNavigationBridge'
import {
    ArchivedWorkspaceBanner,
    WorkspaceSwitchFailureNotice,
    WorkspaceUnavailableTarget,
} from '../../features/workspaces/components/WorkspaceNotices'
import { StoryReauthenticationGate } from './StoryReauthenticationGate'
import { LinkedEditorGate } from './LinkedEditorGate'
import { isRouteFeatureEnabled } from './linkAvailability'
import { guestGateFor, pageNeedsWorkspace } from './pageAccess'
import { isCharaStudioIndex } from '@/features/gallery/galleryLinks'
import {
    WorkspaceStaleDialog,
    WorkspaceStaleNotice,
    WorkspaceUnavailableGate,
} from './WorkspaceGate'

// Routes are code-split: each is its own chunk, loaded on demand. Import the LEAF
// module (not the feature barrel) so a heavy sibling (e.g. NovelStudio's TipTap)
// is never co-bundled with a light one (NovelGalleryPage). Named exports → default.
const LandingPage = lazy(() => import('../../features/landing/components/LandingPage').then(m => ({ default: m.LandingPage })))
const CharacterCreator = lazy(() => import('../../features/creation/character/components/CharacterCreator').then(m => ({ default: m.CharacterCreator })))
const CharaStudioHome = lazy(() => import('@/features/charaStudio/CharaStudioHome'))
const WorldCreator = lazy(() => import('../../features/creation/world/components/WorldCreator').then(m => ({ default: m.WorldCreator })))
const ItemCreator = lazy(() => import('../../features/creation/item/components/ItemCreator').then(m => ({ default: m.ItemCreator })))
const AdventureCreator = lazy(() => import('../../features/creation/adventure/components/AdventureCreator').then(m => ({ default: m.AdventureCreator })))
const AdventureInteraction = lazy(() => import('../../features/interaction/components/AdventureInteraction').then(m => ({ default: m.AdventureInteraction })))
const ActiveAdventuresPage = lazy(() => import('../../features/interaction/components/ActiveAdventuresPage').then(m => ({ default: m.ActiveAdventuresPage })))
const NotificationsPage = lazy(() => import('../../features/notifications/components/NotificationsPage').then(m => ({ default: m.NotificationsPage })))
const CharacterChat = lazy(() => import('../../features/characterChat/components/CharacterChat').then(m => ({ default: m.CharacterChat })))
const ChatroomPage = lazy(() => import('../../features/characterChat/components/ChatroomPage').then(m => ({ default: m.ChatroomPage })))
const CallsPage = lazy(() => import('../../features/call/components/CallsPage').then(m => ({ default: m.CallsPage })))
const LibraryPage = lazy(() => import('../../features/library/components/LibraryPage').then(m => ({ default: m.LibraryPage })))
const CommunityGalleryPage = lazy(() => import('../../features/gallery/components/CommunityGalleryPage').then(m => ({ default: m.CommunityGalleryPage })))
const AppAssistantPage = lazy(() => import('../../features/appAssistant/components/AppAssistantPage').then(m => ({ default: m.AppAssistantPage })))
const SharedCardPage = lazy(() => import('../../features/gallery/components/SharedCardPage').then(m => ({ default: m.SharedCardPage })))
const MediaGalleryPage = lazy(() => import('../../features/gallery/media/components/MediaGalleryPage').then(m => ({ default: m.MediaGalleryPage })))
const LorebookGalleryPage = lazy(() => import('../../features/lorebook/components/LorebookGalleryPage').then(m => ({ default: m.LorebookGalleryPage })))
const LorebookResourcesGalleryPage = lazy(() => import('../../features/lorebook/components/LorebookResourcesGalleryPage').then(m => ({ default: m.LorebookResourcesGalleryPage })))
const LorebookStudio = lazy(() => import('../../features/lorebook/components/LorebookStudio').then(m => ({ default: m.LorebookStudio })))
const NovelGalleryPage = lazy(() => import('../../features/novel/components/NovelGalleryPage').then(m => ({ default: m.NovelGalleryPage })))
const NovelStudio = lazy(() => import('../../features/novel/components/NovelStudio').then(m => ({ default: m.NovelStudio })))
const NovelDeviceLibrary = lazy(() => import('../../features/novel/components/NovelDeviceLibrary').then(m => ({ default: m.NovelDeviceLibrary })))
const ProfilePage = lazy(() => import('../../features/profile/components/ProfilePage').then(m => ({ default: m.ProfilePage })))
const AiSettingsPage = lazy(() => import('../../features/aiSettings/AiSettingsPage').then(m => ({ default: m.AiSettingsPage })))
const AdminLlmProfilesPage = lazy(() => import('../../features/llmProfiles/LlmProfilesPage').then(m => ({ default: m.AdminLlmProfilesPage })))
const AdminImageProfilesPage = lazy(() => import('../../features/imageProfiles/ImageProfilesPage').then(m => ({ default: m.AdminImageProfilesPage })))
const PasswordResetPage = lazy(() => import('../../features/auth/PasswordResetPage').then(m => ({ default: m.PasswordResetPage })))
const EmailVerifyPage = lazy(() => import('../../features/auth/EmailVerifyPage').then(m => ({ default: m.EmailVerifyPage })))
const GoogleCallbackPage = lazy(() => import('../../features/auth/GoogleCallbackPage').then(m => ({ default: m.GoogleCallbackPage })))
const DocsPage = lazy(() => import('../../features/docs/components/DocsPage').then(m => ({ default: m.DocsPage })))
const LegalPage = lazy(() => import('../../features/legal/components/LegalPage').then(m => ({ default: m.LegalPage })))
const AdminVoicesPage = lazy(() => import('../../features/admin/voices/components/AdminVoicesPage').then(m => ({ default: m.AdminVoicesPage })))
const VoiceStudioPage = lazy(() => import('../../features/voices/components/VoiceStudioPage').then(m => ({ default: m.VoiceStudioPage })))
const AdminCreditCodesPage = lazy(() => import('../../features/admin/creditCodes/components/AdminCreditCodesPage').then(m => ({ default: m.AdminCreditCodesPage })))
const AdminAccountsPage = lazy(() => import('../../features/admin/accounts/components/AdminAccountsPage').then(m => ({ default: m.AdminAccountsPage })))
const AdminModerationPage = lazy(() => import('@/features/admin/moderation/AdminModerationPage').then(m => ({ default: m.AdminModerationPage })))
const NotFoundPage = lazy(() => import('../../features/errorPages/components/NotFoundPage').then(m => ({ default: m.NotFoundPage })))
const GuestGateRoute = lazy(() => import('./GuestGateRoute').then(m => ({ default: m.GuestGateRoute })))

export function AppRouter() {
    useFeatureFlags()
    const { currentPage, currentHash, setPage } = useNavigation()
    const { loadingState } = useData()
    const {
        isLoginModalOpen,
        loginModalMode,
        closeLoginModal,
        openLoginModal,
        continueSignedOut,
        sessionPhase,
        authEpoch,
        accountKey,
        isAuthenticated,
    } = useAuth()
    const workspace = useWorkspace()
    // The switch coordinator (absent outside NavigationProvider, e.g. isolated tests).
    const coordinator = useContext(NavigationCoordinatorContext)
    const cardPreview = useCardPreviewModal()
    const mainRef = useRef<HTMLElement>(null)
    const online = useBrowserConnectivity()
    const [deviceLibrary, setDeviceLibrary] = useState<DeviceLibraryHandle | null>(null)
    const [assistantDock, setAssistantDock] = useState<HTMLDivElement | null>(null)
    // A login change retires only assistant drafts. It must not remount public routes such as email verification.
    const assistantDrafts = useMemo(() => createMessageDrafts(accountKey), [accountKey])
    const [mobileNavOpen, setMobileNavOpen] = useState(false)
    // The hash can name a mode or card type with a grant of its own (group chats, adventures).
    const pageEnabled = isRouteFeatureEnabled(currentPage, currentHash)
    // The public home owns its header. Studio focus mode also hides the app chrome.
    const guestHome = currentPage === 'landing' && !isAuthenticated
    const chromeHidden = (useAppChromeHidden() && currentPage === 'story') || guestHome
    const [acknowledged, setAcknowledged] = useState(hasAcceptedPreview)
    const acknowledge = () => {
        rememberPreviewAcceptance()
        setAcknowledged(true)
    }

    // Workspace R1 (docs/workspaces.md): private pages wait for the handshake and show
    // explicit unavailable/stale states; public and account pages never wait.
    const needsWorkspace = pageEnabled && pageNeedsWorkspace(currentPage, isAuthenticated)
    // Signed-out visitors get a sign-in invitation instead of pages that only list their own content.
    // It wins over the feature check: grants come from the signed-in plan, so a guest never holds one.
    const guestGate = guestGateFor(currentPage, isAuthenticated)
    // A protected session check can change auth state during either public link request.
    // Keep the page mounted so the result survives without resubmitting the proof.
    // A committed workspace switch remounts private pages: no state crosses workspaces.
    const publicLink = currentPage === 'verify-email' || currentPage === 'password-reset'
    // Both editors share the same live draft. The library and a workspace
    // change still remount the form and clear its private visual state.
    const studioIndex = currentPage === 'chara-studio' && isCharaStudioIndex(currentHash)
    const studioEditor = currentPage === 'chara-studio' && !studioIndex
    const pageKey = publicLink
        ? currentPage
        : `${studioEditor ? 'character' : currentPage}:${currentPage === 'story' ? accountKey : authEpoch}${needsWorkspace ? `:${workspace.workspaceEpoch ?? 0}` : ''}`

    useEffect(() => {
        // Navigating elsewhere takes precedence over a pending invitation.
        if (currentPage !== 'landing' && currentPage !== 'google-callback') clearGuestIntent()
        mainRef.current?.scrollTo({ top: 0, left: 0, behavior: 'auto' })
    }, [currentPage])

    useEffect(() => {
        if (sessionPhase === 'expired' || sessionPhase === 'logging_out') clearGuestIntent()
    }, [sessionPhase])

    const workspaceStale = workspace.status === 'stale'
    const workspaceBlocked = workspaceStale || workspace.status === 'unavailable'
    const [staleDialogDismissed, setStaleDialogDismissed] = useState(false)
    const reloadPage = () => window.location.reload()
    const workspaceGate: 'loading' | 'unavailable' | 'stale' | null = !needsWorkspace
        ? null
        : workspace.status === 'unavailable'
            ? 'unavailable'
            : workspaceStale && !workspace.selectedWorkspaceId
                ? 'stale'
                : workspace.status === 'idle' || workspace.status === 'loading'
                    ? 'loading'
                    : null
    // The library spinner belongs to pages that show library data.
    const showDataSpinner = !publicLink && !guestHome && loadingState.isLoading && (needsWorkspace || !isAuthenticated)
    // A URL naming content in another workspace is verified before the page loads.
    const routeStatus = needsWorkspace && workspaceGate === null ? coordinator?.routeStatus ?? 'ready' : 'ready'
    const switchFailure = coordinator?.switchFailure ?? null

    // Keep the public reader, policies and one-time links open. Gate other tools before mount.
    if (!acknowledged && !guestGate && !isPreviewPublicPage(currentPage, isAuthenticated)) {
        return <AppWarningModal onAccept={acknowledge} onLeave={() => {
            closeLoginModal()
            setPage(isAuthenticated ? 'about' : 'landing')
        }} />
    }

    return (
        // `isolate` makes this div a stacking context so the -z-10 ambience
        // paints above bg-ink-800 yet below all content (sidebar included —
        // its translucent bg-ink-900/80 lets the glow continue underneath).
        <div className="isolate flex min-h-dvh bg-ink-800 text-parchment-50">
            {/* Viewport-fixed app background: static stone grain underneath,
                breathing candlelight on top. Stays put while <main> scrolls, so
                it never crops at a section edge. */}
            <div aria-hidden className="pointer-events-none fixed inset-0 -z-10">
                <div className="app-stone absolute inset-0" />
                <GlowBackdrop variant="page" />
            </div>
            {!chromeHidden && <Sidebar
                className="hidden lg:flex"
                renderTasks={({ collapsed }) => <SidebarTasksMenu collapsed={collapsed} />}
            />}
            {/* `relative`: <main> is the scroller, so it must also be the containing
                block — an absolute descendant with no positioned ancestor (an
                `sr-only` label) would otherwise anchor to the document, escape
                this scroll and give the whole page a second scrollbar. */}
            <AssistantDock.Provider value={assistantDock}>
            <AssistantDrafts.Provider value={assistantDrafts}>
            <main ref={mainRef} data-app-main className={cx('relative flex h-dvh min-w-0 flex-1 flex-col overflow-y-auto', guestHome && 'scroll-pt-24')}>
                {!chromeHidden && <MobileTopBar onOpenNav={() => setMobileNavOpen(true)} />}
                <ServicesDownBanner />
                {/* A stale build keeps the update banner up even after "Not now". */}
                <AppUpdateBanner updateAvailable={workspaceStale ? true : undefined} />
                {/* Blocking workspace states replace the data-load banner (docs/workspaces.md). */}
                {!workspaceBlocked && <DataLoadErrorBanner />}
                {switchFailure && coordinator && (
                    <WorkspaceSwitchFailureNotice
                        failure={switchFailure}
                        sourceName={workspace.selectedWorkspace?.name ?? ''}
                        onDismiss={coordinator.dismissSwitchFailure}
                    />
                )}
                {needsWorkspace && workspaceGate === null && routeStatus === 'ready' && <ArchivedWorkspaceBanner />}
                {isAuthenticated && isPageFeatureEnabled('story') && ['library', 'gallery-stories', 'story'].includes(currentPage) && <Suspense fallback={null}>
                    <NovelDeviceLibrary ref={setDeviceLibrary} key={accountKey}
                        showEntry={workspaceGate === 'unavailable' ? online : currentPage !== 'story' || workspaceGate !== null} />
                </Suspense>}
                {workspaceGate === 'unavailable' ? (
                    <WorkspaceUnavailableGate onRetry={workspace.refreshWorkspaces} offline={!online}
                        onOpenCopies={!online ? deviceLibrary?.open : undefined} />
                ) : workspaceGate === 'stale' ? (
                    <WorkspaceStaleNotice onReload={reloadPage} />
                ) : routeStatus === 'unavailable' ? (
                    <WorkspaceUnavailableTarget
                        showLibrary
                        onLibrary={() => setPage('library')}
                        onHome={() => setPage('landing')}
                    />
                ) : workspaceGate === 'loading' || routeStatus === 'resolving' || showDataSpinner ? (
                    <div className="flex min-h-full flex-1 items-center justify-center">
                        <LoadingSpinner />
                    </div>
                ) : (
                    // Keyed on the page so a crash resets when the user navigates
                    // away; scoped to <main> so the sidebar/nav/modals survive it.
                    <ErrorBoundary scope="page" inline key={pageKey}>
                        <Suspense fallback={<div className="flex min-h-full flex-1 items-center justify-center"><LoadingSpinner /></div>}>
                            {guestGate ? (
                                <GuestGateRoute page={currentPage} kind={guestGate} />
                            ) : !pageEnabled ? (
                                <FeatureAccessGate onSignIn={() => openLoginModal('login')} />
                            ) : (
                                <>
                                    {currentPage === 'landing' && (guestHome ? <GuestLandingPage /> : <LandingPage />)}
                                    {currentPage === 'library' && <LibraryPage />}
                                    {currentPage === 'gallery-lorebooks' && <LorebookGalleryPage />}
                                    {currentPage === 'gallery-resources' && <LorebookResourcesGalleryPage />}
                                    {currentPage === 'gallery-stories' && <NovelGalleryPage />}
                                    {currentPage === 'gallery-media' && <MediaGalleryPage />}
                                    {currentPage === 'community' && <CommunityGalleryPage />}
                                    {currentPage === 'assistant' && <AppAssistantPage />}
                                    {currentPage === 'shared-card' && <SharedCardPage />}
                                    {studioIndex && <CharaStudioHome />}
                                    {(currentPage === 'character' || studioEditor) && <CharacterCreator />}
                                    {currentPage === 'world' && <WorldCreator />}
                                    {currentPage === 'item' && <ItemCreator />}
                                    {currentPage === 'adventure' && <LinkedEditorGate page="adventure"><AdventureCreator /></LinkedEditorGate>}
                                    {currentPage === 'lorebook' && <LinkedEditorGate page="lorebook"><LorebookStudio /></LinkedEditorGate>}
                                    {currentPage === 'story' && (
                                        // Every wrapper must propagate the stretched height: the
                                        // studio fills what is left of the viewport via flex (below
                                        // the mobile top bar and any banner), so no wrapper here may
                                        // be auto-height or claim the full page height for itself.
                                        <div className="relative flex min-h-0 flex-1 flex-col">
                                            <div
                                                key={accountKey}
                                                inert={sessionPhase === 'expired'}
                                                aria-hidden={sessionPhase === 'expired' || undefined}
                                                className={cx(
                                                    'flex min-h-0 flex-1 flex-col',
                                                    sessionPhase === 'expired' && 'invisible pointer-events-none select-none',
                                                )}
                                            >
                                                <LinkedEditorGate page="story"><NovelStudio /></LinkedEditorGate>
                                            </div>
                                            {sessionPhase === 'expired' && (
                                                <StoryReauthenticationGate
                                                    onLogin={openLoginModal}
                                                    onContinueSignedOut={() => {
                                                        continueSignedOut()
                                                        setPage('landing')
                                                    }}
                                                />
                                            )}
                                        </div>
                                    )}
                                    {currentPage === 'active-adventures' && <ActiveAdventuresPage />}
                                    {currentPage === 'notifications' && <NotificationsPage />}
                                    {currentPage === 'interaction' && <AdventureInteraction />}
                                    {currentPage === 'character-chat' && <CharacterChat />}
                                    {currentPage === 'chatroom' && <ChatroomPage />}
                                    {currentPage === 'calls' && <CallsPage />}
                                    {currentPage === 'profile' && <ProfilePage />}
                                    {currentPage === 'ai-settings' && <AiSettingsPage key={accountKey} />}
                                    {currentPage === 'admin-llm-profiles' && <AdminLlmProfilesPage key={accountKey} />}
                                    {currentPage === 'admin-image-profiles' && <AdminImageProfilesPage key={accountKey} />}
                                    {currentPage === 'password-reset' && <PasswordResetPage />}
                                    {currentPage === 'verify-email' && <EmailVerifyPage />}
                                    {currentPage === 'google-callback' && <GoogleCallbackPage />}
                                    {currentPage === 'voice-studio' && <VoiceStudioPage />}
                                    {currentPage === 'admin-voices' && <AdminVoicesPage />}
                                    {currentPage === 'admin-credit-codes' && <AdminCreditCodesPage />}
                                    {currentPage === 'admin-accounts' && <AdminAccountsPage />}
                                    {currentPage === 'admin-moderation' && <AdminModerationPage />}
                                    {currentPage === 'docs' && <DocsPage />}
                                    {currentPage === 'about' && <LegalPage page="about" />}
                                    {currentPage === 'contact' && <LegalPage page="contact" />}
                                    {currentPage === 'privacy' && <LegalPage page="privacy" />}
                                    {currentPage === 'disclaimer' && <LegalPage page="disclaimer" />}
                                    {currentPage === 'terms' && <LegalPage page="terms" />}
                                    {currentPage === 'not-found' && <NotFoundPage />}
                                </>
                            )}
                        </Suspense>
                    </ErrorBoundary>
                )}
            </main>
            </AssistantDrafts.Provider>
            </AssistantDock.Provider>
            <div ref={setAssistantDock} className="empty:hidden" />

            {!chromeHidden && <SidebarNavDrawer open={mobileNavOpen} onClose={() => setMobileNavOpen(false)} />}
            {/* Origin links, creator returns and creation-origin cleanup for the switch coordinator. */}
            <WorkspaceNavigationBridge />

            {/* Global Login Modal */}
            <LoginModal
                isOpen={isLoginModalOpen}
                onClose={closeLoginModal}
                initialMode={loginModalMode}
                onAcknowledge={acknowledged ? undefined : acknowledge}
            />
            <WorkspaceStaleDialog
                open={workspaceStale && needsWorkspace && workspace.selectedWorkspaceId !== null && !staleDialogDismissed}
                onReload={reloadPage}
                onDismiss={() => setStaleDialogDismissed(true)}
            />
            <CookieConsentBanner />
            <div key={`private-overlays:${authEpoch}`}>
                <TasksDrawer />
                <PlaylistDock onOpenCard={cardPreview.openCardPreview} />
                <CardPreviewModal
                    target={cardPreview.target}
                    card={cardPreview.card}
                    loading={cardPreview.loading}
                    error={cardPreview.error}
                    onClose={cardPreview.closeCardPreview}
                    showUsage
                />
                <FloatingWindowsLayer />
            </div>
        </div>
    )
}
