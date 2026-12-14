import { fireEvent, render, screen } from '@testing-library/react'
import { expect, it, vi } from 'vitest'
import { consumeAuthDeepLink } from '@/app/bootstrap/authDeepLink'
import { rememberGuestIntent, takeGuestIntent } from '@/features/landing/guestIntent'
import { GoogleCallbackPage } from './GoogleCallbackPage'

const openLoginModal = vi.fn()
const setPage = vi.fn()
const completeGoogleLogin = vi.fn()
vi.mock('@/app/hooks', () => ({
    useAuth: () => ({ isAuthenticated: false, openLoginModal, completeGoogleLogin }),
    useNavigation: () => ({ setPage }),
}))

it('abandons a pending creator on Google cancellation before offering ordinary sign-in', () => {
    rememberGuestIntent('character')
    window.history.replaceState(null, '', '/auth/google/return?error=google_denied')
    expect(consumeAuthDeepLink()).toBe('google-login')
    render(<GoogleCallbackPage />)
    fireEvent.click(screen.getByRole('button', { name: 'Back to sign in' }))
    expect(completeGoogleLogin).not.toHaveBeenCalled()
    expect(setPage).toHaveBeenCalledWith('landing')
    expect(openLoginModal).toHaveBeenCalledOnce()
    expect(takeGuestIntent()).toBeNull()
})
