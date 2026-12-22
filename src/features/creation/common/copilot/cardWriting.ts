/**
 * A whole card arriving in an open form, piece by piece.
 *
 * The reply streams one text at a time. Each piece goes into its place while the
 * place still holds only what this run wrote: the first letter the author types
 * there makes it theirs, and the run leaves it alone from then on.
 */
import { cardEdits, type CopilotRun, type CopilotTarget, type CopilotTurn } from './copilotLedger'
import { isAttribute, isBlank, placeKey, readPlace, sameValue, type CardDocument, type CardEdit, type CardPlace } from './cardEdits'

export interface PreviewPiece {
    path: Array<string | number>
    /** All the text that place has so far. */
    text: string
}

/** The card as far as it has been written. A category counts from its first attribute, when its name is whole. */
export function partialCard(pieces: Iterable<PreviewPiece>): CardDocument {
    const card: Record<string, unknown> = {}
    const lists = new Map<string, string[]>()
    const names = new Map<number, string>()
    const about = new Map<number, string>()
    const attributes = new Map<number, Map<string, string>>()
    for (const { path, text } of pieces) {
        const [field, index, part, , attribute] = path
        if (typeof field !== 'string') continue
        if (path.length === 1) card[field] = text
        else if (field !== 'category') {
            if (path.length === 2 && typeof index === 'number') {
                const list = lists.get(field) ?? []
                list[index] = text
                lists.set(field, list)
            }
        } else if (typeof index !== 'number') continue
        else if (part === 'name') names.set(index, text)
        else if (part === 'description') about.set(index, text)
        else if (part === 'attributes' && typeof attribute === 'string') {
            attributes.set(index, (attributes.get(index) ?? new Map<string, string>()).set(attribute, text))
        }
    }
    for (const [field, list] of lists) card[field] = list.filter((item) => item?.trim())
    const categories = [...attributes].sort(([a], [b]) => a - b).flatMap(([index, values]) => {
        const name = names.get(index)?.trim()
        return name ? [{ name, description: about.get(index) ?? '', attributes: [...values].map(([key, value]) => ({ [key]: value })) }] : []
    })
    if (categories.length > 0) card.category = categories
    return card
}

export interface CardWriting {
    /** What this piece of the card puts in the form now. */
    next: (card: CardDocument, target: CopilotTarget) => CardEdit[]
    /** The whole card arrived: what is left to write, and what was shown on the way that it does not have. */
    finish: (card: CardDocument, target: CopilotTarget) => CardEdit[]
    /** The categories the run added, by name. */
    started: () => string[]
    /** What the run wrote and the author has not made theirs, as one turn. */
    turn: (id: string, partial: boolean) => CopilotTurn
    /** Whether anything reached the form. */
    wrote: () => boolean
}

const RUN: CopilotRun = { kind: 'card' }

export function startCardWriting(fields: readonly string[]): CardWriting {
    const written = new Map<string, CardEdit>()
    const theirs = new Set<string>()
    const started = new Map<string, string>()

    const remember = (edits: CardEdit[], target: CopilotTarget) => {
        for (const edit of edits) {
            const key = placeKey(edit.place)
            written.set(key, { ...edit, before: written.get(key)?.before ?? null })
            if (isAttribute(edit.place) && !target.hasCategory(edit.place.category)) {
                started.set(edit.place.category.trim().toLowerCase(), edit.place.category.trim())
            }
        }
        return edits
    }
    /** Whether the place is still this run's to write. */
    const free = (place: CardPlace, target: CopilotTarget) => {
        const key = placeKey(place)
        if (theirs.has(key)) return false
        const now = readPlace(target.card, place)
        const mine = written.get(key)
        if (mine ? sameValue(now, mine.after) : isBlank(now)) return true
        theirs.add(key)
        return false
    }
    const next = (card: CardDocument, target: CopilotTarget) => remember(
        cardEdits(card, fields, target).filter((edit) => free(edit.place, target) && !sameValue(readPlace(target.card, edit.place), edit.after)), target)

    return {
        next,
        finish: (card, target) => {
            const whole = new Set(cardEdits(card, fields, target).map((edit) => placeKey(edit.place)))
            const dropped = [...written.values()].filter((edit) => !whole.has(placeKey(edit.place)) && free(edit.place, target))
            for (const edit of dropped) written.delete(placeKey(edit.place))
            return [...dropped.map((edit) => ({ ...edit, before: edit.after, after: null })), ...next(card, target)]
        },
        started: () => [...started.values()],
        turn: (id, partial) => {
            const mine = [...written.values()].filter((edit) => !theirs.has(placeKey(edit.place)))
            const kept = new Set(mine.flatMap(({ place }) => (isAttribute(place) ? [place.category.trim().toLowerCase()] : [])))
            return {
                id, run: RUN, written: mine, waiting: [], omitted: [], unasked: [],
                started: [...started].filter(([key]) => kept.has(key)).map(([, name]) => name),
                ...(partial ? { partial: true } : {}),
            }
        },
        wrote: () => written.size > 0,
    }
}
