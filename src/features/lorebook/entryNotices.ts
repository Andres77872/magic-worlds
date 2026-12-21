/**
 * Where a notice about a lorebook entry belongs in its editor: beside which field,
 * and inside which of the editor's two folded rows.
 */
import type { LorebookEntry, LorebookIssue } from '@/shared'

/** The two folded rows of the entry editor. */
export interface EntrySections {
    options: boolean
    experts: boolean
}

export type NoticeSlot = 'title' | 'content' | 'keys' | 'secondary' | 'experts' | 'other'

const SLOT: Record<string, NoticeSlot> = {
    entry_title: 'title',
    entry_content_required: 'content',
    entry_long: 'content',
    entry_keys_missing: 'keys',
    entry_key_short: 'keys',
    duplicate_key: 'keys',
    secondary_needed: 'secondary',
    entry_number: 'experts',
    entry_token_budget_invalid: 'experts',
}

export function noticeSlot(issue: LorebookIssue, entry: LorebookEntry): NoticeSlot {
    // The same code covers both lists of words: the notice goes with the list that holds the pattern.
    if (issue.code === 'entry_regex_invalid') return entry.keys.includes(issue.messageParams?.key ?? '') ? 'keys' : 'secondary'
    return SLOT[issue.code] ?? 'other'
}

/** The folded rows a notice lives in, so whoever leads the author to it can open them. */
export function sectionsForIssue(issue: LorebookIssue, entry: LorebookEntry): Partial<EntrySections> {
    const slot = noticeSlot(issue, entry)
    if (slot === 'secondary') return { options: true }
    if (slot === 'experts') return { options: true, experts: true }
    return {}
}
