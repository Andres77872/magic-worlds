import { act, fireEvent, render, screen } from '@testing-library/react'
import { afterEach, describe, expect, it, vi } from 'vitest'
import { apiService, ApiError } from '@/infrastructure/api'
import { consumeAuthDeepLink, readAuthDeepLinkToken } from '@/app/bootstrap/authDeepLink'
import { PasswordResetPage } from './PasswordResetPage'
import { EmailVerifyPage } from './EmailVerifyPage'
import { publicLinkResult, PublicLinkContext } from './publicLinkResult'

vi.mock('@/app/hooks', () => ({
    useAuth: () => ({ isAuthenticated: false, openLoginModal: vi.fn() }),
    useNavigation: () => ({ setPage: vi.fn() }),
}))

afterEach(() => {
    vi.restoreAllMocks()
    vi.useRealTimers()
    window.history.replaceState(null, '', '/')
})

function submit(result = publicLinkResult('password-reset')) {
    window.history.replaceState(null, '', '/auth/password/reset?token=test.key')
    consumeAuthDeepLink()
    const view = render(<PublicLinkContext.Provider value={result}>
        <PasswordResetPage />
    </PublicLinkContext.Provider>, { reactStrictMode: true })
    expect(readAuthDeepLinkToken('password-reset')).toBeNull()
    expect(location.href).not.toContain('test.key')
    fireEvent.change(screen.getByPlaceholderText('Enter a new password'), {target: {value: 'valid test'}})
    fireEvent.change(screen.getByPlaceholderText('Repeat the new password'), {target: {value: 'valid test'}})
    fireEvent.click(screen.getByRole('button', { name: 'Reset password' }))
    return view
}

describe('public link receipts', () => {
    it('suggests a sign-in check without claiming a password change', async () => {
        const send = vi.spyOn(apiService, 'resetPassword').mockResolvedValue({ success: true, message: 'private' })
        submit()
        expect(await screen.findByRole('status')).toHaveTextContent('Try signing in')
        expect(screen.queryByText(/private|password updated|signed out/i)).toBeNull()
        expect(send).toHaveBeenCalledExactlyOnceWith('test.key', 'valid test')
    })

    it('shows the receipt once after expiry unmounts account providers during reset', async () => {
        let finish!: () => void
        const send = vi.spyOn(apiService, 'resetPassword').mockReturnValue(new Promise(resolve => {
            finish = () => resolve({ success: true, message: 'received' })
        }))
        const result = publicLinkResult('password-reset')
        const view = submit(result)
        view.unmount()
        render(<PublicLinkContext.Provider value={result}><PasswordResetPage /></PublicLinkContext.Provider>)
        await act(async () => finish())
        expect(screen.getByRole('status')).toHaveTextContent('Try signing in')
        expect(send).toHaveBeenCalledTimes(1)
    })

    it.each([400, 429, 503])('keeps the form on an actionable failure %i', async status => {
        vi.spyOn(apiService, 'resetPassword').mockRejectedValue(new ApiError(status, 'private', {
            code: status === 400 ? 'VAL_3007' : undefined, retryAfterSeconds: 15,
        }))
        submit()
        const warning = await screen.findByRole('alert')
        expect(warning).not.toHaveTextContent('private')
        expect(warning).toHaveTextContent(status === 400 ? /security policy/ : status === 429 ? /15 seconds/ : /could not confirm/)
        if (status === 429) expect(screen.getByRole('button', {name: 'Reset password'})).toBeDisabled()
    })

    it('does not automatically replay on a later mount or after a countdown', async () => {
        vi.useFakeTimers()
        const verify = vi.spyOn(apiService, 'verifyEmail')
            .mockRejectedValueOnce(new ApiError(429, 'private', { retryAfterSeconds: 2 }))
            .mockResolvedValue({ success: true, message: 'accepted' })
        window.history.replaceState(null, '', '/auth/email/verify?token=fake.proof')
        consumeAuthDeepLink()
        const view = render(<EmailVerifyPage />, { reactStrictMode: true })
        await act(async () => {})
        const retry = screen.getByRole('button', { name: 'Try verification again' })
        expect(retry).toBeDisabled()
        await act(async () => vi.advanceTimersByTimeAsync(2100))
        expect(retry).toBeEnabled()
        expect(verify).toHaveBeenCalledTimes(1)
        await act(async () => { fireEvent.click(retry) })
        expect(verify).toHaveBeenCalledTimes(2)
        view.unmount()
        render(<EmailVerifyPage />)
        expect(verify).toHaveBeenCalledTimes(2)
    })
})
