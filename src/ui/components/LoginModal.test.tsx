import { fireEvent, render, screen, waitFor } from '@testing-library/react'
import { I18nextProvider } from 'react-i18next'
import { beforeEach, describe, expect, it, vi } from 'vitest'
import { apiService, ApiError } from '@/infrastructure/api'
import { i18n } from '@/app/i18n'
import { AttestationContext, type AttestationContextValue } from '@/features/legal/attestation/attestationContext'
import { LoginModal } from './LoginModal'

const loginWithGoogle = vi.fn()
const login = vi.fn()
const register = vi.fn()
const clearError = vi.fn()
let authError: string | null = null

vi.mock('@/app/hooks', () => ({
    useAuth: () => ({
        login,
        loginWithGoogle,
        register,
        isLoading: false,
        error: authError,
        clearError,
    }),
}))

function renderModal(onClose = vi.fn(), attestation: AttestationContextValue | null = null) {
    const localI18n = i18n.cloneInstance({ lng: 'en' })
    render(
        <I18nextProvider i18n={localI18n}>
            <AttestationContext.Provider value={attestation}>
                <LoginModal isOpen onClose={onClose} />
            </AttestationContext.Provider>
        </I18nextProvider>,
    )
    return { onClose }
}

function attestationApi(): AttestationContextValue {
    return {
        gate: 'idle',
        requestAttestation: vi.fn(async () => true),
        withAttestation: vi.fn(async (operation) => operation()),
        expectSignupAttestation: vi.fn(),
        cancelSignupAttestation: vi.fn(),
    }
}

function tickAttestations() {
    fireEvent.click(screen.getByRole('checkbox', { name: 'I am 18 or older' }))
    fireEvent.click(screen.getByRole('checkbox', { name: /I agree to the Terms of Service/ }))
}

function fillCredentials(username = 'aria', password = 'hunter22') {
    fireEvent.change(screen.getByLabelText(/^username(?: or verified email)?$/i), { target: { value: username } })
    fireEvent.change(screen.getByLabelText(/^password$/i), { target: { value: password } })
}

describe('LoginModal', () => {
    beforeEach(() => {
        vi.clearAllMocks()
        authError = null
    })

    it('opens in sign-in mode with the sign-in option checked and a matching submit button', () => {
        renderModal()
        expect(screen.getByRole('radio', { name: 'Sign in' })).toHaveAttribute('aria-checked', 'true')
        expect(screen.getByRole('radio', { name: 'Create account' })).toHaveAttribute('aria-checked', 'false')
        expect(screen.getByRole('heading', { name: 'Welcome back' })).toBeInTheDocument()
        expect(screen.getByRole('button', { name: /sign in/i })).toBeInTheDocument()
        expect(screen.queryByLabelText(/confirm password/i)).not.toBeInTheDocument()
    })

    it('switches to register mode: option checked, title, confirm field and submit label change', () => {
        renderModal()
        fireEvent.click(screen.getByRole('radio', { name: 'Create account' }))

        expect(screen.getByRole('radio', { name: 'Create account' })).toHaveAttribute('aria-checked', 'true')
        expect(screen.getByRole('heading', { name: 'Create your account' })).toBeInTheDocument()
        expect(screen.getByLabelText(/confirm password/i)).toBeInTheDocument()
        expect(screen.getByRole('button', { name: /create account/i })).toBeInTheDocument()
    })

    it('opens on "Create account" when a sign-up CTA asks for it, and again on each reopening', () => {
        const localI18n = i18n.cloneInstance({ lng: 'en' })
        const ui = (isOpen: boolean, initialMode: 'login' | 'register') => (
            <I18nextProvider i18n={localI18n}>
                <LoginModal isOpen={isOpen} onClose={vi.fn()} initialMode={initialMode} />
            </I18nextProvider>
        )
        const view = render(ui(true, 'register'))
        expect(screen.getByRole('radio', { name: 'Create account' })).toHaveAttribute('aria-checked', 'true')
        expect(screen.getByRole('heading', { name: 'Create your account' })).toBeInTheDocument()

        fireEvent.click(screen.getByRole('radio', { name: 'Sign in' }))
        view.rerender(ui(false, 'register'))
        view.rerender(ui(true, 'register'))
        expect(screen.getByRole('radio', { name: 'Create account' })).toHaveAttribute('aria-checked', 'true')
    })

    it('blocks register and shows an inline error when passwords do not match', async () => {
        renderModal()
        fireEvent.click(screen.getByRole('radio', { name: 'Create account' }))
        fillCredentials('aria', 'hunter22')
        fireEvent.change(screen.getByLabelText(/confirm password/i), { target: { value: 'different' } })
        fireEvent.click(screen.getByRole('button', { name: /create account/i }))

        expect(await screen.findByText("Passwords don't match")).toBeInTheDocument()
        expect(register).not.toHaveBeenCalled()
    })

    it('registers with matching passwords and closes on success', async () => {
        register.mockResolvedValue(true)
        const { onClose } = renderModal()
        fireEvent.click(screen.getByRole('radio', { name: 'Create account' }))
        fillCredentials('aria', 'hunter22')
        fireEvent.change(screen.getByLabelText(/confirm password/i), { target: { value: 'hunter22' } })
        tickAttestations()
        fireEvent.click(screen.getByRole('button', { name: /create account/i }))

        await waitFor(() => expect(register).toHaveBeenCalledWith({ username: 'aria', password: 'hunter22' }))
        await waitFor(() => expect(onClose).toHaveBeenCalled())
    })

    it('asks for the 18+ and Terms boxes, unticked, only when creating an account', () => {
        renderModal()
        expect(screen.queryByRole('checkbox')).not.toBeInTheDocument()

        fireEvent.click(screen.getByRole('radio', { name: 'Create account' }))
        const age = screen.getByRole('checkbox', { name: 'I am 18 or older' })
        const terms = screen.getByRole('checkbox', { name: /I agree to the Terms of Service/ })
        expect(age).not.toBeChecked()
        expect(terms).not.toBeChecked()
        expect(screen.getByRole('link', { name: 'Terms of Service' })).toHaveAttribute('href', '#/terms')
    })

    it('names the Terms version being accepted under the register Terms box only', () => {
        renderModal()
        expect(screen.queryByTestId('attestation-terms-version')).not.toBeInTheDocument()

        fireEvent.click(screen.getByRole('radio', { name: 'Create account' }))
        const version = screen.getByTestId('attestation-terms-version')
        expect(version).toHaveTextContent('Terms of Service, version tos-v1')
        expect(screen.getByRole('checkbox', { name: /I agree to the Terms of Service/ }))
            .toHaveAttribute('aria-describedby', version.id)
        expect(screen.getByRole('checkbox', { name: 'I am 18 or older' })).not.toHaveAttribute('aria-describedby')

        fireEvent.click(screen.getByRole('radio', { name: 'Sign in' }))
        expect(screen.queryByRole('checkbox')).not.toBeInTheDocument()
        expect(screen.queryByTestId('attestation-terms-version')).not.toBeInTheDocument()
    })

    it('blocks register until both boxes are ticked', async () => {
        renderModal()
        fireEvent.click(screen.getByRole('radio', { name: 'Create account' }))
        fillCredentials('aria', 'hunter22')
        fireEvent.change(screen.getByLabelText(/confirm password/i), { target: { value: 'hunter22' } })
        fireEvent.click(screen.getByRole('checkbox', { name: 'I am 18 or older' }))
        fireEvent.click(screen.getByRole('button', { name: /create account/i }))

        expect(await screen.findByRole('alert')).toHaveTextContent('Confirm you are 18 or older and accept the Terms of Service')
        expect(screen.getByRole('checkbox', { name: /I agree to the Terms of Service/ })).toHaveAttribute('aria-invalid', 'true')
        expect(register).not.toHaveBeenCalled()
    })

    it('hands the ticked boxes to the attestation gate before registering, and drops them on failure', async () => {
        const attestation = attestationApi()
        register.mockResolvedValue(false)
        renderModal(vi.fn(), attestation)
        fireEvent.click(screen.getByRole('radio', { name: 'Create account' }))
        fillCredentials('aria', 'hunter22')
        fireEvent.change(screen.getByLabelText(/confirm password/i), { target: { value: 'hunter22' } })
        tickAttestations()
        fireEvent.click(screen.getByRole('button', { name: /create account/i }))

        await waitFor(() => expect(attestation.cancelSignupAttestation).toHaveBeenCalledTimes(1))
        expect(attestation.expectSignupAttestation).toHaveBeenCalledTimes(1)
        expect(vi.mocked(attestation.expectSignupAttestation).mock.invocationCallOrder[0])
            .toBeLessThan(register.mock.invocationCallOrder[0])
    })

    it('logs in and closes on success', async () => {
        login.mockResolvedValue(true)
        const { onClose } = renderModal()
        fillCredentials('aria', 'hunter22')
        fireEvent.click(screen.getByRole('button', { name: /sign in/i }))

        await waitFor(() => expect(login).toHaveBeenCalledWith({ username: 'aria', password: 'hunter22' }))
        await waitFor(() => expect(onClose).toHaveBeenCalled())
    })

    it('clears a stale auth error when switching modes', () => {
        authError = 'Username already exists'
        renderModal()
        expect(screen.getByText('Username already exists')).toBeInTheDocument()

        fireEvent.click(screen.getByRole('radio', { name: 'Create account' }))
        expect(clearError).toHaveBeenCalled()
    })

    it('requires explicit first-use age confirmation before password or Google access', async () => {
        const acknowledge = vi.fn()
        login.mockResolvedValue(true)
        render(<LoginModal isOpen onClose={vi.fn()} onAcknowledge={acknowledge} />)
        const google = screen.getByRole('button', { name: 'Continue with Google' })
        const age = screen.getByRole('checkbox', { name: 'I am 18 or older' })
        expect(age).not.toBeChecked()
        fireEvent.click(google)
        expect(age).toHaveFocus()
        expect(loginWithGoogle).not.toHaveBeenCalled()
        fillCredentials()
        fireEvent.click(screen.getByRole('button', { name: 'Sign in' }))
        expect(login).not.toHaveBeenCalled()
        expect(acknowledge).not.toHaveBeenCalled()
        fireEvent.click(age)
        fireEvent.click(screen.getByRole('button', { name: 'Sign in' }))
        expect(login).toHaveBeenCalledOnce()
        expect(acknowledge).toHaveBeenCalledOnce()
    })

    it('explains blocked browser storage before attempting registration or a redirect', async () => {
        const acknowledge = vi.fn()
        render(<LoginModal isOpen initialMode="register" onClose={vi.fn()} onAcknowledge={acknowledge} />)
        fillCredentials()
        fireEvent.change(screen.getByLabelText('Confirm password'), { target: { value: 'hunter22' } })
        tickAttestations()
        const blocked = vi.spyOn(Storage.prototype, 'setItem').mockImplementation(() => { throw new Error('blocked') })
        try {
            fireEvent.click(screen.getByRole('button', { name: 'Create account' }))
            expect(await screen.findByRole('alert')).toHaveTextContent(/Allow site storage/)
            fireEvent.click(screen.getByRole('button', { name: 'Continue with Google' }))
            expect(register).not.toHaveBeenCalled()
            expect(loginWithGoogle).not.toHaveBeenCalled()
            expect(acknowledge).not.toHaveBeenCalled()
        } finally {
            blocked.mockRestore()
        }
    })

    it('uses the same explicit age choice and a separate Terms choice on first registration', async () => {
        const acknowledge = vi.fn()
        const api = attestationApi()
        register.mockResolvedValue(true)
        render(<AttestationContext.Provider value={api}>
            <LoginModal isOpen initialMode="register" onClose={vi.fn()} onAcknowledge={acknowledge} />
        </AttestationContext.Provider>)
        fillCredentials()
        fireEvent.change(screen.getByLabelText('Confirm password'), { target: { value: 'hunter22' } })
        const submit = screen.getByRole('button', { name: 'Create account' })
        expect(screen.getAllByRole('checkbox')).toHaveLength(2)
        fireEvent.click(screen.getByLabelText('I am 18 or older'))
        fireEvent.click(submit)
        expect(register).not.toHaveBeenCalled()
        expect(acknowledge).not.toHaveBeenCalled()
        fireEvent.click(screen.getByRole('checkbox', { name: /I agree to the Terms/ }))
        fireEvent.click(submit)
        expect(acknowledge).toHaveBeenCalledOnce()
        expect(api.expectSignupAttestation).toHaveBeenCalledOnce()
        expect(register).toHaveBeenCalledOnce()
    })

    it('moves focus with the selected mode in both directions and does not submit', () => {
        renderModal()
        const signIn = screen.getByRole('radio', { name: 'Sign in' })
        const create = screen.getByRole('radio', { name: 'Create account' })
        signIn.focus()
        for (const [key, expected] of [['ArrowRight', create], ['ArrowLeft', signIn], ['ArrowUp', create], ['ArrowDown', signIn], ['End', create], ['Home', signIn]] as const) {
            fireEvent.keyDown(document.activeElement!, { key })
            expect(expected).toHaveFocus()
            expect(expected).toHaveAttribute('aria-checked', 'true')
            expect(expected).toHaveAttribute('tabindex', '0')
        }
        expect(login).not.toHaveBeenCalled()
        expect(register).not.toHaveBeenCalled()
    })

    it('keeps Google available in either mode without submitting password registration', () => {
        renderModal()
        fireEvent.click(screen.getByRole('button', { name: 'Continue with Google' }))
        fireEvent.click(screen.getByRole('radio', { name: 'Create account' }))
        fireEvent.click(screen.getByRole('button', { name: 'Continue with Google' }))
        expect(loginWithGoogle).toHaveBeenCalledTimes(2)
        expect(register).not.toHaveBeenCalled()
    })

    it('keeps the identifier through recovery and restores the recovery trigger on Back', () => {
        renderModal()
        const username = screen.getByLabelText('Username or verified email')
        expect(username).toHaveAttribute('autocomplete', 'username')
        fireEvent.change(username, { target: { value: 'aria' } })
        fireEvent.click(screen.getByRole('button', { name: 'Forgot your password?' }))
        const identifier = screen.getByLabelText('Username or email')
        expect(identifier).toHaveValue('aria')
        expect(identifier).toHaveFocus()
        fireEvent.click(screen.getByRole('button', { name: 'Back to sign in' }))
        expect(screen.getByRole('button', { name: 'Forgot your password?' })).toHaveFocus()
        expect(screen.getByLabelText('Username or verified email')).toHaveValue('aria')
    })

    it.each([400, 403, 429, 503])('shows a safe error instead of claiming success for recovery %s', async status => {
        const reset = vi.spyOn(apiService, 'requestPasswordReset').mockRejectedValue(
            new ApiError(status, 'raw-message', { retryAfterSeconds: status === 429 ? 20 : undefined }),
        )
        try {
            renderModal()
            fireEvent.click(screen.getByRole('button', { name: 'Forgot your password?' }))
            fireEvent.change(screen.getByLabelText('Username or email'), { target: { value: 'aria' } })
            fireEvent.click(screen.getByRole('button', { name: 'Send reset link' }))
            const alert = await screen.findByRole('alert')
            expect(alert).not.toHaveTextContent('raw-message')
            expect(screen.queryByText(/request received/i)).toBeNull()
            if (status === 429) {
                expect(alert).toHaveTextContent('20 seconds')
                expect(screen.getByRole('button', { name: 'Send reset link' })).toBeDisabled()
            }
            expect(reset).toHaveBeenCalledOnce()
        } finally {
            reset.mockRestore()
        }
    })

    it('announces a neutral response and focuses the return path after a recovery request', async () => {
        const reset = vi.spyOn(apiService, 'requestPasswordReset').mockResolvedValue({ success: true, message: 'OK' })
        try {
            renderModal()
            fireEvent.click(screen.getByRole('button', { name: 'Forgot your password?' }))
            fireEvent.change(screen.getByLabelText('Username or email'), { target: { value: 'aria' } })
            fireEvent.click(screen.getByRole('button', { name: 'Send reset link' }))
            expect(await screen.findByRole('status')).toHaveTextContent(/if the account has a verified email/i)
            expect(reset).toHaveBeenCalledWith('aria')
            expect(screen.getByRole('button', { name: 'Back to sign in' })).toHaveFocus()
        } finally {
            reset.mockRestore()
        }
    })
})

vi.mock('@/features/legal/documents/termsDocuments', async original => {
    const actual = await original<typeof import('@/features/legal/documents/termsDocuments')>()
    const { publishedTerms } = await import('@/test/fixtures/publishedTerms')
    return { ...actual, termsDocumentFor: (version: string) => actual.termsDocumentFor(version, { 'tos-v1': publishedTerms('tos-v1') }) }
})
