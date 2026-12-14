import { useEffect, useId, useRef, useState } from 'react'
import { useTranslation } from 'react-i18next'
import { ArrowLeft, Eye, EyeOff, Loader2, Lock, LogIn, Mail, MailCheck, ShieldCheck, Sparkles, User, UserPlus } from 'lucide-react'
import { useAuth } from '../../app/hooks'
import type { LoginModalMode } from '../../app/providers/AuthProvider'
import { apiService, ApiError } from '../../infrastructure/api'
import { PreviewNotice } from './PreviewNotice'
import { AttestationChecks } from '../../features/legal/attestation/AttestationChecks'
import { useAttestation } from '../../features/legal/attestation/attestationContext'
import { ATTESTATION_KINDS, canAcceptHere, allAttestationsChecked, type AttestationChecked } from '../../features/legal/attestation/attestationStatus'
import { LATEST_TERMS_VERSION } from '../../features/legal/documents/termsDocuments'
import { Button, Callout, Field, Icon, Input, Modal, SegmentedControl } from '../primitives'

interface LoginModalProps {
    isOpen: boolean
    onClose: () => void
    /** Side shown each time the modal opens (guests' "Create account" CTAs pass 'register'). */
    initialMode?: AuthMode
    /** Supplied only until this browser has confirmed the preview age requirement. */
    onAcknowledge?: () => void
}

type AuthMode = LoginModalMode

// The session coordinator requires a shared local record. Detect a blocked
// browser before an explicit sign-up can create an account it cannot sign into.
function canStoreLogin() {
    const key = 'magic_worlds:login-storage-check'
    try {
        localStorage.setItem(key, '1')
        try {
            return localStorage.getItem(key) === '1'
        } finally {
            localStorage.removeItem(key)
        }
    } catch {
        return false
    }
}

/** Google "G" brand mark (lucide ships no brand glyphs). */
function GoogleGlyph() {
    return (
        <svg width="16" height="16" viewBox="0 0 18 18" aria-hidden="true" focusable="false">
            <path fill="#4285F4" d="M17.64 9.2c0-.64-.06-1.25-.16-1.84H9v3.48h4.84a4.14 4.14 0 0 1-1.8 2.72v2.26h2.92c1.71-1.57 2.68-3.88 2.68-6.62z" />
            <path fill="#34A853" d="M9 18c2.43 0 4.47-.8 5.96-2.18l-2.92-2.26c-.81.54-1.84.86-3.04.86-2.34 0-4.32-1.58-5.03-3.7H.96v2.33A9 9 0 0 0 9 18z" />
            <path fill="#FBBC05" d="M3.97 10.72a5.4 5.4 0 0 1 0-3.44V4.95H.96a9 9 0 0 0 0 8.1l3.01-2.33z" />
            <path fill="#EA4335" d="M9 3.58c1.32 0 2.5.45 3.44 1.35l2.58-2.58C13.47.9 11.43 0 9 0A9 9 0 0 0 .96 4.95l3.01 2.33C4.68 5.16 6.66 3.58 9 3.58z" />
        </svg>
    )
}

/** Unmount on close so credentials, errors and outstanding recovery UI cannot leak into a later visit. */
export function LoginModal({ isOpen, ...props }: LoginModalProps) {
    return isOpen ? <AccountDialog {...props} /> : null
}

function AccountDialog({ onClose, initialMode = 'login', onAcknowledge }: Omit<LoginModalProps, 'isOpen'>) {
    const { t } = useTranslation()
    const { login, register, loginWithGoogle, isLoading, error, clearError } = useAuth()
    const signupKinds = ATTESTATION_KINDS.filter(kind => canAcceptHere({ kind, version: LATEST_TERMS_VERSION }))
    const attestation = useAttestation()
    const attestationErrorId = useId()
    const ageErrorId = useId()
    const [ageRequired] = useState(!!onAcknowledge)
    const ageField = useRef<HTMLDivElement>(null)
    const [ageError, setAgeError] = useState(false)
    const [storageError, setStorageError] = useState(false)
    const storageAlert = useRef<HTMLDivElement>(null)
    const [mode, setMode] = useState<AuthMode>(initialMode)
    const [forgotOpen, setForgotOpen] = useState(false)
    const [showPassword, setShowPassword] = useState(false)
    const [credentials, setCredentials] = useState({ username: '', password: '' })
    const [confirmPassword, setConfirmPassword] = useState('')
    const [confirmError, setConfirmError] = useState<string | null>(null)
    const [attested, setAttested] = useState<AttestationChecked>({})
    const [attestationError, setAttestationError] = useState<string | null>(null)
    // Forgot-password sub-flow (kept local so it never pollutes auth error state).
    const [forgotIdentifier, setForgotIdentifier] = useState('')
    const [forgotSubmitting, setForgotSubmitting] = useState(false)
    const [forgotSent, setForgotSent] = useState(false)
    const [forgotError, setForgotError] = useState<string | null>(null)

    const recoveryField = useRef<HTMLInputElement>(null)
    const recoveryLink = useRef<HTMLButtonElement>(null)
    const backToLogin = useRef<HTMLButtonElement>(null)
    const returningFromRecovery = useRef(false)

    // The modal stays mounted across recovery. Its usual focus-on-open only runs once.
    useEffect(() => {
        if (forgotOpen) {
            if (forgotSent) backToLogin.current?.focus()
            else recoveryField.current?.focus()
        } else if (returningFromRecovery.current) {
            returningFromRecovery.current = false
            recoveryLink.current?.focus()
        }
    }, [forgotOpen, forgotSent])

    const confirmPreviewAge = () => {
        if (!ageRequired) return true
        if (!attested.age_18_plus) {
            setAgeError(true)
            ageField.current?.querySelector('input')?.focus()
            return false
        }
        return true
    }

    const prepareLogin = () => {
        const ready = canStoreLogin()
        setStorageError(!ready)
        if (ready) onAcknowledge?.()
        else requestAnimationFrame(() => storageAlert.current?.focus())
        return ready
    }

    const handleSubmit = async (e: React.FormEvent) => {
        e.preventDefault()
        if (isLoading || !confirmPreviewAge()) return
        if (mode === 'register' && credentials.password !== confirmPassword) {
            setConfirmError(t('auth.passwordMismatch'))
            return
        }
        if (mode === 'register' && !allAttestationsChecked(signupKinds, attested)) {
            setAttestationError(t(signupKinds.includes('terms_of_service') ? 'attestation.signupMissing' : 'attestation.signupAgeMissing'))
            return
        }
        if (!prepareLogin()) return
        if (mode === 'login') {
            if (await login(credentials)) onClose()
            return
        }
        // Set before registering: the sign-in that follows records both boxes.
        attestation?.expectSignupAttestation()
        const success = await register(credentials)
        if (success) {
            onClose()
        } else {
            attestation?.cancelSignupAttestation()
        }
    }

    const resetForgot = () => {
        returningFromRecovery.current = true
        setForgotOpen(false)
        setForgotSent(false)
        setForgotError(null)
    }

    const switchMode = (next: AuthMode) => {
        if (next === mode) return
        setMode(next)
        setShowPassword(false)
        setCredentials(current => ({ ...current, password: '' }))
        setConfirmPassword('')
        setConfirmError(null)
        setAgeError(false)
        setAttested({})
        setAttestationError(null)
        if (error) clearError()
    }

    const openForgot = () => {
        if (error) clearError()
        setShowPassword(false)
        setForgotIdentifier(credentials.username)
        setForgotOpen(true)
    }

    const handleInputChange = (e: React.ChangeEvent<HTMLInputElement>) => {
        const { name, value } = e.target
        setCredentials((prev) => ({ ...prev, [name]: value }))
        if (name === 'password' && confirmError) setConfirmError(null)
        if (error) clearError()
    }

    const handleConfirmChange = (e: React.ChangeEvent<HTMLInputElement>) => {
        setConfirmPassword(e.target.value)
        if (confirmError) setConfirmError(null)
        if (error) clearError()
    }

    const handleForgotSubmit = async (e: React.FormEvent) => {
        e.preventDefault()
        if (forgotSubmitting || !forgotIdentifier.trim()) return
        setForgotSubmitting(true)
        setForgotError(null)
        try {
            await apiService.requestPasswordReset(forgotIdentifier)
            setForgotSent(true)
        } catch (err) {
            // Privacy: only surface genuine network/5xx outages. Anything else still
            // shows the generic "sent" confirmation so account existence never leaks.
            if (err instanceof TypeError || (err instanceof ApiError && err.status >= 500)) {
                setForgotError(t('auth.errors.authUnavailable'))
            } else {
                setForgotSent(true)
            }
        } finally {
            setForgotSubmitting(false)
        }
    }

    if (forgotOpen) {
        return (
            <Modal
                className="[overflow-wrap:anywhere]"
                open
                onClose={onClose}
                title={t('auth.forgot.title')}
                icon={<Icon icon={Mail} size={20} className="text-ember-400" />}
                closeLabel={t('common.close')}
            >
                <div className="flex flex-col gap-5">
                    {forgotSent ? (
                        <div role="status" className="flex flex-col items-center gap-3 py-2 text-center">
                            <Icon icon={MailCheck} size={36} className="text-ember-400" />
                            <p className="text-sm text-parchment-200">{t('auth.forgot.sent')}</p>
                        </div>
                    ) : (
                        <>
                            <p className="text-sm text-parchment-400">{t('auth.forgot.subtitle')}</p>
                            <form onSubmit={handleForgotSubmit} className="flex flex-col gap-4">
                                <Field label={t('auth.forgot.identifier')} className="mb-0">
                                    <div className="relative">
                                        <Icon icon={User} size={16} className="pointer-events-none absolute left-3 top-1/2 -translate-y-1/2 text-parchment-400" />
                                        <Input
                                            type="text"
                                            ref={recoveryField}
                                            name="username"
                                            value={forgotIdentifier}
                                            onChange={(e) => { setForgotIdentifier(e.target.value); if (forgotError) setForgotError(null) }}
                                            placeholder={t('auth.forgot.identifierPlaceholder')}
                                            required
                                            autoComplete="username"
                                            className="border-parchment-400/80 pl-10 text-base"
                                        />
                                    </div>
                                </Field>

                                {forgotError && (
                                    <Callout tone="danger" role="alert">{forgotError}</Callout>
                                )}

                                <Button
                                    className="whitespace-normal!"
                                    type="submit"
                                    full
                                    disabled={forgotSubmitting || !forgotIdentifier.trim()}
                                    iconLeft={forgotSubmitting ? <Loader2 size={16} className="animate-spin" /> : <Mail size={16} strokeWidth={1.75} />}
                                >
                                    {forgotSubmitting ? t('auth.forgot.submitting') : t('auth.forgot.submit')}
                                </Button>
                            </form>
                        </>
                    )}

                    <button
                        type="button"
                        className="inline-flex items-center justify-center gap-1.5 text-center text-sm font-semibold text-ember-400 transition-colors hover:text-ember-300"
                        ref={backToLogin}
                        disabled={forgotSubmitting}
                        onClick={resetForgot}
                    >
                        <ArrowLeft size={15} strokeWidth={1.75} />
                        {t('auth.forgot.back')}
                    </button>
                </div>
            </Modal>
        )
    }

    return (
        <Modal
            className="[overflow-wrap:anywhere]"
            open
            onClose={onClose}
            title={t(`auth.${mode}.title`)}
            icon={<Icon icon={Sparkles} size={20} className="text-ember-400" />}
            closeLabel={t('common.close')}
        >
            <div className="flex min-w-0 flex-col gap-3">
                <fieldset disabled={isLoading} className="min-w-0">
                    <SegmentedControl<AuthMode>
                        aria-label={t('auth.modeLabel')}
                        value={mode}
                        onChange={switchMode}
                        showLabels
                        options={[
                            { value: 'login', label: t('auth.signIn'), icon: null },
                            { value: 'register', label: t('auth.createAccount'), icon: null },
                        ]}
                        className="w-full bg-ink-800 [&>button]:flex-[1_1_6.5rem] [overflow-wrap:normal] [&>button]:px-2 [&>button>span:empty]:hidden"
                    />
                </fieldset>
                {(ageRequired || mode === 'register') && (
                    <div className="space-y-1.5 text-label text-fg-muted">
                        <p>{t('auth.alphaBody')}</p>
                        <PreviewNotice includeTerms={mode === 'login'} />
                    </div>
                )}
                {ageRequired && (
                    <div ref={ageField}>
                        <AttestationChecks kinds={['age_18_plus']} checked={attested} disabled={isLoading}
                            onChange={(kind, value) => {
                                setAttested(current => ({ ...current, [kind]: value }))
                                setAgeError(false)
                            }} invalid={ageError} describedBy={ageError ? ageErrorId : undefined} />
                        {ageError && <p id={ageErrorId} role="alert" className="mt-1 text-label text-blood-300">{t('warning.ageError')}</p>}
                    </div>
                )}
                {storageError && (
                    <div ref={storageAlert} tabIndex={-1}>
                        <Callout tone="danger" role="alert">{t('auth.errors.storageBlocked')}</Callout>
                    </div>
                )}
                <Button variant="secondary" full className="whitespace-normal!" disabled={isLoading} iconLeft={<GoogleGlyph />}
                    onClick={() => {
                        if (!confirmPreviewAge()) return
                        if (error) clearError()
                        if (prepareLogin()) void loginWithGoogle()
                    }}>
                    {t('auth.continueWithGoogle')}
                </Button>
                {mode === 'register' && (
                    <p className="text-caption text-fg-muted">{t('auth.google.returnNotice')}</p>
                )}
                <div className="flex items-center gap-3 text-caption text-fg-subtle">
                    <span className="h-px flex-1 bg-line" />
                    {t('auth.orContinueWith')}
                    <span className="h-px flex-1 bg-line" />
                </div>

                <form onSubmit={handleSubmit} className="flex flex-col gap-3">
                    <Field label={mode === 'login' ? t('auth.usernameOrEmail') : t('auth.username')}
                        helper={mode === 'register' ? t('auth.register.recoveryHint') : undefined}>
                        <div className="relative">
                            <Icon
                                icon={User}
                                size={16}
                                className="pointer-events-none absolute left-3 top-1/2 -translate-y-1/2 text-parchment-400"
                            />
                            <Input
                                type="text"
                                name="username"
                                value={credentials.username}
                                onChange={handleInputChange}
                                autoCapitalize="none"
                                spellCheck={false}
                                required
                                autoComplete="username"
                                className="border-parchment-400/80 pl-10 text-base"
                            />
                        </div>
                    </Field>

                    <Field label={t('auth.password')} className="mb-0">
                        <div className="relative">
                            <Icon
                                icon={Lock}
                                size={16}
                                className="pointer-events-none absolute left-3 top-1/2 -translate-y-1/2 text-parchment-400"
                            />
                            <Input
                                type={showPassword ? 'text' : 'password'}
                                name="password"
                                value={credentials.password}
                                onChange={handleInputChange}
                                placeholder={t(`auth.${mode}.passwordPlaceholder`)}
                                required
                                autoComplete={mode === 'login' ? 'current-password' : 'new-password'}
                                className="border-parchment-400/80 px-10 text-base"
                            />
                            <button
                                type="button"
                                className="absolute right-2 top-1/2 inline-flex h-8 w-8 -translate-y-1/2 items-center justify-center rounded-md text-parchment-400 transition-colors hover:text-parchment-50"
                                onClick={() => setShowPassword(!showPassword)}
                                aria-label={showPassword ? t('auth.hidePassword') : t('auth.showPassword')}
                            >
                                {showPassword ? <EyeOff size={16} strokeWidth={1.75} /> : <Eye size={16} strokeWidth={1.75} />}
                            </button>
                        </div>
                    </Field>

                    {mode === 'login' && (
                        <div className="-mt-1 flex justify-end">
                            <button
                                type="button"
                                ref={recoveryLink}
                                className="min-h-7 text-label font-semibold text-ember-400 transition-colors hover:text-ember-300"
                                onClick={openForgot}
                            >
                                {t('auth.login.forgotLink')}
                            </button>
                        </div>
                    )}

                    {mode === 'register' && (
                        <Field label={t('auth.confirmPassword')} className="mb-0" error={confirmError}>
                            <div className="relative">
                                <Icon
                                    icon={ShieldCheck}
                                    size={16}
                                    className="pointer-events-none absolute left-3 top-1/2 -translate-y-1/2 text-parchment-400"
                                />
                                <Input
                                    type={showPassword ? 'text' : 'password'}
                                    name="confirmPassword"
                                    value={confirmPassword}
                                    onChange={handleConfirmChange}
                                    placeholder={t('auth.confirmPasswordPlaceholder')}
                                    required
                                    autoComplete="new-password"
                                    className="border-parchment-400/80 pl-10 text-base"
                                />
                            </div>
                        </Field>
                    )}

                    {mode === 'register' && (
                        <div className="flex flex-col gap-2">
                            <AttestationChecks
                                kinds={ageRequired ? signupKinds.filter(kind => kind !== 'age_18_plus') : signupKinds}
                                checked={attested}
                                onChange={(kind, value) => {
                                    setAttested((current) => ({ ...current, [kind]: value }))
                                    if (attestationError) setAttestationError(null)
                                }}
                                disabled={isLoading}
                                invalid={attestationError !== null}
                                describedBy={attestationError ? attestationErrorId : undefined}
                                termsVersion={LATEST_TERMS_VERSION}
                            />
                            {attestationError && (
                                <p id={attestationErrorId} role="alert" className="m-0 text-caption text-blood-300">
                                    {attestationError}
                                </p>
                            )}
                        </div>
                    )}

                    {error && (
                        <Callout tone="danger" role="alert">{error}</Callout>
                    )}

                    <Button
                        className="whitespace-normal!"
                        type="submit"
                        full
                        disabled={isLoading}
                        iconLeft={
                            isLoading ? (
                                <Loader2 size={16} className="animate-spin" />
                            ) : mode === 'login' ? (
                                <LogIn size={16} strokeWidth={1.75} />
                            ) : (
                                <UserPlus size={16} strokeWidth={1.75} />
                            )
                        }
                    >
                        {isLoading ? t(`auth.${mode}.submitting`) : t(`auth.${mode}.submit`)}
                    </Button>
                </form>
            </div>
        </Modal>
    )
}
