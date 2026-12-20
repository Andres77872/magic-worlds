/**
 * Chara Studio documentation model for the Docs "Chara Studio" view
 * (`#/docs?view=chara-studio`) and its teaser inside the Guide
 * (`#/docs?section=character-images`).
 *
 * Follows the studio as it ships (`src/features/charaStudio`): the ways in, the
 * templates and actions of the visual sheet, step-by-step workflows and the
 * rules for models, chat scenes and credits. Tags that name a control resolve
 * the control's own i18n key, so they follow the interface in both languages.
 */
import type { TFunction } from 'i18next'
import type { LucideIcon } from 'lucide-react'
import {
    Bot,
    Coins,
    Columns2,
    Footprints,
    History,
    Image,
    ImagePlus,
    KeyRound,
    LayoutGrid,
    MapPin,
    MessageCircle,
    MessagesSquare,
    PanelLeft,
    Pencil,
    PersonStanding,
    Receipt,
    RefreshCw,
    Save,
    Send,
    Shirt,
    Smile,
    SmilePlus,
    Sparkles,
    SquarePen,
    UserPlus,
    Users,
    Wand2,
} from 'lucide-react'
import { charaStudioHash } from '@/features/gallery/galleryLinks'
import { foldDocsText } from './docsQuery'

/** The Guide section that summarizes the studio. `chara-studio` is the Roadmap initiative's anchor. */
export const CHARA_STUDIO_SECTION_ID = 'character-images'

/** In-view anchors. The Roadmap owns the `chara-studio-*` ids for its initiative panel, so these use `studio-*`. */
export const CHARA_STUDIO_ANCHORS = {
    start: 'studio-start',
    sheet: 'studio-sheet',
    workflows: 'studio-workflows',
    rules: 'studio-rules',
} as const

export type CharaStudioSectionId = keyof typeof CHARA_STUDIO_ANCHORS

/** A way into the studio; `open` is the route its button opens (the studio's own page when `hash` is absent). */
export interface CharaStudioEntry {
    id: string
    icon: LucideIcon
    title: string
    body: string
    open?: { label: string; hash?: string }
}

export interface CharaStudioTemplate {
    id: string
    icon: LucideIcon
    title: string
    /** What the template holds, as the studio labels it ("8 expressions · 1 sheet"). */
    detail: string
    body: string
}

export interface CharaStudioAction {
    id: string
    icon: LucideIcon
    /** `generates` orders an image and shows a price; `free` only organizes what exists. */
    cost: 'free' | 'generates'
    title: string
    body: string
}

export interface CharaStudioNote {
    id: string
    icon: LucideIcon
    title: string
    body: string
}

export interface CharaStudioWorkflow {
    id: string
    icon: LucideIcon
    tone: 'ember' | 'arcane'
    title: string
    summary: string
    /** An example direction to copy; absent when the scene writes its own description. */
    direction?: string
    /** The controls the workflow runs through, by their names in the interface. */
    where: string[]
    steps: string[]
}

export interface DocsCharaStudioGuide {
    eyebrow: string
    title: string
    intro: string
    open: string
    entryTitle: string
    entryBody: string
    entryNote: string
    jump: string
    openGuide: string
    showMatches: string
    emptyTitle: string
    emptyBody: string
    labels: {
        copyDirection: string
        copied: string
        copyFailed: string
        direction: string
        steps: string
        where: string
        templatesGroup: string
        actionsGroup: string
        limitsGroup: string
        free: string
        generates: string
    }
    teaser: {
        summary: string
        templatesBadge: string
        editBadge: string
        chatBadge: string
    }
    sections: Record<CharaStudioSectionId, { jump: string; eyebrow: string; title: string; intro: string }>
    entries: CharaStudioEntry[]
    templates: CharaStudioTemplate[]
    actions: CharaStudioAction[]
    limits: CharaStudioNote[]
    workflows: CharaStudioWorkflow[]
    rules: CharaStudioNote[]
}

const SECTION_IDS = Object.keys(CHARA_STUDIO_ANCHORS) as CharaStudioSectionId[]

/** `open` names the studio control whose label the button reuses. */
const ENTRY_SOURCES: readonly { id: string; icon: LucideIcon; open?: { labelKey: string; hash?: string } }[] = [
    { id: 'sidebar', icon: PanelLeft, open: { labelKey: 'charaStudio.open' } },
    { id: 'editor', icon: SquarePen },
    { id: 'newCharacter', icon: UserPlus, open: { labelKey: 'charaStudio.new', hash: charaStudioHash() } },
    { id: 'guided', icon: MessagesSquare, open: { labelKey: 'charaStudio.guided', hash: charaStudioHash(null, true) } },
]

const TEMPLATE_SOURCES: readonly { id: string; icon: LucideIcon }[] = [
    { id: 'cover', icon: Image },
    { id: 'body', icon: PersonStanding },
    { id: 'expressions', icon: Smile },
    { id: 'poses', icon: Footprints },
    { id: 'more', icon: LayoutGrid },
]

const ACTION_SOURCES: readonly { id: string; icon: LucideIcon; cost: CharaStudioAction['cost'] }[] = [
    { id: 'create', icon: ImagePlus, cost: 'generates' },
    { id: 'edit', icon: Wand2, cost: 'generates' },
    { id: 'compare', icon: Columns2, cost: 'free' },
    { id: 'save', icon: Save, cost: 'free' },
    { id: 'reference', icon: MessageCircle, cost: 'free' },
    { id: 'cover', icon: Image, cost: 'free' },
    { id: 'history', icon: History, cost: 'free' },
]

const LIMIT_SOURCES: readonly { id: string; icon: LucideIcon }[] = [
    { id: 'noAuto', icon: Save },
    { id: 'masks', icon: Pencil },
    { id: 'markers', icon: MapPin },
    { id: 'cardTypes', icon: Users },
]

/** A tag is a control's own label: an i18n key, with the count its label interpolates when it has one. */
type WhereTag = readonly [key: string, params?: Record<string, number>]

const WORKFLOW_SOURCES: readonly {
    id: string
    icon: LucideIcon
    tone: 'ember' | 'arcane'
    direction: boolean
    where: readonly WhereTag[]
    stepCount: number
}[] = [
    { id: 'firstLook', icon: Sparkles, tone: 'ember', direction: true, where: [['charaStudio.new'], ['charaStudio.guided']], stepCount: 4 },
    { id: 'expressions', icon: Smile, tone: 'ember', direction: true, where: [['charaStudio.expressions'], ['charaStudio.chooseFace']], stepCount: 4 },
    { id: 'oneExpression', icon: SmilePlus, tone: 'ember', direction: true, where: [['charaStudio.expressions'], ['charaStudio.editOneFace']], stepCount: 4 },
    { id: 'regenerate', icon: RefreshCw, tone: 'ember', direction: true, where: [['charaStudio.expressions'], ['charaStudio.regenAll', { n: 8 }]], stepCount: 4 },
    { id: 'onePose', icon: Footprints, tone: 'ember', direction: true, where: [['charaStudio.poses'], ['charaStudio.editOnePose']], stepCount: 4 },
    { id: 'outfit', icon: Shirt, tone: 'ember', direction: true, where: [['charaStudio.portrait'], ['charaStudio.body']], stepCount: 4 },
    { id: 'chat', icon: MessageCircle, tone: 'ember', direction: false, where: [['charaStudio.test'], ['charaStudio.manualScene']], stepCount: 5 },
    {
        id: 'assistant',
        icon: Bot,
        tone: 'arcane',
        direction: true,
        where: [['docs.charaStudioGuide.workflows.assistant.generalAssistant'], ['docs.charaStudioGuide.workflows.assistant.cardAssistant']],
        stepCount: 4,
    },
]

const RULE_SOURCES: readonly { id: string; icon: LucideIcon }[] = [
    { id: 'models', icon: Sparkles },
    { id: 'rooms', icon: MessageCircle },
    { id: 'automatic', icon: Wand2 },
    { id: 'sent', icon: Send },
    { id: 'price', icon: Coins },
    { id: 'free', icon: Columns2 },
    { id: 'billing', icon: Receipt },
    { id: 'ownKey', icon: KeyRound },
]

export function getCharaStudioContent(t: TFunction): DocsCharaStudioGuide {
    const p = 'docs.charaStudioGuide'
    const notes = (group: 'limits' | 'rules', sources: readonly { id: string; icon: LucideIcon }[]): CharaStudioNote[] =>
        sources.map(({ id, icon }) => ({ id, icon, title: t(`${p}.${group}.${id}.title`), body: t(`${p}.${group}.${id}.body`) }))
    return {
        eyebrow: t(`${p}.eyebrow`),
        title: t(`${p}.title`),
        intro: t(`${p}.intro`),
        open: t('charaStudio.open'),
        entryTitle: t(`${p}.entryTitle`),
        entryBody: t(`${p}.entryBody`),
        entryNote: t(`${p}.entryNote`),
        jump: t(`${p}.jump`),
        openGuide: t(`${p}.openGuide`),
        showMatches: t(`${p}.showMatches`),
        emptyTitle: t(`${p}.emptyTitle`),
        emptyBody: t(`${p}.emptyBody`),
        labels: {
            copyDirection: t(`${p}.labels.copyDirection`),
            copied: t(`${p}.labels.copied`),
            copyFailed: t(`${p}.labels.copyFailed`),
            direction: t(`${p}.labels.direction`),
            steps: t(`${p}.labels.steps`),
            where: t(`${p}.labels.where`),
            templatesGroup: t(`${p}.labels.templatesGroup`),
            actionsGroup: t(`${p}.labels.actionsGroup`),
            limitsGroup: t(`${p}.labels.limitsGroup`),
            free: t(`${p}.labels.free`),
            generates: t(`${p}.labels.generates`),
        },
        teaser: {
            summary: t(`${p}.teaser.summary`),
            templatesBadge: t(`${p}.teaser.templatesBadge`),
            editBadge: t(`${p}.teaser.editBadge`),
            chatBadge: t(`${p}.teaser.chatBadge`),
        },
        sections: Object.fromEntries(SECTION_IDS.map((id) => [id, {
            jump: t(`${p}.sections.${id}.jump`),
            eyebrow: t(`${p}.sections.${id}.eyebrow`),
            title: t(`${p}.sections.${id}.title`),
            intro: t(`${p}.sections.${id}.intro`),
        }])) as DocsCharaStudioGuide['sections'],
        entries: ENTRY_SOURCES.map(({ id, icon, open }) => ({
            id,
            icon,
            title: t(`${p}.entries.${id}.title`),
            body: t(`${p}.entries.${id}.body`),
            open: open ? { label: t(open.labelKey), hash: open.hash } : undefined,
        })),
        templates: TEMPLATE_SOURCES.map(({ id, icon }) => ({
            id,
            icon,
            title: t(`${p}.templates.${id}.title`),
            detail: t(`${p}.templates.${id}.detail`),
            body: t(`${p}.templates.${id}.body`),
        })),
        actions: ACTION_SOURCES.map(({ id, icon, cost }) => ({
            id,
            icon,
            cost,
            title: t(`${p}.actions.${id}.title`),
            body: t(`${p}.actions.${id}.body`),
        })),
        limits: notes('limits', LIMIT_SOURCES),
        workflows: WORKFLOW_SOURCES.map(({ id, icon, tone, direction, where, stepCount }) => ({
            id,
            icon,
            tone,
            title: t(`${p}.workflows.${id}.title`),
            summary: t(`${p}.workflows.${id}.summary`),
            direction: direction ? t(`${p}.workflows.${id}.direction`) : undefined,
            where: where.map(([key, params]) => t(key, params ?? {})),
            steps: Array.from({ length: stepCount }, (_, idx) => t(`${p}.workflows.${id}.step${idx + 1}`)),
        })),
        rules: notes('rules', RULE_SOURCES),
    }
}

/** The header block: title, intro and where the studio lives. */
export function charaStudioHeaderSearchText(guide: DocsCharaStudioGuide): string {
    return foldDocsText([guide.title, guide.intro, guide.entryTitle, guide.entryBody, guide.entryNote].join(' '))
}

export function charaStudioEntrySearchText(entry: CharaStudioEntry): string {
    return foldDocsText([entry.title, entry.body, entry.open?.label ?? ''].join(' '))
}

export function charaStudioTemplateSearchText(template: CharaStudioTemplate): string {
    return foldDocsText([template.title, template.detail, template.body].join(' '))
}

export function charaStudioNoteSearchText(note: { title: string; body: string }): string {
    return foldDocsText([note.title, note.body].join(' '))
}

export function charaStudioWorkflowSearchText(workflow: CharaStudioWorkflow): string {
    return foldDocsText([workflow.title, workflow.summary, workflow.direction ?? '', ...workflow.where, ...workflow.steps].join(' '))
}

/** Every searchable Chara Studio entry (header, ways in, templates, actions, limits, workflows, rules). */
export function charaStudioSearchBlocks(guide: DocsCharaStudioGuide): string[] {
    return [
        charaStudioHeaderSearchText(guide),
        ...guide.entries.map(charaStudioEntrySearchText),
        ...guide.templates.map(charaStudioTemplateSearchText),
        ...guide.actions.map(charaStudioNoteSearchText),
        ...guide.limits.map(charaStudioNoteSearchText),
        ...guide.workflows.map(charaStudioWorkflowSearchText),
        ...guide.rules.map(charaStudioNoteSearchText),
    ]
}

/** Plain text summary lines used by `scripts/export-assistant-guide.mjs` for `mw_search_guide`. */
export function charaStudioExportLines(guide: DocsCharaStudioGuide): string[] {
    return [
        `${guide.entryTitle} — ${guide.entryBody} ${guide.entryNote}`,
        ...guide.entries.map((entry) => `${entry.title} — ${entry.body}`),
        ...guide.templates.map((template) => `${template.title} (${template.detail}) — ${template.body}`),
        ...guide.actions.map((action) => `${action.title} [${guide.labels[action.cost]}] — ${action.body}`),
        ...guide.limits.map((limit) => `${limit.title} — ${limit.body}`),
        ...guide.workflows.map((workflow) => {
            const direction = workflow.direction ? ` ${guide.labels.direction}: ${workflow.direction}` : ''
            return `${workflow.title} — ${workflow.summary}${direction} ${guide.labels.steps}: ${workflow.steps.join(' ')}`
        }),
        ...guide.rules.map((rule) => `${rule.title} — ${rule.body}`),
    ]
}
