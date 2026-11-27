/**
 * The active (normalized) docs search query, shared with every text block so
 * matches can be marked without threading the query through each card's props.
 */
import { createContext, useContext } from 'react'

export const DocsQueryContext = createContext('')

export function useDocsQuery(): string {
    return useContext(DocsQueryContext)
}

export function foldDocsText(text: string): string {
    return text.normalize('NFD').replace(/\p{M}/gu, '').toLowerCase()
}

/** Split display text around matches without changing the reader's spelling. */
export function splitMatches(text: string, query: string): { text: string; match: boolean }[] {
    if (!query) return [{ text, match: false }]
    const folded = foldDocsText(text)
    // When a decomposed accent changes the length, keep the original range
    // for each normalized character so the accent stays with its letter.
    const ranges = folded.length === text.length ? null : Array.from(
        text.matchAll(/\P{M}\p{M}*/gu),
    ).flatMap(({ 0: cluster, index }) =>
        Array.from({ length: foldDocsText(cluster).length }, () => ({ start: index, end: index + cluster.length })),
    )
    const parts: { text: string; match: boolean }[] = []
    let from = 0
    let index = folded.indexOf(query)
    while (index !== -1) {
        const next = index + query.length
        const start = ranges?.[index]?.start ?? index
        const end = ranges?.[next - 1]?.end ?? next
        if (start >= from) {
            if (start > from) parts.push({ text: text.slice(from, start), match: false })
            parts.push({ text: text.slice(start, end), match: true })
            from = end
        }
        index = folded.indexOf(query, next)
    }
    if (from < text.length) parts.push({ text: text.slice(from), match: false })
    return parts
}
