import { fireEvent, render, screen, waitFor, within } from '@testing-library/react'
import { beforeEach, describe, expect, it, vi } from 'vitest'
import { AdminAccountsPage } from './AdminAccountsPage'
import { members, overview, groups, providerUsage } from '../accounts.fixtures'
import { ACTIVE_FEATURE_FLAGS, ACTIVE_FEATURE_KEYS } from '@/shared/featureFlagCatalog'

const mockUseAuth = vi.fn()
const getCreditOverview = vi.fn()
const listAccessGroups = vi.fn()
const listCreditAccounts = vi.fn()
const createAccessGroup = vi.fn()
const updateAccessGroup = vi.fn()
const assignAccessGroup = vi.fn()
const getLlmProviderUsage = vi.fn()

vi.mock('@/app/hooks', () => ({
    useAuth: () => mockUseAuth(),
    useLanguage: () => ({ intlLocale: 'en' }),
    useNavigation: () => ({ setPage: vi.fn(), currentPage: 'admin-accounts' }),
}))

vi.mock('@/infrastructure/api', () => ({
    apiService: {
        moderationOps: async () => (await import('@/features/admin/moderation/moderationFixtures')).exampleOverview(),
        getCreditOverview: (...args: unknown[]) => getCreditOverview(...args),
        listAccessGroups: (...args: unknown[]) => listAccessGroups(...args),
        listCreditAccounts: (...args: unknown[]) => listCreditAccounts(...args),
        createAccessGroup: (...args: unknown[]) => createAccessGroup(...args),
        updateAccessGroup: (...args: unknown[]) => updateAccessGroup(...args),
        assignAccessGroup: (...args: unknown[]) => assignAccessGroup(...args),
        getLlmProviderUsage: (...args: unknown[]) => getLlmProviderUsage(...args),
    },
}))

const rootUser = { user_hash: 'usr-root', username: 'root', user_type: 'root', created_at: null, updated_at: null }
const consumerUser = { ...rootUser, user_hash: 'usr-consumer', username: 'lyra', user_type: 'consumer' }


async function openTab(name: string) {
    fireEvent.click(screen.getByRole('tab', { name }))
}

describe('AdminAccountsPage', () => {
    beforeEach(() => {
        vi.clearAllMocks()
        mockUseAuth.mockReturnValue({ isAuthenticated: true, user: rootUser, accountKey: 'acct-root', openLoginModal: vi.fn() })
        getCreditOverview.mockResolvedValue(overview)
        getLlmProviderUsage.mockResolvedValue(providerUsage)
        listAccessGroups.mockResolvedValue({ items: groups, flags: ACTIVE_FEATURE_KEYS.map(key => ACTIVE_FEATURE_FLAGS[key]), catalog_revision: '1' })
        listCreditAccounts.mockResolvedValue({
            items: members,
            limit: 25,
            offset: 0,
            next_offset: null,
            total: members.length,
            usage_date: '2026-06-19',
            month: '2026-06',
        })
        assignAccessGroup.mockResolvedValue({
            user_id: 42, group_code: 'default', previous_group_code: 'editors', changed: true, username: 'lyra',
        })
    })

    it('shows credit accounts first, with usage independent from access groups', async () => {
        render(<AdminAccountsPage />)
        expect(screen.getByRole('tab', { name: 'Members' })).toHaveAttribute('aria-selected', 'true')
        const account = await screen.findByTestId('member-row-42')
        expect(within(account).getByText('Lyra of the Vale')).toBeInTheDocument()
        fireEvent.click(screen.getByRole('tab', { name: 'Access groups' }))
        const group = await screen.findByTestId('group-card-editors')
        fireEvent.click(within(group).getByRole('button', { name: 'Members' }))
        await waitFor(() => expect(listCreditAccounts).toHaveBeenCalledWith(expect.objectContaining({ group_code: 'editors' })))
        fireEvent.click(within(screen.getByTestId('member-row-42')).getByRole('button', { name: 'Change group' }))
        const modal = screen.getByRole('dialog')
        expect(within(modal).getByText(/moderation filters for future operations/)).toBeVisible()
        fireEvent.click(within(modal).getByRole('combobox'))
        fireEvent.click(await screen.findByRole('option', { name: /Default/ }))
        const submit = within(modal).getByRole('button', { name: 'Assign group' })
        await waitFor(() => expect(submit).toBeEnabled())
        fireEvent.click(submit)
        await waitFor(() => expect(assignAccessGroup).toHaveBeenCalledWith({ user_id: 42, group_code: 'default' }))
    })

    it('asks signed-out users to log in', () => {
        const openLoginModal = vi.fn()
        mockUseAuth.mockReturnValue({ isAuthenticated: false, user: null, openLoginModal })

        render(<AdminAccountsPage />)

        expect(screen.getByText('Root access required')).toBeInTheDocument()
        fireEvent.click(screen.getByRole('button', { name: 'Log in' }))
        expect(openLoginModal).toHaveBeenCalledTimes(1)
        expect(listAccessGroups).not.toHaveBeenCalled()
    })

    it('denies authenticated non-root users', () => {
        mockUseAuth.mockReturnValue({ isAuthenticated: true, user: consumerUser, openLoginModal: vi.fn() })

        render(<AdminAccountsPage />)

        expect(screen.getByText('Root access required')).toBeInTheDocument()
        expect(screen.getByText(/only root users/i)).toBeInTheDocument()
        expect(getCreditOverview).not.toHaveBeenCalled()
    })

    it('loads provider cost by payer only when the usage tab opens', async () => {
        render(<AdminAccountsPage />)
        await screen.findByTestId('group-card-default')
        expect(getLlmProviderUsage).not.toHaveBeenCalled()

        await openTab('Usage')
        const cost = await screen.findByRole('region', { name: 'Provider cost by payer' })
        expect(await within(cost).findByText('$84.125')).toBeInTheDocument()
        expect(getLlmProviderUsage).toHaveBeenCalledTimes(1)
        expect(within(cost).getByText('2026-06-01 → 2026-06-19')).toBeInTheDocument()
        expect(within(cost).getByText("Billed to each member's provider account")).toBeInTheDocument()
        expect(within(cost).getByText('$0.2675')).toBeInTheDocument()
        expect(within(cost).getByText('2 calls without a price · cost unknown')).toBeInTheDocument()
        expect(within(cost).getByText('No estimate')).toBeInTheDocument()
        expect(within(cost).getByText('3 calls without a price · cost unknown')).toBeInTheDocument()
        expect(within(cost).queryByText(/\d+ credits?$/)).toBeNull()

        await openTab('Access groups')
        await openTab('Usage')
        expect(getLlmProviderUsage).toHaveBeenCalledTimes(1)
    })

    it('says provider estimates are unavailable instead of showing zero', async () => {
        getLlmProviderUsage.mockRejectedValueOnce(new Error('upstream down'))
        render(<AdminAccountsPage />)
        await screen.findByTestId('group-card-default')
        await openTab('Usage')

        const cost = await screen.findByRole('region', { name: 'Provider cost by payer' })
        expect(await within(cost).findByText('Provider estimates are unavailable right now.')).toBeInTheDocument()
        expect(within(cost).queryByText(/\$0/)).toBeNull()
    })

    it('surfaces group loading failures', async () => {
        listAccessGroups.mockRejectedValueOnce(new Error('groups unavailable'))
        render(<AdminAccountsPage />)

        expect(await screen.findByRole('alert')).toHaveTextContent('groups unavailable')
        expect(screen.queryByRole('button', { name: 'Save' })).not.toBeInTheDocument()
    })
})
