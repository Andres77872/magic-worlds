import { BookOpen } from 'lucide-react'
import { Trans, useTranslation } from 'react-i18next'
import { showcaseArt } from '@/assets/marketing'
import { Button, Eyebrow, Icon } from '@/ui/primitives'
import { HeroPreviewCard } from './HeroPreviewCard'
import { hasScript, SHOWCASE_WORLDS } from './landingContent'

/** The public introduction and a short extract from the first story. */
export function LandingHero({ onRead, onBrowse }: { onRead: () => void; onBrowse: () => void }) {
    const { t } = useTranslation()
    const available = hasScript(t, SHOWCASE_WORLDS[0])
    return (
        <section aria-labelledby="landing-title" className="relative isolate overflow-hidden border-b border-line bg-ink-900">
            <div aria-hidden className="pointer-events-none absolute right-0 top-0 -z-10 h-64 w-4/5 max-w-[1600px] sm:h-full lg:w-2/3">
                <img src={showcaseArt[SHOWCASE_WORLDS[0].id]} alt="" fetchPriority="high"
                    onError={event => { event.currentTarget.hidden = true }}
                    className="size-full object-cover object-[50%_19%] sm:object-[50%_min(12%,calc(30%_+_114px))]" />
                <div className="absolute inset-0 bg-linear-to-r from-ink-900 via-ink-900/60 to-transparent sm:via-ink-900/10" />
                <div className="absolute inset-0 bg-linear-to-b from-transparent from-25% to-ink-900 sm:from-35% sm:via-ink-900/40 sm:via-75%" />
            </div>

            <div className="mx-auto grid max-w-[1200px] gap-y-5 px-5 py-8 max-[360px]:gap-y-3 max-[360px]:py-5 sm:grid-cols-2 sm:gap-x-7 sm:px-8 sm:py-16 lg:gap-x-14 lg:py-20 xl:min-h-[580px]">
                <div className="self-end">
                    <Eyebrow className="inline-flex items-center gap-3">
                        <span aria-hidden className="h-px w-7 bg-ember-500/60" />
                        {t('landing.hero.eyebrow')}
                    </Eyebrow>
                    <h1 id="landing-title" tabIndex={-1} className="mt-4 scroll-mt-16 font-display text-display text-parchment-50 max-[360px]:mt-2 max-[360px]:text-h2">
                        <Trans t={t} i18nKey="landing.hero.title" components={{ accent: <em className="block font-medium text-ember-300" /> }} />
                    </h1>
                    <p className="mt-5 max-w-md font-narrative text-base leading-relaxed text-parchment-100 max-[360px]:mt-3 max-[360px]:leading-snug sm:mt-7 sm:text-narrative lg:text-xl">
                        {t('landing.hero.subtitle')}
                    </p>
                </div>

                <div className="flex items-end sm:-mb-8 sm:col-start-2 sm:row-span-2 sm:row-start-1 sm:justify-end">
                    {available && <HeroPreviewCard />}
                </div>

                <div className="flex flex-col items-start gap-3 sm:col-start-1 sm:row-start-2 sm:pt-3">
                    <Button size="lg" iconLeft={<Icon icon={BookOpen} size={19} />}
                        onClick={available ? onRead : onBrowse} aria-haspopup={available ? 'dialog' : undefined} className="max-w-full whitespace-normal! max-sm:w-full max-[360px]:px-3">
                        {t(available ? 'landing.hero.read' : 'landing.hero.examples')}
                    </Button>
                    <span className="font-ui text-sm text-parchment-200 max-sm:self-center">{t('landing.hero.free')}</span>
                </div>
            </div>
        </section>
    )
}
