import { describe, expect, it } from 'vitest'
import { lineDisplayText, reduceLiveTranscript, type LiveTranscriptEvent, type LiveTranscriptLine } from './liveTranscript'

function run(events: LiveTranscriptEvent[], start: readonly LiveTranscriptLine[] = []): readonly LiveTranscriptLine[] {
    return events.reduce(reduceLiveTranscript, start)
}

const summary = (lines: readonly LiveTranscriptLine[]) => lines.map((line) => `${line.role}:${line.turnId}:${line.text}${line.interrupted ? ':cut' : ''}${line.streaming ? ':…' : ''}`)

describe('reduceLiveTranscript', () => {
    const caption = (seq: number, revision: number, state: 'draft' | 'final' | 'discarded', text: string): LiveTranscriptEvent => ({
        type: 'user_input', frame: { type: 'voice_input_text', generation: 1, turn_seq: seq, revision, state, text },
    })

    it('replaces provisional words and keeps the following phrase after the admitted reply', () => {
        const lines = run([
            caption(1, 1, 'draft', 'Ho'),
            caption(1, 2, 'draft', 'Hola'),
            caption(1, 1, 'draft', 'Ho'),
            caption(1, 3, 'final', 'Hola.'),
            caption(2, 1, 'draft', '¿Me escuchas?'),
            { type: 'user_final', turnId: 'one', seq: 1, text: 'Hola.' },
            { type: 'assistant_start', turnId: 'one' },
        ])
        expect(lines.map(line => [line.role, line.text, line.streaming])).toEqual([
            ['user', 'Hola.', false], ['assistant', '', true], ['user', '¿Me escuchas?', true],
        ])
        expect(run([caption(2, 2, 'discarded', '')], lines)).toEqual(lines.slice(0, 2))
        expect(run([{ type: 'clear_drafts' }], lines)).toEqual(lines.slice(0, 2))
    })

    it('reconciles a confirmed caption by sequence and keeps an unrelated live draft after a history read', () => {
        const lines = run([
            caption(1, 1, 'final', 'Hola.'),
            caption(2, 1, 'draft', '¿Qué tal?'),
            { type: 'recover', segments: [{ segment_id: 'greeting', seq: 1, role: 'user', turn_id: 'one', text: 'Hola.' }] },
        ])
        expect(lines.map(line => line.text)).toEqual(['Hola.', '¿Qué tal?'])
        expect(summary(run([{ type: 'settle' }], lines))).toEqual(['user:one:Hola.'])
    })

    it('keeps the stored answer intact when a Fish cue spans deltas and is recovered', () => {
        const partial = run([
            { type: 'user_final', turnId: 'b', text: '¿Qué es [calm]?' },
            { type: 'assistant_start', turnId: 'b' },
            { type: 'assistant_delta', turnId: 'b', content: '[hap' },
        ])
        expect(partial.map(lineDisplayText)).toEqual(['¿Qué es [calm]?', ''])
        const full = run([{ type: 'assistant_delta', turnId: 'b', content: 'py] Hola. [whis' }], partial)
        expect(lineDisplayText(full[1])).toBe('Hola.')
        const recovered = run([{ type: 'recover', segments: [{
            segment_id: 'asst', seq: 2, role: 'assistant', turn_id: 'b', status: 'completed',
            text: '[happy] Hola. [whisper] Todo sigue aquí.',
        }] }], full)
        expect(lineDisplayText(recovered[1])).toBe('Hola. Todo sigue aquí.')
        expect(recovered[1].text).toBe('[happy] Hola. [whisper] Todo sigue aquí.')
    })

    it('keeps the user line and the streamed reply of each turn, in order', () => {
        const lines = run([
            { type: 'user_final', turnId: 't1', text: ' Hello there ' },
            { type: 'assistant_start', turnId: 't1' },
            { type: 'assistant_delta', turnId: 't1', content: 'Well met' },
            { type: 'assistant_delta', turnId: 't1', content: ', traveler.' },
        ])
        expect(summary(lines)).toEqual(['user:t1:Hello there', 'assistant:t1:Well met, traveler.:…'])
        expect(summary(run([{ type: 'assistant_end', turnId: 't1', status: 'completed' }], lines))).toEqual([
            'user:t1:Hello there',
            'assistant:t1:Well met, traveler.',
        ])
    })

    it('replaces an unanswered utterance the server merged into the next turn', () => {
        const lines = run([
            { type: 'user_final', turnId: 't1', text: 'I was thinking' },
            { type: 'user_final', turnId: 't2', text: 'I was thinking we could go north' },
        ])
        expect(summary(lines)).toEqual(['user:t2:I was thinking we could go north'])
    })

    it('appends a new utterance that does not repeat the previous one', () => {
        const lines = run([
            { type: 'user_final', turnId: 't1', text: 'Wait' },
            { type: 'user_final', turnId: 't2', text: 'Never mind' },
        ])
        expect(summary(lines)).toEqual(['user:t1:Wait', 'user:t2:Never mind'])
    })

    it('cuts a reply where playback stopped and marks it interrupted', () => {
        const lines = run([
            { type: 'user_final', turnId: 't1', text: 'Tell me a story' },
            { type: 'assistant_start', turnId: 't1' },
            { type: 'assistant_delta', turnId: 't1', content: 'Once upon a time, in a café far away' },
            { type: 'assistant_interrupted', turnId: 't1' },
            { type: 'assistant_delta', turnId: 't1', content: ' late text' },
            { type: 'assistant_truncate', turnId: 't1', keptChars: 16 },
            { type: 'assistant_end', turnId: 't1', status: 'interrupted' },
        ])
        expect(summary(lines)).toEqual(['user:t1:Tell me a story', 'assistant:t1:Once upon a time:cut'])
    })

    it('drops the empty line of a failed reply but keeps a partial one', () => {
        const failedEmpty = run([
            { type: 'user_final', turnId: 't1', text: 'Hi' },
            { type: 'assistant_start', turnId: 't1' },
            { type: 'assistant_end', turnId: 't1', status: 'failed' },
        ])
        expect(summary(failedEmpty)).toEqual(['user:t1:Hi'])
        const failedPartial = run([
            { type: 'assistant_start', turnId: 't2' },
            { type: 'assistant_delta', turnId: 't2', content: 'Half a' },
            { type: 'assistant_end', turnId: 't2', status: 'failed' },
        ])
        expect(summary(failedPartial)).toEqual(['assistant:t2:Half a:cut'])
    })

    it('recovers the approved prefix once, even after a late completed snapshot', () => {
        const segment = { segment_id: 's1', seq: 1, role: 'assistant' as const, turn_id: 't1',
            status: 'failed' as const, partial: true, text: 'Hola.' }
        const lines = run([
            { type: 'recover', segments: [segment] },
            { type: 'assistant_end', turnId: 't1', status: 'completed' },
            { type: 'recover', segments: [segment] },
        ])
        expect(summary(lines)).toEqual(['assistant:t1:Hola.:cut'])
    })

    it('ignores frames of unknown turns and returns the same array when nothing changed', () => {
        const lines = run([{ type: 'user_final', turnId: 't1', text: 'Hi' }])
        expect(reduceLiveTranscript(lines, { type: 'assistant_delta', turnId: 'nope', content: 'x' })).toBe(lines)
        expect(reduceLiveTranscript(lines, { type: 'user_final', turnId: 't9', text: '   ' })).toBe(lines)
        expect(reduceLiveTranscript([], { type: 'reset' })).toEqual([])
        expect(run([{ type: 'reset' }], lines)).toEqual([])
    })

    it('recovers missing turns once and keeps the active response and voluntary cuts', () => {
        const history: LiveTranscriptEvent = { type: 'recover', segments: [
            { segment_id: '1', seq: 1, turn_id: 'a', role: 'user', text: 'Hi' },
            { segment_id: '2', seq: 1, turn_id: 'a', role: 'assistant', text: 'Hello again.' },
            { segment_id: '3', seq: 2, turn_id: 'b', role: 'assistant', text: 'A cut response' },
            { segment_id: '4', seq: 3, turn_id: null, role: 'user', text: 'Unadmitted' },
        ] }
        const lines = run([
            { type: 'assistant_start', turnId: 'a' },
            { type: 'assistant_delta', turnId: 'a', content: 'Hel' },
            { type: 'assistant_start', turnId: 'b' },
            { type: 'assistant_delta', turnId: 'b', content: 'A cut' },
            { type: 'assistant_interrupted', turnId: 'b' },
            { type: 'assistant_start', turnId: 'c' },
            { type: 'assistant_delta', turnId: 'c', content: 'New' },
            history, history, { type: 'assistant_delta', turnId: 'a', content: 'again.' },
        ])
        expect(summary(lines)).toEqual(['user:a:Hi', 'assistant:a:Hello again.', 'assistant:b:A cut:cut', 'assistant:c:New:…'])
    })

    it('keeps the full merged intervention even though the receipt contains only the last segment', () => {
        const lines = run([
            { type: 'user_final', turnId: 't2', text: 'Please wait. I am here.' },
            { type: 'recover', segments: [
                { segment_id: '1', seq: 1, turn_id: null, role: 'user', text: 'Please wait.' },
                { segment_id: '2', seq: 2, turn_id: 't2', role: 'user', text: 'I am here.' },
            ] },
        ])
        expect(summary(lines)).toEqual(['user:t2:Please wait. I am here.'])
    })

    it('settles an older streaming reply without dropping earlier lines in a long call', () => {
        const lines = run([
            { type: 'assistant_start', turnId: 't1' },
            { type: 'assistant_start', turnId: 't2' },
        ])
        expect(lines.map((line) => line.streaming)).toEqual([false, true])
        expect(run([{ type: 'settle' }], lines).map((line) => line.streaming)).toEqual([false, false])
        let many: readonly LiveTranscriptLine[] = []
        for (let index = 0; index < 210; index++) {
            many = reduceLiveTranscript(many, { type: 'user_final', turnId: `u${index}`, text: `line ${index} ${'x'.repeat(index % 3)}#${index}` })
        }
        expect(many).toHaveLength(210)
        expect(many[0].turnId).toBe('u0')
        expect(many[many.length - 1].turnId).toBe('u209')
    })
})
