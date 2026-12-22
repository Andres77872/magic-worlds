/**
 * What the copilot's chat shows beside the messages: the questions it asks
 * without a model, the review by local rules and what a whole card left. Plain
 * data, so an unsaved card brings it back after a reload.
 *
 * Every entry says after which message it goes. One whose message is gone (a
 * stopped reply, once the thread is read again) goes after the ones before it.
 */
import type { AssistantCardType } from '@/shared/types/assistant.types'
import { isBlank, readPlace, type CardDocument } from './cardEdits'
import { COPILOT_KINDS, type InterviewQuestion } from './copilotKinds'

/** The message an entry goes after. Local messages have a negative id until the server names them. */
export interface LogAnchor {
    id: number
    sequence: number
}

type LogBody =
    | { kind: 'author' | 'copilot'; text: string }
    /** «Who are they?»: the next message is the idea for the whole card. */
    | { kind: 'idea'; done?: boolean }
    /** The whole card written by the turn with this id. */
    | { kind: 'card'; turn: string }
    /** A whole card that ended early, with the idea to try again. */
    | { kind: 'failed'; idea: string; message: string; done?: boolean }
    /** The review by local rules, read from the card as it is now. */
    | { kind: 'review' }
    /** One question of the interview: the next message is what the field will say. */
    | { kind: 'question'; question: string; done?: boolean; answered?: boolean }

export type CopilotLogEntry = LogBody & { id: string; after: LogAnchor | null }
export type NewLogEntry = LogBody

/** What the next message the author types answers, when the copilot has just asked something. */
export function openPrompt(log: readonly CopilotLogEntry[]): Extract<CopilotLogEntry, { kind: 'idea' | 'question' }> | null {
    for (let index = log.length - 1; index >= 0; index -= 1) {
        const entry = log[index]
        if ((entry.kind === 'idea' || entry.kind === 'question') && !entry.done) return entry
    }
    return null
}

/** The author went on to something else: what was asked no longer waits for an answer. */
export const closePrompts = (log: readonly CopilotLogEntry[]): CopilotLogEntry[] =>
    log.map((entry) => ((entry.kind === 'idea' || entry.kind === 'question' || entry.kind === 'failed') && !entry.done ? { ...entry, done: true } : entry))

/** The questions of the interview that is going on: the ones after it was last asked for. */
export function currentRound(log: readonly CopilotLogEntry[]): Extract<CopilotLogEntry, { kind: 'question' }>[] {
    const round: Extract<CopilotLogEntry, { kind: 'question' }>[] = []
    for (let index = log.length - 1; index >= 0; index -= 1) {
        const entry = log[index]
        if (entry.kind === 'question') round.unshift(entry)
        else if (entry.kind !== 'author') break
    }
    return round
}

export function questionById(cardType: AssistantCardType, id: string): InterviewQuestion | undefined {
    return COPILOT_KINDS[cardType].interview.find((question) => question.id === id)
}

/** The next thing to ask: about a field that is still blank and has not come up in this round. */
export function nextQuestion(cardType: AssistantCardType, card: CardDocument, asked: readonly string[] = []): InterviewQuestion | undefined {
    return COPILOT_KINDS[cardType].interview.find((question) => !asked.includes(question.id) && isBlank(readPlace(card, question.place)))
}

interface Positioned {
    message_id: number
    sequence_no: number
}

/** For each message, the entries drawn right after it; `start` go before the first one. */
export function placeEntries<Entry extends { after: LogAnchor | null }>(
    messages: readonly Positioned[],
    entries: readonly Entry[],
): { start: Entry[]; after: Map<number, Entry[]> } {
    const start: Entry[] = []
    const after = new Map<number, Entry[]>()
    for (const entry of entries) {
        const anchor = entry.after
        let host = anchor ? messages.find((message) => message.message_id === anchor.id) : undefined
        if (anchor && !host) {
            for (const message of messages) {
                if (message.message_id > 0 && message.sequence_no <= anchor.sequence) host = message
            }
        }
        if (!host) start.push(entry)
        else after.set(host.message_id, [...(after.get(host.message_id) ?? []), entry])
    }
    return { start, after }
}
