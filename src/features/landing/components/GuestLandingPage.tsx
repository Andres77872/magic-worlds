import { useEffect, useState } from 'react'
import { useTranslation } from 'react-i18next'
import { Plus } from 'lucide-react'
import { useAuth, useNavigation } from '@/app/hooks'
import { LandingWordmark } from './LandingWordmark'
import { LanguageSwitch } from '@/ui/components/LanguageSwitch'
import { Button, Icon } from '@/ui/primitives'
import { scrollBehavior } from '@/utils/motion'
import { clearGuestIntent, rememberGuestIntent } from '../guestIntent'
import { LandingHero } from './LandingHero'
import { SHOWCASE_WORLDS, type ShowcaseWorld } from './landingContent'
import { SampleReader } from './SampleReader'
import { ShowcaseWorlds } from './ShowcaseWorlds'
import { HowItWorksSection } from './HowItWorksSection'
import { FeatureGallery } from './FeatureGallery'
import { ClosingCTA } from './ClosingCTA'
import { LandingFooter } from './LandingFooter'

function jumpTo(id: string) {
    const target = document.getElementById(id)
    target?.focus({ preventScroll: true })
    target?.scrollIntoView({ block: 'start', behavior: scrollBehavior() })
}

/** The signed-out home has no workspace, dashboard hooks or live generation. */
export function GuestLandingPage() {
    const { t } = useTranslation()
    const { openLoginModal, isLoginModalOpen } = useAuth()
    const { setPage } = useNavigation()
    const [scene, setScene] = useState<ShowcaseWorld | null>(null)
    const [lastOpened, setLastOpened] = useState<ShowcaseWorld['id'] | null>(null)
    const [returnToInvitation, setReturnToInvitation] = useState(false)

    function openScene(world: ShowcaseWorld) {
        setLastOpened(world.id)
        setReturnToInvitation(false)
        setScene(world)
    }

    // A cancelled invitation should never change the next ordinary sign-in.
    useEffect(() => {
        if (!isLoginModalOpen) clearGuestIntent()
    }, [isLoginModalOpen])

    function browseScenes() {
        setScene(null)
        // Let the dialog restore its opener before deliberately moving to the choices.
        requestAnimationFrame(() => jumpTo('landing-scenes'))
    }

    return (
        <div className="w-full [overflow-wrap:anywhere]">
            <header className="@container sticky top-0 z-40 [@media(max-height:30rem)]:static border-b border-line bg-ink-900/95 backdrop-blur-md">
                <div className="mx-auto grid max-w-[1200px] grid-cols-[1fr_auto] items-center justify-between gap-2 px-3 py-2 @xs:flex @2xl:px-8 @2xl:py-3">
                    <button type="button" onClick={() => jumpTo('landing-title')} aria-label={t('sidebar.homeButton')}
                        className="w-[min(7rem,30vw)] shrink-0 rounded-md sm:w-[min(9rem,17vw)]">
                        <LandingWordmark className="h-auto w-full" />
                    </button>
                    <nav aria-label={t('landing.hero.nav')} className="hidden items-center gap-7 font-ui text-sm font-semibold text-fg-muted @4xl:flex">
                        <button type="button" onClick={() => jumpTo('landing-scenes')} className="min-h-11 hover:text-ember-300">{t('landing.hero.examples')}</button>
                        <button type="button" onClick={() => jumpTo('landing-how')} className="min-h-11 hover:text-ember-300">{t('landing.hero.how')}</button>
                        <button type="button" onClick={() => jumpTo('landing-faq')} className="min-h-11 hover:text-ember-300">{t('landing.hero.faq')}</button>
                    </nav>
                    <div className="contents min-w-0 items-center gap-2 @xs:flex @2xl:gap-5">
                        <LanguageSwitch />
                        <Button variant="secondary" className="col-span-2 min-h-11 min-w-0 whitespace-normal! [overflow-wrap:normal] max-sm:px-3" onClick={() => openLoginModal('login')}>{t('auth.signIn')}</Button>
                    </div>
                </div>
            </header>

            <LandingHero onBrowse={browseScenes} onRead={() => openScene(SHOWCASE_WORLDS[0])} />
            <ShowcaseWorlds lastOpened={lastOpened} onRead={openScene} />
            <HowItWorksSection />
            <FeatureGallery />
            <section aria-labelledby="landing-faq" className="mx-auto w-full max-w-3xl px-5 pb-14 sm:px-8">
                <h2 id="landing-faq" tabIndex={-1} className="mb-5 font-display text-h2 font-semibold text-fg">
                    {t('landing.questions.title')}
                </h2>
                {['account', 'usage', 'saved', 'recovery'].map(key => (
                    <details key={key} className="group border-t border-line">
                        <summary className="flex cursor-pointer items-center justify-between gap-3 py-4 text-base font-semibold text-fg hover:text-ember-300">
                            {t(`landing.questions.${key}.q`)}
                            <Icon icon={Plus} className="shrink-0 text-ember-400 transition-transform group-open:rotate-45" />
                        </summary>
                        <p className="pb-5 font-narrative text-base leading-relaxed text-fg-muted">{t(`landing.questions.${key}.a`)}</p>
                    </details>
                ))}
            </section>
            <ClosingCTA onAction={() => openLoginModal('register')} />
            <LandingFooter onNavigate={setPage} />
            {scene && !isLoginModalOpen && (
                <SampleReader world={scene} onClose={() => setScene(null)} onBrowse={browseScenes}
                    returnToInvitation={returnToInvitation}
                    onCreate={() => {
                        setReturnToInvitation(true)
                        rememberGuestIntent('character')
                        openLoginModal('register')
                    }} />
            )}
        </div>
    )
}
