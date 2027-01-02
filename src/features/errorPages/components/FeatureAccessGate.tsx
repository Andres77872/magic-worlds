import { useTranslation } from 'react-i18next'
import { useFeatureFlags } from '@/shared/hooks/useFeatureFlags'
import { Button, Callout } from '@/ui/primitives'

export function FeatureAccessGate({ onSignIn }: { onSignIn?: () => void }) {
    const { t } = useTranslation()
    const { phase } = useFeatureFlags()
    // `idle` has no signed-in owner: grants come from the account's access group, so no check is pending.
    const signedOut = phase === 'idle'
    const waiting = phase === 'loading'
    const reload = phase === 'reload-required'
    const message = signedOut ? 'signedOut' : waiting ? 'loading' : reload ? 'reload' : phase === 'unavailable' ? 'unavailable' : 'denied'
    const action = signedOut
        ? onSignIn && <Button size="sm" variant="secondary" onClick={onSignIn}>{t('featureFlags.signIn')}</Button>
        : waiting ? undefined : <Button size="sm" variant="secondary" onClick={() => {
            if (reload) window.location.reload()
            else window.dispatchEvent(new Event('feature-flags:invalidate'))
        }}>{t(reload ? 'featureFlags.reloadAction' : 'featureFlags.retry')}</Button>
    return <div className="p-6" aria-busy={waiting}>
        <Callout role="status" tone={phase === 'unavailable' ? 'warning' : 'info'} action={action}>
            {t(`featureFlags.${message}`)}
        </Callout>
    </div>
}
