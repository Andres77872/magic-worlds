/**
 * In-app product docs (#/docs): a candlelit hero, a view switch (WAI-ARIA tabs)
 * with one search that narrows whichever view is open, and linkable state in
 * the hash (`#/docs?view=roadmap&section=novel-studio`).
 *
 * - Guide: "On this page" nav + data-driven sections (GuideView).
 * - MCP: the connector for other apps (McpView).
 * - Chara Studio: a character's images, from the first portrait to a chat scene (CharaStudioDocsView).
 * - Roadmap: featured initiatives with phases + every area by status (RoadmapView).
 *
 * The views share a search and the account's feature-access snapshot.
 */
import { useCallback, useEffect, useMemo, useRef, useState } from 'react'
import { useTranslation } from 'react-i18next'
import { BookOpenText, Info, Palette, Plug, Route } from 'lucide-react'
import { useAuth, useNavigation } from '@/app/hooks'
import { docsHeroArt } from '@/assets/marketing'
import type { PageType } from '@/shared'
import { isPageFeatureEnabled } from '@/shared/featureFlags'
import { isRouteFeatureEnabled } from '@/app/router/linkAvailability'
import { pageHash } from '@/features/gallery/galleryLinks'
import { useFeatureFlags } from '@/shared/hooks/useFeatureFlags'
import { Button, Icon, IconTile, PageHeader, TabPanel, Tabs, tabPanelId, useIsDesktop, type TabOption } from '@/ui/primitives'
import { CharaStudioDocsView } from './charaStudio/CharaStudioDocsView'
import { charaStudioSearchBlocks } from './charaStudioContent'
import { DOC_SECTION_IDS, getDocsContent, sectionSearchBlocks } from './docsContent'
import { mcpSearchBlocks } from './mcpContent'
import { roadmapSearchBlocks, type RoadmapInitiativeId } from './roadmapContent'
import { DocsQueryContext, docsNeedles, matchesDocsQuery } from './docsQuery'
import { DocsSearchField } from './DocsSearchField'
import { focusDocsTarget, isAboveViewport, scrollDocsTargetIntoView } from './docsScroll'
import { GuideView } from './guide/GuideView'
import { McpView } from './mcp/McpView'
import { RoadmapView } from './roadmap/RoadmapView'
import { INITIATIVE_ANCHORS } from './roadmap/roadmapMeta'
import { useDocsRoute, type DocsView } from '../hooks/useDocsRoute'
import { modifierKeyLabel, useDocsSearch } from '../hooks/useDocsSearch'
import { useScrollSpy } from '../hooks/useScrollSpy'

const VIEW_ID = 'docs-view'
const TOOLBAR_ID = 'docs-toolbar'
const TOC_ID = 'docs-toc'

/** Scroll after React has committed the newly shown view/section. */
function afterPaint(run: () => void) {
    requestAnimationFrame(run)
}

export function DocsPage() {
    const flags = useFeatureFlags()
    const { t } = useTranslation()
    const { setPage } = useNavigation()
    const { isAuthenticated, openLoginModal } = useAuth()
    const docs = useMemo(() => {
        const accountAccess = !isAuthenticated ? 'signIn'
            : flags.phase === 'ready' ? 'known'
            : flags.phase === 'idle' || flags.phase === 'loading' ? 'checking'
            : 'unavailable'
        const content = getDocsContent(t, accountAccess)
        // The App map and its search index use the same visible destinations.
        return { ...content, mapItems: content.mapItems.filter((item) => isRouteFeatureEnabled(item.page, item.hash ?? pageHash(item.page))) }
    }, [t, isAuthenticated, flags])
    const desktop = useIsDesktop()
    const { route, navigate } = useDocsRoute()
    const landedRoute = useRef<typeof route | null>(null)
    const view = route.view
    const searchRef = useRef<HTMLInputElement | null>(null)
    const { query, setQuery, normalized, settled } = useDocsSearch(searchRef)
    const [activeSection, setActiveSection] = useScrollSpy(DOC_SECTION_IDS, view === 'guide')
    const [modifier] = useState(modifierKeyLabel)

    // Rebuild the search index with the current copy and available destinations.
    const searchIndex = useMemo(() => docs.sections.map((section) => [section.id, sectionSearchBlocks(docs, section.id)] as const), [docs])
    const mcpIndex = useMemo(() => mcpSearchBlocks(docs.mcpGuide), [docs.mcpGuide])
    const charaStudioIndex = useMemo(() => charaStudioSearchBlocks(docs.charaStudioGuide), [docs.charaStudioGuide])
    const roadmapIndex = useMemo(() => roadmapSearchBlocks(docs.roadmap), [docs.roadmap])
    const filtering = normalized.length > 0
    // Each view looks for the phrase while it holds it, and for its words otherwise.
    const guideNeedles = useMemo(() => docsNeedles(normalized, searchIndex.flatMap(([, blocks]) => blocks)), [searchIndex, normalized])
    const mcpNeedles = useMemo(() => docsNeedles(normalized, mcpIndex), [mcpIndex, normalized])
    const charaStudioNeedles = useMemo(() => docsNeedles(normalized, charaStudioIndex), [charaStudioIndex, normalized])
    const roadmapNeedles = useMemo(() => docsNeedles(normalized, roadmapIndex), [roadmapIndex, normalized])
    const matchedIds = useMemo(
        () => (filtering
            ? new Set(searchIndex.filter(([, blocks]) => blocks.some((block) => matchesDocsQuery(block, guideNeedles))).map(([id]) => id))
            : null),
        [searchIndex, guideNeedles, filtering],
    )
    const isMatch = useCallback((id: string) => !matchedIds || matchedIds.has(id), [matchedIds])
    const mcpMatches = useMemo(
        () => mcpIndex.filter((block) => matchesDocsQuery(block, mcpNeedles)).length,
        [mcpIndex, mcpNeedles],
    )
    const charaStudioMatches = useMemo(
        () => charaStudioIndex.filter((block) => matchesDocsQuery(block, charaStudioNeedles)).length,
        [charaStudioIndex, charaStudioNeedles],
    )
    const roadmapMatches = useMemo(
        () => roadmapIndex.filter((block) => matchesDocsQuery(block, roadmapNeedles)).length,
        [roadmapIndex, roadmapNeedles],
    )

    const resultText = !filtering
        ? ''
        : view === 'guide'
          ? t('docs.search.results', { count: matchedIds?.size ?? 0 })
          : view === 'mcp'
            ? t('docs.search.mcpResults', { count: mcpMatches })
            : view === 'chara-studio'
              ? t('docs.search.charaStudioResults', { count: charaStudioMatches })
              : t('docs.search.roadmapResults', { count: roadmapMatches })

    useEffect(() => {
        const { view: targetView, section } = route
        if (!section || landedRoute.current === route) return
        const target = document.getElementById(section)
        const panel = document.getElementById(tabPanelId(VIEW_ID, targetView))
        if (!target || !panel?.contains(target)) return

        const frame = requestAnimationFrame(() => {
            if (target.hidden) {
                // Re-run after the cleared search renders the linked section.
                if (normalized) setQuery('')
                return
            }
            landedRoute.current = route
            if (targetView === 'guide') setActiveSection(section)
            scrollDocsTargetIntoView(section)
            focusDocsTarget(section)
        })
        return () => cancelAnimationFrame(frame)
    }, [route, normalized, setActiveSection, setQuery])

    const goToSection = (id: string) => {
        setActiveSection(id)
        navigate({ view: 'guide', section: id })
    }

    const switchView = (next: DocsView) => {
        navigate({ view: next, section: null })
        if (isAboveViewport(TOOLBAR_ID)) afterPaint(() => scrollDocsTargetIntoView(TOOLBAR_ID))
    }

    const jumpInMcp = (anchor: string) => {
        navigate({ view: 'mcp', section: anchor })
    }

    const openMcp = (anchor?: string) => {
        if (anchor) {
            jumpInMcp(anchor)
        } else {
            navigate({ view: 'mcp', section: null })
            afterPaint(() => scrollDocsTargetIntoView(TOOLBAR_ID))
        }
    }

    const jumpInCharaStudio = (anchor: string) => {
        navigate({ view: 'chara-studio', section: anchor })
    }

    const openCharaStudioGuide = (anchor?: string) => {
        if (anchor) {
            jumpInCharaStudio(anchor)
        } else {
            navigate({ view: 'chara-studio', section: null })
            afterPaint(() => scrollDocsTargetIntoView(TOOLBAR_ID))
        }
    }

    const jumpInRoadmap = (anchor: string) => {
        navigate({ view: 'roadmap', section: anchor })
    }

    const openRoadmap = (initiative?: RoadmapInitiativeId) => {
        if (initiative) {
            jumpInRoadmap(INITIATIVE_ANCHORS[initiative])
        } else {
            navigate({ view: 'roadmap', section: null })
            afterPaint(() => scrollDocsTargetIntoView(TOOLBAR_ID))
        }
    }

    const backToToc = () => {
        scrollDocsTargetIntoView(TOC_ID)
        document.querySelector<HTMLElement>(`#${TOC_ID} summary`)?.focus({ preventScroll: true })
    }

    const goToPage = (page: PageType, gated?: boolean, hash?: string) => {
        if (gated && !isAuthenticated) {
            openLoginModal()
            return
        }
        if (hash) setPage(page, { hash })
        else setPage(page)
    }

    // The studio follows the same availability as its App map entry.
    const openCharaStudio = isRouteFeatureEnabled('chara-studio', pageHash('chara-studio'))
        ? (hash?: string) => goToPage('chara-studio', true, hash)
        : undefined

    const viewOptions: TabOption<DocsView>[] = [
        { value: 'guide', label: docs.views.guide, icon: <Icon icon={BookOpenText} size={16} /> },
        { value: 'mcp', label: docs.views.mcp, icon: <Icon icon={Plug} size={16} /> },
        { value: 'chara-studio', label: docs.views.charaStudio, icon: <Icon icon={Palette} size={16} /> },
        { value: 'roadmap', label: docs.views.roadmap, icon: <Icon icon={Route} size={16} /> },
    ]
    const actions = docs.primaryActions.filter((action) => isPageFeatureEnabled(action.page))
    const primaryPage = actions.some((action) => action.page === 'adventure') ? 'adventure' : actions[0]?.page
    const activeNeedles =
        view === 'guide' ? guideNeedles : view === 'mcp' ? mcpNeedles : view === 'chara-studio' ? charaStudioNeedles : roadmapNeedles
    const searchPlaceholder =
        view === 'guide'
            ? docs.search.placeholder
            : view === 'mcp'
              ? docs.search.placeholderMcp
              : view === 'chara-studio'
                ? docs.search.placeholderCharaStudio
                : docs.search.placeholderRoadmap

    return (
        <DocsQueryContext.Provider value={activeNeedles}>
            <div className="relative mx-auto flex w-full max-w-[1280px] flex-col gap-8 px-4 py-6 sm:px-8 sm:py-10">
                <section aria-labelledby="docs-title" className="relative overflow-hidden rounded-2xl border border-line-faint">
                    <img src={docsHeroArt} alt="" aria-hidden className="absolute inset-0 h-full w-full object-cover opacity-[.22]" />
                    <div
                        aria-hidden
                        className="pointer-events-none absolute inset-0 bg-gradient-to-t from-ink-900 via-ink-900/85 to-ink-900/60"
                    />
                    <div className="relative p-5 sm:p-8">
                        <PageHeader
                            eyebrow={docs.page.eyebrow}
                            title={<span id="docs-title">{docs.page.title}</span>}
                            subtitle={docs.page.subtitle}
                            size="lg"
                            icon={<IconTile icon={Info} tone="arcane" size="md" />}
                            actions={
                                <div className="flex flex-wrap gap-2">
                                    {actions.map((action) => (
                                        <Button
                                            key={action.page}
                                            variant={action.page === primaryPage ? 'primary' : 'secondary'}
                                            size="sm"
                                            iconLeft={<Icon icon={action.icon} size={15} />}
                                            onClick={() => goToPage(action.page, action.gated)}
                                        >
                                            {action.label}
                                        </Button>
                                    ))}
                                </div>
                            }
                        />
                        <div
                            id={TOOLBAR_ID}
                            className="mt-6 flex scroll-mt-6 flex-col gap-4 border-t border-line-faint pt-5 md:flex-row md:items-start md:justify-between"
                        >
                            <Tabs
                                options={viewOptions}
                                value={view}
                                onChange={switchView}
                                idBase={VIEW_ID}
                                aria-label={docs.views.label}
                                variant="pill"
                                // Four views do not fit one row on a phone: two rows of two there.
                                className="self-start max-sm:grid max-sm:w-full max-sm:grid-cols-2"
                            />
                            <DocsSearchField
                                inputRef={searchRef}
                                value={query}
                                onChange={setQuery}
                                label={docs.search.label}
                                placeholder={searchPlaceholder}
                                clearLabel={docs.search.clear}
                                shortcut={{ modifier, hint: docs.search.shortcutHint }}
                                resultText={resultText}
                                announcement={settled ? resultText : ''}
                            />
                        </div>
                    </div>
                </section>

                <TabPanel value="guide" idBase={VIEW_ID} active={view}>
                    <GuideView
                        tocId={TOC_ID}
                        docs={docs}
                        activeId={activeSection}
                        isMatch={isMatch}
                        filtering={filtering}
                        desktop={desktop}
                        onSelectSection={goToSection}
                        onBackToTop={backToToc}
                        onOpenPage={goToPage}
                        onOpenMcp={openMcp}
                        onOpenCharaStudioGuide={openCharaStudioGuide}
                        onOpenCharaStudio={openCharaStudio && (() => openCharaStudio())}
                        onOpenRoadmap={openRoadmap}
                        mcpMatches={mcpMatches ? t('docs.search.mcpResults', { count: mcpMatches }) : undefined}
                        charaStudioMatches={charaStudioMatches ? t('docs.search.charaStudioResults', { count: charaStudioMatches }) : undefined}
                        roadmapMatches={roadmapMatches ? t('docs.search.roadmapResults', { count: roadmapMatches }) : undefined}
                        empty={docs.search.empty}
                    />
                </TabPanel>
                <TabPanel value="mcp" idBase={VIEW_ID} active={view}>
                    <McpView mcp={docs.mcpGuide} onJump={jumpInMcp} onOpenAssistant={() => goToPage('assistant', true)} />
                </TabPanel>
                <TabPanel value="chara-studio" idBase={VIEW_ID} active={view}>
                    <CharaStudioDocsView guide={docs.charaStudioGuide} onJump={jumpInCharaStudio} onOpenStudio={openCharaStudio} onOpenMcp={openMcp} />
                </TabPanel>
                <TabPanel value="roadmap" idBase={VIEW_ID} active={view}>
                    <RoadmapView roadmap={docs.roadmap} onJump={jumpInRoadmap} />
                </TabPanel>
            </div>
        </DocsQueryContext.Provider>
    )
}
