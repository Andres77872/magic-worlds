import type { TurnEntry } from '@/shared'

/**
 * The transcript mirrors the agent's context. Only completed rows reach the
 * model; a failed or stopped reply is skipped, so it is an attempt, not a
 * message. Its row has no content of its own: it either kept nothing, or kept
 * the text the reader had already seen (see `isPartialReply`).
 */
export function isUnsavedReply(turn: TurnEntry | undefined): boolean {
    return Boolean(turn && turn.type === 'ai' && !turn.isStreaming && turn.metadata?.interrupted === true)
}

/**
 * A failed or stopped reply whose shown text the server kept with it
 * (`metadata.partial`). It is still out of the model's context; the transcript
 * shows that text, marked incomplete.
 */
export function isPartialReply(turn: TurnEntry | undefined): boolean {
    return Boolean(turn && isUnsavedReply(turn) && turn.metadata?.partial === true && turn.segments?.length)
}

/** Why an unsaved reply ended: the player stopped it, or it failed. */
export function unsavedReplyReason(turn: TurnEntry): 'stopped' | 'failed' {
    return turn.metadata?.error_category === 'cancelled' ? 'stopped' : 'failed'
}

/**
 * Regenerating keeps every reply to a player message as a version. The server
 * flags all but the active one; flagged versions never reach the model.
 */
export function isInactiveVersion(turn: TurnEntry): boolean {
    return turn.type === 'ai' && turn.metadata?.inactive_variant === true
}

/** The stored versions of the latest reply, oldest first, and which one is shown. */
export interface ReplyVersions {
    ids: string[]
    index: number
}

export type TranscriptItem =
    | { kind: 'message'; turn: TurnEntry; versions?: ReplyVersions }
    | { kind: 'unsaved'; turn: TurnEntry }
    /** A reply that kept the text the reader saw; `tail` when nothing follows it (it can be tried again). */
    | { kind: 'partial'; turn: TurnEntry; tail: boolean }

function isStoredReply(turn: TurnEntry): boolean {
    return turn.type === 'ai' && !turn.isStreaming && !isUnsavedReply(turn)
}

/**
 * The reply shown for the latest player message: the one being written, else
 * the active version (the newest, should the server have none flagged active).
 */
export function latestExchangeReply(turns: TurnEntry[]): { shown?: TurnEntry; versions: ReplyVersions } {
    const start = lastUserIndex(turns)
    const replies = start < 0 ? [] : turns.slice(start + 1)
    const stored = replies.filter(isStoredReply)
    const writing = replies.find((turn) => turn.type === 'ai' && turn.isStreaming)
    const candidates = writing ? [...stored, writing] : stored
    const active = stored.filter((turn) => !isInactiveVersion(turn))
    const shown = writing ?? active[active.length - 1] ?? stored[stored.length - 1]
    return { shown, versions: { ids: candidates.map((turn) => turn.id), index: shown ? candidates.indexOf(shown) : -1 } }
}

/**
 * What the reader sees. Inactive versions and unsaved replies collapse: the
 * latest player message shows one reply (with its versions to switch between),
 * and an unsaved reply at the tail remains, as a notice offering a retry. A
 * reply that kept the text the reader saw shows that text at the tail, and
 * where the player moved on from it with nothing else answering that message.
 */
export function transcriptItems(turns: TurnEntry[]): TranscriptItem[] {
    const start = lastUserIndex(turns)
    const latest = latestExchangeReply(turns)
    const items: TranscriptItem[] = []
    turns.forEach((turn, index) => {
        if (isUnsavedReply(turn)) {
            const tail = index === turns.length - 1
            if (isPartialReply(turn) && (tail || leftInPlace(turns, index))) items.push({ kind: 'partial', turn, tail })
            else if (tail) items.push({ kind: 'unsaved', turn })
            return
        }
        if (start >= 0 && index > start && turn.type === 'ai') {
            if (turn !== latest.shown) return
            items.push(latest.versions.ids.length > 1 ? { kind: 'message', turn, versions: latest.versions } : { kind: 'message', turn })
            return
        }
        if (!isInactiveVersion(turn)) items.push({ kind: 'message', turn })
    })
    return items
}

/**
 * The player's next message follows this attempt, and no stored reply answers
 * the message it answered: it is the last thing the reader saw of that exchange.
 */
function leftInPlace(turns: TurnEntry[], index: number): boolean {
    if (turns[index + 1]?.type !== 'user') return false
    for (let earlier = index - 1; earlier >= 0 && turns[earlier].type !== 'user'; earlier--) {
        if (isStoredReply(turns[earlier])) return false
    }
    return true
}

/** Index of the player message the trailing replies answer, or -1. */
export function lastUserIndex(turns: TurnEntry[]): number {
    for (let index = turns.length - 1; index >= 0; index--) {
        if (turns[index].type === 'user') return index
    }
    return -1
}
