import { Ban, Code2, Mail, Plug, Server } from 'lucide-react'
import { useTranslation } from 'react-i18next'
import type { PageType } from '@/shared'
import { LandingWordmark } from './LandingWordmark'
import { Badge, Icon } from '@/ui/primitives'
import { buildDocsHash } from '@/features/docs/hooks/useDocsRoute'
import { MCP_ANCHORS } from '@/features/docs/components/mcpContent'
import { CONTACT_EMAIL, getLegalPageLinks } from '@/features/legal/components/legalContent'
import { useCookieConsent } from '@/app/hooks/useCookieConsent'
import { GITHUB_URL } from './landingContent'

interface LandingFooterProps {
    onNavigate: (page: PageType, opts?: { hash?: string }) => void
}

interface FooterLink {
    key: string
    page: PageType
    hash?: string
    label: string
}

export function LandingFooter({ onNavigate }: LandingFooterProps) {
    const { t } = useTranslation()
    const { openPreferences } = useCookieConsent()
    const pageLinks: FooterLink[] = [
        { key: 'docs', page: 'docs', label: t('sidebar.docs') },
        { key: 'roadmap', page: 'docs', hash: buildDocsHash({ view: 'roadmap' }), label: t('docs.views.roadmap') },
        ...getLegalPageLinks(t).map((link) => ({ key: link.page, page: link.page, label: link.label })),
    ]
    const mcpLinks: FooterLink[] = [
        { key: 'mcp-overview', page: 'docs', hash: buildDocsHash({ view: 'mcp' }), label: t('landing.footer.mcpLinks.overview') },
        { key: 'mcp-clients', page: 'docs', hash: buildDocsHash({ view: 'mcp', section: MCP_ANCHORS.clients }), label: t('landing.footer.mcpLinks.clients') },
        { key: 'mcp-workflows', page: 'docs', hash: buildDocsHash({ view: 'mcp', section: MCP_ANCHORS.workflows }), label: t('landing.footer.mcpLinks.workflows') },
        { key: 'mcp-safety', page: 'docs', hash: buildDocsHash({ view: 'mcp', section: MCP_ANCHORS.safety }), label: t('landing.footer.mcpLinks.safety') },
    ]
    const openLink = (link: FooterLink) => {
        if (link.hash) onNavigate(link.page, { hash: link.hash })
        else onNavigate(link.page)
    }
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

                <div className="grid gap-8 sm:grid-cols-2 lg:grid-cols-[150px_210px_210px]">
                    <nav aria-label={t('landing.footer.pagesNav')} className="flex flex-col gap-2">
                        <h2 className="font-ui text-[12px] font-semibold uppercase tracking-[0.16em] text-fg-subtle">
                            {t('landing.footer.pages')}
                        </h2>
                        {pageLinks.map((link) => (
                            <button
                                key={link.key}
                                type="button"
                                onClick={() => openLink(link)}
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

                    <nav aria-label={t('landing.footer.mcpNav')} className="flex flex-col gap-2">
                        <h2 className="inline-flex items-center gap-1.5 font-ui text-[12px] font-semibold uppercase tracking-[0.16em] text-arcane-300">
                            <Icon icon={Plug} size={13} />
                            {t('landing.footer.mcp')}
                        </h2>
                        <p className="m-0 font-ui text-caption leading-relaxed text-fg-subtle">
                            {t('landing.footer.mcpSummary')}
                        </p>
                        {mcpLinks.map((link) => (
                            <button
                                key={link.key}
                                type="button"
                                onClick={() => openLink(link)}
                                className="w-fit rounded-md py-1 pr-2 text-left font-ui text-[14px] font-semibold text-parchment-200 transition-colors hover:text-ember-400 focus:outline-none focus-visible:ring-2 focus-visible:ring-ember-500"
                            >
                                {link.label}
                            </button>
                        ))}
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
