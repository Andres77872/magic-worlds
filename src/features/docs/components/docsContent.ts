/**
 * Docs structure — icons, routes, gating, and stable section IDs live here.
 * Display copy is resolved through i18n so the guide follows the active app
 * language without changing anchors or navigation behavior.
 */

import type { TFunction } from 'i18next'
import { buildOwnedCardsHash } from '@/features/gallery/galleryLinks'
import type { LucideIcon } from 'lucide-react'
import {
    AudioLines,
    Bell,
    BookOpen,
    BookOpenText,
    Bot,
    Code2,
    Compass,
    Copy,
    Monitor,
    FilePlus2,
    FileText,
    FolderOpen,
    Gauge,
    Gem,
    Globe,
    History,
    House,
    Images,
    Info,
    KeyRound,
    Library,
    Link2,
    ListChecks,
    ListMusic,
    LogIn,
    MessageCircle,
    MessageSquareText,
    Mic,
    MicOff,
    MoreHorizontal,
    Music2,
    Palette,
    Pencil,
    Phone,
    PhoneOff,
    Play,
    Plug,
    Radio,
    Route,
    Save,
    ScanSearch,
    Search,
    Server,
    ShieldCheck,
    Sparkles,
    Swords,
    Tags,
    UserCircle,
    Users,
    Volume2,
    Wand2,
} from 'lucide-react'
import { docsArt } from '@/assets/marketing'
import type { PageType } from '@/shared'
import { isFeatureEnabled, type FrontendFeatureFlag } from '@/shared/featureFlags'
import {
    CHARA_STUDIO_SECTION_ID,
    charaStudioExportLines,
    charaStudioSearchBlocks,
    getCharaStudioContent,
    type DocsCharaStudioGuide,
} from './charaStudioContent'
import { foldDocsText } from './docsQuery'
import { getMcpContent, MCP_ADDRESS, mcpExportLines, mcpSearchBlocks, type DocsMcpGuide } from './mcpContent'
import { getRoadmapContent, roadmapSearchBlocks, type DocsAccess, type DocsRoadmap } from './roadmapContent'

export { CHARA_STUDIO_SECTION_ID, charaStudioExportLines, mcpExportLines }
export type { DocsCharaStudioGuide } from './charaStudioContent'
export type { DocsMcpGuide } from './mcpContent'
export type { DocsRoadmap, DocsRoadmapItem, RoadmapDoneEntry, RoadmapInitiative, RoadmapPhase, RoadmapStage, PhaseStatus } from './roadmapContent'

export type DocsTone = 'ember' | 'arcane'

export const DOC_MAP_GROUPS = ['primaryWorkspaces', 'cardGalleries'] as const

export interface NavSection {
    id: string
    label: string
    eyebrow: string
    title: string
    intro: string
    /** Account access for the features covered by this section. */
    note?: string
    icon: LucideIcon
    /** Ember is the default voice; writing/lore/media sections speak arcane. */
    tone: DocsTone
    /** Candlelit banner illustration for the section header (omitted for 'start'). */
    art?: string
}

export interface ActionTarget {
    label: string
    page: PageType
    icon: LucideIcon
    gated?: boolean
}

/** One card in a guide grid. Ember is the default voice; arcane marks AI/magic. */
export interface GuideItem {
    title: string
    body: string
    /** Account access, shown separately from the instructions it qualifies. */
    note?: string
    icon: LucideIcon
    tone?: DocsTone
    badge?: string
}

/** A destination in the App map. */
export interface MapItem {
    group: (typeof DOC_MAP_GROUPS)[number]
    title: string
    body: string
    note?: string
    icon: LucideIcon
    tone?: DocsTone
    page: PageType
    /** A route inside `page` (the Library on one card type); the page's own hash when absent. */
    hash?: string
    /** Stable identity: several entries can open the same page. */
    key: string
}

export interface UtilityItem {
    title: string
    body: string
    icon: LucideIcon
    tone?: 'live' | 'arcane' | 'neutral'
    tag?: string
    /** Destination for utilities that have their own page. */
    page?: PageType
}

export interface DocsContent {
    page: {
        eyebrow: string
        title: string
        subtitle: string
    }
    navAriaLabel: string
    mapHeadings: {
        primaryWorkspaces: string
        cardGalleries: string
        utilityRail: string
    }
    sections: NavSection[]
    mcpGuide: DocsMcpGuide
    charaStudioGuide: DocsCharaStudioGuide
    roadmap: DocsRoadmap
    primaryActions: ActionTarget[]
    quickStart: GuideItem[]
    mapItems: MapItem[]
    utilityItems: UtilityItem[]
    libraryGuide: GuideItem[]
    cardGuide: GuideItem[]
    playGuide: GuideItem[]
    modelGuide: GuideItem[]
    assistantGuide: GuideItem[]
    mcp: {
        address: GuideItem
        apps: GuideItem[]
        tips: GuideItem[]
        copy: string
        copied: string
        copyFailed: string
        openAssistant: string
    }
    voicePresetGuide: GuideItem[]
    voiceGuide: GuideItem[]
    writingGuide: GuideItem[]
    resourcesGuide: GuideItem[]
    mediaGuide: GuideItem[]
    bestPractices: string[]
    search: {
        label: string
        placeholder: string
        placeholderMcp: string
        placeholderCharaStudio: string
        placeholderRoadmap: string
        clear: string
        shortcutHint: string
        empty: { title: string; body: string }
    }
    views: {
        label: string
        guide: string
        mcp: string
        charaStudio: string
        roadmap: string
    }
    nav: {
        onThisPage: string
        backToTop: string
    }
    teaser: {
        open: string
        stagesLabel: string
        showMatches: string
    }
    callout: {
        tipLabel: string
        bestPracticesLabel: string
    }
}

type SectionId =
    | 'start'
    | 'roadmap'
    | 'map'
    | 'library'
    | 'cards'
    | 'charaStudio'
    | 'play'
    | 'aiSettings'
    | 'assistant'
    | 'mcp'
    | 'voicePresets'
    | 'voice'
    | 'writing'
    | 'resources'
    | 'media'
    | 'bestPractices'

interface SectionSource {
    id: string
    key: SectionId
    icon: LucideIcon
    tone?: DocsTone
}

interface ActionSource {
    key: string
    page: PageType
    icon: LucideIcon
    gated?: boolean
}

interface GuideItemSource {
    key: string
    icon: LucideIcon
    tone?: GuideItem['tone']
    badge?: boolean
}

interface MapItemSource {
    key: string
    icon: LucideIcon
    tone?: MapItem['tone']
    page: PageType
    hash?: string
    group?: MapItem['group']
}

interface UtilityItemSource {
    key: string
    icon: LucideIcon
    tone?: UtilityItem['tone']
    tag?: boolean
    page?: PageType
}

const SECTION_SOURCES: readonly SectionSource[] = [
    { id: 'start', key: 'start', icon: Compass },
    { id: 'map', key: 'map', icon: Info },
    { id: 'library', key: 'library', icon: Search },
    { id: 'cards', key: 'cards', icon: Users },
    { id: CHARA_STUDIO_SECTION_ID, key: 'charaStudio', icon: Palette },
    { id: 'play', key: 'play', icon: Swords },
    { id: 'ai-settings', key: 'aiSettings', icon: Sparkles, tone: 'arcane' },
    { id: 'assistant', key: 'assistant', icon: Bot, tone: 'arcane' },
    { id: 'mcp', key: 'mcp', icon: Plug, tone: 'arcane' },
    { id: 'voice-presets', key: 'voicePresets', icon: AudioLines },
    { id: 'voice', key: 'voice', icon: Mic },
    { id: 'writing', key: 'writing', icon: BookOpenText, tone: 'arcane' },
    { id: 'resources', key: 'resources', icon: FileText, tone: 'arcane' },
    { id: 'media', key: 'media', icon: Images, tone: 'arcane' },
    { id: 'best-practices', key: 'bestPractices', icon: ShieldCheck },
    { id: 'roadmap', key: 'roadmap', icon: Route },
]

export const DOC_SECTION_IDS = SECTION_SOURCES.map((section) => section.id)

/** Per-section header illustration (dedicated docs art, by section id). 'start'
 * sits under the page hero art and 'roadmap' links to its own view, so neither
 * gets a banner. Ring tone follows the section's tone (writing/media are arcane). */
const SECTION_ART: Record<string, string> = docsArt

const PRIMARY_ACTION_SOURCES: readonly ActionSource[] = [
    { key: 'createCharacter', page: 'character', icon: Users, gated: true },
    { key: 'createWorld', page: 'world', icon: Globe, gated: true },
    { key: 'createItem', page: 'item', icon: Gem, gated: true },
    { key: 'createAdventure', page: 'adventure', icon: Swords, gated: true },
]

const QUICK_START_SOURCES: readonly GuideItemSource[] = [
    { key: 'beginExplore', icon: House },
    { key: 'smallCast', icon: Users },
    { key: 'cardsIntoPlay', icon: Swords },
    { key: 'backgroundWork', icon: ListChecks },
]

// A sidebar destination carries the icon the sidebar shows for it.
const MAP_ITEM_SOURCES: readonly MapItemSource[] = [
    { key: 'explore', icon: House, tone: 'ember', page: 'landing' },
    { key: 'library', icon: Library, page: 'library' },
    { key: 'community', icon: Users, page: 'community' },
    { key: 'assistant', icon: MessageSquareText, tone: 'arcane', page: 'assistant' },
    { key: 'chatroom', icon: MessageCircle, page: 'chatroom' },
    { key: 'activeAdventures', icon: Swords, page: 'active-adventures' },
    { key: 'notifications', icon: Bell, page: 'notifications' },
    { key: 'novels', icon: BookOpenText, page: 'gallery-stories' },
    { key: 'calls', icon: Phone, page: 'calls' },
    { key: 'lorebooks', icon: BookOpen, page: 'gallery-lorebooks' },
    { key: 'resources', icon: FileText, tone: 'arcane', page: 'gallery-resources' },
    { key: 'charaStudio', icon: Palette, tone: 'ember', page: 'chara-studio' },
    { key: 'media', icon: Images, page: 'gallery-media' },
    { key: 'voiceStudio', icon: AudioLines, page: 'voice-studio' },
    // One card type each: the Library with that type filter.
    { key: 'characters', icon: Users, page: 'library', hash: buildOwnedCardsHash('character'), group: 'cardGalleries' },
    { key: 'worlds', icon: Globe, page: 'library', hash: buildOwnedCardsHash('world'), group: 'cardGalleries' },
    { key: 'items', icon: Gem, page: 'library', hash: buildOwnedCardsHash('item'), group: 'cardGalleries' },
    { key: 'adventures', icon: Swords, tone: 'ember', page: 'library', hash: buildOwnedCardsHash('adventure'), group: 'cardGalleries' },
    { key: 'personas', icon: UserCircle, tone: 'arcane', page: 'library', hash: buildOwnedCardsHash('persona'), group: 'cardGalleries' },
]

const UTILITY_ITEM_SOURCES: readonly UtilityItemSource[] = [
    { key: 'status', icon: Server, tone: 'live' },
    { key: 'docs', icon: Info, tone: 'arcane' },
    { key: 'tasks', icon: ListChecks, tone: 'arcane', tag: true },
    { key: 'source', icon: Code2 },
    { key: 'profile', icon: UserCircle, page: 'profile' },
    { key: 'aiSettings', icon: Sparkles, tone: 'arcane', tag: true, page: 'ai-settings' },
    { key: 'auth', icon: LogIn },
]

const LIBRARY_GUIDE_SOURCES: readonly GuideItemSource[] = [
    { key: 'searchable', icon: Search },
    { key: 'workspaces', icon: FolderOpen },
    { key: 'actionMenu', icon: MoreHorizontal },
    { key: 'links', icon: Link2 },
    { key: 'dashboardSearch', icon: ScanSearch },
]

const CARD_GUIDE_SOURCES: readonly GuideItemSource[] = [
    { key: 'identity', icon: UserCircle },
    { key: 'prose', icon: BookOpenText },
    { key: 'charaStudio', icon: Images },
    { key: 'studioAssistants', icon: Bot, tone: 'arcane' },
    { key: 'studioSheets', icon: Images },
    { key: 'attributes', icon: Wand2 },
    { key: 'triggers', icon: Tags },
    { key: 'assistant', icon: Bot, tone: 'arcane', badge: true },
    { key: 'save', icon: Save },
]

const PLAY_GUIDE_SOURCES: readonly GuideItemSource[] = [
    { key: 'persona', icon: UserCircle, badge: true },
    { key: 'templates', icon: Swords, badge: true },
    { key: 'sessionCopy', icon: ShieldCheck },
    { key: 'centerPanel', icon: MessageCircle, badge: true },
    { key: 'narration', icon: Music2 },
    { key: 'oneOnOne', icon: MessageCircle, tone: 'arcane', badge: true },
]

const MODEL_GUIDE_SOURCES: readonly GuideItemSource[] = [
    { key: 'defaults', icon: Sparkles },
    { key: 'chats', icon: MessageCircle },
    { key: 'images', icon: Images },
    { key: 'keys', icon: KeyRound },
    { key: 'audio', icon: AudioLines },
]

const ASSISTANT_GUIDE_SOURCES: readonly GuideItemSource[] = [
    { key: 'ask', icon: MessageCircle },
    { key: 'tools', icon: Search },
    { key: 'edit', icon: Pencil },
    { key: 'scope', icon: ShieldCheck },
]

const MCP_APPS: readonly GuideItemSource[] = [
    { key: 'codexPlugin', icon: Plug },
    { key: 'codexLocal', icon: Monitor },
    { key: 'claude', icon: Bot },
]

const MCP_TIPS: readonly GuideItemSource[] = [
    { key: 'ask', icon: MessageCircle },
    { key: 'shared', icon: BookOpen },
    { key: 'access', icon: ShieldCheck },
    { key: 'review', icon: Pencil },
]

const VOICE_PRESET_GUIDE_SOURCES: readonly GuideItemSource[] = [
    { key: 'reusable', icon: AudioLines },
    { key: 'studio', icon: Wand2 },
    { key: 'baseVoice', icon: Search },
    { key: 'tune', icon: Gauge },
    { key: 'preview', icon: Play, badge: true },
    { key: 'manage', icon: Copy },
    { key: 'assign', icon: Pencil, tone: 'arcane' },
    { key: 'separate', icon: Phone, tone: 'arcane' },
]

const VOICE_GUIDE_SOURCES: readonly GuideItemSource[] = [
    { key: 'start', icon: Phone, badge: true },
    { key: 'setup', icon: Gauge },
    { key: 'consent', icon: ShieldCheck },
    { key: 'speak', icon: Mic },
    { key: 'controls', icon: MicOff, badge: true },
    { key: 'record', icon: Volume2, tone: 'arcane' },
    { key: 'recover', icon: Radio },
    { key: 'text', icon: PhoneOff },
]

const WRITING_GUIDE_SOURCES: readonly GuideItemSource[] = [
    { key: 'lorebooks', icon: BookOpen },
    { key: 'novels', icon: BookOpenText },
    { key: 'codex', icon: Search },
    { key: 'generation', icon: Sparkles },
    { key: 'planning', icon: ListChecks },
    { key: 'delivery', icon: FilePlus2 },
]

const RESOURCES_GUIDE_SOURCES: readonly GuideItemSource[] = [
    { key: 'formats', icon: FileText, badge: true },
    { key: 'createUpload', icon: FilePlus2 },
    { key: 'urlImport', icon: Link2, tone: 'arcane', badge: true },
    { key: 'previewSearch', icon: Search },
    { key: 'attach', icon: BookOpen, tone: 'arcane' },
    { key: 'metadata', icon: Sparkles },
]

const MEDIA_GUIDE_SOURCES: readonly GuideItemSource[] = [
    { key: 'images', icon: Images },
    { key: 'themeJobs', icon: Music2 },
    { key: 'dock', icon: ListMusic, badge: true },
    { key: 'history', icon: History },
    { key: 'gallery', icon: Search },
    { key: 'profile', icon: UserCircle },
]

const BEST_PRACTICE_KEYS = [
    'strongFoundation',
    'specificTriggers',
    'reusablePersonas',
    'reusableFacts',
    'compactLorebooks',
    'saveOften',
    'exportCards',
    'iterateMedia',
    'separateWorkflows',
] as const

/** Account access notes are shared by the Docs page and the assistant's guide context. */
const SECTION_FEATURES: Partial<Record<string, readonly FrontendFeatureFlag[]>> = {
    play: ['adventures'],
    assistant: ['appAssistant'],
    mcp: ['appAssistant'],
    'voice-presets': ['voices'],
    voice: ['calls'],
    writing: ['lorebooks', 'novels'],
    resources: ['lorebookResources'],
}

const GUIDE_FEATURES: Partial<Record<string, readonly FrontendFeatureFlag[]>> = {
    'docs.quickStart.cardsIntoPlay': ['adventures'],
    'docs.guides.library.actionMenu': ['adventures', 'communityCards'],
    'docs.guides.play.templates': ['adventures'],
    'docs.guides.play.sessionCopy': ['adventures'],
    'docs.guides.play.centerPanel': ['adventures'],
    'docs.guides.play.narration': ['voices'],
    'docs.guides.voicePresets.separate': ['voices', 'calls'],
    'docs.guides.writing.lorebooks': ['lorebooks'],
    'docs.guides.writing.novels': ['novels'],
    'docs.guides.writing.codex': ['novels'],
    'docs.guides.writing.generation': ['novels'],
    'docs.guides.writing.planning': ['novels'],
    'docs.guides.writing.delivery': ['novels'],
}

const GUIDE_GROUP_FEATURES: Partial<Record<string, readonly FrontendFeatureFlag[]>> = {
    'docs.guides.assistant': ['appAssistant'],
    'docs.guides.voicePresets': ['voices'],
    'docs.guides.voice': ['calls'],
    // isFeatureEnabled('lorebookResources') requires both owning flags.
    'docs.guides.resources': ['lorebookResources'],
}

const MAP_FEATURES: Partial<Record<string, readonly FrontendFeatureFlag[]>> = {
    adventures: ['adventures'],
    activeAdventures: ['adventures'],
    assistant: ['appAssistant'],
    calls: ['calls'],
    community: ['communityCards'],
    lorebooks: ['lorebooks'],
    resources: ['lorebookResources'],
    novels: ['novels'],
    voiceStudio: ['voices'],
}

const BEST_PRACTICE_FEATURES: Partial<Record<(typeof BEST_PRACTICE_KEYS)[number], readonly FrontendFeatureFlag[]>> = {
    reusableFacts: ['adventures'],
    compactLorebooks: ['lorebooks'],
    separateWorkflows: ['novels', 'adventures'],
}

function availabilityNote(t: TFunction, accountAccess: DocsAccess, features: readonly FrontendFeatureFlag[] = []): string | undefined {
    const affected = accountAccess === 'known' ? features.filter((feature) => !isFeatureEnabled(feature)) : features
    if (!affected.length) return undefined
    const names = affected.map((feature) => t(`docs.availability.features.${feature}`)).join(', ')
    return t(`docs.availability.${accountAccess === 'known' ? 'disabled' : accountAccess}`, { features: names })
}

/** Copy with its access note prepended for search and the assistant. */
export function withNote(entry: { body: string; note?: string }): string {
    return entry.note ? `${entry.note} ${entry.body}` : entry.body
}

export function getDocsContent(t: TFunction, accountAccess: DocsAccess = 'known'): DocsContent {
    const noteFor = (features?: readonly FrontendFeatureFlag[]) => availabilityNote(t, accountAccess, features)
    const guideItems = (prefix: string, sources: readonly GuideItemSource[]): GuideItem[] => sources.map((source) => ({
        icon: source.icon,
        tone: source.tone,
        title: t(`${prefix}.${source.key}.title`),
        body: t(`${prefix}.${source.key}.body`),
        note: noteFor(GUIDE_FEATURES[`${prefix}.${source.key}`] ?? GUIDE_GROUP_FEATURES[prefix]),
        badge: source.badge ? t(`${prefix}.${source.key}.badge`) : undefined,
    }))
    return {
        page: {
            eyebrow: t('docs.page.eyebrow'),
            title: t('docs.page.title'),
            subtitle: t('docs.page.subtitle'),
        },
        navAriaLabel: t('docs.nav.ariaLabel'),
        mapHeadings: {
            primaryWorkspaces: t('docs.map.primaryWorkspaces'),
            cardGalleries: t('docs.map.cardGalleries'),
            utilityRail: t('docs.map.utilityRail'),
        },
        sections: SECTION_SOURCES.map((section) => ({
            id: section.id,
            icon: section.icon,
            tone: section.tone ?? 'ember',
            art: SECTION_ART[section.id],
            label: t(`docs.sections.${section.key}.label`),
            eyebrow: t(`docs.sections.${section.key}.eyebrow`),
            title: t(`docs.sections.${section.key}.title`),
            intro: t(`docs.sections.${section.key}.intro`),
            note: noteFor(SECTION_FEATURES[section.id]),
        })),
        mcpGuide: getMcpContent(t, accountAccess),
        charaStudioGuide: getCharaStudioContent(t),
        roadmap: getRoadmapContent(t, accountAccess),
        primaryActions: PRIMARY_ACTION_SOURCES.map((action) => ({
            icon: action.icon,
            page: action.page,
            gated: action.gated,
            label: t(`docs.actions.${action.key}`),
        })),
        quickStart: guideItems('docs.quickStart', QUICK_START_SOURCES),
        mapItems: MAP_ITEM_SOURCES.map((item) => ({
            group: item.group ?? 'primaryWorkspaces',
            icon: item.icon,
            tone: item.tone,
            page: item.page,
            hash: item.hash,
            key: item.key,
            title: t(`docs.map.items.${item.key}.title`),
            body: t(`docs.map.items.${item.key}.body`),
            note: noteFor(MAP_FEATURES[item.key]),
        })),
        utilityItems: UTILITY_ITEM_SOURCES.map((item) => ({
            icon: item.icon,
            tone: item.tone,
            title: t(`docs.map.utility.${item.key}.title`),
            body: t(`docs.map.utility.${item.key}.body`),
            tag: item.tag ? t(`docs.map.utility.${item.key}.tag`) : undefined,
            page: item.page,
        })),
        libraryGuide: guideItems('docs.guides.library', LIBRARY_GUIDE_SOURCES),
        cardGuide: guideItems('docs.guides.cards', CARD_GUIDE_SOURCES),
        playGuide: guideItems('docs.guides.play', PLAY_GUIDE_SOURCES),
        modelGuide: guideItems('docs.guides.aiSettings', MODEL_GUIDE_SOURCES),
        assistantGuide: guideItems('docs.guides.assistant', ASSISTANT_GUIDE_SOURCES),
        mcp: {
            address: { title: t('docs.guides.mcp.address'), body: MCP_ADDRESS, icon: Link2 },
            apps: guideItems('docs.guides.mcp', MCP_APPS),
            tips: guideItems('docs.guides.mcp', MCP_TIPS),
            copy: t('docs.guides.mcp.copy'),
            copied: t('docs.guides.mcp.copied'),
            copyFailed: t('docs.guides.mcp.copyFailed'),
            openAssistant: t('docs.guides.mcp.openAssistant'),
        },
        voicePresetGuide: guideItems('docs.guides.voicePresets', VOICE_PRESET_GUIDE_SOURCES),
        voiceGuide: guideItems('docs.guides.voice', VOICE_GUIDE_SOURCES),
        writingGuide: guideItems('docs.guides.writing', WRITING_GUIDE_SOURCES),
        resourcesGuide: guideItems('docs.guides.resources', RESOURCES_GUIDE_SOURCES),
        mediaGuide: guideItems('docs.guides.media', MEDIA_GUIDE_SOURCES),
        bestPractices: BEST_PRACTICE_KEYS.map((key) => withNote({ body: t(`docs.bestPractices.${key}`), note: noteFor(BEST_PRACTICE_FEATURES[key]) })),
        search: {
            label: t('docs.search.label'),
            placeholder: t('docs.search.placeholder'),
            placeholderMcp: t('docs.search.placeholderMcp'),
            placeholderCharaStudio: t('docs.search.placeholderCharaStudio'),
            placeholderRoadmap: t('docs.search.placeholderRoadmap'),
            clear: t('docs.search.clear'),
            shortcutHint: t('docs.search.shortcutHint'),
            empty: { title: t('docs.search.empty.title'), body: t('docs.search.empty.body') },
        },
        views: {
            label: t('docs.views.label'),
            guide: t('docs.views.guide'),
            mcp: t('docs.views.mcp'),
            charaStudio: t('docs.views.charaStudio'),
            roadmap: t('docs.views.roadmap'),
        },
        nav: {
            onThisPage: t('docs.nav.onThisPage'),
            backToTop: t('docs.nav.backToTop'),
        },
        teaser: {
            open: t('docs.roadmap.teaser.open'),
            stagesLabel: t('docs.roadmap.teaser.stagesLabel'),
            showMatches: t('docs.roadmap.teaser.showMatches'),
        },
        callout: {
            tipLabel: t('docs.callout.tipLabel'),
            bestPracticesLabel: t('docs.callout.bestPracticesLabel'),
        },
    }
}

/** The guide cards a section renders, by section id (empty for the map, practices and the sections that summarize another view). */
export function guideItemsFor(docs: DocsContent, sectionId: string): GuideItem[] {
    switch (sectionId) {
        case 'start':
            return docs.quickStart
        case 'library':
            return docs.libraryGuide
        case 'cards':
            return docs.cardGuide
        case 'play':
            return docs.playGuide
        case 'ai-settings':
            return docs.modelGuide
        case 'assistant':
            return docs.assistantGuide
        case 'mcp':
            return [docs.mcp.address, ...docs.mcp.apps, ...docs.mcp.tips]
        case 'voice-presets':
            return docs.voicePresetGuide
        case 'voice':
            return docs.voiceGuide
        case 'writing':
            return docs.writingGuide
        case 'resources':
            return docs.resourcesGuide
        case 'media':
            return docs.mediaGuide
        default:
            return []
    }
}

/**
 * A section's i18n copy as folded search blocks: its heading, then one block
 * per card, so a search for several words finds them together in one card and
 * not scattered across the section. Derived from the existing content so
 * search needs no extra keys; called once per section, memoized in the view.
 * The roadmap section indexes every roadmap entry, so a roadmap term found
 * from the Guide surfaces its summary and the link into the Roadmap view. The
 * MCP and Chara Studio sections index their own views the same way.
 */
export function sectionSearchBlocks(docs: DocsContent, sectionId: string): string[] {
    const section = docs.sections.find((entry) => entry.id === sectionId)
    const heading: string[] = section ? [section.label, section.eyebrow, section.title, section.intro, section.note ?? ''] : []
    const blocks: string[] = []
    const pushItems = (items: { title: string; body: string; note?: string }[]) => {
        for (const item of items) blocks.push(foldDocsText(`${item.title} ${withNote(item)}`))
    }
    switch (sectionId) {
        case 'mcp':
            heading.push(docs.mcpGuide.title, docs.mcpGuide.intro, docs.mcpGuide.teaser.summary, docs.mcpGuide.teaser.clientsBadge)
            blocks.push(...mcpSearchBlocks(docs.mcpGuide))
            break
        case CHARA_STUDIO_SECTION_ID:
            heading.push(docs.charaStudioGuide.teaser.summary, docs.charaStudioGuide.teaser.templatesBadge)
            blocks.push(...charaStudioSearchBlocks(docs.charaStudioGuide))
            break
        case 'roadmap':
            heading.push(docs.roadmap.title, docs.roadmap.intro, docs.roadmap.reviewed, docs.roadmap.note)
            blocks.push(...roadmapSearchBlocks(docs.roadmap))
            break
        case 'map':
            pushItems(docs.mapItems)
            pushItems(docs.utilityItems)
            heading.push(...Object.values(docs.mapHeadings))
            break
        case 'best-practices':
            blocks.push(...docs.bestPractices.map(foldDocsText))
            break
        default:
            pushItems(guideItemsFor(docs, sectionId))
    }
    return [foldDocsText(heading.join(' ')), ...blocks]
}
