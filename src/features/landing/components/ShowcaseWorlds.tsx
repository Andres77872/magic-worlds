import { ArrowUpRight, Check } from 'lucide-react'
import { useTranslation } from 'react-i18next'
import { showcaseThumbArt } from '@/assets/marketing'
import { Icon, cx } from '@/ui/primitives'
import { hasScript, SHOWCASE_WORLDS, type ShowcaseWorld } from './landingContent'

/** A compact semantic list. Only the chosen reader needs a full portrait. */
interface ShowcaseProps {
    lastOpened?: ShowcaseWorld['id'] | null
    onRead: (world: ShowcaseWorld) => void
}

export function ShowcaseWorlds({ lastOpened, onRead }: ShowcaseProps) {
    const { t } = useTranslation()
    const scenes = SHOWCASE_WORLDS.filter(world => hasScript(t, world))
    return (
        <section aria-labelledby="landing-scenes" className="mx-auto w-full max-w-[1200px] px-5 py-10 sm:px-8 sm:py-14">
            <div className="mb-6 flex flex-wrap items-end justify-between gap-2">
                <h2 id="landing-scenes" tabIndex={-1} className="font-display text-h2 font-semibold text-parchment-50">
                    {t('landing.showcase.title')}
                </h2>
                <p className="font-ui text-sm text-parchment-200">{t('landing.showcase.subtitle')}</p>
            </div>
            {!scenes.length && <p role="status" className="text-fg-muted">{t('landing.showcase.unavailable')}</p>}
            <ul className="grid grid-cols-[repeat(auto-fit,minmax(min(100%,18rem),1fr))] gap-3 lg:gap-4">
                {scenes.map(world => {
                    const key = `landing.showcase.worlds.${world.id}`
                    const id = `landing-scene-${world.id}`
                    return (
                        <li key={world.id} className="min-w-0">
                            <button type="button" aria-haspopup="dialog" onClick={() => onRead(world)}
                                aria-labelledby={`${id}-name ${id}-read${lastOpened === world.id ? ` ${id}-last` : ''}`}
                                aria-describedby={`${id}-genre ${id}-world ${id}-hook`}
                                className={cx(
                                    'group flex h-full w-full items-start gap-4 rounded-lg border bg-ink-700/80 p-4 text-left transition hover:-translate-y-[3px] hover:border-ember-400/50 hover:shadow-card-hover',
                                    lastOpened === world.id ? 'border-ember-400/70' : 'border-line',
                                )}>
                                <img alt="" width={80} height={80} src={showcaseThumbArt[world.id]}
                                    onError={event => { event.currentTarget.hidden = true }}
                                    className="aspect-square w-1/4 max-w-20 shrink-0 rounded-md object-cover ring-1 ring-line" />
                                <span className="@container flex min-w-0 flex-1 flex-col self-stretch">
                                    <span id={`${id}-genre`} className="font-ui text-caption font-semibold uppercase tracking-widest text-arcane-300">
                                        {t(`${key}.genre`)}
                                    </span>
                                    <span id={`${id}-name`} className="mt-0.5 font-display text-h3 font-semibold text-fg">{world.name}</span>
                                    <span id={`${id}-world`} className="text-label text-fg-muted">{world.world}</span>
                                    <span id={`${id}-hook`} className="mt-2 font-narrative text-sm leading-snug text-fg-muted">{t(`${key}.hook`)}</span>
                                    <span className="mt-auto inline-flex flex-wrap items-center gap-1.5 pt-3 font-ui text-label font-semibold text-ember-400">
                                        <span id={`${id}-read`}>{t('landing.showcase.read')}</span>
                                        <Icon icon={lastOpened === world.id ? Check : ArrowUpRight} size={15} />
                                        {lastOpened === world.id && (
                                            <span id={`${id}-last`} className="sr-only text-caption font-normal text-fg-muted @min-[14rem]:not-sr-only">{t('landing.showcase.last')}</span>
                                        )}
                                    </span>
                                </span>
                            </button>
                        </li>
                    )
                })}
            </ul>
        </section>
    )
}
