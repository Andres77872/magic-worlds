/**
 * The Docs "Guide" view: an "On this page" nav beside data-driven sections.
 * Section order, tone and copy come from `docsContent.ts`; this file only maps
 * a section id to its block layout.
 */
import { Compass, FolderOpen, Server } from 'lucide-react'
import type { PageType } from '@/shared'
import { SectionHeader } from '@/ui/primitives'
import { CHARA_STUDIO_SECTION_ID } from '../charaStudioContent'
import { DOC_MAP_GROUPS, guideItemsFor, type DocsContent, type NavSection } from '../docsContent'
import type { RoadmapInitiativeId } from '../roadmapContent'
import { CharaStudioTeaser } from './CharaStudioTeaser'
import { GuideNav } from './GuideNav'
import { GuideSection } from './GuideSection'
import { FeatureGrid, MapPanel, PracticeList, StepList, UtilityRow } from './GuideBlocks'
import { McpTeaser } from './McpTeaser'
import { RoadmapTeaser } from './RoadmapTeaser'

interface GuideViewProps {
    docs: DocsContent
    /** Id of the "On this page" nav, the target of section "Back to top". */
    tocId: string
    activeId: string
    isMatch: (id: string) => boolean
    filtering: boolean
    desktop: boolean
    onSelectSection: (id: string) => void
    onBackToTop: () => void
    onOpenPage: (page: PageType, gated?: boolean, hash?: string) => void
    onOpenMcp: (anchor?: string) => void
    onOpenCharaStudioGuide: (anchor?: string) => void
    /** Open the studio itself; absent when the account cannot open it. */
    onOpenCharaStudio?: () => void
    onOpenRoadmap: (initiative?: RoadmapInitiativeId) => void
    /** MCP match summary while searching, shown in the MCP section. */
    mcpMatches?: string
    /** Chara Studio match summary while searching, shown in the Chara Studio section. */
    charaStudioMatches?: string
    /** Roadmap match summary while searching, shown in the roadmap section. */
    roadmapMatches?: string
    empty: { title: string; body: string }
}

/** Longer workflow steps read better as wide two-up rows. */
const WIDE_SECTIONS = new Set(['play'])

const MAP_ICONS = { primaryWorkspaces: Compass, cardGalleries: FolderOpen }

export function GuideView({
    docs,
    tocId,
    activeId,
    isMatch,
    filtering,
    desktop,
    onSelectSection,
    onBackToTop,
    onOpenPage,
    onOpenMcp,
    onOpenCharaStudioGuide,
    onOpenCharaStudio,
    onOpenRoadmap,
    mcpMatches,
    charaStudioMatches,
    roadmapMatches,
    empty,
}: GuideViewProps) {
    const noMatches = filtering && !docs.sections.some((section) => isMatch(section.id))

    const renderBody = (section: NavSection) => {
        switch (section.id) {
            case 'start':
                return <StepList items={docs.quickStart} />
            case 'mcp':
                return (
                    <McpTeaser
                        mcp={docs.mcp}
                        guide={docs.mcpGuide}
                        sectionNote={section.note}
                        matches={mcpMatches}
                        onOpenMcp={onOpenMcp}
                        onOpenAssistant={() => onOpenPage('assistant', true)}
                    />
                )
            case CHARA_STUDIO_SECTION_ID:
                return (
                    <CharaStudioTeaser
                        guide={docs.charaStudioGuide}
                        matches={charaStudioMatches}
                        onOpenGuide={onOpenCharaStudioGuide}
                        onOpenStudio={onOpenCharaStudio}
                    />
                )
            case 'roadmap':
                return (
                    <RoadmapTeaser
                        roadmap={docs.roadmap}
                        labels={{
                            open: docs.teaser.open,
                            stagesLabel: docs.teaser.stagesLabel,
                            nextUp: docs.roadmap.labels.nextUp,
                            showMatches: docs.teaser.showMatches,
                        }}
                        matches={roadmapMatches}
                        onOpen={onOpenRoadmap}
                    />
                )
            case 'map':
                return (
                    <>
                        {DOC_MAP_GROUPS.map((key) => (
                            <section key={key} className="flex min-w-0 flex-col gap-3">
                                <SectionHeader as="h3" icon={MAP_ICONS[key]} title={docs.mapHeadings[key]} />
                                <div className="grid gap-3 sm:grid-cols-2 xl:grid-cols-3">
                                    {docs.mapItems.filter((item) => item.group === key).map((item) => (
                                        <MapPanel
                                            key={item.key}
                                            icon={item.icon}
                                            title={item.title}
                                            tone={item.tone}
                                            onOpen={() => onOpenPage(item.page, false, item.hash)}
                                        >
                                            {item.body}
                                        </MapPanel>
                                    ))}
                                </div>
                            </section>
                        ))}
                        <SectionHeader as="h3" icon={Server} title={docs.mapHeadings.utilityRail} />
                        <div className="grid gap-x-8 sm:grid-cols-2">
                            {docs.utilityItems.map(({ page, body, ...item }) => (
                                <UtilityRow key={item.title} {...item} onOpen={page ? () => onOpenPage(page, true) : undefined}>
                                    {body}
                                </UtilityRow>
                            ))}
                        </div>
                    </>
                )
            case 'best-practices':
                return <PracticeList label={docs.callout.bestPracticesLabel} practices={docs.bestPractices} />
            default:
                return <FeatureGrid items={guideItemsFor(docs, section.id)} tone={section.tone}
                    sectionNote={section.note} columns={WIDE_SECTIONS.has(section.id) ? 'lg:grid-cols-2' : undefined} />
        }
    }

    return (
        <div className="grid min-w-0 grid-cols-1 gap-8 lg:grid-cols-[220px_minmax(0,1fr)] xl:gap-10">
            <aside className="min-w-0 lg:sticky lg:top-6 lg:max-h-[calc(100dvh-3rem)] lg:self-start lg:overflow-y-auto">
                <GuideNav
                    id={tocId}
                    sections={docs.sections}
                    activeId={activeId}
                    isMatch={isMatch}
                    filtering={filtering}
                    onSelect={onSelectSection}
                    ariaLabel={docs.navAriaLabel}
                    heading={docs.nav.onThisPage}
                    desktop={desktop}
                />
            </aside>

            <div className="flex min-w-0 flex-col gap-8">
                {noMatches && (
                    <div className="rounded-xl border border-line-faint bg-surface-raised p-8 text-center">
                        <h2 className="m-0 font-display text-xl font-semibold text-fg">{empty.title}</h2>
                        <p className="m-0 mt-2 font-ui text-body text-fg-muted">{empty.body}</p>
                    </div>
                )}
                {docs.sections.map((section) => (
                    <GuideSection
                        key={section.id}
                        section={section}
                        hidden={!isMatch(section.id)}
                        backToTop={desktop ? undefined : { label: docs.nav.backToTop, onClick: onBackToTop }}
                    >
                        {renderBody(section)}
                    </GuideSection>
                ))}
            </div>
        </div>
    )
}
