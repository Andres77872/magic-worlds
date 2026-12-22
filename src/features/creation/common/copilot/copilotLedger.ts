/**
 * What each copilot turn did to the form, and how to take it back.
 *
 * A turn is remembered by the request that produced it. It keeps what it wrote
 * (each place with what was there), what waits for the author, and what it left
 * alone. Nothing here writes: these functions decide, and the creator's form
 * applies the edits they return.
 */
import {
    editsOfCard,
    isAttribute,
    isBlank,
    placeKey,
    readPlace,
    reversed,
    samePlace,
    sameValue,
    type CardDocument,
    type CardEdit,
    type CardPlace,
} from './cardEdits'

export type RewriteHow = 'improve' | 'wording' | 'shorter' | 'sharper'

/** What the author asked for, which decides what happens with the answer. */
export type CopilotRun =
    /** Their own words: what the turn changes goes into the form. */
    | { kind: 'chat' }
    /** Blank places to fill: one field, or everything the copilot usually fills. */
    | { kind: 'fill'; places: CardPlace[]; one?: boolean }
    /** Another version of a written place. It waits there until the author takes it. */
    | { kind: 'rewrite'; place: CardPlace; how: RewriteHow }
    /** Categories to choose from. None goes in by itself. */
    | { kind: 'categories' }
    /** Findings about the card. Nothing goes in by itself. */
    | { kind: 'review' }
    /** Answers to choose from for one place. */
    | { kind: 'ideas'; place: CardPlace }
    /** A whole card from one idea, into whatever is still blank. */
    | { kind: 'card' }
    /** Not the copilot's: what a connected app saved in the draft while the form had unsaved work. */
    | { kind: 'app' }

export interface CopilotTurn {
    /** The request that produced it. */
    id: string
    run: CopilotRun
    /** In the form, as it was written. */
    written: CardEdit[]
    /** Not in the form until the author takes it. `before` is the text the reply was about, which may not be there any more. */
    waiting: CardEdit[]
    /** Attributes the reply left out. They are still in the form. */
    omitted: CardEdit[]
    /** Changes nobody asked for. They were not taken. */
    unasked: CardEdit[]
    /** Categories the turn started, by name. */
    started: string[]
    /** Taken back, except for what the author had changed since. */
    undone?: { kept: CardPlace[] }
    /** It ended before the card was whole. */
    partial?: boolean
}

/** What a turn asks of the form it is written into. */
export interface CopilotTarget {
    /** The card as the form holds it now. */
    card: CardDocument
    /** Whether the form has somewhere to put this place. */
    accepts: (place: CardPlace) => boolean
    /** Whether the form already shows a category with this name, filled or not. */
    hasCategory: (name: string) => boolean
}

export interface TurnChanges {
    edits: readonly CardEdit[]
    omitted?: readonly CardEdit[]
    /** The author asked to remove them: they are taken out, not kept as forgotten. */
    removals?: boolean
}

const startedBy = (edits: readonly CardEdit[], target: CopilotTarget) => {
    const started = new Map<string, string>()
    for (const { place } of edits) {
        if (isAttribute(place) && !target.hasCategory(place.category)) started.set(place.category.trim().toLowerCase(), place.category.trim())
    }
    return [...started.values()]
}

/**
 * Sorts what a reply would change into what goes in, what waits and what is left
 * out. A place the author wrote in while the turn ran always waits: their text is
 * newer than the one the reply was about.
 */
export function settleTurn(id: string, run: CopilotRun, changes: TurnChanges, target: CopilotTarget): CopilotTurn {
    const written: CardEdit[] = []
    const waiting: CardEdit[] = []
    const unasked: CardEdit[] = []
    const asked = run.kind === 'fill' ? new Set(run.places.map(placeKey)) : run.kind === 'rewrite' ? new Set([placeKey(run.place)]) : null
    const incoming = changes.removals ? [...changes.edits, ...(changes.omitted ?? [])] : changes.edits

    for (const edit of incoming) {
        const now = readPlace(target.card, edit.place)
        if (sameValue(now, edit.after)) continue
        const next: CardEdit = { ...edit, before: now ?? null }
        if (!target.accepts(edit.place) || (asked && !asked.has(placeKey(edit.place)))) unasked.push(next)
        else if (run.kind === 'chat' || run.kind === 'app') {
            if (sameValue(now, edit.before)) written.push(next)
            else waiting.push(edit)
        } else if (run.kind === 'fill') {
            if (isBlank(now)) written.push(next)
            else waiting.push(edit)
        } else if (run.kind === 'categories') {
            const fresh = isAttribute(edit.place) && !target.hasCategory(edit.place.category)
            ;(fresh ? waiting : unasked).push(next)
        } else if (run.kind === 'card') {
            // The author's own fields stand. The writer knew them, so saying so once is enough.
            if (isBlank(now)) written.push(next)
        } else waiting.push(edit)
    }
    return {
        id,
        run,
        written,
        waiting,
        omitted: changes.removals ? [] : (changes.omitted ?? []).filter((edit) => !isBlank(readPlace(target.card, edit.place))),
        unasked,
        started: startedBy(written, target),
    }
}

/** The part of a whole card that goes into the form: what it still has blank and this run did not already write. */
export function cardEdits(card: CardDocument, fields: readonly string[], target: CopilotTarget): CardEdit[] {
    return editsOfCard(card, fields).filter((edit) => target.accepts(edit.place))
}

/** What undoing a turn writes back, and what it leaves because the author changed it after. */
export function undoEdits(turn: CopilotTurn, card: CardDocument): { edits: CardEdit[]; kept: CardPlace[] } {
    const edits: CardEdit[] = []
    const kept: CardPlace[] = []
    for (const edit of turn.written) {
        if (sameValue(readPlace(card, edit.place), edit.after)) edits.push(reversed(edit))
        else kept.push(edit.place)
    }
    return { edits, kept }
}

/** The last turn whose text still stands in a place, untouched by the author. */
export function writtenAt(turns: readonly CopilotTurn[], place: CardPlace, card: CardDocument): { turn: CopilotTurn; edit: CardEdit } | null {
    const now = readPlace(card, place)
    if (isBlank(now)) return null
    for (let index = turns.length - 1; index >= 0; index -= 1) {
        const turn = turns[index]
        if (turn.undone) continue
        const edit = turn.written.find((item) => samePlace(item.place, place))
        if (edit && sameValue(edit.after, now)) return { turn, edit }
    }
    return null
}

/** What waits for the author in a place: the newest proposal for it. */
export function waitingAt(turns: readonly CopilotTurn[], place: CardPlace): { turn: CopilotTurn; edit: CardEdit } | null {
    for (let index = turns.length - 1; index >= 0; index -= 1) {
        const turn = turns[index]
        // Categories and findings are chosen in the chat, where they are listed.
        if (turn.undone || turn.run.kind === 'categories' || turn.run.kind === 'review') continue
        const edit = turn.waiting.find((item) => samePlace(item.place, place))
        if (edit) return { turn, edit }
    }
    return null
}

const without = (edits: readonly CardEdit[], gone: readonly CardPlace[]) =>
    edits.filter((edit) => !gone.some((place) => samePlace(place, edit.place)))

/** A turn after the author took some of what waited. */
export function taken(turn: CopilotTurn, edits: readonly CardEdit[], started: readonly string[]): CopilotTurn {
    const places = edits.map((edit) => edit.place)
    return {
        ...turn,
        waiting: without(turn.waiting, places),
        omitted: without(turn.omitted, places),
        written: [...without(turn.written, places), ...edits],
        started: [...new Set([...turn.started, ...started])],
        undone: undefined,
    }
}

/** A turn after the author turned down some of what waited. */
export const dismissed = (turn: CopilotTurn, places: readonly CardPlace[]): CopilotTurn => ({ ...turn, waiting: without(turn.waiting, places) })

/** A turn after some of what it wrote went back to what it was. */
export function takenBack(turn: CopilotTurn, places: readonly CardPlace[]): CopilotTurn {
    const written = without(turn.written, places)
    return written.length > 0 ? { ...turn, written } : { ...turn, written, undone: { kept: [] } }
}

/** A turn after the author chose one of the categories it offers. The offer stays in its list, to be taken out from there. */
export function chosen(turn: CopilotTurn, edits: readonly CardEdit[]): CopilotTurn {
    const places = edits.map((edit) => edit.place)
    return { ...turn, written: [...without(turn.written, places), ...edits] }
}

/** The same turn after a category it offered was taken out of the form. */
export const unchosen = (turn: CopilotTurn, places: readonly CardPlace[]): CopilotTurn => ({ ...turn, written: without(turn.written, places) })

/** What a turn offers grouped by category, in the order it was offered. */
export function offeredCategories(turn: CopilotTurn): { name: string; description: string; edits: CardEdit[] }[] {
    const groups = new Map<string, { name: string; description: string; edits: CardEdit[] }>()
    for (const edit of turn.waiting) {
        if (!isAttribute(edit.place)) continue
        const key = edit.place.category.trim().toLowerCase()
        const group = groups.get(key) ?? { name: edit.place.category.trim(), description: edit.category?.description ?? '', edits: [] }
        group.edits.push(edit)
        groups.set(key, group)
    }
    return [...groups.values()]
}

/**
 * Newer proposals replace older ones for the same place: two versions waiting in
 * one field would leave the author choosing between texts they cannot see.
 */
export function withTurn(turns: readonly CopilotTurn[], turn: CopilotTurn): CopilotTurn[] {
    const places = turn.waiting.map((edit) => edit.place)
    const rest = turns.filter((item) => item.id !== turn.id)
    return [...(places.length ? rest.map((item) => (item.run.kind === 'categories' ? item : dismissed(item, places))) : rest), turn]
}

/** The category an edit goes in, when its turn started that category. */
export function startedCategory(turn: Pick<CopilotTurn, 'started'>, { place }: CardEdit): string | undefined {
    if (!isAttribute(place)) return undefined
    const category = place.category.trim().toLowerCase()
    return turn.started.find((name) => name.trim().toLowerCase() === category)
}

/** The places a set of edits covers, without repeating one. */
export function placesOf(edits: readonly CardEdit[]): CardPlace[] {
    return edits.map((edit) => edit.place).filter((place, index, all) => all.findIndex((other) => samePlace(other, place)) === index)
}
