import { Ban, Code2, Mail, Server } from 'lucide-react'
import { useTranslation } from 'react-i18next'
import type { PageType } from '@/shared'
import { LandingWordmark } from './LandingWordmark'
import { Badge, Icon } from '@/ui/primitives'
import { CONTACT_EMAIL, getLegalPageLinks } from '@/features/legal/components/legalContent'
import { useCookieConsent } from '@/app/hooks/useCookieConsent'
import { GITHUB_URL } from './landingContent'

interface LandingFooterProps {
    onNavigate: (page: PageType) => void
}

export function LandingFooter({ onNavigate }: LandingFooterProps) {
    const { t } = useTranslation()
    const { openPreferences } = useCookieConsent()
    const pageLinks = [
        { page: 'docs', label: t('sidebar.docs') },
        ...getLegalPageLinks(t),
    ] as const
    return (
        <footer className="border-t border-parchment-50/[.08] bg-ink-900/40 px-5 py-10 sm:px-8">
            <div className="mx-auto grid w-full max-w-[1160px] gap-8 lg:grid-cols-[minmax(0,1fr)_auto]">
                <div className="max-w-[560px]">
                    <LandingWordmark className="h-10 w-auto" />
                    <p className="mt-3 font-narrative text-base leading-relaxed text-parchment-300">
                        {t('landing.footer.tagline')}
                    </p>
                    <p className="mt-2 text-label text-fg-subtle">{t('cookieConsent.body')}</p>
                    <div className="mt-4 flex flex-wrap gap-2">
                        <Badge className="max-w-full whitespace-normal!" tone="ember">{t('landing.footer.freeForNow')}</Badge>
                        <Badge className="max-w-full whitespace-normal!" tone="neutral" icon={<Icon icon={Server} size={11} />}>
                            {t('landing.footer.serverSaved')}
                        </Badge>
                        <Badge className="max-w-full whitespace-normal!" tone="nsfw" icon={<Icon icon={Ban} size={11} />}>
                            {t('landing.footer.noNsfw')}
                        </Badge>
                    </div>
                </div>

                <div className="grid gap-8 sm:grid-cols-2 lg:grid-cols-[160px_220px]">
                    <nav aria-label={t('landing.footer.pagesNav')} className="flex flex-col gap-2">
                        <h2 className="font-ui text-[12px] font-semibold uppercase tracking-[0.16em] text-fg-subtle">
                            {t('landing.footer.pages')}
                        </h2>
                        {pageLinks.map((link) => (
                            <button
                                key={link.page}
                                type="button"
                                onClick={() => onNavigate(link.page)}
                                className="w-fit rounded-md py-1 pr-2 text-left font-ui text-[14px] font-semibold text-parchment-200 transition-colors hover:text-ember-400 focus:outline-none focus-visible:ring-2 focus-visible:ring-ember-500"
                            >
                                {link.label}
                            </button>
                        ))}
                        <button
                            type="button"
                            onClick={openPreferences}
                            className="w-fit rounded-md py-1 pr-2 text-left font-ui text-[14px] font-semibold text-parchment-200 transition-colors hover:text-ember-400 focus:outline-none focus-visible:ring-2 focus-visible:ring-ember-500"
                        >
                            {t('cookieConsent.manage')}
                        </button>
                    </nav>

                    <div className="flex flex-col gap-2">
                        <h2 className="font-ui text-[12px] font-semibold uppercase tracking-[0.16em] text-fg-subtle">
                            {t('landing.footer.contact')}
                        </h2>
                        <a
                            href={`mailto:${CONTACT_EMAIL}`}
                            className="inline-flex w-fit items-center gap-2 rounded-md py-1 pr-2 font-ui text-[14px] font-semibold text-parchment-200 transition-colors hover:text-ember-400 focus:outline-none focus-visible:ring-2 focus-visible:ring-ember-500"
                        >
                            <Icon icon={Mail} size={15} />
                            {CONTACT_EMAIL}
                        </a>
                        <a
                            href={GITHUB_URL}
                            target="_blank"
                            rel="noopener noreferrer"
                            className="inline-flex w-fit items-center gap-2 rounded-md py-1 pr-2 font-ui text-[14px] font-semibold text-parchment-200 transition-colors hover:text-ember-400 focus:outline-none focus-visible:ring-2 focus-visible:ring-ember-500"
                        >
                            <Icon icon={Code2} size={15} />
                            {t('landing.footer.viewSource')}
                        </a>
                    </div>
                </div>
            </div>
        </footer>
    )
}
