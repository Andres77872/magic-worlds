/**
 * Several entries from one pasted text, without AI: each heading starts an entry, everything until the next heading
 * is its text, and its keywords are the ones its title suggests. Text before the first heading, or a text with no
 * headings at all, is offered paragraph by paragraph as entries without a title. Nothing is shortened or left out:
 * every line of the text lands in exactly one item.
 */
import { suggestKeysFromTitle } from './keySuggestions'

export interface TextEntry {
    title: string
    content: string
    keys: string[]
}

export interface TextEntries {
    items: TextEntry[]
    /** Whether the text had headings; without them every item is a paragraph without a title. */
    headings: boolean
}

// A Markdown heading: up to three spaces, one to six #, a space, the title and any closing #.
const HEADING = /^ {0,3}#{1,6}[ \t]+(.*?)(?:[ \t]+#+)?[ \t]*$/
// The emphasis around a whole title ("**Mara**") is formatting, not part of the name.
const EMPHASIS = /^([*_]{1,3})(.+)\1$/

/** The lines without the blank ones at either end; the lines between keep their spacing. */
function block(lines: string[]): string {
    let start = 0
    let end = lines.length
    while (start < end && !lines[start].trim()) start += 1
    while (end > start && !lines[end - 1].trim()) end -= 1
    return lines.slice(start, end).join('\n')
}

function paragraphs(lines: string[]): string[] {
    const found: string[] = []
    let current: string[] = []
    for (const line of [...lines, '']) {
        if (line.trim()) {
            current.push(line)
        } else if (current.length) {
            found.push(block(current))
            current = []
        }
    }
    return found
}

export function entriesFromText(text: string): TextEntries {
    const sections: { title: string | null; lines: string[] }[] = [{ title: null, lines: [] }]
    for (const line of text.replace(/\r\n?/g, '\n').split('\n')) {
        const heading = HEADING.exec(line)
        if (heading) {
            const title = heading[1].trim()
            sections.push({ title: title.replace(EMPHASIS, '$2').trim(), lines: [] })
        } else {
            sections[sections.length - 1].lines.push(line)
        }
    }
    const items = sections.flatMap(({ title, lines }): TextEntry[] =>
        title === null
            ? paragraphs(lines).map((content) => ({ title: '', content, keys: [] }))
            : [{ title, content: block(lines), keys: suggestKeysFromTitle(title) }],
    )
    return { items, headings: sections.length > 1 }
}
