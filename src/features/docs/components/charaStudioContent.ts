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
    MapPin,
    MessageCircle,
    MessagesSquare,
    PanelLeft,
    Pencil,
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
import { maraArtwork, type MaraArtworkId } from '@/features/charaStudio/maraArtwork'
import { canvasRatio, preset } from '@/features/charaStudio/studioModel'
import { IMAGE_UPLOAD_MAX_BYTES } from '@/shared/imageAssets'
import { VISUAL_KINDS, type VisualKind } from '@/shared/types/characterVisual.types'
import { defaultViewLabels } from '@/shared/visualReferences'
import { MCP_ADDRESS } from './mcpContent'
import { foldDocsText } from './docsQuery'

/** The Guide section that summarizes the studio. `chara-studio` is the Roadmap initiative's anchor. */
export const CHARA_STUDIO_SECTION_ID = 'character-images'

/** In-view anchors. The Roadmap owns the `chara-studio-*` ids for its initiative panel, so these use `studio-*`. */
export const CHARA_STUDIO_ANCHORS = {
    start: 'studio-start',
    examples: 'studio-mara',
    layouts: 'studio-layouts',
    skill: 'studio-skill',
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

export type CharaStudioTemplate = ReturnType<typeof getTemplate>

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
    note?: string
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
    assistantNote?: string
    jump: string
    openGuide: string
    showMatches: string
    emptyTitle: string
    emptyBody: string
    labels: {
        copyDirection: string
        copyDescription: string
        copied: string
        copyFailed: string
        direction: string
        steps: string
        where: string
        download: string
        downloadAll: string
        green: string
        blue: string
        single: string
        send: string
        copyRequest: string
        includeMara: string
        externalPrompt: string
        copyPrompt: string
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
    examples: ReturnType<typeof getExamples>
    layouts: ReturnType<typeof getLayoutHelp>
    templates: CharaStudioTemplate[]
    bluePortrait: CharaStudioTemplate
    skill: ReturnType<typeof getStudioSkill>
    actions: CharaStudioAction[]
    limits: CharaStudioNote[]
    workflows: CharaStudioWorkflow[]
    rules: CharaStudioNote[]
}

export const STUDIO_SECTION_IDS = Object.keys(CHARA_STUDIO_ANCHORS) as CharaStudioSectionId[]

/** `open` names the studio control whose label the button reuses. */
const ENTRY_SOURCES: readonly { id: string; icon: LucideIcon; open?: { labelKey: string; hash?: string } }[] = [
    { id: 'sidebar', icon: PanelLeft, open: { labelKey: 'charaStudio.open' } },
    { id: 'editor', icon: SquarePen },
    { id: 'newCharacter', icon: UserPlus, open: { labelKey: 'charaStudio.new', hash: charaStudioHash() } },
    { id: 'guided', icon: MessagesSquare, open: { labelKey: 'charaStudio.guided', hash: charaStudioHash(null, true) } },
]

// The walkthrough teaches five actions. The picker below covers every Studio template.
const WALKTHROUGH = ['portrait', 'body', 'blue', 'expressions', 'poses'] as const

function getExamples(t: TFunction) {
    const p = 'docs.charaStudioGuide.examples'
    return {
        descriptionLabel: t('creation.character.fieldsForm.descriptionLabel'),
        description: t(`${p}.description`),
        images: WALKTHROUGH.map((id) => ({
            id,
            ...getMaraImage(id, t),
            title: t(`${p}.${id}.title`),
            body: t(`${p}.${id}.body`),
        })),
        editFace: t(`${p}.editFace`),
        editPrompt: t('charaStudio.smilePrompt'),
        chat: t(`${p}.chat`),
        message: t(`${p}.message`),
    }
}

function getLayoutHelp(t: TFunction) {
    const p = 'docs.charaStudioGuide.layouts'
    return {
        bundle: t(`${p}.bundle`),
        adapt: t(`${p}.adapt`),
        upload: t(`${p}.upload`, { max: IMAGE_UPLOAD_MAX_BYTES / (1024 * 1024) }),
        review: t(`${p}.review`),
    }
}

function templateOrder(id: VisualKind, t: TFunction): string[] {
    if (id === 'angles') return ['front', 'threeQuarter', 'profile', 'rear'].map(view => t('charaStudio.' + view))
    if (id === 'outfits') return ['everyday', 'travel', 'formal'].map(outfit => t('docs.charaStudioGuide.templates.outfits.' + outfit))
    return defaultViewLabels(id, t)
}

/** The download, overlay and generation instructions use the same whole-canvas preset. */
function getMaraImage(art: MaraArtworkId, t: TFunction) {
    const image = maraArtwork(art)
    const slot = preset(image.kind, t)
    const ratio = canvasRatio(slot)
    const [width, height] = ratio === '16:9' ? [1920, 1080] : [1200, 1600]
    return {
        ...image, width, height, ratio, columns: slot.columns, rows: slot.rows, title: slot.label,
        alt: t(`docs.charaStudioGuide.examples.${art}.alt`),
    }
}

function getTemplate(art: MaraArtworkId, t: TFunction) {
    const p = 'docs.charaStudioGuide'
    const image = getMaraImage(art, t)
    const { kind: id, ratio, columns, rows, filename, width, height } = image
    const size = `${width} × ${height}`
    const sheet = columns * rows > 1
    const order = templateOrder(id, t)
    const canvas = t(`${p}.layouts.canvas`, { ratio, size })
    const composition = [
        sheet ? t(`${p}.layouts.sheet`, { columns, rows, order: order.join(', ') }) : t(`${p}.layouts.single`),
        sheet && id !== 'expressions' && t(`${p}.layouts.figures`),
        t(`${p}.templates.${id}.direction`),
    ].filter(Boolean).join(' ')
    const example = id === 'expressions' ? '' : ' ' + t(`${p}.templates.${id}.${art === 'blue' ? 'blue' : 'example'}`)
    const request = [
        t(`${p}.layouts.attach`, { filename, template: id }),
        sheet && t(`${p}.layouts.labels`, { order: `[${order.map(label => JSON.stringify(label)).join(', ')}]` }),
        t(`${p}.layouts.pending`),
    ].filter(Boolean).join(' ')
    return {
        ...image, id: art, order, request,
        composition: sheet ? t(`${p}.layouts.composition`, { width: width / columns, height: height / rows }) : '',
        body: t(`${p}.templates.${id}.body`),
        prompt: [canvas, t(`${p}.layouts.identity`), composition + example].join('\n'),
        referencePrompt: [canvas, t(`${p}.layouts.reference`), composition].join('\n'),
    }
}

function getStudioSkill(t: TFunction, attach: string) {
    const p = 'docs.charaStudioGuide.skill'
    return {
        name: 'magic-worlds-chara-studio',
        address: MCP_ADDRESS,
        download: t(`${p}.download`),
        source: t(`${p}.source`),
        copy: t(`${p}.copy`),
        copyAddress: t('docs.guides.mcp.copy'),
        connect: t('docs.mcpGuide.sections.clients.jump'),
        help: t(`${p}.help`),
        helpUrl: t(`${p}.helpUrl`),
        setup: t(`${p}.setup`),
        try: t(`${p}.try`),
        files: t(`${p}.files`),
        existing: t(`${p}.existing`),
        sample: t(`${p}.sample`),
        limit: t(`${p}.limit`),
        attach,
        install: t(`${p}.install`),
        other: t(`${p}.other`),
        permissions: t(`${p}.permissions`),
        card: t(`${p}.card`),
        image: t(`${p}.image`),
        transfer: t(`${p}.transfer`),
        formats: t(`${p}.formats`),
        prompt: t(`${p}.prompt`),
        resume: t(`${p}.resume`),
    }
}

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
    { id: 'chat', icon: MessageCircle, tone: 'ember', direction: false, where: [['charaStudio.test'], ['charaStudio.openChat']], stepCount: 5 },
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
    { id: 'manual', icon: Image },
    { id: 'sent', icon: Send },
    { id: 'price', icon: Coins },
    { id: 'free', icon: Columns2 },
    { id: 'billing', icon: Receipt },
    { id: 'ownKey', icon: KeyRound },
]

export function getCharaStudioContent(t: TFunction, assistantNote?: string): DocsCharaStudioGuide {
    const p = 'docs.charaStudioGuide'
    const templates = VISUAL_KINDS.map(id => getTemplate(id, t))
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
        assistantNote,
        jump: t(`${p}.jump`),
        openGuide: t(`${p}.openGuide`),
        showMatches: t(`${p}.showMatches`),
        emptyTitle: t(`${p}.emptyTitle`),
        emptyBody: t(`${p}.emptyBody`),
        labels: {
            copyDirection: t(`${p}.labels.copyDirection`),
            copyDescription: t(`${p}.labels.copyDescription`),
            copied: t(`${p}.labels.copied`),
            copyFailed: t(`${p}.labels.copyFailed`),
            direction: t(`${p}.labels.direction`),
            steps: t(`${p}.labels.steps`),
            where: t(`${p}.labels.where`),
            download: t(`${p}.labels.download`),
            downloadAll: t(`${p}.labels.downloadAll`),
            green: t(`${p}.labels.green`),
            blue: t(`${p}.labels.blue`),
            single: t('charaStudio.single'),
            send: t(`${p}.labels.send`),
            copyRequest: t(`${p}.labels.copyRequest`),
            includeMara: t(`${p}.labels.includeMara`),
            externalPrompt: t(`${p}.labels.externalPrompt`),
            copyPrompt: t('docs.mcpGuide.labels.copyPrompt'),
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
        sections: Object.fromEntries(STUDIO_SECTION_IDS.map((id) => [id, {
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
        examples: getExamples(t),
        layouts: getLayoutHelp(t),
        templates,
        bluePortrait: getTemplate('blue', t),
        skill: getStudioSkill(t, templates.find(template => template.id === 'portrait')!.request),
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
            note: id === 'assistant' ? assistantNote : undefined,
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
    const { id, title, ratio, columns, rows, body, prompt, referencePrompt, request, composition } = template
    return foldDocsText(['layouts', 'prompts', id, title, ratio, `${columns} × ${rows}`, `${columns}×${rows}`,
        `${columns}x${rows}`, `${columns} x ${rows}`, body, composition, prompt, referencePrompt, request].join(' '))
}

/** Keep the illustrated exercise, common layout notes and installation steps intact during a search. */
function charaStudioTopicLines(guide: DocsCharaStudioGuide, topic: 'examples' | 'layouts' | 'skill'): string[] {
    const { title, intro } = guide.sections[topic]
    const heading = `${title} — ${intro}`
    if (topic === 'examples') return [
        heading,
        `${guide.examples.descriptionLabel} — ${guide.examples.description}`,
        ...guide.examples.images.map((image) => `${image.title} (${image.filename}) — ${image.body}`),
        guide.examples.editFace, guide.examples.editPrompt, guide.examples.chat, guide.examples.message,
    ]
    if (topic === 'layouts') return [heading, ...Object.values(guide.layouts)]
    const skill = guide.skill
    return [heading, skill.name, skill.setup, skill.install, skill.other, skill.permissions, skill.address,
        skill.try, skill.prompt, skill.card, skill.resume, skill.image, skill.existing, skill.sample, skill.attach, skill.files, skill.transfer, skill.formats, skill.limit]
}

export function charaStudioTopicSearchText(guide: DocsCharaStudioGuide, topic: 'examples' | 'layouts' | 'skill'): string {
    const section = guide.sections[topic]
    return foldDocsText([section.jump, section.eyebrow, topic === 'skill' ? guide.assistantNote : '', ...charaStudioTopicLines(guide, topic)].join(' '))
}

export function charaStudioNoteSearchText(note: { title: string; body: string }): string {
    return foldDocsText([note.title, note.body].join(' '))
}

export function charaStudioWorkflowSearchText(workflow: CharaStudioWorkflow): string {
    return foldDocsText([workflow.title, workflow.summary, workflow.note, workflow.direction ?? '', ...workflow.where, ...workflow.steps].join(' '))
}

/** Every searchable Chara Studio entry (header, ways in, templates, actions, limits, workflows, rules). */
export function charaStudioSearchBlocks(guide: DocsCharaStudioGuide): string[] {
    return [
        charaStudioHeaderSearchText(guide),
        ...guide.entries.map(charaStudioEntrySearchText),
        charaStudioTopicSearchText(guide, 'examples'),
        charaStudioTopicSearchText(guide, 'layouts'),
        ...[...guide.templates, guide.bluePortrait].map(charaStudioTemplateSearchText),
        charaStudioTopicSearchText(guide, 'skill'),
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
        ...charaStudioTopicLines(guide, 'examples'),
        ...charaStudioTopicLines(guide, 'layouts'),
        ...[...guide.templates, guide.bluePortrait].map((template) =>
            `${template.title} (${template.kind}, ${template.ratio}, ${template.columns} × ${template.rows}) — ${template.body} ${template.composition} ${template.prompt} ${template.request}`),
        ...charaStudioTopicLines(guide, 'skill'),
        ...guide.actions.map((action) => `${action.title} [${guide.labels[action.cost]}] — ${action.body}`),
        ...guide.limits.map((limit) => `${limit.title} — ${limit.body}`),
        ...guide.workflows.map((workflow) => {
            const direction = workflow.direction ? ` ${guide.labels.direction}: ${workflow.direction}` : ''
            return `${workflow.title} — ${workflow.summary}${direction} ${guide.labels.steps}: ${workflow.steps.join(' ')}`
        }),
        ...guide.rules.map((rule) => `${rule.title} — ${rule.body}`),
    ]
}
