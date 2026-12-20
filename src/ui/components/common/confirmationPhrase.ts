/**
 * The text a person types to confirm a deletion: the start of the resource's name.
 *
 *     confirmationPhrase('The Long Road to the Northern Citadel')   // 'The Long Road to the Northern C'
 *     matchesConfirmationPhrase('  the long road to the northern c ', phrase)   // true
 *
 * The gate only guards against a misclick, so the comparison ignores letter case,
 * surrounding space and how whitespace is written (a pasted line break is a space).
 */

/** How much of a long name is asked for. More would only be tedious to type. */
export const CONFIRMATION_PHRASE_LENGTH = 30

function characters(text: string): string[] {
    if (typeof Intl !== 'undefined' && 'Segmenter' in Intl) {
        return Array.from(new Intl.Segmenter(undefined, { granularity: 'grapheme' }).segment(text), (part) => part.segment)
    }
    return Array.from(text)
}

function tidy(text: string): string {
    return text.normalize('NFC').replace(/\s+/g, ' ').trim()
}

/** The first `length` characters of `name` (whole characters, never half an emoji). */
export function confirmationPhrase(name: string, length: number = CONFIRMATION_PHRASE_LENGTH): string {
    return characters(tidy(name)).slice(0, length).join('').trimEnd()
}

export function matchesConfirmationPhrase(typed: string, phrase: string): boolean {
    return tidy(typed).toLowerCase() === tidy(phrase).toLowerCase()
}
