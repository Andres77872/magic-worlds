import type { Decorator, Meta, StoryObj } from '@storybook/react-vite'
import type { ComponentProps } from 'react'
import type { User } from '@/shared'
import { AuthContext } from '@/app/providers/AuthProvider'
import { ApiStatusContext, type ApiStatus } from '@/app/providers/apiStatusContext'
import { BackgroundTasksContext } from '@/app/providers/backgroundTasksContext'
import { NavigationProvider } from '@/app/providers/NavigationProvider'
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
  accountKey: 'storybook',
  userHash: null,
  isLoginModalOpen: false,
  login: async () => false,
  register: async () => false,
  loginWithGoogle: async () => {},
  completeGoogleLogin: async () => false,
  logout: async () => {},
  continueSignedOut: () => {},
  updateUser: () => {},
  clearError: () => {},
  openLoginModal: () => {},
  closeLoginModal: () => {},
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
  openDrawer: () => {},
  closeDrawer: () => {},
  refreshTasks: async () => {},
  registerTask: () => {},
  registerThemeSongJob: () => {},
  cancelTask: async () => {},
  clearTerminalTasks: async () => {},
  terminalHasMore: { completed: false, failed: false },
  loadMoreTerminalTasks: async () => {},
}

/** Wrap the rail in real Navigation context + a mocked Auth context. */
const withProviders = (auth: AuthValue, status: ApiStatus = 'online'): Decorator =>
  function Provided(Story) {
    return (
      <NavigationProvider>
        <AuthContext.Provider value={auth}>
          <ApiStatusContext.Provider value={{ status }}>
            <BackgroundTasksContext.Provider value={backgroundTasks}>
              <div style={{ display: 'flex', minHeight: 480, background: 'var(--color-ink-800)' }}>
                <Story />
                <div className="flex-1 p-8 font-narrative text-parchment-400">
                  <p className="max-w-prose">
                    The rail anchors the app — brand, workspace and the collapse toggle in one header row, primary
                    nav and its groups in the middle, notifications, tasks and the account at the bottom. Collapse it
                    for the icon rail and hover an item for its tooltip.
                  </p>
                </div>
              </div>
            </BackgroundTasksContext.Provider>
          </ApiStatusContext.Provider>
        </AuthContext.Provider>
      </NavigationProvider>
    )
  }

const meta = {
  title: 'Components/Sidebar',
  component: Sidebar,
  tags: ['autodocs'],
  parameters: {
    layout: 'fullscreen',
    docs: { description: { component: 'Full-height navigation rail. The ember fill marks only the page you are on; open menus and a healthy service stay neutral, and a service fault takes a coloured row at the head of the footer. Destinations are links, so they open in a new tab. Ctrl/Cmd+B folds the rail. Consumes Navigation + Auth context (mocked in these stories).' } },
  },
} satisfies Meta<typeof Sidebar>

export default meta
type Story = StoryObj<typeof meta>

export const SignedOut: Story = { decorators: [withProviders(baseAuth)] }

export const SignedIn: Story = {
  decorators: [withProviders({ ...baseAuth, isAuthenticated: true, user: mockUser })],
}

/** A degraded service is the one time the footer takes colour. */
export const ServiceDegraded: Story = {
  decorators: [withProviders({ ...baseAuth, isAuthenticated: true, user: mockUser }, 'degraded')],
}

// The avatar label shows the chosen display name; logout still uses the username.
export const SignedInWithDisplayName: Story = {
  decorators: [
    withProviders({
      ...baseAuth,
      isAuthenticated: true,
      user: { ...mockUser, username: 'lyra_bard', display_name: 'The Loremaster' },
    }),
  ],
}
