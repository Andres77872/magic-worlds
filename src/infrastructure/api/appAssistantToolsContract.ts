import type { AppActionReceipt, AppAssistantRun, AppContentHit, AppContentMap, AppContentPage, AppEvidence, AppToolCapabilities, AppToolPreferences, AssistantContentRef, AssistantConversationRef } from '@/shared/types/appAssistantTools.types'

import { MCP_ONLY_GROUPS, MCP_REVIEW_ACTIONS, type McpAccess, type McpEditGroup, type McpOperation, type McpReviewNotice } from '@/shared/types/appAssistantTools.types'
import { isVisualSuggestion } from './characterVisualContract'
import { isWorkspaceUuid } from './workspaceContract'
import { VISUAL_KINDS, type VisualKind } from '@/shared/types/characterVisual.types'

const object = (v: unknown): v is Record<string, unknown> => !!v && typeof v === 'object' && !Array.isArray(v)
/**
 * A server-built field (title, id, page of evidence) with the size the server gives it.
 * Lengths are code points, as the server counts them: an emoji is one character, not two.
 */
const text = (v: unknown, max: number): v is string => typeof v === 'string'
    && (v.length <= max || v.length <= max * 2 && Array.from(v).length <= max)
/** What the model wrote (an answer, a step's reply): no length limit. */
const prose = (v: unknown): v is string => typeof v === 'string'
const hash = (v: unknown): v is string => typeof v === 'string' && /^[a-f0-9]{64}$/.test(v)
const id = (v: unknown): v is string => typeof v === 'string' && /^[A-Za-z0-9][A-Za-z0-9_-]{0,63}$/.test(v)
const uuid = (v: unknown): v is string => typeof v === 'string' && /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i.test(v)
const kinds = ['character','persona','world','item','adventure_template','lorebook','novel','resource']
const sources = ['guide','library','lorebooks','resources','novels','conversations']
const conversationKinds = ['assistant_chat', 'character_chat', 'group_chat', 'adventure_session']
const toolsets = ['cards_edit', 'cards_read', 'conversations_read', 'guide_read', 'lorebooks_edit', 'lorebooks_read', 'novels_read', 'resources_read']
const mcpGroups: readonly string[] = [...toolsets, ...MCP_ONLY_GROUPS]
const href = (v: unknown): v is string => text(v, 512) && v.startsWith('#/')
const count = (v: unknown) => Number.isSafeInteger(v) && Number(v) >= 0
const keys = (v: Record<string, unknown>, required: string[], optional: string[] = []) =>
    required.every(k => Object.prototype.hasOwnProperty.call(v,k)) && Object.keys(v).every(k => required.includes(k) || optional.includes(k))
export function isMcpAccess(v: unknown): v is McpAccess {
    return object(v) && keys(v, ['workspace_id', 'version', 'mixed', 'groups', 'novel_scope'])
        && id(v.workspace_id) && count(v.version) && typeof v.mixed === 'boolean'
        && Array.isArray(v.groups) && v.groups.every(group => typeof group === 'string' && mcpGroups.includes(group))
        && new Set(v.groups).size === v.groups.length && (v.novel_scope === null ||
            v.groups.includes('novels_read') && object(v.novel_scope) && id(v.novel_scope.story_id) && id(v.novel_scope.anchor_scene_id)
            && v.novel_scope.reveal_policy === 'through_anchor')
}
/** Never treat a narrative field or a link supplied by a client as a preview. */
export function studioReview(row: McpOperation) {
    const [change] = row.changes
    if (row.group !== 'cards_edit' || row.changes.length !== 1 || change.field !== 'chara_studio_draft'
        || !row.target.id || !['character', 'persona'].includes(row.target.kind)) return
    const value = change.after
    if (!object(value) || !VISUAL_KINDS.includes(value.template as VisualKind)
        || !hash(value.sha256) || ![value.width, value.height].every(n => count(n) && Number(n) > 0)) return
    return { kind: value.template as VisualKind, width: Number(value.width), height: Number(value.height) }
}

export interface ResourceReview {
    title: string
    fileName: string
    fileType: 'md' | 'txt'
    description: string | null
    triggers: string[]
    source: { type: 'text' } | { type: 'file' } | { type: 'url'; url: string }
    /** Code points, as the server counts them. */
    characters: number
    bytes: number
    sha256: string
}

/** What a proposed resource holds, by size and hash. The text itself is read separately. */
export function resourceReview(row: Pick<McpOperation, 'group' | 'changes'>): ResourceReview | undefined {
    if (row.group !== 'resources_create') return
    const after: Record<string, unknown> = {}
    for (const change of row.changes) {
        if (change.op !== undefined || change.before !== null || typeof change.field !== 'string' || change.field in after) return
        after[change.field] = change.after
    }
    const { title, file_name: fileName, description = null, triggers = [], source, content } = after
    if (Object.keys(after).some(key => !['title', 'file_name', 'description', 'triggers', 'source', 'content'].includes(key))
        || !prose(title) || !title.trim() || !prose(fileName) || !/\.(md|txt)$/i.test(fileName)
        || description !== null && !prose(description)
        || !Array.isArray(triggers) || !triggers.every(item => prose(item) && item.trim())
        || !object(source) || !(keys(source, ['type']) && (source.type === 'text' || source.type === 'file')
            || keys(source, ['type', 'url']) && source.type === 'url' && prose(source.url))
        || !object(content) || !keys(content, ['file_type', 'characters', 'bytes', 'sha256'])
        || content.file_type !== (fileName.toLowerCase().endsWith('.md') ? 'md' : 'txt')
        || !count(content.characters) || Number(content.characters) < 1 || !count(content.bytes)
        || Number(content.bytes) < Number(content.characters) || !hash(content.sha256)) return
    return { title, fileName, fileType: content.file_type as ResourceReview['fileType'], description: description as string | null,
        triggers: triggers as string[], source: source as ResourceReview['source'],
        characters: Number(content.characters), bytes: Number(content.bytes), sha256: content.sha256 as string }
}

function validReviewTarget(group: unknown, kind: unknown, action: unknown): group is McpEditGroup {
    if (typeof group !== 'string' || !Object.prototype.hasOwnProperty.call(MCP_REVIEW_ACTIONS, group)) return false
    const actions: readonly string[] = MCP_REVIEW_ACTIONS[group as McpEditGroup]
    if (action !== undefined && (typeof action !== 'string' || !actions.includes(action))) return false
    if (group === 'cards_edit') return typeof kind === 'string' && (action === 'stage_image'
        ? ['character','persona'] : ['character','persona','world','item','adventure_template']).includes(kind)
    if (group === 'resources_create') return kind === 'resource'
    return kind === (group === 'lorebooks_edit' ? 'lorebook' : 'collection')
}

export function isMcpReviewNotice(v: unknown): v is McpReviewNotice {
    return object(v) && isWorkspaceUuid(v.workspace_id) && isWorkspaceUuid(v.preparation_id)
        && typeof v.action === 'string' && validReviewTarget(v.group, v.target_type, v.action)
        && count(v.change_count) && Number(v.change_count) > 0
}

function hasReviewFields(v: unknown): v is McpOperation {
    return object(v) && id(v.preparation_id) && hash(v.review_hash)
        && (v.title === undefined || prose(v.title)) && (v.state === 'pending' || v.state === 'approved')
        && (v.expires_at === undefined || typeof v.expires_at === 'string' && !Number.isNaN(Date.parse(v.expires_at)))
        && (v.decided_by === undefined || v.decided_by === 'author' || v.decided_by === 'app')
        && object(v.target) && (v.target.id === null || id(v.target.id))
        && validReviewTarget(v.group, v.target.kind, v.action)
        && (v.target.kind !== 'collection' || (v.target.id === null ? v.group === 'collections_edit' : uuid(v.target.id)))
        // A resource is proposed only for creation: it has no identity until the author saves it.
        && (v.target.kind !== 'resource' || v.target.id === null && v.action === 'create')
        && (v.action === undefined || v.group === 'lorebooks_edit' || (v.action === 'create') === (v.target.id === null))
        && Array.isArray(v.changes) && v.changes.length > 0 && v.changes.every(change =>
            object(change) && 'before' in change && 'after' in change
            && (change.field === undefined || prose(change.field)) && (change.id === undefined || id(change.id))
            && (change.title === undefined || prose(change.title))
            && (change.op === undefined || typeof change.op === 'string' && ['add', 'update', 'delete', 'remove', 'move'].includes(change.op)))
}

export function isMcpOperation(item: unknown): item is McpOperation {
    if (!hasReviewFields(item)) return false
    if (item.action === undefined) return true
    // The displayed intent must agree with the exact operation the user can authorize.
    if (item.group === 'collections_edit') return (item.action === 'delete') === item.changes.some(c => c.op === 'delete')
    if (item.group === 'cards_edit') return item.action === 'stage_image'
        ? !!studioReview(item) : !item.changes.some(c => c.field === 'chara_studio_draft')
    if (item.group === 'resources_create') return !!resourceReview(item)
    return true
}
export function isAppToolPreferences(v: unknown): v is AppToolPreferences {
    return object(v) && keys(v,['version','toolsets']) && count(v.version) && object(v.toolsets)
        && keys(v.toolsets, toolsets)
        && Object.values(v.toolsets).every(value => typeof value === 'boolean')
}
export const isAssistantContentRef = (v: unknown): v is AssistantContentRef =>
    object(v) && Object.keys(v).length === 2 && kinds.includes(String(v.kind)) && id(v.id)
const isConversationRef = (v: unknown): v is AssistantConversationRef =>
    object(v) && keys(v, ['kind', 'id']) && conversationKinds.includes(String(v.kind))
    && typeof v.id === 'string' && /^[1-9]\d*$/.test(v.id) && Number.isSafeInteger(Number(v.id))
export function isAppToolCapabilities(v: unknown): v is AppToolCapabilities {
    return object(v) && keys(v,['version','enabled','novels_edit','cards_edit','lorebooks_edit','sources']) && v.version === 1 && typeof v.enabled === 'boolean' && v.novels_edit === false
        && typeof v.cards_edit === 'boolean' && typeof v.lorebooks_edit === 'boolean'
        && Array.isArray(v.sources) && v.sources.length <= sources.length && v.sources.every(s => sources.includes(String(s)))
        && new Set(v.sources).size === v.sources.length
}
export function isAppEvidence(v: unknown): v is AppEvidence {
    if (!object(v) || !keys(v, ['id','ref','title','text','revision','href','basis'], ['section','start','end','message_role','sequence'])
        || !hash(v.id) || !object(v.ref) || !text(v.title, 1024) || !text(v.text, 4000) || !text(v.revision, 128) || !href(v.href)
        || v.section !== undefined && !text(v.section, 128)
        || !(v.start === undefined && v.end === undefined || count(v.start) && count(v.end) && Number(v.end) >= Number(v.start))) return false

    if (v.basis === 'conversation_title' || v.basis === 'conversation_participant') {
        return isConversationRef(v.ref) && Boolean(v.text.trim()) && v.section === undefined && v.start === undefined
            && v.message_role === undefined && v.sequence === undefined
            && (v.basis === 'conversation_title' || v.ref.kind !== 'assistant_chat')
    }
    if (isConversationRef(v.ref)) {
        return v.basis === 'saved' && typeof v.section === 'string' && /^[1-9]\d*$/.test(v.section) && count(v.start)
            && Number(v.end) - Number(v.start) === v.text.length
            && count(v.sequence) && Number(v.sequence) > 0 && Number(v.sequence) <= 2 ** 31 - 1
            && (v.message_role === 'user' || v.ref.kind !== 'assistant_chat' && v.message_role === 'assistant')
    }
    return ['saved','draft','published','published_guide','verified_summary','approved_fact'].includes(String(v.basis))
        && v.message_role === undefined && v.sequence === undefined
        && (isAssistantContentRef(v.ref) || keys(v.ref, ['kind','id']) && v.ref.kind === 'guide' && id(v.ref.id))
}
export function isAppContentMap(v: unknown): v is AppContentMap {
    if (!object(v) || !keys(v,['ref','view','snapshot','nodes','edges','coverage','next_cursor'],['note']) || !isAssistantContentRef(v.ref)
        || !['structure','references','usage'].includes(String(v.view)) || !text(v.snapshot, 128)
        || !Array.isArray(v.nodes) || v.nodes.length > 81 || !Array.isArray(v.edges) || v.edges.length > 100
        || !object(v.coverage) || !keys(v.coverage,['complete','returned','considered']) || typeof v.coverage.complete !== 'boolean' || !count(v.coverage.returned) || !count(v.coverage.considered)
        || v.next_cursor !== null && !text(v.next_cursor, 2048) || v.note !== undefined && !text(v.note,512)) return false
    const nodes = new Set<string>()
    for (const n of v.nodes) {
        if (!object(n) || !keys(n,['id','kind','label'],['href','basis','snapshot_hash']) || !id(n.id) || nodes.has(n.id) || !text(n.kind, 64) || !text(n.label, 1024)
            || n.href !== undefined && !href(n.href) || n.basis !== undefined && !text(n.basis,64) || n.snapshot_hash !== undefined && !hash(n.snapshot_hash)) return false
        nodes.add(n.id)
    }
    return v.edges.every(e => object(e) && keys(e,['source','target','relation','basis']) && nodes.has(String(e.source)) && nodes.has(String(e.target))
        && ['contains','pins','uses','used_by'].includes(String(e.relation)) && e.basis === 'explicit')
}
export function isAppActionReceipt(v: unknown): v is AppActionReceipt {
    return object(v) && keys(v,['action_id','type','ref','title','revision','content_hash','fields','status','href']) && hash(v.action_id) && ['replace_card','patch_card'].includes(String(v.type))
        && isAssistantContentRef(v.ref) && !['novel','resource','lorebook'].includes(v.ref.kind)
        && text(v.title, 255) && text(v.revision, 128) && hash(v.content_hash) && href(v.href)
        && Array.isArray(v.fields) && v.fields.length < 64 && v.fields.every(f => text(f, 128)) && v.status === 'committed'
}
export function isAppAssistantRun(v: unknown, requestId?: string, answer?: string): v is AppAssistantRun {
    return object(v) && keys(v, ['actions','answer','coverage','evidence','maps','request_id','schema_version','sources','steps'], ['studio'])
        && v.schema_version === 1 && text(v.request_id, 64) && (requestId === undefined || requestId === v.request_id)
        && prose(v.answer) && (answer === undefined || answer === v.answer)
        && Array.isArray(v.sources) && v.sources.length <= sources.length && v.sources.every(s => sources.includes(String(s)))
        && new Set(v.sources).size === v.sources.length
        && Array.isArray(v.evidence) && v.evidence.length <= 80 && v.evidence.every(isAppEvidence)
        && new Set(v.evidence.map(e => e.id)).size === v.evidence.length
        && Array.isArray(v.maps) && v.maps.length <= 8 && v.maps.every(isAppContentMap)
        && Array.isArray(v.actions) && v.actions.length <= 1 && v.actions.every(isAppActionReceipt)
        && (v.studio === undefined || v.sources.includes('library') && object(v.studio) && keys(v.studio, ['ref', 'suggestion'])
            && isVisualSuggestion(v.studio.suggestion) && (v.studio.ref === null ? v.actions.length === 0
                : isAssistantContentRef(v.studio.ref) && (v.studio.ref.kind === 'character' || v.studio.ref.kind === 'persona')
                    && (!v.actions.length || v.actions[0].ref.kind === v.studio.ref.kind && v.actions[0].ref.id === v.studio.ref.id)))
        && Array.isArray(v.steps) && v.steps.length <= 10 && v.steps.every(s => object(s) && keys(s,['tool','response']) && text(s.tool, 64) && prose(s.response))
        && object(v.coverage) && Object.keys(v.coverage).every(key => key === 'complete' || key === 'history_omitted')
        && typeof v.coverage.complete === 'boolean' && (v.coverage.history_omitted === undefined || count(v.coverage.history_omitted))
}
export function isAppContentHit(v: unknown): v is AppContentHit {
    return object(v) && keys(v,['ref','title','description','revision','href','match']) && isAssistantContentRef(v.ref) && text(v.title, 255)
        && (v.description === null || text(v.description, 220)) && text(v.revision, 128) && href(v.href) && text(v.match, 64)
}
export function isAppContentPage(v: unknown, kind: AssistantContentRef['kind']): v is AppContentPage {
    return object(v) && Array.isArray(v.items) && v.items.every(item => isAppContentHit(item) && item.ref.kind === kind)
        && object(v.coverage) && typeof v.coverage.complete === 'boolean'
        && v.coverage.returned === v.items.length && count(v.coverage.considered) && Number(v.coverage.considered) >= v.items.length
        && (v.next_cursor === null || !v.coverage.complete && prose(v.next_cursor) && v.next_cursor.length > 0)
}
