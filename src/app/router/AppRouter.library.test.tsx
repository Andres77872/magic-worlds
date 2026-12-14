import { APP_WARNING_ACCEPTANCE_KEY } from '@/features/legal/previewAccess'
import { setTestFeatureFlags, setAllTestFeatureFlags } from '@/shared/hooks/testing/featureFlagTestUtils'
import { act, render, screen } from '@testing-library/react'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import type { NavigationCoordinatorValue, SwitchFailure } from '../providers/NavigationProvider'

const mocks = vi.hoisted(() => ({
    page: 'library' as string,
    hash: '',
    isAuthenticated: true,
    setPage: vi.fn(),
    workspace: {
        status: 'ready' as const,
        selectedWorkspaceId: '0f1e2d3c-4b5a-4978-8a6b-5c4d3e2f1a0b',
        selectedWorkspace: { name: 'Main library' },
        workspaceEpoch: 1,
        hasHiddenWorkspaces: false,
        refreshWorkspaces: vi.fn(async () => undefined),
    },
}))

vi.mock('../hooks', () => ({
    useNavigation: () => ({ currentPage: mocks.page, currentHash: mocks.hash, setPage: mocks.setPage }),
    useData: () => ({ loadingState: { isLoading: false } }),
    useWorkspace: () => mocks.workspace,
    useAuth: () => ({
        isAuthenticated: mocks.isAuthenticated,
        authEpoch: 1,
        accountKey: 'account-1',
        sessionPhase: mocks.isAuthenticated ? 'authenticated' : 'signed_out',
        isLoginModalOpen: false,
        closeLoginModal: vi.fn(),
        openLoginModal: vi.fn(),
        continueSignedOut: vi.fn(),
    }),
}))
vi.mock('../../features/library/components/LibraryPage', () => ({ LibraryPage: () => <h1>Library page</h1> }))
vi.mock('../../features/gallery/components/CommunityGalleryPage', () => ({ CommunityGalleryPage: () => <h1>Community page</h1> }))
vi.mock('../../features/characterChat/components/ChatroomPage', () => ({ ChatroomPage: () => <h1>Chatroom page</h1> }))
vi.mock('../../features/errorPages/components/NotFoundPage', () => ({ NotFoundPage: () => <h1>Not found</h1> }))
vi.mock('../../features/novel/components/NovelStudio', () => ({ NovelStudio: () => <h1>Novel workspace</h1> }))
vi.mock('../../features/novel/components/NovelGalleryPage', () => ({ NovelGalleryPage: () => <h1>Novel library</h1> }))
vi.mock('../../ui/components/Sidebar', () => ({ Sidebar: () => null }))
vi.mock('../../ui/components/MobileTopBar', () => ({ MobileTopBar: () => null }))
vi.mock('../../ui/components/SidebarNavDrawer', () => ({ SidebarNavDrawer: () => null }))
vi.mock('../../ui/components/LoginModal', () => ({ LoginModal: () => null }))
vi.mock('../../ui/components/AppWarningModal', () => ({ AppWarningModal: () => null }))
vi.mock('../../ui/components/CookieConsentBanner', () => ({ CookieConsentBanner: () => null }))
vi.mock('../../ui/components/ServicesDownBanner', () => ({ ServicesDownBanner: () => null }))
vi.mock('../../ui/components/AppUpdateBanner', () => ({ AppUpdateBanner: () => null }))
vi.mock('../../ui/components/DataLoadErrorBanner', () => ({ DataLoadErrorBanner: () => null }))
vi.mock('../../ui/components/audio/PlaylistDock', () => ({ PlaylistDock: () => null }))
vi.mock('../../features/tasks', () => ({ SidebarTasksMenu: () => null, TasksDrawer: () => null }))
vi.mock('../../features/cards', () => ({ CardPreviewModal: () => null, useCardPreviewModal: () => ({}) }))
vi.mock('../../features/floatingWindows', () => ({ FloatingWindowsLayer: () => null }))

import { NavigationCoordinatorContext } from '../providers/NavigationProvider'
import { AppRouter } from './AppRouter'

const originalScrollTo = Element.prototype.scrollTo

// These route tests run on a device that has already entered the app.
beforeEach(() => localStorage.setItem(APP_WARNING_ACCEPTANCE_KEY, 'accepted'))
afterEach(() => localStorage.removeItem(APP_WARNING_ACCEPTANCE_KEY))

function coordinator(overrides: Partial<NavigationCoordinatorValue> = {}): NavigationCoordinatorValue {
    return {
        navigate: vi.fn(async () => 'navigated' as const),
        switchingTo: null,
        switchFailure: null,
        dismissSwitchFailure: vi.fn(),
        routeStatus: 'ready',
        ...overrides,
    }
}

function renderRouter(value: NavigationCoordinatorValue) {
    return render(
        <NavigationCoordinatorContext.Provider value={value}>
            <AppRouter />
        </NavigationCoordinatorContext.Provider>,
    )
}

describe('AppRouter Library and workspace routing', () => {
    beforeEach(() => {
        Element.prototype.scrollTo = vi.fn()
        mocks.page = 'library'
        mocks.hash = ''
        mocks.isAuthenticated = true
        mocks.setPage.mockClear()
    })

    afterEach(() => {
        Element.prototype.scrollTo = originalScrollTo
        vi.unstubAllEnvs()
    })

    it.each(['community', 'shared-card', 'voice-studio', 'calls', 'gallery-lorebooks', 'lorebook',
        'gallery-resources', 'gallery-stories', 'story', 'adventure', 'active-adventures', 'interaction', 'assistant'])(
        'blocks %s with all product permissions off', async (page) => {
            setAllTestFeatureFlags(false)
            mocks.page = page
            renderRouter(coordinator())
            expect(await screen.findByText('This feature is not available on your current plan.')).toBeInTheDocument()
        },
    )

    it.each([
        ['calls', 'voices', 'calls'], ['gallery-resources', 'lorebooks', 'lorebookResources'],
    ] as const)('keeps %s unavailable when its parent is off and child is on', async (page, parent, child) => {
        setAllTestFeatureFlags(true)
        setTestFeatureFlags({ [parent]: false })
        setTestFeatureFlags({ [child]: true })
        mocks.page = page
        renderRouter(coordinator())
        expect(await screen.findByText('This feature is not available on your current plan.')).toBeInTheDocument()
    })

    // The hash can name a card type or a mode with a grant of its own. These are the
    // routes old `#/gallery/<type>` links open, so a missing grant shows the gate here.
    it.each([
        ['library', '#/library?card_type=adventure_template', 'adventures', 'Library page'],
        ['library', '#/library?card_type=adventure_template&reveal=adventure_template%3At1', 'adventures', 'Library page'],
        ['community', '#/community?card_type=adventure_template', 'adventures', 'Community page'],
        ['community', '#/community?card=adventure_template%3At1', 'adventures', 'Community page'],
        ['chatroom', '#/chatroom?mode=group-chat', 'groupChats', 'Chatroom page'],
    ] as const)('shows the plan gate on %s at %s without %s, and the page with it', async (page, hash, grant, heading) => {
        setAllTestFeatureFlags(true)
        setTestFeatureFlags({ [grant]: false })
        mocks.page = page
        mocks.hash = hash
        renderRouter(coordinator())
        expect(await screen.findByText('This feature is not available on your current plan.')).toBeInTheDocument()
        expect(screen.queryByRole('heading', { name: heading })).not.toBeInTheDocument()

        act(() => setTestFeatureFlags({ [grant]: true }))
        expect(await screen.findByRole('heading', { name: heading })).toBeInTheDocument()
    })

    it.each([
        ['library', '#/library?card_type=world', 'Library page'],
        ['community', '#/community?card_type=world', 'Community page'],
        ['chatroom', '#/chatroom', 'Chatroom page'],
    ] as const)('keeps %s at %s open when adventures and group chats are off', async (page, hash, heading) => {
        setAllTestFeatureFlags(true)
        setTestFeatureFlags({ adventures: false })
        setTestFeatureFlags({ groupChats: false })
        mocks.page = page
        mocks.hash = hash
        renderRouter(coordinator())
        expect(await screen.findByRole('heading', { name: heading })).toBeInTheDocument()
    })

    it.each([
        ['library', '#/library?card_type=character&character_role=character&reveal=character%3Ac1'],
        ['community', '#/community?card_type=world&card=world%3Aw1'],
        ['chatroom', '#/chatroom?mode=group-chat'],
    ] as const)('invites a signed-out visitor to sign in on %s at %s', async (page, hash) => {
        setAllTestFeatureFlags(true)
        mocks.isAuthenticated = false
        mocks.page = page
        mocks.hash = hash
        renderRouter(coordinator())
        expect(await screen.findByTestId('guest-gate')).toBeInTheDocument()
        expect(screen.queryByRole('heading', { name: / page$/ })).not.toBeInTheDocument()
        expect(screen.queryByText('This feature is not available on your current plan.')).not.toBeInTheDocument()
    })

    it('renders the globally released Library with every temporary permission off', async () => {
        setAllTestFeatureFlags(false)
        const view = renderRouter(coordinator())
        expect(await screen.findByRole('heading', { name: 'Library page' })).toBeInTheDocument()

        view.rerender(
            <NavigationCoordinatorContext.Provider value={coordinator()}>
                <AppRouter />
            </NavigationCoordinatorContext.Provider>,
        )
        expect(await screen.findByRole('heading', { name: 'Library page' })).toBeInTheDocument()
    })

    it('opens the novel route after a grant and removes it as soon as access is revoked', async () => {
        setAllTestFeatureFlags(false)
        mocks.page = 'story'
        renderRouter(coordinator())
        expect(await screen.findByText('This feature is not available on your current plan.')).toBeInTheDocument()
        act(() => setTestFeatureFlags({ novels: true }))
        expect(await screen.findByRole('heading', { name: 'Novel workspace' })).toBeInTheDocument()
        act(() => setTestFeatureFlags({ novels: null }))
        expect(screen.queryByRole('heading', { name: 'Novel workspace' })).not.toBeInTheDocument()
        expect(screen.getByText('This feature is not available on your current plan.')).toBeInTheDocument()
    })

    it('holds content while a URL is verified and shows the unavailable target instead of this workspace', async () => {

        const view = renderRouter(coordinator({ routeStatus: 'resolving' }))
        expect(screen.queryByRole('heading', { name: 'Library page' })).not.toBeInTheDocument()

        view.rerender(
            <NavigationCoordinatorContext.Provider value={coordinator({ routeStatus: 'unavailable' })}>
                <AppRouter />
            </NavigationCoordinatorContext.Provider>,
        )
        expect(screen.getByRole('heading', { name: 'This content isn’t available' })).toBeInTheDocument()
        expect(screen.queryByRole('heading', { name: 'Library page' })).not.toBeInTheDocument()
        screen.getByRole('button', { name: 'Go to library' }).click()
        expect(mocks.setPage).toHaveBeenCalledWith('library')
    })

    it('reports a failed switch while the source workspace stays open', async () => {

        const retry = vi.fn()
        const failure: SwitchFailure = { reason: 'call', workspaceId: '1a2b3c4d-5e6f-4a7b-8c9d-0e1f2a3b4c5d', retry }
        renderRouter(coordinator({ switchFailure: failure }))
        expect(await screen.findByRole('heading', { name: 'Library page' })).toBeInTheDocument()
        expect(screen.getByRole('alert')).toHaveTextContent('The active call could not be ended, so you’re still in Main library. Try again.')
        screen.getByRole('button', { name: 'Try again' }).click()
        expect(retry).toHaveBeenCalledOnce()
    })
})
