import type { Lorebook, LorebookEntry } from '@/shared/types/lorebook.types'
import { ApiError } from '@/infrastructure/api'
import {
    ASSISTANT_UNSAVED_TARGET,
    type AssistantAdapter,
} from '@/features/creation/common/components/assistant/assistantModel'
import { DEFAULT_LOREBOOK_SETTINGS, lorebookToApiPayload, normalizeLorebook } from './lorebookTransforms'

// lorebook.name and lorebook_entry.title are varchar(255) columns; the server
// rejects a longer one, so an unsaved draft's advice copy keeps what fits.
const TEXT_MAX = 255
// Scan depth and token budget are the author's choice: only what the INT
// columns store (and the server accepts) is enforced.
const INT_MAX = 2_147_483_647
const SCAN_DEPTH = [1, INT_MAX] as const
const TOKEN_BUDGET = [1, INT_MAX] as const

type Document = Record<string, unknown>

const trimmed = (value: unknown): string => (typeof value === 'string' ? value.trim() : '')
const clipped = (value: unknown): string => trimmed(value).slice(0, TEXT_MAX).trim()
const texts = (value: unknown): string[] => (Array.isArray(value) ? value.map(trimmed).filter(Boolean) : [])
const integer = (value: unknown, fallback: number): number =>
    typeof value === 'number' && Number.isFinite(value) ? Math.trunc(value) : fallback
const within = (value: unknown, [min, max]: readonly [number, number], fallback: number): number =>
    Math.min(max, Math.max(min, integer(value, fallback)))

/** A row added in the studio and never filled in; it is not part of the book yet. */
function isBlankEntry(entry: Document): boolean {
    return !trimmed(entry.title) && !trimmed(entry.content) && !texts(entry.keys).length && !texts(entry.secondaryKeys).length
}

/** An entry needs a title to be saved; an untitled one is named after its first key or line. */
function entryTitle(entry: Document): string {
    return clipped(entry.title) || clipped(texts(entry.keys)[0]) || clipped(trimmed(entry.content).split('\n')[0]) || '…'
}

/**
 * A read-only projection for advice about a half-typed draft. This can trim
 * or summarize incomplete fields, so it must never be a proposed write base.
 * `keepId` decides which entries are known to the server by their id.
 */
function savableDocument(lorebook: Lorebook, fallbackName: string, keepId: (id: string) => boolean): Document {
    const stored = lorebookToApiPayload(lorebook)
    const settings = (stored.settings ?? {}) as Document
    const entries = (Array.isArray(stored.entries) ? stored.entries as Document[] : []).filter((entry) => !isBlankEntry(entry))
    return {
        name: clipped(stored.name) || clipped(fallbackName) || '…',
        description: trimmed(stored.description) || null,
        tags: texts(stored.tags),
        enabled: stored.enabled !== false,
        settings: {
            scanDepth: within(settings.scanDepth, SCAN_DEPTH, 8),
            tokenBudget: within(settings.tokenBudget, TOKEN_BUDGET, 1200),
            recursiveScanning: settings.recursiveScanning === true,
            matchWholeWords: settings.matchWholeWords !== false,
            caseSensitive: settings.caseSensitive === true,
        },
        entries: entries.map((entry) => {
            const budget = integer(entry.tokenBudget, 0)
            return {
                ...(typeof entry.id === 'string' && keepId(entry.id) ? { id: entry.id } : {}),
                title: entryTitle(entry),
                entryType: entry.entryType,
                content: typeof entry.content === 'string' ? entry.content : '',
                keys: texts(entry.keys),
                secondaryKeys: texts(entry.secondaryKeys),
                selectiveLogic: entry.selectiveLogic,
                enabled: entry.enabled !== false,
                caseSensitive: entry.caseSensitive === true,
                matchWholeWords: entry.matchWholeWords !== false,
                regex: entry.regex === true,
                insertionOrder: integer(entry.insertionOrder, 0),
                priority: integer(entry.priority, 0),
                insertionPosition: entry.insertionPosition,
                tokenBudget: budget >= 1 ? budget : null,
            }
        }),
    }
}

/** Nothing authored yet: the assistant starts the book from the conversation alone. */
function isPristine(lorebook: Lorebook): boolean {
    return lorebook.enabled && (Object.keys(DEFAULT_LOREBOOK_SETTINGS) as (keyof Lorebook['settings'])[])
        .every(key => lorebook.settings[key] === DEFAULT_LOREBOOK_SETTINGS[key])
        && !trimmed(lorebook.name) && !trimmed(lorebook.description) && !texts(lorebook.tags).length
        && (lorebook.entries as Array<LorebookEntry & Document>).every(isBlankEntry)
}

/** One canonical text per book content, whatever the order its entries are listed in. */
function contentKey(lorebook: Lorebook): string {
    const document = savableDocument(lorebook, '', () => true)
    const entries = [...document.entries as Document[]].sort((a, b) => String(a.id ?? '').localeCompare(String(b.id ?? '')))
    return JSON.stringify({ ...document, entries })
}

/**
 * The lorebook studio's copilot.
 *
 * An unsaved draft is sent as the live document the assistant builds on (or
 * nothing while the draft is still blank). A saved book is edited from its
 * saved version, guarded by the revision read right before the turn: the
 * server refuses a draft that differs from it, so unsaved studio edits are
 * reported here — before anything is sent — instead of surfacing as a stale
 * snapshot whose only remedy would discard them.
 */
export const lorebookAssistantAdapter: AssistantAdapter<'lorebook'> = {
    kind: 'lorebook',
    lifecycle: 'panel',
    scope: (binding) => ({ kind: 'lorebook', ...(binding.targetId ? { lorebook_id: binding.targetId } : {}) }),
    title: (binding) => binding.title,
    turnBody: (binding, message, bound) => {
        if (!bound) {
            let current: Document | null
            if (binding.mode === 'propose') {
                const body = lorebookToApiPayload(binding.current)
                const resources = (body.metadata as { resources: unknown[] }).resources
                if (resources.length) throw new ApiError(409, 'Save the draft and its source files before proposing changes.', {
                    code: ASSISTANT_UNSAVED_TARGET, retryable: true,
                })
                const empty = isPristine(binding.current) && !binding.current.entries.length
                    && !binding.current.name && !binding.current.description && !binding.current.tags.length
                // Preserve partial rows, whitespace, keys and settings. The
                // server must review or reject them rather than silently tidy them.
                current = empty ? null : {
                    name: body.name || binding.title, description: body.description, tags: body.tags,
                    enabled: body.enabled, settings: body.settings, entries: body.entries,
                }
            } else current = isPristine(binding.current) ? null : savableDocument(binding.current, binding.title, () => false)
            return {
                kind: 'lorebook',
                message,
                ...(binding.mode ? { mode: binding.mode, draft_key: binding.draftKey, draft_version: binding.draftVersion } : {}),
                current,
            }
        }
        if (binding.mode && (!binding.current.writeStamp || binding.current.writeStamp !== bound.target?.writeStamp)) {
            throw new ApiError(409, 'Reload the latest saved lorebook before continuing.', { code: 'ASSISTANT_TARGET_SNAPSHOT_STALE' })
        }
        if (bound.target && contentKey(binding.current) !== contentKey(normalizeLorebook(bound.target))) {
            throw new ApiError(409, 'Save the lorebook before asking the assistant to edit it.', {
                code: ASSISTANT_UNSAVED_TARGET, retryable: true,
            })
        }
        return {
            kind: 'lorebook',
            message,
            ...(binding.mode ? { mode: binding.mode, write_stamp: binding.current.writeStamp } : {}),
            expected_revision: bound.cas.revision,
            expected_content_hash: bound.cas.content_hash,
        }
    },
}
