/**
 * What the copilot's turns did to a book, and what they left for the author to
 * decide.
 *
 * A new entry and a removal are offers: each goes in when the author says so. A
 * change of an entry that is there goes into the draft by itself only when it
 * answers what was asked and nobody has touched that text since; otherwise it
 * waits beside it. Undoing a turn puts back what it wrote, except where the
 * author wrote afterwards.
 */
import type { Lorebook } from '@/shared'
import { isBlank, sameValue } from '@/features/creation/common/copilot/cardEdits'
import type { LorebookChange } from '../lorebookChanges'
import { readLore, sameEntry, samePlace, type RemovedEntry } from './loreEdits'

/** What the author asked for, which decides how much of a reply goes in by itself. */
export type LoreRun =
    | { kind: 'chat' }
    /** New entries to choose from. */
    | { kind: 'propose' }
    /** The empty text and keywords of one entry. */
    | { kind: 'complete'; entry: string }
    | { kind: 'write'; entry: string }
    | { kind: 'shorten'; entry: string }
    | { kind: 'review' }

/** A new entry, or the removal of one. */
export interface LoreOffer {
    change: LorebookChange
    dropped?: boolean
    /** The entry this offer took out, for the author to put it back. */
    removed?: RemovedEntry
}

export interface LoreTurn {
    /** The id of the request that brought it. */
    id: string
    run: LoreRun
    /** In the draft. `before` is what the draft said, to put it back. */
    written: LorebookChange[]
    offers: LoreOffer[]
    /** Another version of something the author has written: it waits for them. `before` is the text it was asked about. */
    waiting: LorebookChange[]
    /** What the copilot would also change, and nobody asked for. */
    unasked: LorebookChange[]
    undone?: { kept: LorebookChange[] }
}

function goesTo(run: LoreRun, change: LorebookChange, now: unknown): 'written' | 'waiting' | 'unasked' {
    const blank = isBlank(now)
    if (run.kind === 'chat') return blank || sameValue(now, change.before) ? 'written' : 'waiting'
    if (!('entry' in run) || change.id !== run.entry) return 'unasked'
    if (run.kind === 'complete') {
        const asked = (change.field === 'content' || change.field === 'keys') && isBlank(change.before)
        return !asked ? 'unasked' : blank ? 'written' : 'waiting'
    }
    if (change.field !== 'content') return 'unasked'
    return run.kind === 'write' && blank ? 'written' : 'waiting'
}

/** Sorts out what a reply proposes, against the draft as it is when the reply arrives. */
export function settleLore(id: string, run: LoreRun, changes: readonly LorebookChange[], book: Lorebook): LoreTurn {
    const turn: LoreTurn = { id, run, written: [], offers: [], waiting: [], unasked: [] }
    for (const change of changes) {
        const there = change.id !== undefined && book.entries.some((entry) => entry.id === change.id)
        if (change.op === 'add' || change.op === 'delete') {
            if (there === (change.op === 'delete')) turn.offers.push({ change })
            continue
        }
        if (change.op === 'update' && !there) continue
        const now = readLore(book, change)
        if (sameValue(now, change.after)) continue
        const place = goesTo(run, change, now)
        turn[place].push(place === 'written' ? { ...change, before: now ?? null } : change)
    }
    return turn
}

/** Remembers a turn. What an earlier one left waiting in the same place gives way to it. */
export function withLoreTurn(turns: readonly LoreTurn[], turn: LoreTurn): LoreTurn[] {
    const places = [...turn.written, ...turn.waiting]
    return [
        ...turns.filter((item) => item.id !== turn.id)
            .map((item) => ({ ...item, waiting: item.waiting.filter((change) => !places.some((place) => samePlace(place, change))) })),
        turn,
    ]
}

/** `open`: the author decides. `there`: as it was proposed. `edited`: the author went on with it. `gone`: nothing left to remove. */
export type OfferState = 'open' | 'dropped' | 'there' | 'edited' | 'gone'

export function offerState(offer: LoreOffer, book: Lorebook): OfferState {
    const { change, dropped, removed } = offer
    const there = book.entries.some((entry) => entry.id === change.id)
    if (change.op === 'add' && there) return sameEntry(book, change) ? 'there' : 'edited'
    if (change.op === 'delete' && !there) return removed ? 'there' : 'gone'
    return dropped ? 'dropped' : 'open'
}

const without = (changes: readonly LorebookChange[], gone: readonly LorebookChange[]) =>
    changes.filter((change) => !gone.some((item) => samePlace(item, change)))

/** The author took these: they are in the draft now. `taken` says in `before` what the draft held. */
export function takenLore(turn: LoreTurn, taken: readonly LorebookChange[]): LoreTurn {
    return {
        ...turn,
        written: [...without(turn.written, taken), ...taken.map((change) => {
            // Taken over something this same turn had written: undoing goes back to what the author had.
            const first = turn.written.find((item) => samePlace(item, change))
            return first && sameValue(first.after, change.before) ? { ...change, before: first.before } : change
        })],
        waiting: without(turn.waiting, taken),
        unasked: without(turn.unasked, taken),
    }
}

/** The author does not want these. */
export const dismissedLore = (turn: LoreTurn, gone: readonly LorebookChange[]): LoreTurn => ({ ...turn, waiting: without(turn.waiting, gone) })

/** The author put these back themselves, one by one. */
export const takenBackLore = (turn: LoreTurn, back: readonly LorebookChange[]): LoreTurn => ({ ...turn, written: without(turn.written, back) })

export const changeOffer = (turn: LoreTurn, id: string, change: Partial<LoreOffer>): LoreTurn => ({
    ...turn,
    offers: turn.offers.map((offer) => (offer.change.id === id ? { ...offer, ...change } : offer)),
})

/** What putting a turn back writes, and what stays because the author changed it afterwards. */
export function undoLore(turn: LoreTurn, book: Lorebook): { changes: LorebookChange[]; kept: LorebookChange[] } {
    const changes: LorebookChange[] = []
    const kept: LorebookChange[] = []
    for (const change of turn.written) {
        const now = readLore(book, change)
        if (now === undefined) continue
        if (sameValue(now, change.after)) changes.push({ ...change, before: change.after, after: change.before })
        else kept.push(change)
    }
    return { changes, kept }
}

const isText = (entry: string) => (change: LorebookChange) => change.id === entry && change.field === 'content'

/** The version of an entry's text that waits for the author, if there is one. */
export function waitingText(turns: readonly LoreTurn[], entry: string): { turn: LoreTurn; change: LorebookChange } | null {
    for (let index = turns.length - 1; index >= 0; index -= 1) {
        const turn = turns[index]
        const change = turn.undone ? undefined : turn.waiting.find(isText(entry))
        if (change) return { turn, change }
    }
    return null
}

/**
 * Whether an entry's text is the copilot's and the author has not touched it.
 * `change` is there when it replaced something, or a blank, and can be put back;
 * an entry the copilot proposed whole is undone from its own card.
 */
export function writtenText(turns: readonly LoreTurn[], entry: string, book: Lorebook): { turn: LoreTurn; change: LorebookChange | null } | null {
    const now = readLore(book, { id: entry, field: 'content', before: null, after: null })
    if (isBlank(now)) return null
    for (let index = turns.length - 1; index >= 0; index -= 1) {
        const turn = turns[index]
        const change = turn.undone ? undefined : turn.written.find(isText(entry))
        if (change) return sameValue(now, change.after) ? { turn, change } : null
        const added = turn.offers.find((offer) => offer.change.op === 'add' && offer.change.id === entry)
        if (added) return sameValue(now, (added.change.after as Record<string, unknown>).content) ? { turn, change: null } : null
    }
    return null
}
