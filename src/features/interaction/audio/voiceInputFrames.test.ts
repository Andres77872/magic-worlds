import { describe, expect, it, vi } from 'vitest'
import type { VoiceInputControl, VoicePcmInput } from '@/shared/types/voice.types'
import { VoiceInputFrames, type VoiceActivityRequest, type VoiceActivityResult } from './voiceInputFrames'

const fish: VoicePcmInput = {
    mode: 'pcm_v1', provider: 'fish', model: 'transcribe-stream-2',
    generation: 7, channels: 1, sample_rate: 16000, frame_ms: 40,
}

// Isolate Worker scheduling. Inputs and transitions follow the browser
// microphone contract exercised by the immediate greeting and mute probes.
function microphone() {
    const worker = {
        postMessage: vi.fn<(message: VoiceActivityRequest) => void>(),
        onmessage: null as ((event: Pick<MessageEvent<VoiceActivityResult>, 'data'>) => void) | null,
        terminate: vi.fn(),
    }
    const transport = {
        send: vi.fn<(_: VoiceInputControl | ArrayBuffer) => boolean>(() => true),
        activity: vi.fn(),
        failure: vi.fn(),
    }
    const input = new VoiceInputFrames(worker as unknown as Worker, transport)
    function capture(sample = 1) {
        const pcm = new Int16Array(640).fill(sample)
        input.push(pcm)
        const req = worker.postMessage.mock.lastCall?.[0]
        if (req?.type !== 'frame') throw new Error('No audio reached the worker')
        return (speaking = false) => worker.onmessage!({
            data: { ...req, speaking, onset: speaking ? 2560 : undefined },
        })
    }
    return { input, worker, capture, ...transport }
}

describe('continuous microphone input', () => {
    it('keeps the first unclassified sound and silence private until voice_ready', () => {
        const { input, capture, send, activity } = microphone()
        capture(-245)()
        capture(0)()
        capture()()
        capture()(true)
        expect(send).not.toHaveBeenCalled()
        input.bind(fish)
        expect(send).toHaveBeenCalledTimes(5)
        const first = new DataView(send.mock.calls[0][0] as ArrayBuffer)
        expect([first.byteLength, first.getUint32(0), first.getUint32(4), first.getInt16(8, true)])
            .toEqual([1288, 7, 1, -245])
        expect(send.mock.calls[4][0]).toMatchObject({ type: 'voice_input_state', last_seq: 4, speaking: true, from_seq: 1 })
        expect(activity).toHaveBeenCalledWith(true)
        input.close()
        expect(send).toHaveBeenLastCalledWith({ type: 'voice_input_end', generation: 7, last_seq: 4, valid_samples: 640 })
    })

    it('drops late worker results on mute or reconnect and restarts the packet clock', () => {
        const { input, capture, send, failure } = microphone()
        input.bind(fish)
        capture()()
        const late = capture()
        input.setMuted(true)
        input.setMuted(false)
        late(true)
        expect(send).toHaveBeenCalledTimes(3)
        const lost = capture()
        input.disconnect()
        input.bind({ ...fish, generation: 8 })
        lost()
        capture()()
        const after = new DataView(send.mock.lastCall![0] as ArrayBuffer)
        expect([after.getUint32(0), after.getUint32(4)]).toEqual([8, 1])
        input.ack(7, 30)
        expect(failure).not.toHaveBeenCalled()
        input.ack(8, 2)
        expect(failure).toHaveBeenCalledWith('input_gap')
    })

    it.each(['opening', 'worker', 'ack'])('stops instead of truncating the beginning when waiting for %s', wait => {
        const { input, capture, failure, worker } = microphone()
        if (wait !== 'opening') input.bind(fish)
        for (let i = 0; i < 50; i++) {
            const deliver = capture()
            if (wait !== 'worker') deliver()
        }
        expect(failure).not.toHaveBeenCalled()
        if (wait === 'ack') capture()()
        else input.push(new Int16Array(640))
        expect(failure).toHaveBeenCalledWith('input_backpressure')
        expect(worker.terminate).toHaveBeenCalledOnce()
    })

    it('refuses a stale pre-roll after a suspended tab even when its queue is short', () => {
        const now = vi.spyOn(performance, 'now').mockReturnValue(0)
        try {
            const { input, capture, failure, send } = microphone()
            capture()()
            now.mockReturnValue(2100)
            input.bind(fish)
            expect(send.mock.calls.every(([frame]) => !(frame instanceof ArrayBuffer))).toBe(true)
            expect(failure).toHaveBeenCalledWith('input_backpressure')
        } finally {
            now.mockRestore()
        }
    })

    it('zero-pads a final partial block and identifies its sample count independently', () => {
        const { input, capture, send } = microphone()
        input.bind(fish)
        capture()()
        input.close(new Int16Array(128).fill(15))
        expect(send).toHaveBeenCalledTimes(3)
        const tail = new DataView(send.mock.calls[1][0] as ArrayBuffer)
        expect(tail.byteLength).toBe(1288)
        expect(tail.getInt16(8 + 127 * 2, true)).toBe(15)
        expect(tail.getInt16(8 + 128 * 2, true)).toBe(0)
        expect(send).toHaveBeenLastCalledWith({ type: 'voice_input_end', generation: 7, last_seq: 2, valid_samples: 128 })
    })

    it('cannot hand a pending first word to a file session', () => {
        const { input, capture, failure, send } = microphone()
        capture()()
        input.bind({ mode: 'segment_v1', provider: 'groq', model: 'whisper-large-v3' })
        expect(failure).toHaveBeenCalledWith('asr_config_mismatch')
        expect(send).not.toHaveBeenCalled()
    })
})
