import { useEffect, useState } from 'react'
import { useTranslation } from 'react-i18next'
import { AtSign, Loader2, Mail, Plus, RefreshCw, Star, Trash2 } from 'lucide-react'
import { apiService, ApiError } from '@/infrastructure/api'
import { usePublicEmailFeedback } from '@/features/auth/usePublicEmailFeedback'
import type { UserEmail } from '@/shared/types/auth.types'
import { Badge, Button, Icon, IconButton, Input, SectionHeader, Toast } from '@/ui/primitives'

interface Notice {
    tone: 'success' | 'error'
    title: string
    message?: string
}

function isActivated(email: UserEmail): boolean {
    return email.status === 'activated'
}

/**
 * Email-address manager (list / add / resend activation / remove / set primary).
 * Self-fetches via apiService like ProfileSharingSection. Adding an email enqueues
 * an activation link; verifying it (via the emailed link → EmailVerifyPage) is what
 * makes the address usable as a login identifier and for password recovery.
 */
export function EmailSection({ authEpoch = 0, onReauthenticate }: {
    authEpoch?: number
    onReauthenticate?: () => void
}) {
    const { t } = useTranslation()
    const [deniedEpoch, setDeniedEpoch] = useState<number | null>(null)
    const recentRequired = deniedEpoch !== null && authEpoch === deniedEpoch
    const feedback = usePublicEmailFeedback()
    const [emails, setEmails] = useState<UserEmail[] | null>(null)
    const [loadError, setLoadError] = useState(false)
    const [newEmail, setNewEmail] = useState('')
    const [adding, setAdding] = useState(false)
    const [busyId, setBusyId] = useState<string | null>(null)
    const [notice, setNotice] = useState<Notice | null>(null)

    const refresh = async (signal?: AbortSignal) => {
        try {
            const res = await apiService.listEmails()
            if (signal?.aborted) return
            setEmails(res.emails ?? [])
            setLoadError(false)
        } catch {
            if (!signal?.aborted) setLoadError(true)
        }
    }

    useEffect(() => {
        const controller = new AbortController()
        queueMicrotask(() => {
            if (!controller.signal.aborted) void refresh(controller.signal)
        })
        return () => controller.abort()
    }, [])

    function reportFailure(err: unknown) {
        setNotice(null)
        if (err instanceof ApiError && err.status === 401 && err.code === 'AUTH_1008') {
            feedback.clear()
            setDeniedEpoch(authEpoch)
        } else {
            feedback.report(err)
        }
    }

    const handleAdd = async (e: React.FormEvent) => {
        e.preventDefault()
        const email = newEmail.trim()
        if (!email || recentRequired || feedback.waiting || adding || busyId) return
        feedback.clear()
        setAdding(true)
        try {
            await apiService.addEmail(email)
            setNewEmail('')
            setNotice({ tone: 'success', title: t('profile.emails.checkInbox') })
            await refresh()
        } catch (err) {
            reportFailure(err)
        } finally {
            setAdding(false)
        }
    }

    const runAction = async (id: string, action: () => Promise<unknown>, successTitle?: string) => {
        if (recentRequired || feedback.waiting || adding || busyId) return
        feedback.clear()
        setBusyId(id)
        try {
            await action()
            if (successTitle) setNotice({ tone: 'success', title: successTitle })
            await refresh()
        } catch (err) {
            reportFailure(err)
        } finally {
            setBusyId(null)
        }
    }

    return (
        <section className="flex flex-col gap-4">
            <SectionHeader icon={Mail} title={t('profile.emails.title')} />
            <div className="flex flex-col gap-4">
                <p className="font-ui text-[13px] text-parchment-400">{t('profile.emails.subtitle')}</p>

                {recentRequired && <div role="alert" className="flex flex-wrap items-center gap-3 text-sm text-amber-500">
                    <p>{t('emailAction.recent')}</p>
                    {onReauthenticate && <Button type="button" variant="secondary" onClick={onReauthenticate}>
                        {t('emailAction.signIn')}
                    </Button>}
                </div>}
                {feedback.error && <p role="alert" className="text-sm text-blood-500">{feedback.error}</p>}

                {/* Add email */}
                <form onSubmit={handleAdd} className="flex flex-col gap-2 sm:flex-row sm:items-center">
                    <div className="relative flex-1">
                        <Icon icon={AtSign} size={16} className="pointer-events-none absolute left-3 top-1/2 -translate-y-1/2 text-parchment-400" />
                        <Input
                            type="email"
                            value={newEmail}
                            onChange={(e) => setNewEmail(e.target.value)}
                            placeholder={t('profile.emails.addPlaceholder')}
                            aria-label={t('profile.emails.addPlaceholder')}
                            autoComplete="email"
                            className="pl-10"
                        />
                    </div>
                    <Button
                        type="submit"
                        size="sm"
                        disabled={adding || !!busyId || recentRequired || feedback.waiting > 0 || !newEmail.trim()}
                        iconLeft={adding ? <Loader2 size={15} className="animate-spin" /> : <Icon icon={Plus} size={15} />}
                    >
                        {adding ? t('profile.emails.adding') : t('profile.emails.add')}
                    </Button>
                </form>

                {/* List */}
                {emails === null && !loadError && (
                    <div className="flex items-center gap-2 py-2 text-parchment-400">
                        <Loader2 size={16} className="animate-spin" />
                        <span className="font-ui text-[13px]">{t('common.loading')}</span>
                    </div>
                )}

                {loadError && (
                    <p className="font-ui text-[13px] text-blood-500">{t('profile.emails.loadError')}</p>
                )}

                {emails && emails.length === 0 && (
                    <p className="font-ui text-[13px] text-parchment-400">{t('profile.emails.empty')}</p>
                )}

                {emails && emails.length > 0 && (
                    <ul className="flex flex-col divide-y divide-parchment-50/[.08]">
                        {emails.map((email) => {
                            const busy = busyId === email.id
                            return (
                                <li key={email.id} className="flex flex-col gap-2 py-3 sm:flex-row sm:items-center sm:justify-between">
                                    <div className="flex min-w-0 flex-wrap items-center gap-2">
                                        <span className="break-all font-ui text-sm text-parchment-100">
                                            {email.email_masked || email.email || email.id}
                                        </span>
                                        {email.is_primary && (
                                            <Badge tone="ember" icon={<Icon icon={Star} size={11} />}>{t('profile.emails.primaryBadge')}</Badge>
                                        )}
                                        <Badge tone={isActivated(email) ? 'live' : 'neutral'}>
                                            {isActivated(email) ? t('profile.emails.verifiedBadge') : t('profile.emails.pendingBadge')}
                                        </Badge>
                                    </div>

                                    <div className="flex flex-wrap items-center gap-1.5">
                                        {!isActivated(email) && (
                                            <Button
                                                variant="ghost"
                                                size="sm"
                                                disabled={!!busyId || adding || recentRequired || feedback.waiting > 0}
                                                iconLeft={<Icon icon={RefreshCw} size={14} />}
                                                onClick={() => runAction(email.id, () => apiService.resendEmailActivation(email.id), t('profile.emails.checkInbox'))}
                                            >
                                                {t('profile.emails.resend')}
                                            </Button>
                                        )}
                                        {isActivated(email) && !email.is_primary && (
                                            <Button
                                                variant="ghost"
                                                size="sm"
                                                disabled={!!busyId || adding || recentRequired || feedback.waiting > 0}
                                                iconLeft={<Icon icon={Star} size={14} />}
                                                onClick={() => runAction(email.id, () => apiService.setPrimaryEmail(email.id), t('profile.emails.primaryChanged'))}
                                            >
                                                {t('profile.emails.makePrimary')}
                                            </Button>
                                        )}
                                        <IconButton
                                            label={t('profile.emails.remove')}
                                            size="sm"
                                            disabled={!!busyId || adding || recentRequired || feedback.waiting > 0}
                                            onClick={() => runAction(email.id, () => apiService.removeEmail(email.id), t('profile.emails.removed'))}
                                        >
                                            {busy ? <Loader2 size={15} className="animate-spin" /> : <Trash2 size={15} />}
                                        </IconButton>
                                    </div>
                                </li>
                            )
                        })}
                    </ul>
                )}
            </div>

            <Toast
                open={Boolean(notice)}
                tone={notice?.tone ?? 'success'}
                title={notice?.title ?? ''}
                message={notice?.message}
                onClose={() => setNotice(null)}
                autoCloseMs={notice?.tone === 'success' ? 4000 : undefined}
            />
        </section>
    )
}
