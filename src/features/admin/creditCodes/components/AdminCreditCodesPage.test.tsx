import { act, fireEvent, render, screen, waitFor, within } from '@testing-library/react'
import { beforeEach, describe, expect, it, vi } from 'vitest'
import { ApiError } from '@/infrastructure/api'
import { AdminCreditCodesPage } from './AdminCreditCodesPage'

const mockUseAuth = vi.fn()
const listCreditCodeGrants = vi.fn()
const createCreditCodeGrant = vi.fn()
const updateCreditCodeGrant = vi.fn()
const disableCreditCodeGrant = vi.fn()
const listEmailCreditGrants = vi.fn()
const createEmailCreditGrants = vi.fn()
const lookupEmailGrantBatch = vi.fn()
const recentEmailGrantBatches = vi.fn()
const getEmailGrantBatch = vi.fn()
const dispatchEmailGrantBatch = vi.fn()
const recoverEmailGrantNotice = vi.fn()
const refreshEmailGrantStatus = vi.fn()
const updateEmailCreditGrant = vi.fn()
const disableEmailCreditGrant = vi.fn()
const getCreditGrantsSummary = vi.fn()

vi.mock('@/app/hooks', () => ({
    useAuth: () => mockUseAuth(),
    useLanguage: () => ({ intlLocale: 'en' }),
}))

vi.mock('@/infrastructure/api', () => ({
    ApiError: class extends Error {
        status: number
        constructor(status: number, message: string) { super(message); this.status = status }
    },
    apiService: {
        lookupEmailGrantBatch: (...args: unknown[]) => lookupEmailGrantBatch(...args),
        recentEmailGrantBatches: () => recentEmailGrantBatches(),
        getEmailGrantBatch: (...args: unknown[]) => getEmailGrantBatch(...args),
        dispatchEmailGrantBatch: (...args: unknown[]) => dispatchEmailGrantBatch(...args),
        recoverEmailGrantNotice: (...args: unknown[]) => recoverEmailGrantNotice(...args),
        refreshEmailGrantStatus: (...args: unknown[]) => refreshEmailGrantStatus(...args),
        listCreditCodeGrants: (...args: unknown[]) => listCreditCodeGrants(...args),
        createCreditCodeGrant: (...args: unknown[]) => createCreditCodeGrant(...args),
        updateCreditCodeGrant: (...args: unknown[]) => updateCreditCodeGrant(...args),
        disableCreditCodeGrant: (...args: unknown[]) => disableCreditCodeGrant(...args),
        listEmailCreditGrants: (...args: unknown[]) => listEmailCreditGrants(...args),
        createEmailCreditGrants: (...args: unknown[]) => createEmailCreditGrants(...args),
        updateEmailCreditGrant: (...args: unknown[]) => updateEmailCreditGrant(...args),
        disableEmailCreditGrant: (...args: unknown[]) => disableEmailCreditGrant(...args),
        getCreditGrantsSummary: (...args: unknown[]) => getCreditGrantsSummary(...args),
    },
}))

const rootUser = { user_hash: 'usr-root', username: 'root', user_type: 'root', created_at: null, updated_at: null }
const consumerUser = { ...rootUser, user_hash: 'usr-consumer', username: 'lyra', user_type: 'consumer' }

const activeCodeGrant = {
    code_id: 1,
    label: 'Launch code',
    credits: 250,
    status: 'active' as const,
    expires_at: null,
    claimed_by_user_id: null,
    claimed_at: null,
    created_by_user_id: 9,
    reason: null,
    created_at: '2026-06-01T00:00:00Z',
    updated_at: '2026-06-01T00:00:00Z',
    is_expired: false,
}

const emptyCounts = {
    active: 0, active_credits: 0, claimed: 0, claimed_credits: 0,
    expired: 0, expired_credits: 0, disabled: 0, disabled_credits: 0, total: 0, total_credits: 0,
}

describe('AdminCreditCodesPage', () => {
    beforeEach(() => {
        vi.clearAllMocks()
        sessionStorage.clear()
        mockUseAuth.mockReturnValue({ isAuthenticated: true, user: rootUser, openLoginModal: vi.fn() })
        listCreditCodeGrants.mockResolvedValue({ items: [activeCodeGrant], limit: 25, offset: 0, next_offset: null, total: 1 })
        listEmailCreditGrants.mockResolvedValue({ items: [], limit: 25, offset: 0, next_offset: null, total: 0 })
        getCreditGrantsSummary.mockResolvedValue({
            codes: { ...emptyCounts, active: 1, active_credits: 250, total: 1, total_credits: 250 },
            emails: { ...emptyCounts },
        })
        createCreditCodeGrant.mockResolvedValue({ ...activeCodeGrant, code_id: 2, label: null, credits: 100, code: 'CDE-RAW-XYZ' })
        updateCreditCodeGrant.mockResolvedValue({ ...activeCodeGrant, credits: 300 })
        disableCreditCodeGrant.mockResolvedValue({ ...activeCodeGrant, status: 'disabled' })
        dispatchEmailGrantBatch.mockImplementation(async (batch_id, size) => ({
            batch_id, accepted: size, pending: 0, uncertain: 0, reserved: 0, blocked: 0, cancelled: 0,
        }))
        createEmailCreditGrants.mockResolvedValue([
            {
                grant_id: 5,
                batch_id: "c".repeat(32), email_admission_status: "pending",
                email: 'a@b.com',
                label: null,
                credits: 100,
                status: 'active',
                expires_at: null,
                claimed_by_user_id: null,
                claimed_at: null,
                created_by_user_id: 9,
                reason: null,
                created_at: '2026-06-01T00:00:00Z',
                updated_at: '2026-06-01T00:00:00Z',
            },
        ])
    })

    it('asks signed-out users to log in', () => {
        const openLoginModal = vi.fn()
        mockUseAuth.mockReturnValue({ isAuthenticated: false, user: null, openLoginModal })

        render(<AdminCreditCodesPage />)

        expect(screen.getByText('Root access required')).toBeInTheDocument()
        fireEvent.click(screen.getByRole('button', { name: 'Log in' }))
        expect(openLoginModal).toHaveBeenCalledTimes(1)
        expect(listCreditCodeGrants).not.toHaveBeenCalled()
    })

    it('denies authenticated non-root users', () => {
        mockUseAuth.mockReturnValue({ isAuthenticated: true, user: consumerUser, openLoginModal: vi.fn() })

        render(<AdminCreditCodesPage />)

        expect(screen.getByText('Root access required')).toBeInTheDocument()
        expect(screen.getByText(/limited to root users/i)).toBeInTheDocument()
        expect(listCreditCodeGrants).not.toHaveBeenCalled()
    })

    it('defaults to the active filter and lists existing codes', async () => {
        render(<AdminCreditCodesPage />)

        expect(screen.getByRole('heading', { name: 'Credit tokens' })).toBeInTheDocument()
        expect(await screen.findByText('Launch code')).toBeInTheDocument()
        await waitFor(() => {
            expect(listCreditCodeGrants).toHaveBeenCalledWith(expect.objectContaining({ status: 'active', sort: 'recent', offset: 0 }))
        })
        expect(getCreditGrantsSummary).toHaveBeenCalled()
    })

    it('refetches with the chosen status filter', async () => {
        render(<AdminCreditCodesPage />)
        await screen.findByText('Launch code')

        fireEvent.click(screen.getByRole('button', { name: 'Claimed' }))

        await waitFor(() => {
            expect(listCreditCodeGrants).toHaveBeenCalledWith(expect.objectContaining({ status: 'claimed' }))
        })
    })

    it('creates a new code, revealing the raw code once', async () => {
        render(<AdminCreditCodesPage />)
        await screen.findByText('Launch code')

        fireEvent.click(screen.getByRole('button', { name: 'Create' }))
        fireEvent.click(screen.getByRole('button', { name: 'Create code' }))

        await waitFor(() => {
            expect(createCreditCodeGrant).toHaveBeenCalledWith({ credits: 100, label: null, expires_at: null, reason: null })
        })
        expect(await screen.findByText('CDE-RAW-XYZ')).toBeInTheDocument()
        expect(screen.getByText('Your new code')).toBeInTheDocument()
    })

    it('edits an unclaimed code via the dialog', async () => {
        render(<AdminCreditCodesPage />)
        const row = (await screen.findByText('Launch code')).closest('li')!

        fireEvent.click(within(row).getByRole('button', { name: 'Edit' }))
        const dialog = screen.getByRole('dialog', { name: 'Edit token' })
        fireEvent.change(within(dialog).getByLabelText('Credits'), { target: { value: '300' } })
        fireEvent.click(within(dialog).getByRole('button', { name: 'Save changes' }))

        // A blank expiry omits the key: the PATCH endpoint rejects explicit nulls.
        await waitFor(() => {
            expect(updateCreditCodeGrant).toHaveBeenCalledWith(1, {
                credits: 300,
                label: 'Launch code',
                reason: '',
            })
        })
    })

    it('sends a chosen expiry as a timezone-naive whole-second stamp', async () => {
        render(<AdminCreditCodesPage />)
        await screen.findByText('Launch code')

        fireEvent.click(screen.getByRole('button', { name: 'Create' }))
        fireEvent.change(screen.getByLabelText('Expires'), { target: { value: '2026-09-24T09:34' } })
        fireEvent.click(screen.getByRole('button', { name: 'Create code' }))

        await waitFor(() => {
            expect(createCreditCodeGrant).toHaveBeenCalled()
        })
        const { expires_at: expires } = createCreditCodeGrant.mock.calls[0][0]
        expect(expires).toMatch(/^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}:\d{2}$/)
        expect(Date.parse(`${expires}Z`)).toBe(new Date('2026-09-24T09:34').getTime())
    })

    it('disables a code through the confirm dialog', async () => {
        render(<AdminCreditCodesPage />)

        const row = (await screen.findByText('Launch code')).closest('li')!
        fireEvent.click(within(row).getByRole('button', { name: 'Disable' }))

        const dialog = screen.getByRole('dialog', { name: 'Disable token' })
        fireEvent.click(within(dialog).getByRole('button', { name: 'Disable' }))

        await waitFor(() => {
            expect(disableCreditCodeGrant).toHaveBeenCalledWith(1)
        })
    })

    it('creates email credit grants after switching to the email inventory', async () => {
        render(<AdminCreditCodesPage />)
        await screen.findByText('Launch code')

        fireEvent.click(screen.getByRole('button', { name: 'Email grants' }))
        fireEvent.click(screen.getByRole('button', { name: 'Create' }))
        fireEvent.change(screen.getByLabelText('Email addresses'), { target: { value: 'a@b.com, c@d.com' } })
        fireEvent.click(screen.getByRole('button', { name: 'Create grants' }))

        await waitFor(() => {
            expect(createEmailCreditGrants).toHaveBeenCalledWith({
                emails: ['a@b.com', 'c@d.com'],
                credits: 100,
                label: null,
                expires_at: null,
                reason: null,
            }, expect.stringMatching(/^[0-9a-f]{32}$/))
        })
    })

    const linked = {
        grant_id: 13, email: 'linked@example.test', batch_id: 'b'.repeat(32), status: 'active', credits: 12,
        email_message_id: 'em-linked', email_delivery_status: 'delivered', email_delivery_revision: 5,
        email_admission_status: 'accepted', email_delivery_sync: 'stale', email_delivery_uncertain: false,
        email_delivery_checked_at: '2026-12-16T18:00:00',
    }

    async function openLinked() {
        listEmailCreditGrants.mockResolvedValueOnce({items: [linked], total: 1, next_offset: null})
        const view = render(<AdminCreditCodesPage />)
        await screen.findByText('Launch code')
        fireEvent.click(screen.getByRole('button', { name: 'Email grants' }))
        await waitFor(() => expect(refreshEmailGrantStatus).toHaveBeenCalledTimes(1))
        return view
    }

    it('keeps the last reliable row and manual refresh after an outage', async () => {
        refreshEmailGrantStatus.mockRejectedValueOnce(new ApiError(503, 'private detail')).mockResolvedValueOnce({
            items: [{ ...linked, email_delivery_revision: 6, email_delivery_status: 'bounced', email_delivery_sync: 'fresh' }],
        })
        await openLinked()
        expect(await screen.findByText('Status not updated')).toBeVisible()
        expect(screen.getByText('Email delivered')).toBeVisible()
        expect(screen.getByText(/Last checked/)).toBeVisible()
        expect(screen.queryByText('private detail')).toBeNull()
        fireEvent.click(screen.getByRole('button', { name: /Check notification status/ }))
        expect(await screen.findByText('Email bounced')).toBeVisible()
        expect(screen.getByText('Up to date')).toBeVisible()
        expect(screen.queryByRole('button', { name: 'Send a new notice' })).toBeNull()
        expect(refreshEmailGrantStatus.mock.calls[1][0]).toEqual([13])
    })

    it('abandons old observations on filters and hides protected rows after an authorization failure', async () => {
        let finish: (v: unknown) => void = () => {}
        refreshEmailGrantStatus.mockReturnValueOnce(new Promise(resolve => { finish = resolve }))
        await openLinked()
        const signal = refreshEmailGrantStatus.mock.calls[0][1]
        listEmailCreditGrants.mockResolvedValueOnce({ items: [linked], next_offset: null })
        refreshEmailGrantStatus.mockRejectedValueOnce(new ApiError(403, 'forbidden'))
        fireEvent.click(screen.getByRole('button', { name: 'Claimed' }))
        await waitFor(() => expect(signal.aborted).toBe(true))
        await act(async () => finish({ items: [linked] }))
        await waitFor(() => expect(screen.queryByText('linked@example.test')).toBeNull())
        expect(refreshEmailGrantStatus).toHaveBeenCalledTimes(2)
    })

    it('blocks uncertain replacement and requires a deliberate decision naming a confirmed dead message', async () => {
        const dead = { ...linked, email_delivery_status: 'dead', email_delivery_revision: 6,
            email_delivery_sync: 'fresh' }
        refreshEmailGrantStatus.mockResolvedValueOnce({ items: [{ ...dead, email_delivery_uncertain: true }] })
            .mockResolvedValueOnce({ items: [{ ...dead, email_delivery_revision: 7 }] })
        recoverEmailGrantNotice.mockResolvedValueOnce({ ...linked, email_delivery_status: 'queued',
            email_message_id: 'em-new', email_delivery_revision: 0, email_delivery_checked_at: null })
        await openLinked()
        expect(await screen.findByText(/Delivery unconfirmed/)).toBeVisible()
        expect(screen.queryByRole('button', { name: 'Send a new notice' })).toBeNull()
        fireEvent.click(screen.getByRole('button', { name: /Check notification status/ }))
        fireEvent.click(await screen.findByRole('button', { name: 'Send a new notice' }))
        expect(recoverEmailGrantNotice).not.toHaveBeenCalled()
        const dialog = screen.getByRole('dialog', { name: 'Send a new notice' })
        fireEvent.click(within(dialog).getByRole('button', { name: 'Confirm' }))
        expect(await screen.findByText('Email queued')).toBeVisible()
        expect(recoverEmailGrantNotice).toHaveBeenCalledWith(13, 'em-linked')
    })

    it('never restores a prior operator’s visible inventory from a pending response', async () => {
        let finish: (v: unknown) => void = () => {}
        refreshEmailGrantStatus.mockReturnValueOnce(new Promise(resolve => { finish = resolve }))
        const view = await openLinked()
        const signal = refreshEmailGrantStatus.mock.calls[0][1]
        mockUseAuth.mockReturnValue({ isAuthenticated: true, user: { ...rootUser, user_hash: 'usr-new' } })
        view.rerender(<AdminCreditCodesPage />)
        await act(async () => finish({ items: [linked] }))
        expect(signal.aborted).toBe(true)
        expect(screen.queryByText('linked@example.test')).toBeNull()
    })

    async function openForm() {
        await screen.findByText('Launch code')
        fireEvent.click(screen.getByRole('button', { name: 'Email grants' }))
        fireEvent.click(screen.getByRole('button', { name: 'Create' }))
    }

    it('resumes notifications after an interrupted tranche without creating another batch', async () => {
        const batch_id = 'c'.repeat(32)
        dispatchEmailGrantBatch.mockRejectedValueOnce(new ApiError(503, 'private host'))
        const row = { grant_id: 5, email: 'a@b.com', credits: 100, batch_id }
        getEmailGrantBatch.mockResolvedValueOnce([{ ...row, email_admission_status: 'uncertain' }])
            .mockResolvedValueOnce([{ ...row, email_admission_status: 'accepted' }])
        render(<AdminCreditCodesPage />)
        await openForm()
        fireEvent.change(screen.getByLabelText('Email addresses'), { target: { value: 'a@b.com' } })
        fireEvent.click(screen.getByRole('button', { name: 'Create grants' }))
        expect(await screen.findByText(/Grants saved/)).toBeVisible()
        expect(screen.queryByText(/private host/)).toBeNull()
        await waitFor(() => expect(screen.getByText(/#5 · a@b.com · 100 · Receipt unconfirmed/)).toBeInTheDocument())
        expect(screen.queryByRole('button', { name: 'Check pending batch' })).toBeNull()
        fireEvent.click(screen.getByRole('button', { name: 'Resume notifications' }))
        expect(await screen.findByText(/Accepted 1 · Pending 0/)).toBeVisible()
        expect(screen.getByText(/#5 · a@b.com · 100 · Accepted/)).toBeInTheDocument()
        expect(dispatchEmailGrantBatch.mock.calls).toEqual([[batch_id, 1], [batch_id, 1]])
        expect(createEmailCreditGrants).toHaveBeenCalledTimes(1)
    })

    it('advances a large batch and stops on unchanged counts or a closed form', async () => {
        const batch_id = 'c'.repeat(32)
        const partial = { batch_id, accepted: 20, pending: 1, reserved: 0, uncertain: 0, blocked: 0, cancelled: 0 }
        createEmailCreditGrants.mockResolvedValueOnce(Array.from({ length: 21 }, (_, grant_id) => ({
            grant_id, batch_id, credits: 100, email_admission_status: 'pending',
        })))
        dispatchEmailGrantBatch.mockResolvedValueOnce(partial).mockResolvedValueOnce(partial)
        const page = render(<AdminCreditCodesPage />)
        await openForm()
        fireEvent.change(screen.getByLabelText('Email addresses'), { target: { value: 'a@b.com' } })
        fireEvent.click(screen.getByRole('button', { name: 'Create grants' }))
        await waitFor(() => expect(screen.getByRole('button', { name: 'Resume notifications' })).toBeEnabled())
        expect(dispatchEmailGrantBatch).toHaveBeenCalledTimes(2)
        expect(screen.getByText(/Accepted 20 · Pending 1/)).toBeVisible()
        let finish: (v: typeof partial) => void = () => {}
        dispatchEmailGrantBatch.mockReturnValueOnce(new Promise(resolve => { finish = resolve }))
        fireEvent.click(screen.getByRole('button', { name: 'Resume notifications' }))
        page.unmount()
        finish(partial)
        await Promise.resolve()
        expect(dispatchEmailGrantBatch).toHaveBeenCalledTimes(3)
    })

    it('recovers a lost receipt after remount without storing the request or submitting twice', async () => {
        createEmailCreditGrants.mockRejectedValueOnce(new TypeError('connection closed'))
        const first = render(<AdminCreditCodesPage />)
        await openForm()
        fireEvent.change(screen.getByLabelText('Email addresses'), { target: { value: 'a@example.test' } })
        fireEvent.click(screen.getByRole('button', { name: 'Create grants' }))
        await waitFor(() => expect(screen.getByRole('button', { name: 'Check pending batch' })).toBeEnabled())
        expect(screen.getByRole('button', { name: 'Create grants' })).toBeDisabled()
        const key = createEmailCreditGrants.mock.calls[0][1]
        expect(sessionStorage.getItem('mw:email-grant-operation:usr-root')).toBe(key)
        expect(JSON.stringify(sessionStorage)).not.toContain('a@example.test')
        first.unmount()
        const next = render(<AdminCreditCodesPage />)
        await openForm()
        lookupEmailGrantBatch.mockResolvedValueOnce([{ grant_id: 7, email: 'a@example.test', credits: 100, batch_id: 'a'.repeat(32) }])
        fireEvent.click(screen.getByRole('button', { name: 'Check pending batch' }))
        await screen.findByText(/Batch aaaaaaaa/)
        expect(lookupEmailGrantBatch).toHaveBeenCalledWith(key)
        expect(createEmailCreditGrants).toHaveBeenCalledTimes(1)
        expect(sessionStorage.getItem('mw:email-grant-operation:usr-root')).toBeNull()
        next.unmount()
    })

    it('reuses the original operation key after an empty lookup', async () => {
        createEmailCreditGrants.mockRejectedValueOnce(new TypeError('offline'))
        lookupEmailGrantBatch.mockRejectedValueOnce(new ApiError(404, 'unconfirmed'))
        render(<AdminCreditCodesPage />)
        await openForm()
        fireEvent.change(screen.getByLabelText('Email addresses'), { target: { value: 'a@b.com' } })
        fireEvent.click(screen.getByRole('button', { name: 'Create grants' }))
        const check = await screen.findByRole('button', { name: 'Check pending batch' })
        await waitFor(() => expect(check).toBeEnabled())
        fireEvent.click(check)
        fireEvent.click(await screen.findByRole('button', { name: 'Retry this batch' }))
        await waitFor(() => expect(createEmailCreditGrants).toHaveBeenCalledTimes(2))
        expect(createEmailCreditGrants.mock.calls[1]).toEqual(createEmailCreditGrants.mock.calls[0])
    })

    it('keeps another operator’s pending operation private and opens a recent batch', async () => {
        sessionStorage.setItem('mw:email-grant-operation:usr-other', 'a'.repeat(32))
        const batch_id = 'c'.repeat(32)
        recentEmailGrantBatches.mockResolvedValue([{ batch_id, batch_size: 1, created_at: '2026-12-01T12:00:00' }])
        getEmailGrantBatch.mockResolvedValue([{ grant_id: 4, batch_id, credits: 7 }])
        render(<AdminCreditCodesPage />)
        await openForm()
        expect(screen.queryByRole('button', { name: 'Check pending batch' })).toBeNull()
        fireEvent.click(screen.getByRole('button', { name: 'My last 20 batches' }))
        fireEvent.click(await screen.findByRole('button', { name: /cccccccc/ }))
        await screen.findByText(/Batch cccccccc/)
        expect(getEmailGrantBatch).toHaveBeenCalledWith(batch_id)
        expect(createEmailCreditGrants).not.toHaveBeenCalled()
    })
})
