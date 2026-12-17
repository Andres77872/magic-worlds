import { beforeEach as beforeEachGrantedFeatures } from 'vitest'
import { setAllTestFeatureFlags as grantFixtureFeatures } from '@/shared/hooks/testing/featureFlagTestUtils'
beforeEachGrantedFeatures(() => grantFixtureFeatures(true))
import { setTestFeatureFlags } from '@/shared/hooks/testing/featureFlagTestUtils'
import { fireEvent, render, screen, within } from '@testing-library/react'
import type { ComponentProps } from 'react'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { AuthContext } from '@/app/providers/AuthProvider'
import { ApiStatusContext, type ApiStatusContextValue } from '@/app/providers/apiStatusContext'
import { BackgroundTasksContext } from '@/app/providers/backgroundTasksContext'
import { NavigationProvider } from '@/app/providers/NavigationProvider'
import type { User } from '@/shared'
import { Sidebar } from './Sidebar'

type AuthValue = NonNullable<ComponentProps<typeof AuthContext.Provider>['value']>
type BackgroundTasksValue = NonNullable<ComponentProps<typeof BackgroundTasksContext.Provider>['value']>

const baseAuth: AuthValue = {
    isAuthenticated: false,
    user: null,
    token: null,
    projects: [],
    isLoading: false,
    error: null,
    sessionPhase: 'signed_out',
    authEpoch: 0,
    accountKey: 'test',
    userHash: null,
    isLoginModalOpen: false,
    login: async () => false,
    register: async () => false,
    loginWithGoogle: async () => undefined,
    completeGoogleLogin: async () => false,
    logout: async () => undefined,
    continueSignedOut: () => undefined,
    updateUser: () => undefined,
    clearError: () => undefined,
    openLoginModal: () => undefined,
    closeLoginModal: () => undefined,
}

const mockUser: User = {
    user_hash: 'u_lyra',
    username: 'Lyra the Bard',
    email: null,
    user_type: 'player',
    created_at: null,
    updated_at: null,
}

const backgroundTasks: BackgroundTasksValue = {
    tasks: [],
    taskBuckets: { active: [], completed: [], failed: [] },
    activeTasks: [],
    activeCount: 0,
    drawerOpen: false,
    openDrawer: () => undefined,
    closeDrawer: () => undefined,
    refreshTasks: async () => undefined,
    registerTask: () => undefined,
    registerThemeSongJob: () => undefined,
    cancelTask: async () => {
        throw new Error('not implemented in test')
    },
    clearTerminalTasks: async () => undefined,
    terminalHasMore: { completed: false, failed: false },
    loadMoreTerminalTasks: async () => undefined,
}

const dependencyStatus: ApiStatusContextValue = {
    status: 'online',
    checkedAt: '2026-06-11T20:11:09.721371Z',
    services: [
        {
            id: 'magic_worlds_api',
            label: 'Magic Worlds API',
            status: 'ok',
            components: [
                { id: 'mysql', label: 'MySQL', status: 'ok', latency_ms: 3, components: [] },
                { id: 'api_auth', label: 'API Auth', status: 'ok', latency_ms: 12, components: [] },
            ],
        },
        {
            id: 'llm_providers',
            label: 'LLM Providers / Agent AI',
            status: 'ok',
            latency_ms: 42,
            components: [],
        },
        {
            id: 'user_providers',
            label: 'User / Auth Providers',
            status: 'ok',
            components: [
                { id: 'database', label: 'Database', status: 'ok', message: 'Database accessible', components: [] },
                { id: 'redis', label: 'Redis', status: 'ok', message: 'Redis accessible', components: [] },
            ],
        },
    ],
}

function renderSidebar(auth: AuthValue, apiStatus: ApiStatusContextValue = dependencyStatus) {
    return render(
        <NavigationProvider>
            <AuthContext.Provider value={auth}>
                <ApiStatusContext.Provider value={apiStatus}>
                    <BackgroundTasksContext.Provider value={backgroundTasks}>
                        <Sidebar />
                    </BackgroundTasksContext.Provider>
                </ApiStatusContext.Provider>
            </AuthContext.Provider>
        </NavigationProvider>,
    )
}

function stubRect(element: Element) {
    vi.spyOn(element, 'getBoundingClientRect').mockReturnValue({
        x: 32,
        y: 80,
        top: 80,
        left: 32,
        right: 72,
        bottom: 120,
        width: 40,
        height: 40,
        toJSON: () => ({}),
    } as DOMRect)
}

describe('Sidebar API status', () => {
    beforeEach(() => {
        vi.clearAllMocks()
        setTestFeatureFlags({ communityCards: true })
        setTestFeatureFlags({ lorebooks: true })
        setTestFeatureFlags({ lorebookResources: true })
        setTestFeatureFlags({ voices: true })
        setTestFeatureFlags({ calls: true })
        setTestFeatureFlags({ novels: true })
        setTestFeatureFlags({ groupChats: true })
        setTestFeatureFlags({ adventures: true })
        // These cases cover the pre-Workspace navigation; a local .env may turn the flag on
        // (the workspace navigation is covered by Sidebar.workspace.test.tsx).

        window.localStorage.removeItem('magic-worlds-sidebar-collapsed')
        window.localStorage.removeItem('magic-worlds-sidebar-groups')
    })

    afterEach(() => {
        vi.unstubAllGlobals()
        vi.unstubAllEnvs()
    })

    it('shows service status and reaches docs + log in from the account menu while signed out', async () => {
        renderSidebar(baseAuth)

        expect(await screen.findByRole('status', { name: 'Service online' })).toBeInTheDocument()

        fireEvent.click(screen.getByRole('button', { name: 'Account menu' }))
        const menu = screen.getByRole('menu', { name: 'Account' })
        expect(within(menu).getByRole('menuitem', { name: 'Docs' })).toBeInTheDocument()
        expect(within(menu).getByRole('menuitem', { name: 'Sign in' })).toBeInTheDocument()
    })

    it('opens a floating view of what is working from the status control', async () => {
        renderSidebar({ ...baseAuth, isAuthenticated: true, user: mockUser })

        fireEvent.click(await screen.findByRole('button', { name: 'Service online' }))

        const dialog = screen.getByRole('dialog', { name: 'Service status' })
        expect(within(dialog).getByText('Sign-in and account')).toBeInTheDocument()
        expect(within(dialog).getByText('Saving and loading')).toBeInTheDocument()
        expect(within(dialog).getByText('Chat and writing')).toBeInTheDocument()
        expect(within(dialog).getByText('Everything is working.')).toBeInTheDocument()
        // How the service is built is operator detail: a player never sees it.
        expect(within(dialog).queryByText('Backend dependencies')).toBeNull()
        expect(within(dialog).queryByText('LLM Providers / Agent AI')).toBeNull()
        expect(within(dialog).queryByText('Database accessible')).toBeNull()
    })

    it('adds the dependencies behind the status for root', async () => {
        renderSidebar({ ...baseAuth, isAuthenticated: true, user: { ...mockUser, user_type: 'root' } })

        fireEvent.click(await screen.findByRole('button', { name: 'Service online' }))

        const dialog = screen.getByRole('dialog', { name: 'Service status' })
        expect(within(dialog).getByText('Sign-in and account')).toBeInTheDocument()
        const dependencies = within(dialog).getByText('Backend dependencies').closest('details')!
        expect(within(dependencies).getByText('Magic Worlds API')).toBeInTheDocument()
        expect(within(dependencies).getByText('LLM Providers / Agent AI')).toBeInTheDocument()
        expect(within(dependencies).getByText('User / Auth Providers')).toBeInTheDocument()
        expect(within(dependencies).getByText('Database accessible')).toBeInTheDocument()
        expect(within(dependencies).getByText('All dependencies online')).toBeInTheDocument()
    })

    it('shows guests a sign-up invitation instead of the account-only groups', async () => {
        const openLoginModal = vi.fn()
        renderSidebar({ ...baseAuth, openLoginModal })

        expect(await screen.findByRole('button', { name: 'Library' })).toBeInTheDocument()
        expect(screen.queryByRole('button', { name: 'Chatroom' })).not.toBeInTheDocument()
        expect(screen.queryByRole('button', { name: 'Notifications' })).not.toBeInTheDocument()
        expect(screen.queryByRole('button', { name: 'Media' })).not.toBeInTheDocument()
        expect(document.querySelector('#sidebar-group-activity')).toBeNull()

        const prompt = screen.getByTestId('sidebar-guest-prompt')
        fireEvent.click(within(prompt).getByRole('button', { name: 'Create account' }))
        expect(openLoginModal).toHaveBeenLastCalledWith('register')
        fireEvent.click(within(prompt).getByRole('button', { name: 'Sign in' }))
        expect(openLoginModal).toHaveBeenLastCalledWith('login')
    })

    it('shows service status + nav inline while signed in, with account utilities in the menu', async () => {
        renderSidebar({ ...baseAuth, isAuthenticated: true, user: mockUser })

        expect(await screen.findByRole('status', { name: 'Service online' })).toBeInTheDocument()
        expect(screen.getByRole('button', { name: 'Chatroom' })).toBeInTheDocument()
        expect(screen.getByRole('button', { name: 'Started adventures' })).toBeInTheDocument()
        expect(screen.getByRole('button', { name: 'Novels' })).toBeInTheDocument()
        expect(screen.getByRole('button', { name: 'Library' })).toBeInTheDocument()
        expect(screen.getByRole('button', { name: 'Tasks' })).toBeInTheDocument()

        fireEvent.click(screen.getByRole('button', { name: 'Account menu' }))
        const menu = screen.getByRole('menu', { name: 'Account' })
        expect(within(menu).getByRole('menuitem', { name: 'Docs' })).toBeInTheDocument()
        expect(within(menu).getByRole('menuitem', { name: 'Your profile' })).toBeInTheDocument()
        // A player (non-root) never sees the admin links.
        expect(within(menu).queryByRole('menuitem', { name: 'Voice admin' })).not.toBeInTheDocument()
    })

    it.each(['Voice admin', 'App models', 'App image models', 'Accounts and credits', 'Credit tokens'])(
        'opens %s from the root menu and marks it as current', async name => {
            renderSidebar({
                ...baseAuth,
                isAuthenticated: true,
                user: { ...mockUser, user_type: 'root' },
            })

            const trigger = await screen.findByRole('button', { name: 'Account menu' })
            fireEvent.click(trigger)
            const account = () => within(screen.getByRole('menu', { name: 'Account' }))
            fireEvent.click(account().getByRole('menuitem', { name }))

            expect(trigger).toHaveAttribute('aria-expanded', 'false')
            fireEvent.click(trigger)
            expect(account().getByRole('menuitem', { name })).toHaveAttribute('aria-current', 'page')
        })

    it('opens the global Library from the navigation rail', async () => {
        renderSidebar({ ...baseAuth, isAuthenticated: true, user: mockUser })

        const items = screen.getByRole('button', { name: 'Library' })
        fireEvent.click(items)

        expect(items).toHaveAttribute('aria-current', 'page')
    })

    it('opens library routes while signed out without prompting login', async () => {
        const openLoginModal = vi.fn()
        renderSidebar({ ...baseAuth, openLoginModal })

        const items = screen.getByRole('button', { name: 'Library' })
        fireEvent.click(items)

        expect(items).toHaveAttribute('aria-current', 'page')
        expect(openLoginModal).not.toHaveBeenCalled()
    })

    it('renders the grouped navigation section headers', async () => {
        renderSidebar({ ...baseAuth, isAuthenticated: true, user: mockUser })

        expect(await screen.findByRole('button', { name: 'Activity' })).toBeInTheDocument()
        expect(screen.getByRole('button', { name: 'Library' })).toBeInTheDocument()
        expect(screen.getByRole('button', { name: 'Assets' })).toBeInTheDocument()
    })

    it('keeps direct asset destinations without the removed assets hub item', async () => {
        renderSidebar({ ...baseAuth, isAuthenticated: true, user: mockUser })

        await screen.findByRole('button', { name: 'Assets' })
        const assetsGroup = document.querySelector('#sidebar-group-assets')
        expect(assetsGroup).toBeInTheDocument()

        const group = within(assetsGroup as HTMLElement)
        expect(group.queryByRole('button', { name: 'Assets' })).not.toBeInTheDocument()
        expect(group.getByRole('button', { name: 'Lorebooks' })).toBeInTheDocument()
        expect(group.getByRole('button', { name: 'Resources' })).toBeInTheDocument()
        expect(group.getByRole('button', { name: 'Media' })).toBeInTheDocument()
        expect(group.getByRole('button', { name: 'Voices' })).toBeInTheDocument()
    })

    it('toggles a navigation group from its header', async () => {
        renderSidebar({ ...baseAuth, isAuthenticated: true, user: mockUser })

        const libraryHeader = await screen.findByRole('button', { name: 'Assets' })
        expect(libraryHeader).toHaveAttribute('aria-expanded', 'true')

        fireEvent.click(libraryHeader)
        expect(libraryHeader).toHaveAttribute('aria-expanded', 'false')

        fireEvent.click(libraryHeader)
        expect(libraryHeader).toHaveAttribute('aria-expanded', 'true')
    })

    it('keeps started adventures and novels in the activity group', async () => {
        renderSidebar({ ...baseAuth, isAuthenticated: true, user: mockUser })

        const activity = document.querySelector('#sidebar-group-activity')
        expect(activity).toBeInTheDocument()
        expect(within(activity as HTMLElement).getByRole('button', { name: 'Started adventures' })).toBeInTheDocument()
        expect(within(activity as HTMLElement).getByRole('button', { name: 'Novels' })).toBeInTheDocument()
    })

    it('opens started adventures from the activity rail', async () => {
        renderSidebar({ ...baseAuth, isAuthenticated: true, user: mockUser })

        const activeAdventures = screen.getByRole('button', { name: 'Started adventures' })
        fireEvent.click(activeAdventures)

        expect(activeAdventures).toHaveAttribute('aria-current', 'page')
    })

    it('places the assistant next to Explore and Community and opens it', async () => {
        setTestFeatureFlags({ appAssistant: true })
        renderSidebar({ ...baseAuth, isAuthenticated: true, user: mockUser })

        const nav = screen.getByRole('navigation', { name: 'Primary' })
        const primary = within(nav).getAllByRole('button').slice(0, 4).map((button) => button.getAttribute('aria-label'))
        expect(primary).toEqual(['Explore', 'Library', 'Community', 'General assistant'])

        const assistant = screen.getByRole('button', { name: 'General assistant' })
        fireEvent.click(assistant)
        expect(assistant).toHaveAttribute('aria-current', 'page')
        expect(window.location.hash).toBe('#/assistant')
    })

    it('hides the assistant when its feature is off', async () => {
        setTestFeatureFlags({ appAssistant: false })
        renderSidebar({ ...baseAuth, isAuthenticated: true, user: mockUser })

        expect(await screen.findByRole('button', { name: 'Community' })).toBeInTheDocument()
        expect(screen.queryByRole('button', { name: 'General assistant' })).not.toBeInTheDocument()
    })

    it('hides both adventure nav items when the adventures feature is off', async () => {
        setTestFeatureFlags({ adventures: false })
        renderSidebar({ ...baseAuth, isAuthenticated: true, user: mockUser })

        expect(await screen.findByRole('button', { name: 'Chatroom' })).toBeInTheDocument()
        expect(screen.queryByRole('button', { name: 'Started adventures' })).not.toBeInTheDocument()
        expect(screen.queryByRole('button', { name: 'Adventures' })).not.toBeInTheDocument()
        // The groups themselves survive via their other items.
        expect(document.querySelector('#sidebar-group-activity')).toBeInTheDocument()
        expect(screen.getByRole('button', { name: 'Library' })).toBeInTheDocument()
    })

    it('marks docs as the current view after selecting it from the account menu', async () => {
        renderSidebar(baseAuth)

        fireEvent.click(screen.getByRole('button', { name: 'Account menu' }))
        fireEvent.click(within(screen.getByRole('menu', { name: 'Account' })).getByRole('menuitem', { name: 'Docs' }))

        // Selecting closes the menu; reopen to confirm docs is now the current page.
        fireEvent.click(screen.getByRole('button', { name: 'Account menu' }))
        expect(
            within(screen.getByRole('menu', { name: 'Account' })).getByRole('menuitem', { name: 'Docs' }),
        ).toHaveAttribute('aria-current', 'page')
    })

    it('provides direct sign-in while the guest rail is collapsed', () => {
        const openLoginModal = vi.fn()
        renderSidebar({ ...baseAuth, openLoginModal })
        fireEvent.click(screen.getByRole('button', { name: 'Collapse sidebar' }))
        fireEvent.click(screen.getByRole('button', { name: 'Sign in' }))
        expect(openLoginModal).toHaveBeenCalledExactlyOnceWith('login')
    })

    it('collapses and expands the desktop sidebar', async () => {
        renderSidebar(baseAuth)
        const sidebar = document.querySelector('[data-sidebar-collapsed]')

        expect(sidebar).toHaveAttribute('data-sidebar-collapsed', 'false')

        fireEvent.click(screen.getByRole('button', { name: 'Collapse sidebar' }))

        expect(sidebar).toHaveAttribute('data-sidebar-collapsed', 'true')
        expect(window.localStorage.getItem('magic-worlds-sidebar-collapsed')).toBe('true')

        fireEvent.click(screen.getByRole('button', { name: 'Expand sidebar' }))

        expect(sidebar).toHaveAttribute('data-sidebar-collapsed', 'false')
        expect(window.localStorage.getItem('magic-worlds-sidebar-collapsed')).toBe('false')
    })

    it('shows collapsed rail labels in a body portal on hover', async () => {
        renderSidebar(baseAuth)
        fireEvent.click(screen.getByRole('button', { name: 'Collapse sidebar' }))

        const community = screen.getByRole('button', { name: 'Community' })
        const wrapper = community.parentElement as HTMLElement
        stubRect(wrapper)
        fireEvent.mouseEnter(wrapper)

        const tooltip = await screen.findByRole('tooltip', { name: 'Community' })
        expect(tooltip.parentElement).toBe(document.body)
        expect(wrapper).not.toContainElement(tooltip)
        expect(tooltip).toHaveClass('z-[100]')
    })

    it('shows the collapsed account label in a body portal on hover', async () => {
        renderSidebar({ ...baseAuth, isAuthenticated: true, user: mockUser })
        fireEvent.click(screen.getByRole('button', { name: 'Collapse sidebar' }))

        const account = screen.getByRole('button', { name: 'Account menu' })
        const wrapper = account.parentElement as HTMLElement
        stubRect(wrapper)
        fireEvent.mouseEnter(wrapper)

        const tooltip = await screen.findByRole('tooltip', { name: 'Lyra the Bard' })
        expect(tooltip.parentElement).toBe(document.body)
        expect(wrapper).not.toContainElement(tooltip)
    })

    it('confirms before logging out from the account menu', async () => {
        const logout = vi.fn()
        renderSidebar({ ...baseAuth, isAuthenticated: true, user: mockUser, logout })

        const openLogout = () => {
            fireEvent.click(screen.getByRole('button', { name: 'Account menu' }))
            fireEvent.click(
                within(screen.getByRole('menu', { name: 'Account' })).getByRole('menuitem', {
                    name: 'Log out Lyra the Bard',
                }),
            )
        }

        openLogout()

        const dialog = screen.getByRole('dialog', { name: 'Log out?' })
        expect(within(dialog).getByText(/signed in as/i)).toBeInTheDocument()
        expect(logout).not.toHaveBeenCalled()

        fireEvent.click(within(dialog).getByRole('button', { name: 'Cancel' }))

        expect(screen.queryByRole('dialog', { name: 'Log out?' })).not.toBeInTheDocument()
        expect(logout).not.toHaveBeenCalled()

        openLogout()
        fireEvent.click(within(screen.getByRole('dialog', { name: 'Log out?' })).getByRole('button', { name: 'Log out' }))

        expect(logout).toHaveBeenCalledTimes(1)
    })

    it('labels the profile entry with the display name but logout with the username', () => {
        renderSidebar({
            ...baseAuth,
            isAuthenticated: true,
            user: { ...mockUser, username: 'lyra_bard', display_name: 'The Loremaster' },
        })

        fireEvent.click(screen.getByRole('button', { name: 'Account menu' }))
        const menu = screen.getByRole('menu', { name: 'Account' })
        // The profile entry shows the public display name…
        expect(within(menu).getByText('The Loremaster')).toBeInTheDocument()
        expect(within(menu).getByRole('menuitem', { name: 'Your profile' })).toHaveAttribute('title', 'The Loremaster')
        // …while logout intentionally references the immutable login identity.
        expect(within(menu).getByRole('menuitem', { name: 'Log out lyra_bard' })).toBeInTheDocument()
    })
})
