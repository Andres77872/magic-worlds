import { MCP_EDIT_GROUPS, TOOLSET_SOURCES, type AppAssistantTools, type AppReadTool, type AppToolCapabilities, type AssistantToolsets, type McpEditGroup, type McpGroup } from '@/shared/types/appAssistantTools.types'

export type ToolGroup = keyof AssistantToolsets

// The app catalog spans the whole turn. The server offers document tools only
// after mw_prepare_edit. app_reply belongs to the turn, never to a switch.
const contentReads = ['mw_search_content', 'mw_get_content', 'mw_map_content'] as const
const reads = {
    guide_read: ['mw_search_guide'],
    cards_read: ['mw_search_content', 'mw_read_card', 'mw_map_content'],
    lorebooks_read: contentReads,
    resources_read: contentReads,
    novels_read: [...contentReads, 'mw_search_novels'],
    conversations_read: ['mw_search_conversations', 'mw_read_conversation'],
} as const satisfies Record<Extract<ToolGroup, `${string}_read`>, readonly AppReadTool[]>

const tools = {
    ...reads,
    cards_edit: ['mw_prepare_edit', 'mw_replace_card', 'mw_patch_card', 'mw_no_card_change'],
    lorebooks_edit: ['mw_prepare_edit', 'mw_propose_lorebook', 'mw_no_lorebook_change'],
} as const satisfies Record<ToolGroup, readonly string[]>

export function groupAvailable(group: ToolGroup, policy: AppAssistantTools, capabilities: AppToolCapabilities | null) {
    const source = TOOLSET_SOURCES[group]
    if (!capabilities?.enabled || !capabilities.sources.includes(source) || !policy.sources.includes(source)) return false
    if (group === 'cards_edit') return policy.toolsets.cards_read && capabilities.cards_edit
    if (group === 'lorebooks_edit') return policy.toolsets.lorebooks_read && capabilities.lorebooks_edit
    return true
}

/** A turn may narrow the saved permissions without changing the workspace preferences. */
export function turnPolicy(policy: AppAssistantTools, capabilities: AppToolCapabilities | null): AppAssistantTools {
    const cards_edit = policy.toolsets.cards_edit && groupAvailable('cards_edit', policy, capabilities)
    const lorebooks_edit = policy.toolsets.lorebooks_edit && groupAvailable('lorebooks_edit', policy, capabilities)
    return {
        ...policy,
        toolsets: { ...policy.toolsets, cards_edit, lorebooks_edit },
        mode: cards_edit || lorebooks_edit ? 'edit' : 'ask',
        target: null,
    }
}

export function appGroupTools(group: ToolGroup, policy: AppAssistantTools, available: boolean) {
    const enabled = available && policy.toolsets[group]
    return tools[group].map(name => ({ name, enabled }))
}

// MCP exposes one tool per group, independent of this chat's source filters.
const contentActions = ['context', 'search', 'read', 'map']
const editActions = ['context', 'prepare', 'list', 'review', 'status', 'apply', 'cancel']
export const MCP_ACTIONS = {
    guide_read: ['context', 'search'],
    cards_read: [...contentActions, 'studio'],
    cards_edit: [...editActions, 'create', 'replace', 'patch', 'stage_image'],
    lorebooks_read: contentActions,
    lorebooks_edit: [...editActions, 'propose'],
    resources_read: contentActions,
    novels_read: contentActions,
    conversations_read: ['context', 'search', 'read'],
    collections_read: ['context', 'search', 'read'],
    collections_edit: ['context', 'create', 'update', 'delete', 'list', 'status', 'apply', 'cancel'],
    collection_members_edit: ['context', 'add', 'remove', 'move', 'list', 'status', 'apply', 'cancel'],
    // Creating only: no action edits or deletes a saved resource.
    resources_create: ['context', 'create', 'list', 'status', 'apply', 'cancel'],
    changes_accept: ['context', 'list', 'accept'],
} satisfies Record<McpGroup, readonly string[]>

/** What each MCP group needs shared first. Removing a group also removes what depends on it. */
export const MCP_REQUIRES: Partial<Record<McpGroup, McpGroup>> = {
    cards_edit: 'cards_read', lorebooks_edit: 'lorebooks_read', collections_read: 'cards_read',
    collections_edit: 'collections_read', collection_members_edit: 'collections_read',
    resources_create: 'resources_read',
}

/** The copy key of what a staged change does. Creating a collection or a resource is not creating a card. */
export function mcpIntentKey(group: McpEditGroup | undefined, action: string | undefined): string {
    if (action === 'create' && group === 'collections_edit') return 'createCollection'
    if (action === 'create' && group === 'resources_create') return 'createResource'
    return action ?? 'edit'
}

export const isMcpEditGroup = (group: McpGroup): group is typeof MCP_EDIT_GROUPS[number] =>
    (MCP_EDIT_GROUPS as readonly string[]).includes(group)

/** Whether a group's dependency is shared. Accepting changes needs at least one edit group. */
export function mcpDependencyMet(group: McpGroup, groups: readonly McpGroup[]): boolean {
    if (group === 'changes_accept') return groups.some(isMcpEditGroup)
    const requires = MCP_REQUIRES[group]
    return !requires || groups.includes(requires)
}

export function withoutMcpGroup(groups: readonly McpGroup[], removed: McpGroup): McpGroup[] {
    const kept = groups.filter(group => group !== removed)
    const orphan = kept.find(group => !mcpDependencyMet(group, kept))
    return orphan ? withoutMcpGroup(kept, orphan) : kept
}
