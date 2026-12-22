/** How the copilot names several things in one sentence. */
import type { TFunction } from 'i18next'

/** «A, B and C», in the reader's language. */
export function listOf(items: readonly string[], t: TFunction): string {
    if (items.length < 2) return items[0] ?? ''
    return t('copilot.and', { first: items.slice(0, -1).join(', '), last: items[items.length - 1] })
}

/** The same with each one in quotes, for names the author sees on screen. */
export const quotedList = (items: readonly string[], t: TFunction): string => listOf(items.map((name) => t('copilot.quoted', { name })), t)
