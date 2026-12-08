/**
 * What the active docs search looks for, shared with every text block so
 * matches can be marked without threading the query through each card's props.
 *
 * A search is a list of needles: the whole phrase when some block of the open
 * view contains it, and otherwise each of its words. A block matches when it
 * holds every needle, so "export pdf" finds the block about exporting to PDF
 * even though those two words are not next to each other there.
 */
import { createContext, useContext } from 'react'

const NO_NEEDLES: readonly string[] = []

export const DocsQueryContext = createContext<readonly string[]>(NO_NEEDLES)

export function useDocsQuery(): readonly string[] {
    return useContext(DocsQueryContext)
}

export function foldDocsText(text: string): string {
    return text.normalize('NFD').replace(/\p{M}/gu, '').toLowerCase()
}

/** The words of a folded query, without the punctuation around them. */
export function docsQueryWords(query: string): string[] {
    const words = query
        .split(/\s+/)
        .map((word) => word.replace(/^[^\p{L}\p{N}]+|[^\p{L}\p{N}]+$/gu, ''))
        .filter(Boolean)
    return [...new Set(words)]
}

/**
 * The needles for a folded query over the folded blocks it will search: the
 * phrase as typed while a block contains it, so a search that already finds
 * its phrase is never widened; its separate words once no block does.
 */
export function docsNeedles(query: string, blocks: readonly string[]): readonly string[] {
    if (!query) return NO_NEEDLES
    const words = docsQueryWords(query)
    if (words.length < 2 || blocks.some((block) => block.includes(query))) return [query]
    return words
}

/** Whether one folded block of text holds every needle. No needles match nothing. */
export function matchesDocsQuery(block: string, needles: readonly string[]): boolean {
    return needles.length > 0 && needles.every((needle) => block.includes(needle))
}

/** Split display text around every needle without changing the reader's spelling. */
export function splitMatches(text: string, needles: readonly string[]): { text: string; match: boolean }[] {
    const folded = foldDocsText(text)
    const found: { start: number; end: number }[] = []
    for (const needle of needles) {
        if (!needle) continue
        let index = folded.indexOf(needle)
        while (index !== -1) {
            found.push({ start: index, end: index + needle.length })
            index = folded.indexOf(needle, index + needle.length)
        }
    }
    if (found.length === 0) return [{ text, match: false }]
    found.sort((a, b) => a.start - b.start)

    // When a decomposed accent changes the length, keep the original range
    // for each normalized character so the accent stays with its letter.
    const ranges = folded.length === text.length ? null : Array.from(
        text.matchAll(/\P{M}\p{M}*/gu),
    ).flatMap(({ 0: cluster, index }) =>
        Array.from({ length: foldDocsText(cluster).length }, () => ({ start: index, end: index + cluster.length })),
    )
    const marks: { start: number; end: number }[] = []
    for (const match of found) {
        const start = ranges?.[match.start]?.start ?? match.start
        const end = ranges?.[match.end - 1]?.end ?? match.end
        const last = marks[marks.length - 1]
        // Two words can overlap ("call" inside "calls"): mark the span once.
        if (last && start < last.end) last.end = Math.max(last.end, end)
        else marks.push({ start, end })
    }
    const parts: { text: string; match: boolean }[] = []
    let from = 0
    for (const { start, end } of marks) {
        if (start > from) parts.push({ text: text.slice(from, start), match: false })
        parts.push({ text: text.slice(start, end), match: true })
        from = end
    }
    if (from < text.length) parts.push({ text: text.slice(from), match: false })
    return parts
}
