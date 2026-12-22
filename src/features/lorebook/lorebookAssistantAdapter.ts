import type { Lorebook, LorebookEntry } from '@/shared/types/lorebook.types'
import { ApiError } from '@/infrastructure/api'
import type { AssistantAdapter } from '@/features/creation/common/components/assistant/assistantModel'
import { DEFAULT_LOREBOOK_SETTINGS, lorebookToApiPayload } from './lorebookTransforms'

// lorebook.name and lorebook_entry.title are varchar(255) columns and the server
// refuses a longer one. The studio marks it as something to fix; the copilot reads what fits.
const TEXT_MAX = 255
// Scan depth and token budget are the author's choice: only what the INT
// columns store (and the server accepts) is enforced.
const INT_MAX = 2_147_483_647

type Document = Record<string, unknown>

const trimmed = (value: unknown): string => (typeof value === 'string' ? value.trim() : '')
const named = (value: unknown): string => trimmed(value).slice(0, TEXT_MAX).trim()
const texts = (value: unknown): string[] => (Array.isArray(value) ? value.map(trimmed).filter(Boolean) : [])
const integer = (value: unknown, fallback: number): number =>
    typeof value === 'number' && Number.isFinite(value) ? Math.trunc(value) : fallback
const positive = (value: unknown, fallback: number): number => Math.min(INT_MAX, Math.max(1, integer(value, fallback)))

/**
 * The book as the studio shows it: every row, finished or not, under the id the
 * studio knows it by, because the reply names the entries it changes by those.
 */
function openBook(lorebook: Lorebook, fallbackName: string): Document {
    const stored = lorebookToApiPayload(lorebook)
    const settings = (stored.settings ?? {}) as Document
    return {
        name: named(stored.name) || named(fallbackName) || '…',
        description: trimmed(stored.description) || null,
        tags: texts(stored.tags),
        enabled: stored.enabled !== false,
        settings: {
            scanDepth: positive(settings.scanDepth, DEFAULT_LOREBOOK_SETTINGS.scanDepth),
            tokenBudget: positive(settings.tokenBudget, DEFAULT_LOREBOOK_SETTINGS.tokenBudget),
            recursiveScanning: settings.recursiveScanning === true,
            matchWholeWords: settings.matchWholeWords !== false,
            caseSensitive: settings.caseSensitive === true,
        },
        entries: (stored.entries as Document[]).map((entry) => {
            const cap = integer(entry.tokenBudget, 0)
            return {
                ...(typeof entry.id === 'string' ? { id: entry.id } : {}),
                title: named(entry.title),
                entryType: entry.entryType,
                content: entry.content,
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
                tokenBudget: cap >= 1 ? Math.min(INT_MAX, cap) : null,
            }
        }),
    }
}

const untouched = (entry: LorebookEntry): boolean =>
    !trimmed(entry.title) && !trimmed(entry.content) && !texts(entry.keys).length && !texts(entry.secondaryKeys).length

/** Nothing authored yet: the copilot starts the book from the conversation alone. */
function isPristine(lorebook: Lorebook): boolean {
    return lorebook.enabled && (Object.keys(DEFAULT_LOREBOOK_SETTINGS) as (keyof Lorebook['settings'])[])
        .every(key => lorebook.settings[key] === DEFAULT_LOREBOOK_SETTINGS[key])
        && !trimmed(lorebook.name) && !trimmed(lorebook.description) && !texts(lorebook.tags).length
        && lorebook.entries.every(untouched)
}

/**
 * The lorebook studio's copilot. It reads the book on screen, saved or not, and
 * its changes come back for the studio's draft: the server writes nothing.
 *
 * On a saved book the turn also says which saved version is there now, which the
 * server checks. The draft may have started from an older one: saving is what
 * finds that conflict, and a conversation does not have to.
 */
export const lorebookAssistantAdapter: AssistantAdapter<'lorebook'> = {
    kind: 'lorebook',
    lifecycle: 'panel',
    scope: (binding) => ({ kind: 'lorebook', ...(binding.targetId ? { lorebook_id: binding.targetId } : {}) }),
    title: (binding) => binding.title,
    turnBody: (binding, message, bound) => {
        const turn = {
            kind: 'lorebook' as const, message, mode: 'propose' as const,
            ...(binding.sources?.length ? { sources: binding.sources } : {}),
        }
        if (!bound) {
            const pristine = isPristine(binding.current) && binding.current.entries.length === 0
            return {
                ...turn,
                draft_key: binding.draftKey,
                draft_version: binding.draftVersion,
                current: pristine ? null : openBook(binding.current, binding.title),
            }
        }
        if (!bound.target?.writeStamp) {
            throw new ApiError(409, 'Reload the latest saved lorebook before continuing.', { code: 'ASSISTANT_TARGET_SNAPSHOT_STALE' })
        }
        return {
            ...turn,
            current: { id: bound.target.id, ...openBook(binding.current, binding.title) },
            write_stamp: bound.target.writeStamp,
            expected_revision: bound.cas.revision,
            expected_content_hash: bound.cas.content_hash,
        }
    },
}
