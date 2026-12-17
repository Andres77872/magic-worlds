import { APP_WARNING_ACCEPTANCE_KEY } from '@/features/legal/previewAccess'
import { authSession } from '@/infrastructure/api/authSession'
import { setAllTestFeatureFlags, setTestFeatureFlags } from '@/shared/hooks/testing/featureFlagTestUtils'
import { fireEvent, render, screen } from '@testing-library/react'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'

const mocks = vi.hoisted(() => ({
    page: 'library' as string,
    isAuthenticated: false,
    setPage: vi.fn(),
    openLoginModal: vi.fn(),
}))

vi.mock('../hooks', () => ({
    useNavigation: () => ({ currentPage: mocks.page, setPage: mocks.setPage }),
    useData: () => ({ loadingState: { isLoading: false } }),
    useWorkspace: () => ({
        status: mocks.isAuthenticated ? 'ready' : 'idle',
        selectedWorkspaceId: mocks.isAuthenticated ? '0f1e2d3c-4b5a-4978-8a6b-5c4d3e2f1a0b' : null,
        selectedWorkspace: null,
        workspaceEpoch: 1,
        hasHiddenWorkspaces: false,
        refreshWorkspaces: vi.fn(async () => undefined),
    }),
    useAuth: () => ({
        isAuthenticated: mocks.isAuthenticated,
        authEpoch: 1,
        accountKey: 'account-1',
        sessionPhase: mocks.isAuthenticated ? 'authenticated' : 'signed_out',
        isLoginModalOpen: false,
        loginModalMode: 'login',
        closeLoginModal: vi.fn(),
        openLoginModal: mocks.openLoginModal,
        continueSignedOut: vi.fn(),
    }),
}))
vi.mock('../../features/library/components/LibraryPage', () => ({ LibraryPage: () => <h1>Library page</h1> }))
vi.mock('../../features/notifications/components/NotificationsPage', () => ({ NotificationsPage: () => <h1>Notifications page</h1> }))
vi.mock('../../features/characterChat/components/ChatroomPage', () => ({ ChatroomPage: () => <h1>Chatroom page</h1> }))
vi.mock('../../features/gallery/media/components/MediaGalleryPage', () => ({ MediaGalleryPage: () => <h1>Media page</h1> }))
vi.mock('../../features/landing/components/GuestLandingPage', () => ({ GuestLandingPage: () => <h1>Landing page</h1> }))
vi.mock('../../features/landing/components/LandingPage', () => ({ LandingPage: () => <h1>Landing page</h1> }))
vi.mock('../../features/gallery/components/CommunityGalleryPage', () => ({ CommunityGalleryPage: () => <h1>Community page</h1> }))
vi.mock('../../features/gallery/components/SharedCardPage', () => ({ SharedCardPage: () => <h1>Shared card page</h1> }))
vi.mock('../../features/novel/components/NovelDeviceLibrary', () => ({ NovelDeviceLibrary: () => null }))
vi.mock('../../ui/components/Sidebar', () => ({ Sidebar: () => <aside>Sidebar</aside> }))
vi.mock('../../ui/components/MobileTopBar', () => ({ MobileTopBar: () => <div>Mobile navigation</div> }))
vi.mock('../../ui/components/SidebarNavDrawer', () => ({ SidebarNavDrawer: () => null }))
vi.mock('../../ui/components/LoginModal', () => ({ LoginModal: () => null }))
vi.mock('../../ui/components/CookieConsentBanner', () => ({ CookieConsentBanner: () => null }))
vi.mock('../../ui/components/ServicesDownBanner', () => ({ ServicesDownBanner: () => null }))
vi.mock('../../ui/components/AppUpdateBanner', () => ({ AppUpdateBanner: () => null }))
vi.mock('../../ui/components/DataLoadErrorBanner', () => ({ DataLoadErrorBanner: () => null }))
vi.mock('../../ui/components/audio/PlaylistDock', () => ({ PlaylistDock: () => null }))
vi.mock('../../features/tasks', () => ({ SidebarTasksMenu: () => null, TasksDrawer: () => null }))
vi.mock('../../features/cards', () => ({ CardPreviewModal: () => null, useCardPreviewModal: () => ({}) }))
vi.mock('../../features/floatingWindows', () => ({ FloatingWindowsLayer: () => null }))

import { AppRouter } from './AppRouter'

const originalScrollTo = Element.prototype.scrollTo

// These route tests run on a device that has already entered the app.
beforeEach(() => localStorage.setItem(APP_WARNING_ACCEPTANCE_KEY, 'accepted'))
afterEach(() => localStorage.removeItem(APP_WARNING_ACCEPTANCE_KEY))

describe('AppRouter guest gate', () => {
    beforeEach(() => {
        Element.prototype.scrollTo = vi.fn()
        setAllTestFeatureFlags(true)
        mocks.page = 'library'
        mocks.isAuthenticated = false
        mocks.setPage.mockClear()
        mocks.openLoginModal.mockClear()
    })

    afterEach(() => {
        Element.prototype.scrollTo = originalScrollTo
    })

    it('offers a single public home, then gates the signed-in library before it can mount', async () => {
        localStorage.removeItem(APP_WARNING_ACCEPTANCE_KEY)
        mocks.page = 'landing'
        const view = render(<AppRouter />)
        expect(await screen.findByRole('heading', { name: 'Landing page' })).toBeVisible()
        expect(screen.queryByRole('dialog')).toBeNull()
        expect(screen.queryByText('Sidebar')).toBeNull()
        expect(screen.queryByText('Mobile navigation')).toBeNull()
        expect(localStorage.getItem(APP_WARNING_ACCEPTANCE_KEY)).toBeNull()
        mocks.page = 'library'
        mocks.isAuthenticated = true
        view.rerender(<AppRouter />)
        expect(screen.getByRole('dialog', { name: 'Before you continue' })).toBeVisible()
        expect(screen.queryByRole('heading', { name: 'Library page' })).toBeNull()
        fireEvent.click(screen.getByRole('button', { name: /I’m 18 or older/ }))
        expect(await screen.findByRole('heading', { name: 'Library page' })).toBeVisible()
        expect(localStorage.getItem(APP_WARNING_ACCEPTANCE_KEY)).toBe('accepted')
    })

    it('leaves a direct tool link without recording acceptance', () => {
        localStorage.removeItem(APP_WARNING_ACCEPTANCE_KEY)
        mocks.page = 'character'
        render(<AppRouter />)
        fireEvent.click(screen.getByRole('button', { name: 'Leave without confirming' }))
        expect(mocks.setPage).toHaveBeenCalledWith('landing')
        expect(localStorage.getItem(APP_WARNING_ACCEPTANCE_KEY)).toBeNull()
    })

    it('invites a guest to sign up instead of rendering the Library', async () => {
        render(<AppRouter />)

        expect(await screen.findByRole('heading', { name: 'Your library lives here' })).toBeInTheDocument()
        expect(screen.queryByRole('heading', { name: 'Library page' })).not.toBeInTheDocument()

        fireEvent.click(screen.getByRole('button', { name: 'Create account' }))
        expect(mocks.openLoginModal).toHaveBeenLastCalledWith('register')
        fireEvent.click(screen.getByRole('button', { name: 'Sign in' }))
        expect(mocks.openLoginModal).toHaveBeenLastCalledWith('login')
        fireEvent.click(screen.getByRole('button', { name: 'Back to Explore' }))
        expect(mocks.setPage).toHaveBeenCalledWith('landing')
    })

    it.each([
        ['notifications', 'Know when the magic is ready', 'Notifications page'],
        ['chatroom', 'Pick up where you left off', 'Chatroom page'],
        ['gallery-media', 'Every portrait and theme, collected', 'Media page'],
    ])('never mounts %s for a guest (no private requests, no false "session expired")', async (page, gateTitle, pageHeading) => {
        mocks.page = page
        render(<AppRouter />)

        expect(await screen.findByRole('heading', { name: gateTitle })).toBeInTheDocument()
        expect(screen.queryByRole('heading', { name: pageHeading })).not.toBeInTheDocument()
    })

    it('keeps public pages open to guests', async () => {
        mocks.page = 'landing'
        render(<AppRouter />)

        expect(await screen.findByRole('heading', { name: 'Landing page' })).toBeInTheDocument()
        expect(screen.queryByTestId('guest-gate')).not.toBeInTheDocument()
    })

    it('renders the page itself once signed in', async () => {
        mocks.isAuthenticated = true
        render(<AppRouter />)

        expect(await screen.findByRole('heading', { name: 'Library page' })).toBeInTheDocument()
        expect(screen.queryByTestId('guest-gate')).not.toBeInTheDocument()
    })
})

describe('AppRouter guest gate without feature grants', () => {
    // As in production: grants come from the signed-in plan, so a guest holds none.
    beforeEach(() => {
        Element.prototype.scrollTo = vi.fn()
        authSession.continueSignedOut()
        mocks.isAuthenticated = false
        mocks.setPage.mockClear()
        mocks.openLoginModal.mockClear()
    })

    afterEach(() => {
        Element.prototype.scrollTo = originalScrollTo
    })

    it.each(['community', 'shared-card'])('invites a guest to sign in on %s instead of an endless feature check', async (page) => {
        mocks.page = page
        render(<AppRouter />)

        expect(await screen.findByRole('heading', { name: 'Cards shared by the community' })).toBeInTheDocument()
        expect(screen.queryByText('Checking feature access…')).not.toBeInTheDocument()
        fireEvent.click(screen.getByRole('button', { name: 'Sign in' }))
        expect(mocks.openLoginModal).toHaveBeenLastCalledWith('login')
    })

    it('shows a gated library page its own invitation', async () => {
        mocks.page = 'gallery-lorebooks'
        render(<AppRouter />)

        expect(await screen.findByRole('heading', { name: 'Your library lives here' })).toBeInTheDocument()
    })

    it('asks a guest to sign in on a gated page without an invitation of its own', async () => {
        mocks.page = 'voice-studio'
        render(<AppRouter />)

        expect(await screen.findByText('Sign in to use this feature.')).toBeInTheDocument()
        expect(screen.queryByText('Checking feature access…')).not.toBeInTheDocument()
        fireEvent.click(screen.getByRole('button', { name: 'Sign in' }))
        expect(mocks.openLoginModal).toHaveBeenLastCalledWith('login')
    })

    it('keeps the permission check for a signed-in account without the grant', async () => {
        setTestFeatureFlags({ communityCards: false }, { replace: true })
        mocks.isAuthenticated = true
        mocks.page = 'community'
        render(<AppRouter />)

        expect(await screen.findByText('This feature is not available for your account.')).toBeInTheDocument()
        expect(screen.queryByTestId('guest-gate')).not.toBeInTheDocument()
        expect(screen.queryByRole('heading', { name: 'Community page' })).not.toBeInTheDocument()
    })
})
