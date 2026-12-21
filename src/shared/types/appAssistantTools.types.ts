export type AssistantSource = 'guide' | 'library' | 'lorebooks' | 'resources' | 'novels' | 'conversations'
export type AssistantContentKind = 'character' | 'persona' | 'world' | 'item' | 'adventure_template' | 'lorebook' | 'novel' | 'resource'
export interface AssistantContentRef { kind: AssistantContentKind; id: string }
export interface AssistantConversationRef {
    kind: 'assistant_chat' | 'character_chat' | 'group_chat' | 'adventure_session'
    id: string
}
export interface AssistantEditTarget { kind: Exclude<AssistantContentKind, 'novel' | 'resource'>; id: string | null }
export interface AssistantToolsets {
    guide_read: boolean; cards_read: boolean; cards_edit: boolean; lorebooks_read: boolean
    lorebooks_edit: boolean; resources_read: boolean; novels_read: boolean; conversations_read: boolean
}
export const TOOLSET_SOURCES: Record<keyof AssistantToolsets, AssistantSource> = {
    guide_read: 'guide',
    cards_read: 'library',
    cards_edit: 'library',
    lorebooks_read: 'lorebooks',
    lorebooks_edit: 'lorebooks',
    resources_read: 'resources',
    novels_read: 'novels',
    conversations_read: 'conversations',
}
export interface AppAssistantTools {
    version: 1; sources: AssistantSource[]; toolsets: AssistantToolsets
    mode: 'ask' | 'edit'; target: AssistantEditTarget | null; focus: AssistantContentRef[]
    novel_scope: { story_id: string; anchor_scene_id: string; reveal_policy: 'through_anchor' | 'author_analysis' } | null
    include_archived: boolean
}
export interface AppToolCapabilities {
    /** `enabled`: this server offers the assistant to this account. */
    version: 1; enabled: boolean; sources: AssistantSource[]
    cards_edit: boolean; lorebooks_edit: boolean; novels_edit: false
}
export interface AppToolPreferences { version: number; toolsets: AssistantToolsets }

/** MCP groups with no Assistant switch. Each stays off until the author shares it. */
export const MCP_ONLY_GROUPS = ['collections_read', 'collections_edit', 'collection_members_edit', 'resources_create', 'changes_accept'] as const
export type McpOnlyGroup = typeof MCP_ONLY_GROUPS[number]
export type McpGroup = keyof AssistantToolsets | McpOnlyGroup
/** Every MCP write stages a change that waits for the author's acceptance. resources_create only creates. */
export const MCP_EDIT_GROUPS = ['cards_edit', 'lorebooks_edit', 'collections_edit', 'collection_members_edit', 'resources_create'] as const
export type McpEditGroup = typeof MCP_EDIT_GROUPS[number]
/** Only the actions that stage a review. Listing, accepting and applying do not stage one. */
export const MCP_REVIEW_ACTIONS = {
    cards_edit: ['create', 'replace', 'patch', 'stage_image'],
    lorebooks_edit: ['propose'],
    collections_edit: ['create', 'update', 'delete'],
    collection_members_edit: ['add', 'remove', 'move'],
    resources_create: ['create'],
} as const satisfies Record<McpEditGroup, readonly string[]>
export type McpReviewAction = typeof MCP_REVIEW_ACTIONS[McpEditGroup][number]
export interface McpAccess {
    workspace_id: string
    version: number
    mixed: boolean
    groups: McpGroup[]
    novel_scope: AppAssistantTools['novel_scope']
}
export interface McpOperation {
    preparation_id: string
    title?: string
    group: McpEditGroup
    /** Older servers returned the group alone. Never guess patch vs. replace. */
    action?: McpReviewAction
    state: 'pending' | 'approved'
    target: AssistantEditTarget | { kind: 'collection'; id: string | null } | { kind: 'resource'; id: null }
    review_hash: string
    changes: Array<{ field?: string; op?: string; id?: string; title?: string; before: unknown; after: unknown }>
    /** After this time the change can no longer be accepted or applied. */
    expires_at?: string
    /** Who accepted (or rejected) it: the author here, or the connected app when allowed to. */
    decided_by?: 'author' | 'app'
}
export interface McpReviewNotice {
    workspace_id: string
    preparation_id: string
    group: McpEditGroup
    action: McpReviewAction
    target_type: McpOperation['target']['kind']
    change_count: number
}
export interface McpOperationPage {
    operations: McpOperation[]
    next_cursor: string | null
}
export interface AppEvidence {
    id: string; ref: AssistantContentRef | AssistantConversationRef | { kind: 'guide'; id: string }; title: string
    text: string; revision: string; href: string; basis: string
    section?: string; start?: number; end?: number
    message_role?: 'user' | 'assistant'
    sequence?: number
}
export interface AppContentMap {
    ref: AssistantContentRef; view: string; snapshot: string
    nodes: Array<{ id: string; kind: string; label: string; href?: string; basis?: string; snapshot_hash?: string }>
    edges: Array<{ source: string; target: string; relation: string; basis: string }>
    coverage: { complete: boolean; returned: number; considered: number }
    next_cursor: string | null; note?: string
}
/** A card a run saved. A lorebook is saved only by applying its reviewed proposal, never by a run. */
export interface AppActionReceipt {
    action_id: string; type: 'replace_card' | 'patch_card'
    ref: AssistantContentRef; title: string; revision: string; content_hash: string
    fields: string[]; status: 'committed'; href: string
}
export interface AppAssistantRun {
    schema_version: 1; request_id: string; answer: string; sources: AssistantSource[]
    evidence: AppEvidence[]; maps: AppContentMap[]; actions: AppActionReceipt[]
    studio?: import('./characterVisual.types').StudioProposal
    steps: Array<{ tool: string; response: string }>; coverage: { complete: boolean; history_omitted?: number }
}
export interface AppContentHit { ref: AssistantContentRef; title: string; description: string | null; revision: string; href: string; match: string }
export interface AppContentPage {
    items: AppContentHit[]
    coverage: { complete: boolean; returned: number; considered: number }
    next_cursor: string | null
}
export type AppReadTool = 'mw_search_guide' | 'mw_search_content' | 'mw_read_card' | 'mw_get_content' | 'mw_map_content'
    | 'mw_search_conversations' | 'mw_read_conversation' | 'mw_search_novels'
export const DEFAULT_ASSISTANT_TOOLS: AppAssistantTools = {
    version: 1, sources: [], mode: 'ask', target: null, focus: [], novel_scope: null, include_archived: false,
    toolsets: { guide_read: true, cards_read: true, cards_edit: false, lorebooks_read: true, lorebooks_edit: false, resources_read: false, novels_read: true, conversations_read: false },
}
