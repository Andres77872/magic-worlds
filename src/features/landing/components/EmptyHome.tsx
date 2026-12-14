import { MessageCircle } from 'lucide-react'
import { useTranslation } from 'react-i18next'
import { featureArt } from '@/assets/marketing'
import { ARCHIVED_WORKSPACE_MESSAGE_KEY } from '@/shared/hooks/useWorkspaceReadOnly'
import { Button, Eyebrow, Icon } from '@/ui/primitives'
import { AccessMenu } from './AccessMenu'
import type { CreateAction } from './landingContent'

interface EmptyHomeProps {
    readOnly: boolean
    unavailable: boolean
    onSetup: () => void
    onAction: (key: CreateAction['key']) => void
}

/** The shell owns the retry and workspace banners. Never offer creation on an uncertain read. */
export function EmptyHome({ readOnly, unavailable, onSetup, onAction }: EmptyHomeProps) {
    const { t } = useTranslation()
    if (unavailable || readOnly) {
        return (
            <section className="mx-auto w-full max-w-3xl px-5 py-16">
                <h1 className="font-display text-h2 font-semibold text-fg">{t('landing.access.workspace')}</h1>
                <p className="mt-3 text-fg-muted">{t(unavailable ? 'landing.access.unavailable' : ARCHIVED_WORKSPACE_MESSAGE_KEY)}</p>
            </section>
        )
    }

    return (
        <>
            <section className="relative isolate overflow-hidden border-b border-line bg-ink-900">
                <div aria-hidden className="absolute inset-y-0 right-0 -z-10 hidden w-3/5 sm:block">
                    <img src={featureArt.world} alt="" className="size-full object-cover" onError={e => { e.currentTarget.hidden = true }} />
                    <div className="absolute inset-0 bg-linear-to-r from-ink-900 via-ink-900/70 to-ink-900/15" />
                </div>
                <div className="mx-auto max-w-[1160px] px-5 py-10 sm:px-8 sm:py-16">
                    <Eyebrow>{t('landing.access.workspace')}</Eyebrow>
                    <h1 className="mt-3 font-display text-h1 font-semibold text-fg">{t('landing.access.start')}</h1>
                    <p className="mt-3 max-w-md font-narrative text-narrative text-parchment-100">{t('landing.access.intro')}</p>
                    <Button className="mt-6 max-w-full whitespace-normal!" iconLeft={<Icon icon={MessageCircle} size={17} />}
                        id="landing-chat-setup" aria-haspopup="dialog" onClick={onSetup}>
                        {t('landing.setup.first')}
                    </Button>
                </div>
            </section>
            <AccessMenu eyebrow={t('landing.access.authedEyebrow')} title={t('landing.access.authedTitle')} onAction={onAction} />
        </>
    )
}
