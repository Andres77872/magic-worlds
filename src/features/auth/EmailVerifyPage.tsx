import { useContext, useEffect, useRef, useState } from 'react'
import { useTranslation } from 'react-i18next'
import { AlertTriangle, CheckCircle2, Loader2, LogIn, MailCheck } from 'lucide-react'
import { useAuth, useNavigation } from '@/app/hooks'
import { apiService } from '@/infrastructure/api'
import { clearAuthDeepLink } from '@/app/bootstrap/authDeepLink'
import { Button, Card, Icon } from '@/ui/primitives'
import { parseAuthToken } from '@/features/gallery/galleryLinks'
import { PublicLinkContext } from './publicLinkResult'
import { usePublicEmailFeedback } from './usePublicEmailFeedback'

type VerifyStatus = 'verifying' | 'done' | 'missing' | 'error'

/** Submit once per manual attempt. A public receipt does not identify an account. */
export function EmailVerifyPage() {
    const { t } = useTranslation()
    const { openLoginModal, isAuthenticated } = useAuth()
    const { setPage } = useNavigation()
    const [token] = useState(() => parseAuthToken('verify-email'))
    const publicLink = useContext(PublicLinkContext)
    const [previous] = useState(() => publicLink?.page === 'verify-email' ? publicLink.read() : undefined)
    const [status, setStatus] = useState<VerifyStatus>(token || previous ? 'verifying' : 'missing')
    const [attempt, setAttempt] = useState(0)
    const verificationRef = useRef<ReturnType<typeof apiService.verifyEmail> | null>(null)
    const { report, error, waiting, clear } = usePublicEmailFeedback()

    useEffect(() => {
        clearAuthDeepLink()
        let cancelled = false
        if (!token) {
            void previous?.then(accepted => {
                if (!cancelled) setStatus(accepted ? 'done' : 'error')
            })
            return () => { cancelled = true }
        }
        // StrictMode runs another setup after cleanup. Both subscribe to the same submission.
        if (!verificationRef.current) {
            verificationRef.current = apiService.verifyEmail(token)
            publicLink?.observe(verificationRef.current)
        }
        void verificationRef.current.then(() => {
            if (!cancelled) setStatus('done')
        }).catch(reason => {
            if (cancelled) return
            report(reason)
            setStatus('error')
        })
        return () => { cancelled = true }
    }, [token, attempt, report, publicLink, previous])

    const retry = () => {
        if (waiting || status !== 'error') return
        clear()
        verificationRef.current = null
        setStatus('verifying')
        setAttempt(value => value + 1)
    }

    const goToSignIn = () => {
        setPage(isAuthenticated ? 'profile' : 'landing')
        if (!isAuthenticated) openLoginModal()
    }

    return (
        <div className="mx-auto flex w-full max-w-[520px] flex-col gap-6 px-5 py-10 sm:px-8">
            <Card className="flex flex-col items-center gap-4 px-6 py-10 text-center">
                {status === 'verifying' && (
                    <>
                        <Loader2 size={40} className="animate-spin text-ember-400" />
                        <h1 className="font-display text-h2 font-semibold text-parchment-50">{t('emailVerify.verifying')}</h1>
                    </>
                )}

                {status === 'done' && (
                    <>
                        <Icon icon={CheckCircle2} size={40} className="text-ember-400" />
                        <h1 className="font-display text-h2 font-semibold text-parchment-50">{t('emailVerify.success.title')}</h1>
                        <p role="status" className="font-ui text-[14px] text-parchment-300">{t('emailVerify.success.body')}</p>
                        <Button iconLeft={<Icon icon={LogIn} size={16} />} onClick={goToSignIn}>
                            {t(isAuthenticated ? 'emailAction.profile' : 'emailVerify.signIn')}
                        </Button>
                    </>
                )}

                {(status === 'error' || status === 'missing') && (
                    <>
                        <Icon icon={status === 'missing' ? MailCheck : AlertTriangle} size={40} className="text-blood-500" />
                        <h1 className="font-display text-h2 font-semibold text-parchment-50">{t('emailVerify.fail.title')}</h1>
                        <p role="alert" className="font-ui text-[14px] text-parchment-300">
                            {status === 'missing' ? t('emailVerify.missingToken') : error || t('emailVerify.fail.body')}
                        </p>
                        {status === 'error' && token && (
                            <Button onClick={retry} disabled={waiting > 0}>{t('emailAction.retry')}</Button>
                        )}
                        <Button variant="secondary" iconLeft={<Icon icon={LogIn} size={16} />} onClick={goToSignIn}>
                            {t(isAuthenticated ? 'emailAction.profile' : 'emailVerify.signIn')}
                        </Button>
                    </>
                )}
            </Card>
        </div>
    )
}
