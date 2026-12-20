/**
 * Dedicated MCP connector documentation model for the Docs "MCP" view
 * (`#/docs?view=mcp`) and the compact teaser inside the Guide (`#/docs?section=mcp`).
 *
 * Mirrors the real backend catalog (`magic-worlds-api/src/services/assistant_mcp/tools.py`):
 * 12 tool groups (7 read-only, 4 write groups whose changes wait for the author, 1 opt-in group that accepts
 * the app's own changes), explicit limits,
 * client connection walkthroughs (Claude, Codex/ChatGPT, Gemini) and example workflows.
 */
import type { TFunction } from 'i18next'
import type { LucideIcon } from 'lucide-react'
import {
    BadgeCheck,
    BookOpen,
    BookOpenText,
    Bot,
    Compass,
    FileText,
    FolderInput,
    FolderOpen,
    FolderPlus,
    Link2,
    Map,
    MessageCircle,
    Monitor,
    Pencil,
    Plug,
    ShieldCheck,
    Sparkles,
    Swords,
    Terminal,
    Users,
} from 'lucide-react'
import { isFeatureEnabled } from '@/shared/featureFlags'
import { foldDocsText } from './docsQuery'
import type { DocsAccess } from './roadmapContent'

// The connector is reached from the other app, even when Docs runs on localhost.
export const MCP_ADDRESS = 'https://api-magic-worlds.arz.ai/mcp'

export const MCP_ANCHORS = {
    clients: 'mcp-clients',
    capabilities: 'mcp-capabilities',
    workflows: 'mcp-workflows',
    safety: 'mcp-safety',
} as const

/** `edit` stages changes the author accepts; `accept` lets the app accept its own, and is off until shared. */
export type McpCapabilityKind = 'read' | 'edit' | 'accept'

export interface McpClientGuide {
    id: string
    icon: LucideIcon
    title: string
    badge: string
    body: string
    command: string
}

export interface McpCapability {
    id: string
    kind: McpCapabilityKind
    defaultOn: boolean
    icon: LucideIcon
    title: string
    tool: string
    body: string
}

export interface McpLimit {
    id: string
    icon: LucideIcon
    title: string
    body: string
}

export interface McpWorkflow {
    id: string
    icon: LucideIcon
    tone: 'ember' | 'arcane'
    title: string
    summary: string
    prompt: string
    requires: string[]
    steps: string[]
}

export interface McpSafetyItem {
    id: string
    icon: LucideIcon
    title: string
    body: string
}

export interface DocsMcpGuide {
    eyebrow: string
    title: string
    intro: string
    note?: string
    addressTitle: string
    address: string
    addressNote: string
    copy: string
    copied: string
    copyFailed: string
    jump: string
    openGuide: string
    showMatches: string
    openAssistant: string
    emptyTitle: string
    emptyBody: string
    labels: {
        defaultOn: string
        optIn: string
        readOnly: string
        reviewedWrite: string
        acceptWrite: string
        copyCommand: string
        copyPrompt: string
        copied: string
        copyFailed: string
        prompt: string
        steps: string
        requires: string
        readGroup: string
        editGroup: string
        limitsGroup: string
    }
    teaser: {
        summary: string
        clientsBadge: string
        readBadge: string
        editBadge: string
    }
    sections: {
        clients: { jump: string; eyebrow: string; title: string; intro: string }
        capabilities: { jump: string; eyebrow: string; title: string; intro: string }
        workflows: { jump: string; eyebrow: string; title: string; intro: string }
        safety: { jump: string; eyebrow: string; title: string; intro: string }
    }
    firstStep: { title: string; body: string }
    clients: McpClientGuide[]
    capabilities: McpCapability[]
    limits: McpLimit[]
    workflows: McpWorkflow[]
    safety: McpSafetyItem[]
}

const CLIENT_SOURCES: readonly { id: string; icon: LucideIcon }[] = [
    { id: 'claude', icon: Bot },
    { id: 'codex', icon: Plug },
    { id: 'gemini', icon: Terminal },
]

const CAPABILITY_SOURCES: readonly { id: string; kind: McpCapabilityKind; defaultOn: boolean; icon: LucideIcon }[] = [
    { id: 'guideRead', kind: 'read', defaultOn: true, icon: Compass },
    { id: 'cardsRead', kind: 'read', defaultOn: true, icon: Users },
    { id: 'lorebooksRead', kind: 'read', defaultOn: true, icon: BookOpen },
    { id: 'novelsRead', kind: 'read', defaultOn: true, icon: BookOpenText },
    { id: 'resourcesRead', kind: 'read', defaultOn: false, icon: FileText },
    { id: 'conversationsRead', kind: 'read', defaultOn: false, icon: MessageCircle },
    { id: 'cardsEdit', kind: 'edit', defaultOn: false, icon: Pencil },
    { id: 'lorebooksEdit', kind: 'edit', defaultOn: false, icon: Sparkles },
    { id: 'collectionsRead', kind: 'read', defaultOn: false, icon: FolderOpen },
    { id: 'collectionsEdit', kind: 'edit', defaultOn: false, icon: FolderPlus },
    { id: 'collectionMembersEdit', kind: 'edit', defaultOn: false, icon: FolderInput },
    { id: 'changesAccept', kind: 'accept', defaultOn: false, icon: BadgeCheck },
]

const LIMIT_SOURCES: readonly { id: string; icon: LucideIcon }[] = [
    { id: 'readOnlyContent', icon: BookOpenText },
    { id: 'singleWorkspace', icon: FolderOpen },
    { id: 'noMediaOrModels', icon: Monitor },
    { id: 'humanApproval', icon: ShieldCheck },
]

const WORKFLOW_SOURCES: readonly {
    id: string
    icon: LucideIcon
    tone: 'ember' | 'arcane'
    requires: readonly string[]
    stepCount: number
}[] = [
    { id: 'createCard', icon: Users, tone: 'arcane', requires: ['cards_read', 'cards_edit'], stepCount: 4 },
    { id: 'editCardDraft', icon: Pencil, tone: 'arcane', requires: ['cards_read', 'cards_edit'], stepCount: 3 },
    { id: 'auditLorebook', icon: BookOpen, tone: 'arcane', requires: ['cards_read', 'lorebooks_read', 'lorebooks_edit'], stepCount: 4 },
    { id: 'novelContinuity', icon: BookOpenText, tone: 'ember', requires: ['novels_read', 'conversations_read', 'lorebooks_read'], stepCount: 3 },
    { id: 'buildAdventure', icon: Swords, tone: 'ember', requires: ['cards_read', 'cards_edit'], stepCount: 3 },
    { id: 'mapLibrary', icon: Map, tone: 'ember', requires: ['cards_read', 'lorebooks_read', 'novels_read'], stepCount: 3 },
    { id: 'organizeLibrary', icon: FolderInput, tone: 'arcane', requires: ['cards_read', 'collections_read', 'collections_edit', 'collection_members_edit'], stepCount: 3 },
]

const SAFETY_SOURCES: readonly { id: string; icon: LucideIcon }[] = [
    { id: 'whereToManage', icon: ShieldCheck },
    { id: 'inheritance', icon: Link2 },
    { id: 'reviewFlow', icon: Pencil },
    { id: 'conflicts', icon: FolderOpen },
]

function mcpAvailabilityNote(t: TFunction, accountAccess: DocsAccess): string | undefined {
    if (accountAccess === 'known' && isFeatureEnabled('appAssistant')) return undefined
    const features = t('docs.availability.features.appAssistant')
    return t(`docs.availability.${accountAccess === 'known' ? 'disabled' : accountAccess}`, { features })
}

export function getMcpContent(t: TFunction, accountAccess: DocsAccess = 'known'): DocsMcpGuide {
    const p = 'docs.mcpGuide'
    return {
        eyebrow: t(`${p}.eyebrow`),
        title: t(`${p}.title`),
        intro: t(`${p}.intro`),
        note: mcpAvailabilityNote(t, accountAccess),
        addressTitle: t('docs.guides.mcp.address'),
        address: MCP_ADDRESS,
        addressNote: t(`${p}.addressNote`),
        copy: t('docs.guides.mcp.copy'),
        copied: t('docs.guides.mcp.copied'),
        copyFailed: t('docs.guides.mcp.copyFailed'),
        jump: t(`${p}.jump`),
        openGuide: t(`${p}.openGuide`),
        showMatches: t(`${p}.showMatches`),
        openAssistant: t(`${p}.openAssistant`),
        emptyTitle: t(`${p}.emptyTitle`),
        emptyBody: t(`${p}.emptyBody`),
        labels: {
            defaultOn: t(`${p}.labels.defaultOn`),
            optIn: t(`${p}.labels.optIn`),
            readOnly: t(`${p}.labels.readOnly`),
            reviewedWrite: t(`${p}.labels.reviewedWrite`),
            acceptWrite: t(`${p}.labels.acceptWrite`),
            copyCommand: t(`${p}.labels.copyCommand`),
            copyPrompt: t(`${p}.labels.copyPrompt`),
            copied: t(`${p}.labels.copied`),
            copyFailed: t(`${p}.labels.copyFailed`),
            prompt: t(`${p}.labels.prompt`),
            steps: t(`${p}.labels.steps`),
            requires: t(`${p}.labels.requires`),
            readGroup: t(`${p}.labels.readGroup`),
            editGroup: t(`${p}.labels.editGroup`),
            limitsGroup: t(`${p}.labels.limitsGroup`),
        },
        teaser: {
            summary: t(`${p}.teaser.summary`),
            clientsBadge: t(`${p}.teaser.clientsBadge`),
            readBadge: t(`${p}.teaser.readBadge`),
            editBadge: t(`${p}.teaser.editBadge`),
        },
        sections: {
            clients: {
                jump: t(`${p}.sections.clients.jump`),
                eyebrow: t(`${p}.sections.clients.eyebrow`),
                title: t(`${p}.sections.clients.title`),
                intro: t(`${p}.sections.clients.intro`),
            },
            capabilities: {
                jump: t(`${p}.sections.capabilities.jump`),
                eyebrow: t(`${p}.sections.capabilities.eyebrow`),
                title: t(`${p}.sections.capabilities.title`),
                intro: t(`${p}.sections.capabilities.intro`),
            },
            workflows: {
                jump: t(`${p}.sections.workflows.jump`),
                eyebrow: t(`${p}.sections.workflows.eyebrow`),
                title: t(`${p}.sections.workflows.title`),
                intro: t(`${p}.sections.workflows.intro`),
            },
            safety: {
                jump: t(`${p}.sections.safety.jump`),
                eyebrow: t(`${p}.sections.safety.eyebrow`),
                title: t(`${p}.sections.safety.title`),
                intro: t(`${p}.sections.safety.intro`),
            },
        },
        firstStep: {
            title: t(`${p}.firstStep.title`),
            body: t(`${p}.firstStep.body`),
        },
        clients: CLIENT_SOURCES.map(({ id, icon }) => ({
            id,
            icon,
            title: t(`${p}.clients.${id}.title`),
            badge: t(`${p}.clients.${id}.badge`),
            body: t(`${p}.clients.${id}.body`),
            command: t(`${p}.clients.${id}.command`),
        })),
        capabilities: CAPABILITY_SOURCES.map(({ id, kind, defaultOn, icon }) => ({
            id,
            kind,
            defaultOn,
            icon,
            title: t(`${p}.capabilities.${id}.title`),
            tool: t(`${p}.capabilities.${id}.tool`),
            body: t(`${p}.capabilities.${id}.body`),
        })),
        limits: LIMIT_SOURCES.map(({ id, icon }) => ({
            id,
            icon,
            title: t(`${p}.limits.${id}.title`),
            body: t(`${p}.limits.${id}.body`),
        })),
        workflows: WORKFLOW_SOURCES.map(({ id, icon, tone, requires, stepCount }) => ({
            id,
            icon,
            tone,
            title: t(`${p}.workflows.${id}.title`),
            summary: t(`${p}.workflows.${id}.summary`),
            prompt: t(`${p}.workflows.${id}.prompt`),
            requires: requires.map((key) => t(`appAssistantTools.${key}`)),
            steps: Array.from({ length: stepCount }, (_, idx) => t(`${p}.workflows.${id}.step${idx + 1}`)),
        })),
        safety: SAFETY_SOURCES.map(({ id, icon }) => ({
            id,
            icon,
            title: t(`${p}.safety.${id}.title`),
            body: t(`${p}.safety.${id}.body`),
        })),
    }
}

export function mcpClientSearchText(client: McpClientGuide): string {
    return foldDocsText([client.title, client.badge, client.body, client.command].join(' '))
}

export function mcpCapabilitySearchText(cap: McpCapability): string {
    return foldDocsText([cap.title, cap.tool, cap.body].join(' '))
}

export function mcpLimitSearchText(limit: McpLimit): string {
    return foldDocsText([limit.title, limit.body].join(' '))
}

export function mcpWorkflowSearchText(workflow: McpWorkflow): string {
    return foldDocsText([workflow.title, workflow.summary, workflow.prompt, ...workflow.requires, ...workflow.steps].join(' '))
}

export function mcpSafetySearchText(item: McpSafetyItem): string {
    return foldDocsText([item.title, item.body].join(' '))
}

/** Every searchable MCP entry (header/address, clients, capabilities, limits, workflows, safety). */
export function mcpSearchBlocks(mcp: DocsMcpGuide): string[] {
    return [
        foldDocsText([mcp.title, mcp.intro, mcp.addressTitle, mcp.address, mcp.addressNote, mcp.firstStep.title, mcp.firstStep.body].join(' ')),
        ...mcp.clients.map(mcpClientSearchText),
        ...mcp.capabilities.map(mcpCapabilitySearchText),
        ...mcp.limits.map(mcpLimitSearchText),
        ...mcp.workflows.map(mcpWorkflowSearchText),
        ...mcp.safety.map(mcpSafetySearchText),
    ]
}

/** Plain text summary lines used by `scripts/export-assistant-guide.mjs` for `mw_search_guide`. */
export function mcpExportLines(mcp: DocsMcpGuide): string[] {
    return [
        `${mcp.addressTitle} — ${mcp.address} (${mcp.addressNote})`,
        `${mcp.firstStep.title} — ${mcp.firstStep.body}`,
        ...mcp.clients.map((c) => `${c.title} (${c.badge}) — ${c.body} Command: ${c.command}`),
        ...mcp.capabilities.map((c) => `${c.title} [${c.tool}] — ${c.body}`),
        ...mcp.limits.map((l) => `${l.title} — ${l.body}`),
        ...mcp.workflows.map((w) => `${w.title} — ${w.summary} Prompt: ${w.prompt} Steps: ${w.steps.join(' ')}`),
        ...mcp.safety.map((s) => `${s.title} — ${s.body}`),
    ]
}
