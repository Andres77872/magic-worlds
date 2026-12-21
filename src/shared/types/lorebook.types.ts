/**
 * Lorebook domain types.
 *
 * Lorebooks are prompt-retrieval workbooks: metadata controls how a book is
 * considered, entries define activation, and attachments decide where a book
 * participates.
 */
import type { RootOrganization } from './workspace.types'

export type LorebookEntryType =
    | 'character'
    | 'world'
    | 'faction'
    | 'place'
    | 'item'
    | 'rule'
    | 'secret'
    | 'quest'
    | 'state'
    | 'relationship'
    | 'other'

export type LorebookSelectiveLogic = 'any' | 'all' | 'and_any' | 'and_all' | 'not_any' | 'not_all'

export type LorebookInsertionPosition = 'before_context' | 'after_context' | 'author_note' | 'system'

export type LorebookTargetKind =
    | 'global'
    | 'character'
    | 'world'
    | 'adventure_template'
    | 'adventure_session'
    | 'character_chat'

export type LorebookAttachmentMode = 'linked' | 'snapshot'

export interface LorebookSettings {
    scanDepth: number
    tokenBudget: number
    recursiveScanning: boolean
    matchWholeWords: boolean
    caseSensitive: boolean
}

export interface LorebookEntry {
    id: string
    lorebookId: string
    title: string
    entryType: LorebookEntryType
    content: string
    keys: string[]
    secondaryKeys: string[]
    selectiveLogic: LorebookSelectiveLogic
    enabled: boolean
    caseSensitive: boolean
    matchWholeWords: boolean
    regex: boolean
    insertionOrder: number
    priority: number
    insertionPosition: LorebookInsertionPosition
    tokenBudget?: number | null
    metadata?: Record<string, unknown>
    createdAt?: string
    updatedAt?: string
}

export type LorebookResourceStatus = 'pending' | 'completed' | 'failed'

export interface LorebookResourceSnippet {
    id?: string
    title: string
    content: string
    triggers: string[]
    source?: string | null
}

export interface LorebookResourceExtraction {
    keywords: string[]
    shortSummary: string
    longSummary: string
    notes?: string[]
    snippets: LorebookResourceSnippet[]
    model?: string
    schemaVersion?: string
    sourceHash?: string
    updatedAt?: string
}

export interface LorebookResource {
    id: string
    title: string
    description?: string | null
    triggers: string[]
    fileName: string
    fileType: 'md' | 'txt'
    content: string
    contentLength?: number
    contentHash?: string
    evaluationHash?: string
    extractionStatus?: LorebookResourceStatus
    extraction?: LorebookResourceExtraction | null
    metadataOutdated?: boolean
    linkCount?: number
    /** Workspace R1: the owning workspace (server-owned; never written back). */
    organization?: RootOrganization
    createdAt?: string
    updatedAt?: string
}

export interface LorebookResourceLink {
    lorebookId: string
    resourceId: string
    createdAt?: string
    updatedAt?: string
}

export interface LorebookAttachment {
    id: string
    lorebookId: string
    targetKind: LorebookTargetKind
    targetId?: string | null
    mode: LorebookAttachmentMode
    snapshot?: Lorebook | null
    createdAt?: string
    updatedAt?: string
}

export interface Lorebook {
    id: string
    /** Conditional write token for this exact saved editor document. */
    writeStamp?: string
    sourceStamp?: string
    name: string
    description?: string | null
    tags: string[]
    enabled: boolean
    settings: LorebookSettings
    entries: LorebookEntry[]
    attachments: LorebookAttachment[]
    metadata?: Record<string, unknown>
    /** Workspace R1: the owning workspace (server-owned; never written back). */
    organization?: RootOrganization
    createdAt?: string
    updatedAt?: string
    /** Owner reads: edits wait in a private draft. Chats and snapshots keep the published lorebook until Publish. */
    hasDraft?: boolean
    draftUpdatedAt?: string | null
    /** Editor reads (`/draft`): this document is the owner's draft, not the published lorebook. */
    isDraft?: boolean
    /** Editor reads: the published lorebook the draft started from, and the published lorebook now. */
    baseStamp?: string
    publishedStamp?: string
    /** Editor reads of a draft whose published lorebook changed since: what the draft started from (three-way merge). */
    draftBase?: Lorebook
}

export interface LorebookSelection {
    examples?: { id: string; entry_id: string; before: boolean; after: boolean }[]
    operation_ids: number[]
    selection_hash: string
}
export interface LorebookApplyReceipt {
    operation_ids?: number[]
    selection_hash?: string
    book_id: string
    write_stamp: string
    review_hash: string
}
export interface LorebookProposal {
    version: 1
    request_id: string
    book_id: string | null
    draft_key: string | null
    draft_version: number | null
    base_stamp: string | null
    review_hash: string
    changes: { op?: 'add' | 'update' | 'delete'; id?: string; title?: string; field?: string; before: unknown; after: unknown }[]
    receipt: LorebookApplyReceipt | null
}

export interface LorebookIssue {
    severity: 'info' | 'warning' | 'error'
    code: string
    /** English fallback message; UI prefers a localized lookup keyed by `code` + `messageParams`. */
    message: string
    /** Structured interpolation values (entry titles, keys) for localized message templates. */
    messageParams?: Record<string, string>
    entryId?: string
    fixAction?: string
}

export interface LoreActivationPreviewMessage {
    role: 'user' | 'assistant' | 'system'
    name?: string
    content: string
}

export interface LoreActivationResult {
    entryId: string
    lorebookId: string
    title: string
    matchedKeys: string[]
    status: 'activated' | 'skipped'
    reason?: string
    estimatedTokens: number
    insertionOrder: number
    priority: number
}

export interface LoreActivationPreviewRequest {
    targetKind: LorebookTargetKind
    targetId?: string | null
    messages: LoreActivationPreviewMessage[]
    includePromptPreview?: boolean
    overrides?: {
        lorebookIds?: string[]
        lorebooks?: Lorebook[]
        /** Room for the whole turn; each book's own budget still applies. */
        tokenBudget?: number
    }
}

export interface LoreActivationPreviewResponse {
    targetKind: LorebookTargetKind
    targetId?: string | null
    activeAttachments: LorebookAttachment[]
    results: LoreActivationResult[]
    totalEstimatedTokens: number
    tokenBudget: number
    promptPreview?: string | null
    issues: LorebookIssue[]
}

export type LorebookEntryDraft = Omit<LorebookEntry, 'id' | 'lorebookId' | 'createdAt' | 'updatedAt'>

export type LorebookDraft = Omit<Lorebook, 'id' | 'entries' | 'attachments' | 'createdAt' | 'updatedAt'> & {
    entries?: LorebookEntryDraft[]
}
