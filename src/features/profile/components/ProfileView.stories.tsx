import type { Meta, StoryObj } from '@storybook/react-vite'
import { NavigationProvider } from '@/app/providers/NavigationProvider'
import { CreditsContext } from '@/features/credits/context'
import { fixtureContext } from '@/features/credits/credit.fixtures'
import type { UserProfile } from '@/shared'
import type { ProfileSharedCardsState } from '../hooks/useProfileSharedCards'
import { ProfileView } from './ProfileView'

// Exported for the UsageSection / CreditsSection stories.
export const baseProfile: UserProfile = {
    user_hash: 'usr-4f2c9a17-8d3b-4e6a-9c21-7b5e0a1d6f84',
    username: 'Lyra',
    // No display name set → the hero falls back to the username.
    display_name: null,
    user_type: 'consumer',
    card_counts: { character: 7, world: 3, item: 6, adventure_template: 5 },
}

// Empty-but-loaded sharing state so the Sharing tab renders its real section
// (and its empty copy) rather than the signed-out fallback.
const sharingStub: ProfileSharedCardsState = {
    publicCards: [],
    shareLinks: [],
    isLoading: false,
    error: null,
    refresh: () => {},
}

const meta = {
    title: 'Features/Profile',
    component: ProfileView,
    tags: ['autodocs'],
    parameters: {
        layout: 'fullscreen',
        docs: {
            description: {
                component:
                    'Identity and profile settings with account credit balances, activity and security controls.',
            },
        },
    },
    decorators: [(Story) => (
        <NavigationProvider>
            <CreditsContext.Provider value={fixtureContext}><Story /></CreditsContext.Provider>
        </NavigationProvider>
    )],
    argTypes: {
        profile: { control: false },
        onLogout: { control: false },
        onDeleteAllData: { control: false },
        activeTab: { control: false },
        onTabChange: { control: false },
        initialTab: {
            control: 'inline-radio',
            options: ['credits', 'usage', 'sharing', 'account', 'security'],
            description: 'Section shown on first render (uncontrolled).',
        },
    },
    args: { profile: baseProfile, onLogout: () => {}, onDeleteAllData: async () => {} },
} satisfies Meta<typeof ProfileView>

export default meta
type Story = StoryObj<typeof meta>

export const Adventurer: Story = {}

export const WithDisplayName: Story = {
    args: {
        profile: { ...baseProfile, display_name: 'The Loremaster' },
    },
}

export const Admin: Story = {
    args: {
        profile: { ...baseProfile, username: 'Magister Vane', user_type: 'admin' },
    },
}

export const Root: Story = { args: { profile: { ...baseProfile, username: 'Root', user_type: 'root' } } }

export const FreshAccount: Story = {
    args: { profile: { ...baseProfile, card_counts: { character: 0, world: 0, item: 0, adventure_template: 0 } } },
}

export const UsageTab: Story = { args: { initialTab: 'usage' } }

/** The Shared cards section (empty state) — public cards / unlisted links sub-toggle. */
export const SharingTab: Story = { args: { initialTab: 'sharing', sharing: sharingStub } }

/** The Account section — manage the email addresses linked to the account. */
export const AccountTab: Story = { args: { initialTab: 'account' } }

/** The Security section — change password and the danger zone. */
export const SecurityTab: Story = { args: { initialTab: 'security' } }
