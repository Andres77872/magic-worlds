/**
 * Keywords an entry's title suggests: the title without a leading article and its
 * last distinctive word ("The Kingdom of Aldea" → "Kingdom of Aldea", "Aldea").
 * They are offered for the author to accept one by one; nothing here changes how
 * the server matches.
 */

// Words that say nothing on their own, in the two languages the app ships.
const FILLER_WORDS = new Set([
    'the', 'of', 'and', 'a', 'an', 'in', 'on', 'at', 'to', 'for',
    'el', 'la', 'los', 'las', 'de', 'del', 'y', 'en', 'un', 'una', 'al', 'lo',
])

// A keyword of one or two characters fires on almost any text and the studio warns about it,
// so nothing shorter than this is suggested.
const SHORTEST_USEFUL_KEY = 3

const bare = (word: string) => word.replace(/^[^\p{L}\p{N}]+|[^\p{L}\p{N}]+$/gu, '')

export function suggestKeysFromTitle(title: string, existing: readonly string[] = []): string[] {
    // Quotes and marks around a word are not part of what a chat would say.
    const parts = title.split(/\s+/).map(bare).filter(Boolean)
    // "The Glass Market" is written in a chat as "the Glass Market", "a Glass Market": the article is not part of the name.
    while (parts.length > 1 && FILLER_WORDS.has(parts[0].toLowerCase())) parts.shift()
    const words = parts.filter((word) => word.length >= SHORTEST_USEFUL_KEY && !FILLER_WORDS.has(word.toLowerCase()))
    const candidates = [parts.join(' '), words[words.length - 1] ?? '']
    const taken = new Set(existing.map((key) => key.trim().toLowerCase()))
    const suggested: string[] = []
    for (const candidate of candidates) {
        const key = candidate.toLowerCase()
        if (candidate.length < SHORTEST_USEFUL_KEY || taken.has(key)) continue
        taken.add(key)
        suggested.push(candidate)
    }
    return suggested
}
