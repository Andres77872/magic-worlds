/**
 * The review of a book by the studio's own rules, one line for each thing to
 * settle and the button that does it. It reads the book as it is now, so a line
 * goes away as soon as it is settled.
 */
import type { TFunction } from 'i18next'
import type { Lorebook, LorebookEntry, LorebookIssue } from '@/shared'
import type { CardReviewItem } from '@/features/creation/common/components/cardReviewItems'
import { suggestKeysFromTitle } from '../keySuggestions'
import { isBlankEntry } from '../lorebookDraft'
import { entryName } from './loreWords'

export interface LoreReviewActions {
    /** Takes the author to where a notice is settled. */
    open: (issue: LorebookIssue) => void
    openText: (entry: LorebookEntry) => void
    change: (entry: LorebookEntry, fields: Partial<LorebookEntry>) => void
    /** Goes to where the book is attached. */
    attach: () => void
    propose: () => void
    shorten: (entry: LorebookEntry) => void
}

/** Notices that leave an entry's keywords without effect, or too loose to be useful. */
const KEY_CODES = new Set(['entry_keys_missing', 'entry_key_short', 'entry_regex_invalid', 'duplicate_key'])

export function loreReview(book: Lorebook, issues: readonly LorebookIssue[], t: TFunction, act: LoreReviewActions | null): CardReviewItem[] {
    const items: CardReviewItem[] = []
    const say = (key: string, values?: Record<string, unknown>) => t(`copilot.lorebook.review.${key}`, { ...values })
    const add = (id: string, tone: CardReviewItem['tone'], text: string, label?: string, run?: () => void, ai = false) =>
        items.push({ id, tone, text, ...(label && run && act ? { actionLabel: label, onAction: run, ...(ai ? { ai } : {}) } : {}) })
    const open = (issue: LorebookIssue) => [say('open'), () => act?.open(issue)] as const

    for (const issue of issues.filter((item) => !item.entryId)) {
        if (issue.code === 'empty_book') {
            add('empty', 'todo', say('empty'), t('copilot.lorebook.chips.propose'), () => act?.propose(), true)
            continue
        }
        const known = t(`lorebookStudio.issues.message.${issue.code}`, { ...issue.messageParams, defaultValue: '' })
        add(issue.code, 'warn', known || issue.message, ...open(issue))
    }
    for (const entry of book.entries) {
        const own = issues.filter((issue) => issue.entryId === entry.id)
        if (isBlankEntry(entry)) {
            add(`${entry.id}:blank`, 'todo', say('blank'), say('open'), () => act?.openText(entry))
            continue
        }
        const name = entryName(entry, t)
        for (const [index, issue] of own.entries()) {
            const id = `${entry.id}:${issue.code}:${issue.messageParams?.key ?? index}`
            const key = issue.messageParams?.key ?? ''
            switch (issue.code) {
                case 'entry_key_short':
                    add(id, 'warn', say('shortKey', { entry: name, key }), say('removeKey'), () => act?.change(entry, { keys: entry.keys.filter((item) => item !== key) }))
                    break
                case 'entry_keys_missing': {
                    const keys = entry.regex ? [] : suggestKeysFromTitle(entry.title)
                    if (keys.length > 0) add(id, 'warn', say('noKeys', { entry: name }), say('suggestKeys'), () => act?.change(entry, { keys }))
                    else add(id, 'warn', say('noKeys', { entry: name }), ...open(issue))
                    break
                }
                case 'duplicate_key':
                    add(id, 'warn', say('sharedKey', { entry: name, key, other: issue.messageParams?.previous }), ...open(issue))
                    break
                case 'entry_content_required':
                    add(id, 'todo', say('noText', { entry: name }), say('open'), () => act?.openText(entry))
                    break
                case 'entry_long':
                    add(id, 'warn', say('long', { entry: name }), t('copilot.lorebook.shorten'), () => act?.shorten(entry), true)
                    break
                default: {
                    const notice = t(`lorebookStudio.issues.message.${issue.code}`, { ...issue.messageParams, defaultValue: issue.message })
                    add(id, 'warn', say('other', { entry: name, notice }), ...open(issue))
                }
            }
        }
        if (!entry.enabled) add(`${entry.id}:off`, 'todo', say('off', { entry: name }), say('turnOn'), () => act?.change(entry, { enabled: true }))
    }
    if (book.attachments.length > 0) add('attached', 'ok', say('attached', { count: book.attachments.length }))
    else add('unused', 'warn', say('unused'), say('attach'), () => act?.attach())
    if (book.entries.length > 0 && !issues.some((issue) => KEY_CODES.has(issue.code))) items.unshift({ id: 'keys', tone: 'ok', text: say('keys') })
    return items
}
