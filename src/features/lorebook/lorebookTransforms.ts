import { estimateTokens as approximateTokens } from '@/shared/tokenEstimate'
import type {
    Lorebook,
    LorebookAttachment,
    LorebookDraft,
    LorebookEntry,
    LorebookEntryDraft,
    LorebookEntryType,
    LorebookInsertionPosition,
    LorebookIssue,
    LorebookSelectiveLogic,
    LorebookSettings,
    LorebookTargetKind,
} from '@/shared'
import { readRootOrganization } from '@/infrastructure/api/workspaceContract'
import {
    LOREBOOK_RESOURCE_MAX_CHARS,
    LOREBOOK_RESOURCES_MAX_TOTAL_CHARS,
    findInvalidLorebookResource,
    lorebookHasResourceContent,
    lorebookResourcesFromMetadata,
} from './lorebookResources'
import {
    serializeLorebookAttachment,
    serializeLorebookDraft,
    serializeLorebookEntry,
} from '@/infrastructure/api/lorebookWire'

type Raw = Record<string, unknown>

const ENTRY_TYPES = new Set<LorebookEntryType>([
    'character',
    'world',
    'faction',
    'place',
    'item',
    'rule',
    'secret',
    'quest',
    'state',
    'relationship',
    'other',
])

const TARGET_KINDS = new Set<LorebookTargetKind>([
    'global',
    'character',
    'world',
    'adventure_template',
    'adventure_session',
    'character_chat',
])

function isRecord(value: unknown): value is Raw {
    return Boolean(value) && typeof value === 'object' && !Array.isArray(value)
}

function stringValue(value: unknown, fallback = ''): string {
    return typeof value === 'string' ? value : fallback
}

function maybeString(value: unknown): string | null {
    return typeof value === 'string' && value.trim() ? value : null
}

function numberValue(value: unknown, fallback: number): number {
    return typeof value === 'number' && Number.isFinite(value) ? value : fallback
}

function boolValue(value: unknown, fallback: boolean): boolean {
    return typeof value === 'boolean' ? value : fallback
}

function stringArray(value: unknown): string[] {
    if (!Array.isArray(value)) return []
    return value.map((item) => (typeof item === 'string' ? item.trim() : '')).filter(Boolean)
}

function metadataValue(value: unknown): Record<string, unknown> | undefined {
    return isRecord(value) ? value : undefined
}

function first<T extends string>(value: unknown, allowed: Set<T>, fallback: T): T {
    return typeof value === 'string' && allowed.has(value as T) ? (value as T) : fallback
}

export const DEFAULT_LOREBOOK_SETTINGS: LorebookSettings = {
    scanDepth: 8,
    tokenBudget: 1200,
    recursiveScanning: false,
    matchWholeWords: true,
    caseSensitive: false,
}

export function blankLorebookDraft(): LorebookDraft {
    return {
        name: '',
        description: '',
        tags: [],
        enabled: true,
        settings: { ...DEFAULT_LOREBOOK_SETTINGS },
        metadata: {},
        entries: [],
    }
}

export function blankEntryDraft(order: number): LorebookEntryDraft {
    return {
        title: '',
        entryType: 'other',
        content: '',
        keys: [],
        secondaryKeys: [],
        selectiveLogic: 'any',
        enabled: true,
        caseSensitive: false,
        matchWholeWords: true,
        regex: false,
        insertionOrder: order,
        priority: 0,
        insertionPosition: 'before_context',
        tokenBudget: null,
        metadata: {},
    }
}

export function normalizeLorebookEntry(raw: unknown, lorebookIdFallback = ''): LorebookEntry {
    const item = isRecord(raw) ? raw : {}
    return {
        id: stringValue(item.id, crypto.randomUUID?.() ?? `entry-${Date.now()}`),
        lorebookId: stringValue(item.lorebookId, lorebookIdFallback),
        title: stringValue(item.title, 'Untitled entry'),
        entryType: first(item.entryType, ENTRY_TYPES, 'other'),
        content: stringValue(item.content),
        keys: stringArray(item.keys),
        secondaryKeys: stringArray(item.secondaryKeys),
        selectiveLogic: first(item.selectiveLogic, new Set<LorebookSelectiveLogic>(['any', 'all', 'and_any', 'and_all', 'not_any', 'not_all']), 'any'),
        enabled: boolValue(item.enabled, true),
        caseSensitive: boolValue(item.caseSensitive, false),
        matchWholeWords: boolValue(item.matchWholeWords, true),
        regex: boolValue(item.regex, false),
        insertionOrder: numberValue(item.insertionOrder, 0),
        priority: numberValue(item.priority, 0),
        insertionPosition: first(item.insertionPosition, new Set<LorebookInsertionPosition>(['before_context', 'after_context', 'author_note', 'system']), 'before_context'),
        tokenBudget: item.tokenBudget === null ? null : numberValue(item.tokenBudget, 0) || null,
        metadata: metadataValue(item.metadata),
        createdAt: stringValue(item.createdAt, undefined as never),
        updatedAt: stringValue(item.updatedAt, undefined as never),
    }
}

export function normalizeLorebookAttachment(raw: unknown): LorebookAttachment {
    const item = isRecord(raw) ? raw : {}
    return {
        id: stringValue(item.id, crypto.randomUUID?.() ?? `attachment-${Date.now()}`),
        lorebookId: stringValue(item.lorebookId),
        targetKind: first(item.targetKind, TARGET_KINDS, 'global'),
        targetId: maybeString(item.targetId),
        mode: item.mode === 'snapshot' ? 'snapshot' : 'linked',
        snapshot: isRecord(item.snapshot) ? normalizeLorebook(item.snapshot) : null,
        createdAt: stringValue(item.createdAt, undefined as never),
        updatedAt: stringValue(item.updatedAt, undefined as never),
    }
}

export function normalizeLorebook(raw: unknown): Lorebook {
    const item = isRecord(raw) ? raw : {}
    const settings = isRecord(item.settings) ? item.settings : {}
    const id = stringValue(item.id, crypto.randomUUID?.() ?? `lorebook-${Date.now()}`)
    const organization = readRootOrganization(item.organization)
    return {
        id,
        ...(typeof item.writeStamp === 'string' && /^[a-f0-9]{64}$/.test(item.writeStamp) ? { writeStamp: item.writeStamp } : {}),
        ...(typeof item.sourceStamp === 'string' && /^[a-f0-9]{64}$/.test(item.sourceStamp) ? { sourceStamp: item.sourceStamp } : {}),
        name: stringValue(item.name, 'Untitled lorebook'),
        description: maybeString(item.description),
        tags: stringArray(item.tags),
        enabled: boolValue(item.enabled, true),
        settings: {
            scanDepth: numberValue(settings.scanDepth, DEFAULT_LOREBOOK_SETTINGS.scanDepth),
            tokenBudget: numberValue(settings.tokenBudget, DEFAULT_LOREBOOK_SETTINGS.tokenBudget),
            recursiveScanning: boolValue(settings.recursiveScanning, DEFAULT_LOREBOOK_SETTINGS.recursiveScanning),
            matchWholeWords: boolValue(settings.matchWholeWords, DEFAULT_LOREBOOK_SETTINGS.matchWholeWords),
            caseSensitive: boolValue(settings.caseSensitive, DEFAULT_LOREBOOK_SETTINGS.caseSensitive),
        },
        entries: Array.isArray(item.entries) ? item.entries.map((entry) => normalizeLorebookEntry(entry, id)) : [],
        attachments: Array.isArray(item.attachments) ? item.attachments.map(normalizeLorebookAttachment) : [],
        metadata: metadataValue(item.metadata),
        createdAt: stringValue(item.createdAt, undefined as never),
        updatedAt: stringValue(item.updatedAt, undefined as never),
        // Workspace R1 server-owned metadata: kept when valid; serializers never send it.
        ...(organization ? { organization } : {}),
        ...draftState(item),
    }
}

const STAMP = /^[a-f0-9]{64}$/

/** Server-owned draft state of an owner read; serializers never send it. */
function draftState(item: Record<string, unknown>): Partial<Lorebook> {
    const state: Partial<Lorebook> = {}
    if (typeof item.hasDraft === 'boolean') state.hasDraft = item.hasDraft
    if (typeof item.draftUpdatedAt === 'string' || item.draftUpdatedAt === null) state.draftUpdatedAt = item.draftUpdatedAt
    if (typeof item.isDraft === 'boolean') state.isDraft = item.isDraft
    if (typeof item.baseStamp === 'string' && STAMP.test(item.baseStamp)) state.baseStamp = item.baseStamp
    if (typeof item.publishedStamp === 'string' && STAMP.test(item.publishedStamp)) state.publishedStamp = item.publishedStamp
    if (isRecord(item.draftBase)) state.draftBase = readSavedLorebook(item.draftBase, typeof item.id === 'string' ? item.id : undefined)
    return state
}

/** The published lorebook changed after this draft started: publishing needs the draft brought up to date first. */
export function isStaleLorebookDraft(book: Lorebook): boolean {
    return Boolean(book.isDraft && book.baseStamp && book.publishedStamp && book.baseStamp !== book.publishedStamp)
}

export function normalizeLorebookList(raw: unknown): Lorebook[] {
    if (Array.isArray(raw)) return raw.map(normalizeLorebook)
    if (isRecord(raw) && Array.isArray(raw.items)) return raw.items.map(normalizeLorebook)
    return []
}

/** Authoring must not invent a book or an entry ID from a malformed readback. */
export function readSavedLorebook(raw: unknown, expectedId?: string): Lorebook {
    if (!isRecord(raw) || typeof raw.id !== 'string' || !raw.id || expectedId && raw.id !== expectedId
        || typeof raw.writeStamp !== 'string' || !/^[a-f0-9]{64}$/.test(raw.writeStamp)
        || typeof raw.name !== 'string' || !isRecord(raw.settings) || !isRecord(raw.metadata)
        || !Array.isArray(raw.entries) || !raw.entries.every(e => isRecord(e) && typeof e.id === 'string' && e.id))
        throw new Error('Invalid saved lorebook')
    return normalizeLorebook(raw)
}

export function lorebookToApiPayload(lorebook: Lorebook | LorebookDraft | Partial<LorebookDraft>): Record<string, unknown> {
    return serializeLorebookDraft(lorebook as (Lorebook | LorebookDraft) & Record<string, unknown>)
}

export function entryToApiPayload(entry: Partial<LorebookEntry | LorebookEntryDraft>): Record<string, unknown> {
    return serializeLorebookEntry(entry as Partial<LorebookEntry> & Record<string, unknown>, { includeIdentity: true })
}

export function attachmentToApiPayload(attachment: Partial<LorebookAttachment>): Record<string, unknown> {
    return serializeLorebookAttachment(attachment as Partial<LorebookAttachment> & Record<string, unknown>)
}

/** The app's one approximate measure; an entry always counts for at least one token against a budget (as on the server). */
export function estimateTokens(text: string): number {
    return Math.max(1, approximateTokens(text))
}

/** What an entry's text takes, as the author reads it: an entry without text takes nothing. */
export const shownTokens = (text: string) => (text.trim() ? estimateTokens(text) : 0)

export function validateLorebookLocally(lorebook: Lorebook | LorebookDraft): LorebookIssue[] {
    const issues: LorebookIssue[] = []
    const entries = lorebook.entries ?? []
    const resources = lorebookResourcesFromMetadata(lorebook.metadata)
    if (!lorebook.name.trim()) {
        issues.push({ severity: 'error', code: 'name_required', message: 'Name the lorebook before saving.' })
    }
    // The SQL columns are signed INT and VARCHAR(255).
    const integer = (n: number, min = 1) => Number.isInteger(n) && n >= min && n <= 2_147_483_647
    if ([...lorebook.name].length > 255) issues.push({ severity: 'error', code: 'name_size', message: 'Name too long.' })
    if (!integer(lorebook.settings.scanDepth)) {
        issues.push({ severity: 'error', code: 'scan_depth_invalid', message: 'Scan depth must be at least 1.' })
    }
    if (!integer(lorebook.settings.tokenBudget)) {
        issues.push({ severity: 'error', code: 'token_budget_invalid', message: 'Token budget must be at least 1.' })
    }
    if (entries.length === 0 && !lorebookHasResourceContent(lorebook)) {
        issues.push({ severity: 'warning', code: 'empty_book', message: 'Add at least one entry so the book can activate.' })
    }
    const invalidResource = findInvalidLorebookResource(resources)
    if (invalidResource?.type === 'total') {
        issues.push({ severity: 'error', code: 'resource_total_invalid', message: `This lorebook's resources hold more than ${LOREBOOK_RESOURCES_MAX_TOTAL_CHARS} characters together.` })
    } else if (invalidResource?.type === 'size') {
        issues.push({
            severity: 'error',
            code: 'resource_size_invalid',
            message: `${invalidResource.resource.fileName} is over ${LOREBOOK_RESOURCE_MAX_CHARS} characters.`,
        })
    } else if (invalidResource?.type === 'fileType') {
        issues.push({
            severity: 'error',
            code: 'resource_file_type_invalid',
            message: `${invalidResource.resource.fileName} must be a .md or .txt file.`,
        })
    }
    const seenKeys = new Map<string, string>()
    for (const entry of entries) {
        const title = entry.title.trim() || 'Untitled entry'
        const entryId = (entry as Partial<LorebookEntry>).id
        if (!entry.title.trim() || entry.title !== entry.title.trim() || [...entry.title].length > 255) {
            issues.push({ severity: 'error', code: 'entry_title', message: 'Invalid title.', entryId })
        }
        if (!integer(entry.priority, -2_147_483_648) || !integer(entry.insertionOrder, -2_147_483_648)
            || entry.tokenBudget != null && !integer(entry.tokenBudget)) {
            issues.push({ severity: 'error', code: 'entry_number', message: 'Invalid number.', messageParams: { title }, entryId })
        }
        if (!entry.content.trim()) {
            issues.push({ severity: 'error', code: 'entry_content_required', message: `${title} needs prompt content.`, messageParams: { title }, entryId })
        }
        if (entry.selectiveLogic.startsWith('and_') && !entry.secondaryKeys.length) {
            issues.push({ severity: 'warning', code: 'secondary_needed', message: 'Add a secondary key.', messageParams: { title }, entryId })
        }
        if (entry.keys.length === 0) {
            issues.push({ severity: 'warning', code: 'entry_keys_missing', message: `${title} needs activation keys.`, messageParams: { title }, entryId })
        }
        if (estimateTokens(entry.content) > 220) {
            issues.push({ severity: 'warning', code: 'entry_long', message: `${title} is long enough to pressure context budget.`, messageParams: { title }, entryId })
        }
        if (entry.regex) {
            for (const key of [...entry.keys, ...entry.secondaryKeys]) {
                try {
                    new RegExp(key)
                } catch {
                    issues.push({ severity: 'error', code: 'entry_regex_invalid', message: `"${key}" is not a valid regular expression.`, messageParams: { key }, entryId })
                }
            }
        }
        if (entry.tokenBudget !== null && entry.tokenBudget !== undefined && entry.tokenBudget < 1) {
            issues.push({ severity: 'error', code: 'entry_token_budget_invalid', message: `${title} has an invalid entry token cap.`, messageParams: { title }, entryId })
        }
        for (const key of entry.keys) {
            const normalized = key.toLowerCase()
            if (normalized.length <= 2) {
                issues.push({ severity: 'warning', code: 'entry_key_short', message: `"${key}" is likely too broad to be a reliable key.`, messageParams: { key }, entryId })
            }
            const previous = seenKeys.get(normalized)
            if (previous && previous !== title) {
                issues.push({ severity: 'warning', code: 'duplicate_key', message: `"${key}" is shared by ${previous} and ${title}.`, messageParams: { key, previous, title }, entryId })
            } else {
                seenKeys.set(normalized, title)
            }
        }
    }
    return issues
}
