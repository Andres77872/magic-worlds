import { act, fireEvent, render as baseRender, screen, waitFor, within } from '@testing-library/react'
import type { ReactElement } from 'react'
import { beforeEach, describe, expect, it, vi } from 'vitest'
import type { BackgroundTaskPublic, UserNotification } from '@/shared'
import { setTestFeatureFlags } from '@/shared/hooks/testing/featureFlagTestUtils'
import {
    createWorkspaceTestState,
    OTHER_WORKSPACE_ID,
    TEST_WORKSPACE_ID,
    WorkspaceTestProvider,
} from '@/shared/hooks/testing/workspaceTestUtils'
import { NotificationsPage } from './NotificationsPage'

const setPage = vi.fn()
const openTasks = vi.fn()
const trackTask = vi.fn()
const navigateToOrigin = vi.fn()
let trackedTasks: BackgroundTaskPublic[] = []

vi.mock('@/app/hooks', () => ({
    useAuth: () => ({ isAuthenticated: true }),
    useNavigation: () => ({ setPage }),
    useBackgroundTasks: () => ({ openDrawer: openTasks, tasks: trackedTasks, trackTask }),
}))

vi.mock('@/features/workspaces/originNavigation', () => ({
    useOriginNavigation: () => ({ navigateToOrigin, registerOriginNavigator: () => () => {} }),
}))

const render = (ui: ReactElement) => baseRender(<WorkspaceTestProvider state={createWorkspaceTestState()}>{ui}</WorkspaceTestProvider>)

vi.mock('@/infrastructure/api', () => ({
    ApiError: class ApiError extends Error {},
    apiService: {
        listNotifications: vi.fn(),
        getNotificationUnreadCount: vi.fn(),
        markNotificationRead: vi.fn(),
        markAllNotificationsRead: vi.fn(),
        dismissNotification: vi.fn(),
        restoreNotification: vi.fn(),
        withWorkspace: vi.fn(),
    },
}))

import { apiService } from '@/infrastructure/api'

const notification = (overrides: Partial<UserNotification> = {}): UserNotification => ({
    notification_id: 1,
    type: 'generation.completed',
    category: 'generation',
    severity: 'success',
    title: 'Portrait ready',
    body: 'Your portrait finished generating.',
    action_label: null,
    action_url: null,
    metadata: null,
    read_at: null,
    created_at: '2026-07-12T12:00:00Z',
    expires_at: null,
    ...overrides,
})

let listedItems: UserNotification[]
let serverUnreadCount: number

const pointer = {
    workspace_id: OTHER_WORKSPACE_ID, preparation_id: '77fab8a5-8fb2-41e5-9292-e9f55b80670e',
    group: 'cards_edit', action: 'patch', target_type: 'world', change_count: 1,
}
const proposal = {
    preparation_id: pointer.preparation_id, group: pointer.group, action: pointer.action,
    target: { kind: 'world', id: 'world' }, title: 'Hidden valley', state: 'pending', review_hash: 'a'.repeat(64),
    changes: [{ field: 'description', before: 'Old', after: 'A private valley' }],
}
const review = notification({ notification_id: 42, type: 'mcp.review_requested', category: 'mcp_review',
    title: 'MCP', severity: 'info', metadata: pointer })
const scoped = { getMcpReviewTitles: vi.fn(), listMcpOperations: vi.fn(), decideMcpOperation: vi.fn() }

describe('NotificationsPage', () => {
    beforeEach(() => {
        vi.clearAllMocks()
        setTestFeatureFlags({ appAssistant: true })
        vi.mocked(apiService.withWorkspace).mockReturnValue(scoped as unknown as ReturnType<typeof apiService.withWorkspace>)
        scoped.getMcpReviewTitles.mockReset().mockResolvedValue({ [pointer.preparation_id]: proposal.title })
        scoped.listMcpOperations.mockResolvedValue({ operations: [proposal], next_cursor: null })
        scoped.decideMcpOperation.mockResolvedValue('saved')
        trackedTasks = []
        navigateToOrigin.mockResolvedValue('navigated')
        trackTask.mockResolvedValue(undefined)
        listedItems = [notification()]
        serverUnreadCount = 1
        vi.mocked(apiService.listNotifications).mockImplementation(async () => ({
            items: listedItems,
            limit: 20,
            offset: 0,
        }))
        vi.mocked(apiService.getNotificationUnreadCount).mockImplementation(async () => ({
            unread_count: serverUnreadCount, pending_count: listedItems.filter(item => item.type === 'mcp.review_requested').length,
        }))
        vi.mocked(apiService.markNotificationRead).mockImplementation(async (id) => ({
            ...(listedItems.find((item) => item.notification_id === id) ?? notification({ notification_id: id })),
            read_at: '2026-07-12T12:05:00Z',
        }))
        vi.mocked(apiService.markAllNotificationsRead).mockResolvedValue({ updated: 1 })
        vi.mocked(apiService.dismissNotification).mockResolvedValue(undefined)
    })

    it('filters before pagination, including read proposals, independently of unread notices', async () => {
        listedItems = Array.from({ length: 20 }, (_, index) => ({ ...review, notification_id: index + 1, read_at: review.created_at }))
        render(<NotificationsPage />)
        fireEvent.click(await screen.findByRole('tab', { name: /^Needs approval/ }))
        await screen.findByRole('button', { name: 'Load more' })
        expect(apiService.listNotifications).toHaveBeenLastCalledWith({ unreadOnly: false, category: 'mcp_review', limit: 20, offset: 0 })
        expect(screen.queryByRole('button', { name: 'Mark all read' })).toBeNull()
        listedItems = [review]
        fireEvent.click(screen.getByRole('button', { name: 'Load more' }))
        expect(await screen.findByText('New')).toBeInTheDocument()
        expect(apiService.listNotifications).toHaveBeenLastCalledWith({ unreadOnly: false, category: 'mcp_review', limit: 20, offset: 20 })
        fireEvent.click(screen.getByRole('tab', { name: /^Unread/ }))
        await waitFor(() => expect(apiService.listNotifications).toHaveBeenLastCalledWith({ unreadOnly: true, limit: 20, offset: 0 }))
        expect(scoped.listMcpOperations).not.toHaveBeenCalled()
    })

    it('reads the exact change with the origin client, compares it with what is saved and saves it on approval', async () => {
        listedItems = [review]
        render(<NotificationsPage />)
        expect(await screen.findByText('Edit “Hidden valley”')).toBeVisible()
        expect(screen.queryByText('mw_cards_edit')).toBeNull()
        expect(screen.queryByText('patch')).toBeNull()
        expect(scoped.getMcpReviewTitles).toHaveBeenCalledExactlyOnceWith([pointer.preparation_id], expect.any(AbortSignal))
        expect(scoped.listMcpOperations).not.toHaveBeenCalled()
        fireEvent.click(screen.getByRole('button', { name: /^Review change/ }))
        const drawer = within(await screen.findByRole('dialog', { name: 'Review MCP change' }))
        expect(await drawer.findByRole('heading', { name: 'Hidden valley' })).toBeVisible()
        expect(drawer.getByText('Novel A')).toBeVisible()
        expect(drawer.getByText('mw_cards_edit')).toBeVisible()
        expect(drawer.getByText('patch')).toBeVisible()
        expect(apiService.markNotificationRead).toHaveBeenCalledWith(42)
        expect(apiService.withWorkspace).toHaveBeenCalledWith(OTHER_WORKSPACE_ID)
        expect(scoped.listMcpOperations).toHaveBeenCalledWith(expect.any(AbortSignal), undefined, { preparationId: pointer.preparation_id })
        expect(scoped.decideMcpOperation).not.toHaveBeenCalled()
        expect(drawer.getByText(/A private valley/)).toBeVisible()
        expect(drawer.queryByLabelText('Exact changes (JSON)')).toBeNull()
        fireEvent.click(drawer.getByRole('button', { name: 'Exact changes (JSON)' }))
        expect(JSON.parse(drawer.getByLabelText('Exact changes (JSON)').textContent!)).toEqual(proposal.changes)
        listedItems = []
        serverUnreadCount = 0
        expect(drawer.getByText(/Approving saves this change to the workspace/)).toBeVisible()
        fireEvent.click(drawer.getByRole('button', { name: 'Approve and save' }))
        await drawer.findByText('Approved and saved to this workspace.')
        expect(scoped.decideMcpOperation).toHaveBeenCalledExactlyOnceWith(proposal, true, false)
        // Nothing is left to decide or to apply.
        expect(drawer.queryByRole('button', { name: 'Withdraw approval' })).toBeNull()
        expect(drawer.queryByRole('heading', { name: 'Hidden valley' })).toBeNull()
        expect(drawer.getByRole('button', { name: 'Back to notifications' })).toHaveFocus()
        expect(navigateToOrigin).not.toHaveBeenCalled()
        fireEvent.click(drawer.getByRole('button', { name: 'Back to notifications' }))
        await screen.findByText('No notifications yet')
        expect(screen.getByText('0 unread')).toBeVisible()
    })

    it('prevents reading a foreign or mismatched proposal and never decides from notice metadata', async () => {
        listedItems = [review]
        scoped.listMcpOperations.mockResolvedValueOnce({ operations: [{ ...proposal, action: 'replace' }], next_cursor: null })
            .mockResolvedValueOnce({ operations: [], next_cursor: null })
        render(<NotificationsPage />)
        fireEvent.click(await screen.findByRole('button', { name: /^Review change/ }))
        const drawer = within(screen.getByRole('dialog'))
        await drawer.findByRole('alert')
        expect(drawer.queryByText('Hidden valley')).toBeNull()
        fireEvent.click(drawer.getByRole('button', { name: 'Refresh' }))
        expect(await drawer.findByText(/Nothing was saved: this proposal expired/)).toBeVisible()
        expect(drawer.queryByRole('button', { name: 'Approve and save' })).toBeNull()
        expect(scoped.decideMcpOperation).not.toHaveBeenCalled()
    })

    it('distinguishes unread and pending totals, batches names and rechecks access after refresh', async () => {
        const other = { ...pointer, preparation_id: '2a4c8794-260c-42d5-9cbf-34d473dceb40' }
        listedItems = [review, { ...review, notification_id: 43, metadata: other, read_at: review.created_at }]
        scoped.getMcpReviewTitles.mockResolvedValueOnce({ [pointer.preparation_id]: 'Valley', [other.preparation_id]: 'Harbour' })
            .mockResolvedValueOnce({})
        render(<NotificationsPage />)
        expect(await screen.findByText('Edit “Harbour”')).toBeVisible()
        expect(screen.getByRole('tab', { name: /^Unread\s*\(1\)$/ })).toBeVisible()
        expect(screen.getByRole('tab', { name: /^Needs approval\s*\(2\)$/ })).toBeVisible()
        expect(scoped.getMcpReviewTitles).toHaveBeenCalledExactlyOnceWith([pointer.preparation_id, other.preparation_id], expect.any(AbortSignal))
        fireEvent.click(screen.getByRole('button', { name: 'Mark all read' }))
        await screen.findByText('0 unread')
        expect(screen.getByRole('tab', { name: /^Needs approval\s*\(2\)$/ })).toBeVisible()
        expect(scoped.getMcpReviewTitles).toHaveBeenCalledOnce()
        fireEvent.click(screen.getByRole('button', { name: 'Refresh notifications' }))
        await waitFor(() => expect(scoped.getMcpReviewTitles).toHaveBeenCalledTimes(2))
        expect(screen.queryByText('Edit “Harbour”')).toBeNull()
        expect(screen.getAllByText('Edit card fields')).toHaveLength(2)
        expect(scoped.listMcpOperations).not.toHaveBeenCalled()
    })

    it('advances only on request and starts a fresh review in the next workspace', async () => {
        const other = { ...pointer, workspace_id: TEST_WORKSPACE_ID, preparation_id: '2a4c8794-260c-42d5-9cbf-34d473dceb40' }
        const next = { ...proposal, preparation_id: other.preparation_id, review_hash: 'b'.repeat(64), title: 'Lighthouse' }
        listedItems = [review, { ...review, notification_id: 43, metadata: other }]
        const second = { getMcpReviewTitles: vi.fn().mockResolvedValue({ [other.preparation_id]: 'Lighthouse' }),
            listMcpOperations: vi.fn().mockResolvedValue({ operations: [next], next_cursor: null }), decideMcpOperation: vi.fn() }
        vi.mocked(apiService.withWorkspace).mockImplementation(workspace =>
            (workspace === OTHER_WORKSPACE_ID ? scoped : second) as unknown as ReturnType<typeof apiService.withWorkspace>)
        render(<NotificationsPage />)
        fireEvent.click(await screen.findByRole('button', { name: /Review change.*Hidden valley/ }))
        fireEvent.click(await screen.findByRole('button', { name: 'Exact changes (JSON)' }))
        fireEvent.click(screen.getByRole('button', { name: 'Approve and save' }))
        const advance = await screen.findByRole('button', { name: 'Review next' })
        expect(second.listMcpOperations).not.toHaveBeenCalled()
        fireEvent.click(advance)
        const dialog = within(screen.getByRole('dialog'))
        expect(await dialog.findByRole('heading', { name: 'Lighthouse' })).toBeVisible()
        expect(dialog.getByText('Main library')).toBeVisible()
        expect(dialog.getByRole('button', { name: 'Exact changes (JSON)' })).toHaveAttribute('aria-expanded', 'false')
        expect(second.listMcpOperations).toHaveBeenCalledExactlyOnceWith(expect.any(AbortSignal), undefined, { preparationId: other.preparation_id })
        expect(second.decideMcpOperation).not.toHaveBeenCalled()
        expect(scoped.decideMcpOperation).toHaveBeenCalledOnce()
    })

    it('lets the user open a notification when the read receipt fails', async () => {
        listedItems = [notification({ title: 'Plan renewed', action_label: 'View plan', action_url: '/#/profile' })]
        vi.mocked(apiService.markNotificationRead).mockRejectedValueOnce(new Error('offline'))
        render(<NotificationsPage />)
        fireEvent.click(await screen.findByRole('button', { name: /^View plan/ }))
        expect(setPage).toHaveBeenCalledWith('profile', { hash: '#/profile' })
        expect(await screen.findByRole('alert')).toHaveTextContent('The notification could not be updated.')
    })

    it('retries only the inbox when loading fails, without offering a false empty state', async () => {
        vi.mocked(apiService.listNotifications).mockRejectedValueOnce(new Error('failed transport'))
        render(<NotificationsPage />)
        const error = await screen.findByRole('alert')
        expect(error).toHaveTextContent('Notifications could not be loaded.')
        expect(screen.queryByText('No notifications yet')).toBeNull()
        fireEvent.click(within(error).getByRole('button'))
        expect(await screen.findByText('Portrait ready')).toBeVisible()
        expect(screen.queryByRole('alert')).toBeNull()
    })

    it('does not offer a review to an account without assistant access', async () => {
        setTestFeatureFlags({ appAssistant: false })
        listedItems = [review]
        render(<NotificationsPage />)
        await screen.findByText(/This proposal is unavailable/)
        expect(screen.queryByRole('button', { name: /^Review change/ })).toBeNull()
        expect(apiService.withWorkspace).not.toHaveBeenCalled()
    })

    it.each([
        { ...pointer, workspace_id: undefined },
        { ...pointer, workspace_id: 'ffffffff-ffff-4000-8000-aaaaaaaaaaaa' },
        { ...pointer, action: 'apply' },
        { ...pointer, preparation_id: '../other' },
    ])('does not fall back to the active workspace for an unavailable MCP destination', async metadata => {
        listedItems = [{ ...review, metadata, action_url: '/#/assistant' }]
        render(<NotificationsPage />)
        await screen.findByText(/This proposal is unavailable/)
        expect(screen.queryByRole('button', { name: /^Review change/ })).toBeNull()
        expect(screen.queryByRole('button', { name: 'Open' })).toBeNull()
        expect(apiService.withWorkspace).not.toHaveBeenCalled()
    })

    it('ignores a late unfiltered result when the user has already chosen pending reviews', async () => {
        let finish!: (response: { items: UserNotification[]; offset: number; limit: number }) => void
        vi.mocked(apiService.listNotifications).mockImplementationOnce(() => new Promise(resolve => { finish = resolve }))
        listedItems = [review]
        render(<NotificationsPage />)
        fireEvent.click(screen.getByRole('tab', { name: /^Needs approval/ }))
        await screen.findByText('Edit “Hidden valley”')
        await act(async () => finish({ items: [notification()], limit: 20, offset: 0 }))
        expect(screen.queryByText('Portrait ready')).toBeNull()
        expect(screen.getByText('Edit “Hidden valley”')).toBeVisible()
    })

    it('picks up external proposals on return and leaves an open review alone', async () => {
        render(<NotificationsPage />)
        await screen.findByText('Portrait ready')
        listedItems = [review]
        fireEvent.focus(window)
        fireEvent.click(await screen.findByRole('button', { name: /^Review change/ }))
        const drawer = within(await screen.findByRole('dialog'))
        await drawer.findByText('Hidden valley')
        listedItems = []
        fireEvent.focus(window)
        expect(apiService.listNotifications).toHaveBeenCalledTimes(2)
        expect(drawer.getByText(/A private valley/)).toBeVisible()
        expect(scoped.decideMcpOperation).not.toHaveBeenCalled()
    })

    it('loads the stored list and unread-count endpoints', async () => {
        serverUnreadCount = 7

        render(<NotificationsPage />)

        expect(await screen.findByText('Portrait ready')).toBeInTheDocument()
        expect(apiService.listNotifications).toHaveBeenCalledWith({ unreadOnly: false, limit: 20, offset: 0 })
        expect(apiService.getNotificationUnreadCount).toHaveBeenCalledTimes(1)
        expect(screen.getByText('7 unread')).toBeInTheDocument()
    })

    it('loads the next notification page on demand', async () => {
        const firstPage = Array.from({ length: 20 }, (_, index) =>
            notification({ notification_id: index + 1, title: `Notice ${index + 1}` }),
        )
        vi.mocked(apiService.listNotifications)
            .mockResolvedValueOnce({ items: firstPage, limit: 20, offset: 0 })
            .mockResolvedValueOnce({
                items: [notification({ notification_id: 21, title: 'Notice 21' })],
                limit: 20,
                offset: 20,
            })

        render(<NotificationsPage />)
        fireEvent.click(await screen.findByRole('button', { name: 'Load more' }))

        expect(await screen.findByText('Notice 21')).toBeInTheDocument()
        expect(apiService.listNotifications).toHaveBeenLastCalledWith({
            unreadOnly: false,
            limit: 20,
            offset: 20,
        })
    })

    it('marks one notification read and removes it from the unread-only view', async () => {
        render(<NotificationsPage />)
        expect(await screen.findByText('Portrait ready')).toBeInTheDocument()

        fireEvent.click(screen.getByRole('tab', { name: /^Unread/ }))
        await waitFor(() => expect(apiService.listNotifications).toHaveBeenLastCalledWith({ unreadOnly: true, limit: 20, offset: 0 }))
        fireEvent.click(await screen.findByRole('button', { name: 'Notification options' }))
        fireEvent.click(screen.getByRole('button', { name: 'Mark read' }))

        await waitFor(() => expect(apiService.markNotificationRead).toHaveBeenCalledWith(1))
        expect(await screen.findByText('You are all caught up')).toBeInTheDocument()
        expect(screen.getByText('0 unread')).toBeInTheDocument()
    })

    it('lets readers finish an expanded message before it leaves the unread tab', async () => {
        render(<NotificationsPage />)
        await screen.findByText('Portrait ready')
        fireEvent.click(screen.getByRole('tab', { name: /^Unread/ }))
        const row = await screen.findByRole('button', { name: 'Portrait ready' })
        fireEvent.click(row)
        expect(row).toHaveAttribute('aria-expanded', 'true')
        expect(apiService.markNotificationRead).not.toHaveBeenCalled()
        fireEvent.click(row)
        expect(await screen.findByText('You are all caught up')).toBeVisible()
        expect(apiService.markNotificationRead).toHaveBeenCalledExactlyOnceWith(1)
    })

    it('keeps the queue accessible when the count request fails', async () => {
        listedItems = [review]
        vi.mocked(apiService.getNotificationUnreadCount).mockRejectedValueOnce(new Error('counter offline'))
        render(<NotificationsPage />)
        fireEvent.click(await screen.findByRole('button', { name: /Review change.*Hidden valley/ }))
        expect(await screen.findByRole('button', { name: 'Approve and save' })).toBeEnabled()
        expect(screen.queryByText('0 unread')).toBeNull()
    })

    it('opens a promotion from a localized notice without exposing server billing copy', async () => {
        listedItems = [notification({ type: 'credit_grant_available', category: 'promo', title: 'Credits available',
            body: '30 credits are available to claim.', action_label: 'Claim credits', action_url: '/#/profile?claimEmailCredits=1' })]
        render(<NotificationsPage />)
        const open = await screen.findByRole('button', { name: /Email promotions/ })
        expect(open).not.toHaveAccessibleName(/credit/i)
        expect(open).not.toHaveTextContent(/credit/i)
        fireEvent.click(open)
        expect(setPage).toHaveBeenCalledWith('profile', { hash: '#/profile?claimEmailCredits=1' })
    })

    it('marks every notification read and updates the visible state', async () => {
        listedItems = [
            notification(),
            notification({ notification_id: 2, title: 'Credits added', type: 'credits_added', category: 'billing',
                body: '30 promotional credits were added to your balance.', action_label: 'View credits' }),
        ]
        serverUnreadCount = 2
        vi.mocked(apiService.markAllNotificationsRead).mockResolvedValue({ updated: 2 })

        render(<NotificationsPage />)
        expect(await screen.findByText('The promotion is active on your account.')).toBeVisible()
        expect(document.body).not.toHaveTextContent(/credits/i)
        expect(screen.queryByRole('button', { name: /credits/i })).toBeNull()

        fireEvent.click(screen.getByRole('button', { name: 'Mark all read' }))

        await waitFor(() => expect(apiService.markAllNotificationsRead).toHaveBeenCalledTimes(1))
        await waitFor(() => expect(screen.queryByText('New')).not.toBeInTheDocument())
        expect(screen.getByText('0 unread')).toBeInTheDocument()
        expect(screen.getByRole('button', { name: 'Mark all read' })).toBeDisabled()
    })

    it('dismisses a notification and decrements the unread count', async () => {
        render(<NotificationsPage />)
        expect(await screen.findByText('Portrait ready')).toBeInTheDocument()

        fireEvent.click(screen.getByRole('button', { name: 'Notification options' }))
        fireEvent.click(screen.getByRole('button', { name: 'Dismiss notification' }))

        await waitFor(() => expect(apiService.dismissNotification).toHaveBeenCalledWith(1))
        expect(await screen.findByText('No notifications yet')).toBeInTheDocument()
        expect(screen.getByText('0 unread')).toBeInTheDocument()
        fireEvent.click(screen.getByRole('button', { name: 'Undo' }))
        expect(await screen.findByText('Portrait ready')).toBeVisible()
        expect(apiService.restoreNotification).toHaveBeenCalledExactlyOnceWith(1)
        expect(screen.getByText('1 unread')).toBeInTheDocument()
    })

    it('marks content notices read and opens them in their origin workspace', async () => {
        listedItems = [
            notification({
                notification_id: 1,
                title: 'Character updated',
                action_label: 'View character',
                action_url: 'https://magic-worlds.test/#/library?card_type=character&character_role=character&reveal=character%3Ac1',
                metadata: { workspace_id: TEST_WORKSPACE_ID },
            }),
            notification({
                notification_id: 2,
                title: 'Theme song ready',
                action_label: 'View tasks',
                metadata: { job_kind: 'theme_song', job_id: 'job-2', workspace_id: OTHER_WORKSPACE_ID },
            }),
            notification({
                notification_id: 3,
                title: 'Image ready',
                action_label: 'View image',
                metadata: { job_kind: 'image', job_id: 'job-3', workspace_id: OTHER_WORKSPACE_ID },
            }),
        ]
        serverUnreadCount = 3

        render(<NotificationsPage />)
        expect(await screen.findByText('Image ready')).toBeInTheDocument()
        // Only notices of another workspace are labeled.
        expect(screen.getAllByText('From Novel A')).toHaveLength(2)

        fireEvent.click(screen.getByRole('button', { name: /^View character/ }))
        // The notice was saved with a retired gallery link: it opens the Library route that link names now.
        await waitFor(() => expect(navigateToOrigin).toHaveBeenCalledWith({
            workspaceId: TEST_WORKSPACE_ID,
            page: 'library',
            hash: '#/library?card_type=character&character_role=character&reveal=character%3Ac1',
        }))

        // A theme song of another workspace is read there and shown in the account-wide drawer.
        fireEvent.click(screen.getByRole('button', { name: /^View tasks/ }))
        await waitFor(() => expect(openTasks).toHaveBeenCalledTimes(1))
        expect(trackTask).toHaveBeenCalledWith('theme_song', 'job-2', OTHER_WORKSPACE_ID)

        fireEvent.click(screen.getByRole('button', { name: /^View image/ }))
        await waitFor(() => expect(navigateToOrigin).toHaveBeenCalledWith({ workspaceId: OTHER_WORKSPACE_ID, page: 'gallery-media' }))
        expect(setPage).not.toHaveBeenCalled()
        expect(apiService.markNotificationRead).toHaveBeenCalledWith(1)
        expect(apiService.markNotificationRead).toHaveBeenCalledWith(2)
        expect(apiService.markNotificationRead).toHaveBeenCalledWith(3)
    })

    it('never opens a legacy content notice in the selected workspace', async () => {
        listedItems = [notification({ notification_id: 4, title: 'Old image', action_label: 'View image', metadata: { job_kind: 'image', job_id: 'job-4' } })]

        render(<NotificationsPage />)
        fireEvent.click(await screen.findByRole('button', { name: /^View image/ }))

        expect(await screen.findByText('This item is no longer available. Its workspace may have been removed.')).toBeInTheDocument()
        expect(navigateToOrigin).not.toHaveBeenCalled()
        expect(setPage).not.toHaveBeenCalled()
    })

    it('resolves a legacy notice through a job this client tracks', async () => {
        trackedTasks = [{ task_id: 'job-5', operation: 'theme_song', organization: { workspace_id: OTHER_WORKSPACE_ID } } as BackgroundTaskPublic]
        listedItems = [notification({ notification_id: 5, title: 'Old image', action_label: 'View image', metadata: { job_kind: 'image', job_id: 'job-5' } })]

        render(<NotificationsPage />)
        fireEvent.click(await screen.findByRole('button', { name: /^View image/ }))

        await waitFor(() => expect(navigateToOrigin).toHaveBeenCalledWith({ workspaceId: OTHER_WORKSPACE_ID, page: 'gallery-media' }))
    })

    it('explains when the origin workspace is unavailable', async () => {
        navigateToOrigin.mockResolvedValue('unavailable')
        listedItems = [notification({ notification_id: 6, action_label: 'View image', metadata: { job_kind: 'image', workspace_id: OTHER_WORKSPACE_ID } })]

        render(<NotificationsPage />)
        fireEvent.click(await screen.findByRole('button', { name: /^View image/ }))

        expect(await screen.findByText('This item is no longer available. Its workspace may have been removed.')).toBeInTheDocument()
    })

    it('keeps account notices on plain navigation', async () => {
        listedItems = [notification({ notification_id: 7, title: 'Plan renewed', category: 'membership', action_label: 'View plan', action_url: '/#/profile' })]

        render(<NotificationsPage />)
        fireEvent.click(await screen.findByRole('button', { name: /^View plan/ }))

        await waitFor(() => expect(setPage).toHaveBeenCalledWith('profile', { hash: '#/profile' }))
        expect(navigateToOrigin).not.toHaveBeenCalled()
    })

    it('groups matching failures within a day, preserving each job and its separate actions', async () => {
        const failed = (id: number, workspace = TEST_WORKSPACE_ID) => notification({
            notification_id: id, type: 'job_failed', title: 'Image generation failed', body: 'Could not save output',
            severity: 'error', action_label: 'View status',
            metadata: { job_kind: 'image', job_id: 'image-' + id, workspace_id: workspace },
        })
        listedItems = [failed(1), failed(2), failed(3, OTHER_WORKSPACE_ID),
            { ...failed(4, OTHER_WORKSPACE_ID), created_at: '2026-07-01T04:00:00Z' }]
        serverUnreadCount = 4
        render(<NotificationsPage />)
        const group = await screen.findByRole('button', { name: /2 images failed to generate/ })
        expect(group).toHaveAttribute('aria-expanded', 'false')
        expect(screen.getAllByRole('article')).toHaveLength(2)
        fireEvent.click(group)
        expect(screen.getAllByRole('article')).toHaveLength(4)
        expect(apiService.markNotificationRead).not.toHaveBeenCalled()
        fireEvent.click(screen.getAllByRole('button', { name: /Image generation failed/ })[1])
        await waitFor(() => expect(openTasks).toHaveBeenCalledOnce())
        expect(trackTask).toHaveBeenCalledExactlyOnceWith('image_generation', 'image-2', TEST_WORKSPACE_ID)
        expect(apiService.markNotificationRead).toHaveBeenCalledExactlyOnceWith(2)
    })
})
