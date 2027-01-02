/**
 * The running transcript of the live call: every final user line (STT) and every
 * character reply as it streams, in order. Captions show only the current turn;
 * this keeps the whole conversation so the call screen can show it and the end
 * panel can recap it. After a disconnect, saved turns fill gaps in the stream.
 *
 * Fed by `useVoiceCallController` through `reduceLiveTranscript`:
 * - `transcript_final` adds the user line. A newer utterance that superseded an
 *   unanswered one arrives with the merged text, so it replaces that line instead
 *   of repeating it;
 * - `voice_turn_start` opens the character line, deltas append to it;
 * - a truncation (`kept_chars`, code points as the BFF counts) cuts it where
 *   playback stopped and marks it interrupted, as does a barge-in or a cancel;
 * - a failed turn that said nothing drops its empty line.
 */
import { stripSpeechMarkupV1 } from '@/shared/voice/speechMarkup'
import type { CallTranscriptSegment, VoiceInputEvent } from '@/shared/types/voice.types'

export interface LiveTranscriptLine {
    /** `${role}:${turnId}` — stable React key. */
    id: string
    turnId: string
    role: 'user' | 'assistant'
    text: string
    /** Character line still receiving text. */
    streaming: boolean
    /** Character line cut short (barge-in, cancel, truncation). */
    interrupted: boolean
    /** Temporary microphone caption until the stored turn ID arrives. */
    input?: { generation: number; seq: number; revision: number }
}

export type LiveTranscriptEvent =
    | { type: 'reset' }
    | { type: 'recover'; segments: readonly CallTranscriptSegment[] }
    | { type: 'user_input'; frame: Extract<VoiceInputEvent, { type: 'voice_input_text' }> }
    | { type: 'clear_drafts' }
    | { type: 'user_final'; turnId: string; text: string; seq?: number }
    | { type: 'assistant_start'; turnId: string }
    | { type: 'assistant_delta'; turnId: string; content: string }
    | { type: 'assistant_truncate'; turnId: string; keptChars: number }
    | { type: 'assistant_end'; turnId: string; status: 'completed' | 'interrupted' | 'failed'; partial?: boolean }
    | { type: 'assistant_interrupted'; turnId: string }
    /** The call is over: nothing streams any more. */
    | { type: 'settle' }

const EMPTY: readonly LiveTranscriptLine[] = Object.freeze([])

function normalize(text: string): string {
    return text.trim().toLowerCase().replace(/\s+/g, ' ')
}

function lineId(role: LiveTranscriptLine['role'], turnId: string): string {
    return `${role}:${turnId}`
}

function recoverTranscript(lines: readonly LiveTranscriptLine[], segments: readonly CallTranscriptSegment[]): readonly LiveTranscriptLine[] {
    const storedInputs = new Set(segments.filter(segment => segment.role === 'user' && segment.text?.trim())
        .map(segment => segment.seq))
    const remaining = lines.filter(line => !line.input || !storedInputs.has(line.input.seq))
    const live = new Map(remaining.map((line) => [line.id, line]))
    const confirmed = new Map<string, LiveTranscriptLine>()
    // The response is ordered by utterance. Group the two roles by turn,
    // including a live reply whose user line was the only persisted one.
    const turns = new Set<string>()
    for (const segment of segments) {
        const { turn_id: turnId, role, text } = segment
        if (!turnId || typeof text !== 'string' || !text.trim() || (role !== 'assistant' && role !== 'user')) continue
        const id = lineId(role, turnId)
        const prior = live.get(id)
        turns.add(turnId)
        // A late read may predate a voluntary cut or contain only a prefix.
        // The user receipt holds the last segment of a merged utterance.
        const partial = role === 'assistant' && (segment.partial === true || segment.status === 'failed')
        const keepVisible = !partial && prior && (prior.interrupted || (prior.text.length > text.length
            && (role === 'user' || prior.text.startsWith(text))))
        confirmed.set(id, { id, turnId, role, text: keepVisible ? prior.text : text, streaming: false, interrupted: partial || !!prior?.interrupted })
    }
    if (!confirmed.size) return lines
    for (const line of remaining) turns.add(line.turnId)
    const merged: LiveTranscriptLine[] = []
    for (const turnId of turns) {
        for (const role of ['user', 'assistant'] as const) {
            const id = lineId(role, turnId)
            const line = confirmed.get(id) ?? live.get(id)
            if (line) merged.push(line)
        }
    }
    return merged
}

function updateAssistant(
    lines: readonly LiveTranscriptLine[],
    turnId: string,
    update: (line: LiveTranscriptLine) => LiveTranscriptLine | null,
): readonly LiveTranscriptLine[] {
    const index = lines.findIndex((line) => line.role === 'assistant' && line.turnId === turnId)
    if (index < 0) return lines
    const next = update(lines[index])
    if (next === lines[index]) return lines
    const copy = [...lines]
    if (next) copy[index] = next
    else copy.splice(index, 1)
    return copy
}

export function reduceLiveTranscript(lines: readonly LiveTranscriptLine[], event: LiveTranscriptEvent): readonly LiveTranscriptLine[] {
    switch (event.type) {
        case 'reset':
            return lines.length ? EMPTY : lines
        case 'recover':
            return recoverTranscript(lines, event.segments)
        case 'clear_drafts':
            return lines.some(line => line.input && line.streaming) ? lines.filter(line => !line.input || !line.streaming) : lines
        case 'user_input': {
            const { generation, turn_seq: seq, revision, state } = event.frame
            const index = lines.findIndex(line => line.input?.generation === generation && line.input.seq === seq)
            const prior = lines[index]
            if (prior?.input && revision <= prior.input.revision) return lines
            if (state === 'discarded' || !event.frame.text.trim()) {
                return prior ? lines.filter(line => line !== prior) : lines
            }
            const turnId = 'input-' + generation + '-' + seq
            const caption: LiveTranscriptLine = {
                id: lineId('user', turnId), turnId, role: 'user', text: event.frame.text, streaming: state === 'draft',
                interrupted: false, input: { generation, seq, revision },
            }
            if (!prior) return [...lines, caption]
            return lines.map(line => line === prior ? caption : line)
        }
        case 'settle':
            return lines.some(line => line.streaming)
                ? lines.filter(line => !line.input || !line.streaming).map(line => line.streaming ? { ...line, streaming: false } : line)
                : lines
        case 'user_final': {
            const text = event.text.trim()
            if (event.seq !== undefined) {
                const position = lines.findIndex(line => line.input?.seq === event.seq)
                if (position >= 0) {
                    const confirmed = reduceLiveTranscript(lines.slice(0, position), {
                        type: 'user_final', turnId: event.turnId, text,
                    })
                    return [...confirmed, ...lines.slice(position + 1)]
                }
            }
            if (!text) return lines
            const existing = lines.findIndex((line) => line.role === 'user' && line.turnId === event.turnId)
            if (existing >= 0) {
                if (lines[existing].text === text) return lines
                const copy = [...lines]
                copy[existing] = { ...copy[existing], text }
                return copy
            }
            const last = lines[lines.length - 1]
            // The server merged an unanswered utterance into this turn: the new text contains it.
            if (last?.role === 'user' && !last.input && normalize(text).includes(normalize(last.text))) {
                return [...lines.slice(0, -1), { ...last, id: lineId('user', event.turnId), turnId: event.turnId, text }]
            }
            return [...lines, { id: lineId('user', event.turnId), turnId: event.turnId, role: 'user', text, streaming: false, interrupted: false }]
        }
        case 'assistant_start': {
            if (lines.some((line) => line.role === 'assistant' && line.turnId === event.turnId)) return lines
            // Any older reply still marked streaming is over once a new one starts.
            const settled = lines.map((line) => (line.streaming && !line.input ? { ...line, streaming: false } : line))
            const user = settled.findIndex(line => line.role === 'user' && line.turnId === event.turnId)
            settled.splice(user < 0 ? settled.length : user + 1, 0, {
                id: lineId('assistant', event.turnId), turnId: event.turnId, role: 'assistant',
                text: '', streaming: true, interrupted: false,
            })
            return settled
        }
        case 'assistant_delta':
            if (!event.content) return lines
            return updateAssistant(lines, event.turnId, (line) => (line.interrupted || !line.streaming ? line : { ...line, text: `${line.text}${event.content}` }))
        case 'assistant_truncate': {
            if (!Number.isInteger(event.keptChars) || event.keptChars < 0) return lines
            return updateAssistant(lines, event.turnId, (line) => {
                const points = Array.from(line.text)
                if (points.length <= event.keptChars && line.interrupted) return line
                return { ...line, text: points.slice(0, event.keptChars).join(''), interrupted: true, streaming: false }
            })
        }
        case 'assistant_interrupted':
            return updateAssistant(lines, event.turnId, (line) => (line.interrupted && !line.streaming ? line : { ...line, interrupted: true, streaming: false }))
        case 'assistant_end':
            return updateAssistant(lines, event.turnId, (line) => {
                if (event.status === 'failed' && !line.text.trim()) return null
                const interrupted = line.interrupted || event.status !== 'completed' || event.partial === true
                if (!line.streaming && interrupted === line.interrupted) return line
                return { ...line, streaming: false, interrupted }
            })
    }
}

/**
 * A line as shown: character lines without the speech markup the model writes for
 * the voice (`<#0.5#>`, `(laughs)`); a streaming line may end mid-token, so it is
 * stripped as a partial.
 */
export function lineDisplayText(line: LiveTranscriptLine): string {
    return line.role === 'assistant' ? stripSpeechMarkupV1(line.text, { partial: line.streaming }) : line.text
}
