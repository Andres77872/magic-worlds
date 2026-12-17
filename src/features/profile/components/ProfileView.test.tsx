import { beforeEach as beforeEachGrantedFeatures } from 'vitest'
import { setAllTestFeatureFlags as grantFixtureFeatures } from '@/shared/hooks/testing/featureFlagTestUtils'
beforeEachGrantedFeatures(() => grantFixtureFeatures(true))
import { fireEvent, render as mount, screen, within } from '@testing-library/react'
import { beforeEach, describe, expect, it, vi } from 'vitest'
import type { UserProfile } from '@/shared'
import { CreditsContext } from '@/features/credits/context'
import { fixtureContext } from '@/features/credits/credit.fixtures'
import type { ReactElement } from 'react'

function render(view: ReactElement) {
    return mount(<CreditsContext.Provider value={fixtureContext}>{view}</CreditsContext.Provider>)
}
import { ProfileView } from './ProfileView'

const apiMocks = vi.hoisted(() => ({
    listEmailCreditGrantOffers: vi.fn(),
    listEmails: vi.fn(),
}))

vi.mock('@/infrastructure/api', () => ({
    apiService: {
        getCreditHistory: vi.fn().mockResolvedValue({ items: [], next_before: null }),
        listEmailCreditGrantOffers: (...args: unknown[]) => apiMocks.listEmailCreditGrantOffers(...args),
        listEmails: (...args: unknown[]) => apiMocks.listEmails(...args),
    },
    ApiError: class ApiError extends Error {},
}))

const profile: UserProfile = {
    user_hash: 'usr-profile',
    username: 'Lyra',
    user_type: 'consumer',
    card_counts: { character: 2, world: 1, item: 6, adventure_template: 3 },
}

const noop = vi.fn()
const deleteAll = vi.fn().mockResolvedValue(undefined)

beforeEach(() => {
    apiMocks.listEmailCreditGrantOffers.mockResolvedValue({ items: [], total_credits: 0 })
    apiMocks.listEmails.mockResolvedValue({ emails: [] })
})

describe('ProfileView account credits', () => {
    it('shows account balances independently of user identity and exposes code redemption', () => {
        render(<ProfileView profile={profile} onLogout={noop} onDeleteAllData={deleteAll} />)
        expect(screen.getByRole('meter', { name: /Today/ })).toHaveAttribute('aria-valuenow', '100')
        expect(screen.getByRole('meter', { name: /30-day/ })).toHaveAttribute('aria-valuenow', '4')
        expect(screen.getByRole('button', { name: 'Redeem a code' })).toBeInTheDocument()
    })

    it('confirms before logging out', () => {
        const onLogout = vi.fn()
        render(<ProfileView profile={profile} onLogout={onLogout} onDeleteAllData={deleteAll} />)

        fireEvent.click(screen.getByRole('button', { name: 'Log out' }))

        const dialog = screen.getByRole('dialog', { name: 'Log out?' })
        expect(within(dialog).getByText(/signed in as/i)).toBeInTheDocument()
        expect(within(dialog).getByText('Lyra')).toBeInTheDocument()
        expect(onLogout).not.toHaveBeenCalled()

        fireEvent.click(within(dialog).getByRole('button', { name: 'Cancel' }))

        expect(screen.queryByRole('dialog', { name: 'Log out?' })).not.toBeInTheDocument()
        expect(onLogout).not.toHaveBeenCalled()

        fireEvent.click(screen.getByRole('button', { name: 'Log out' }))
        fireEvent.click(within(screen.getByRole('dialog', { name: 'Log out?' })).getByRole('button', { name: 'Log out' }))

        expect(onLogout).toHaveBeenCalledTimes(1)
    })
})

describe('ProfileView identity hero', () => {
    it('shows the display name as the heading with the username beneath', () => {
        render(
            <ProfileView
                profile={{ ...profile, display_name: 'The Loremaster' }}
                onLogout={noop}
                onDeleteAllData={deleteAll}
            />,
        )

        expect(screen.getByRole('heading', { level: 1, name: 'The Loremaster' })).toBeInTheDocument()
        expect(screen.getByText('@Lyra')).toBeInTheDocument()
        expect(screen.getByRole('button', { name: 'Edit display name' })).toBeInTheDocument()
        // The copyable user hash anchors the identity header.
        expect(screen.getByText('usr-profile')).toBeInTheDocument()
    })

    it('falls back to the username as the heading when no display name is set', () => {
        render(<ProfileView profile={profile} onLogout={noop} onDeleteAllData={deleteAll} />)

        expect(screen.getByRole('heading', { level: 1, name: 'Lyra' })).toBeInTheDocument()
        expect(screen.getByText('@Lyra')).toBeInTheDocument()
    })
})

describe('ProfileView section tabs', () => {
    it('defaults to the Credits section and switches panels on tab click', () => {
        render(<ProfileView profile={profile} onLogout={noop} onDeleteAllData={deleteAll} />)

        // Credits is the default active tab; its content is visible.
        expect(screen.getByRole('tab', { name: 'Credits' })).toHaveAttribute('aria-selected', 'true')
        expect(screen.getByRole('heading', { name: 'Credits' })).toBeInTheDocument()
        // The Usage panel is mounted but hidden — its heading is not accessible yet.
        expect(screen.queryByRole('heading', { name: /Activity in/ })).not.toBeInTheDocument()

        fireEvent.click(screen.getByRole('tab', { name: 'Usage' }))

        expect(screen.getByRole('tab', { name: 'Usage' })).toHaveAttribute('aria-selected', 'true')
        expect(screen.getByRole('heading', { name: /Activity in/ })).toBeInTheDocument()
        // The credit meters are hidden once Usage is active.
        expect(screen.queryByRole('heading', { name: 'Credits' })).not.toBeInTheDocument()
    })
})
