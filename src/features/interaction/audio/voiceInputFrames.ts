import type { VoiceInputControl, VoiceInput } from '@/shared/types/voice.types'
import { INPUT_BUFFER_FRAMES, INPUT_BUFFER_MS, INPUT_HEADER_BYTES, INPUT_PACKET_BYTES, INPUT_SAMPLES, isPcmInput } from '@/shared/voice/voiceInput'

export type VoiceActivityRequest =
    | { type: 'reset'; epoch: number }
    | { type: 'frame'; epoch: number; pcm: Int16Array<ArrayBuffer> }

type ActivityFrame = { type: 'frame'; epoch: number; pcm: Int16Array<ArrayBuffer>; speaking: boolean; onset?: number }
export type VoiceActivityResult = ActivityFrame | { type: 'ready' } | { type: 'failed' }
export type InputFailure = 'input_gap' | 'input_backpressure' | 'asr_config_mismatch' | 'input_detector_failed'

interface InputHandlers {
    send: (frame: ArrayBuffer | VoiceInputControl) => boolean
    activity: (speaking: boolean) => void
    failure: (code: InputFailure) => void
}

export function createVoiceActivityWorker(): Worker {
    return new Worker(new URL('./voiceActivity.worker.ts', import.meta.url), { type: 'module' })
}

function packet(generation: number, seq: number, pcm: Int16Array): ArrayBuffer {
    const bytes = new ArrayBuffer(INPUT_PACKET_BYTES)
    const view = new DataView(bytes)
    view.setUint32(0, generation)
    view.setUint32(4, seq)
    for (let i = 0; i < pcm.length; i++) view.setInt16(INPUT_HEADER_BYTES + i * 2, pcm[i], true)
    return bytes
}

/** A call owns one worker. No binary data may cross an unnegotiated or replaced socket. */
export class VoiceInputFrames {
    private readonly worker: Worker
    private readonly handlers: InputHandlers
    private epoch = 0
    private generation = 0
    private seq = 0
    private acknowledged = 0
    private waiting: number[] = []
    private pending: (ActivityFrame & { capturedAt: number })[] = []
    private speaking = false
    private muted = false
    private playing = false
    private paused = false
    private closed = false
    private firstVoiceFrame?: number

    constructor(worker: Worker, handlers: InputHandlers) {
        this.handlers = handlers
        this.worker = worker
        worker.onerror = worker.onmessageerror = () => this.fail('input_detector_failed')
        worker.onmessage = ({ data }: MessageEvent<VoiceActivityResult>) => {
            if (this.closed || data.type === 'ready') return
            if (data.type === 'failed') return this.fail('input_detector_failed')
            if (data.epoch !== this.epoch || this.muted || this.paused) return
            const capturedAt = this.waiting.shift()
            if (capturedAt === undefined) return this.fail('input_gap')
            const frame = { ...data, capturedAt }
            if (this.generation === 0) this.pending.push(frame)
            else this.deliver(frame)
        }
        this.resetDetector()
    }

    private resetDetector() {
        this.epoch++
        this.waiting = []
        this.pending = []
        this.firstVoiceFrame = undefined
        if (this.speaking) this.handlers.activity(false)
        this.speaking = false
        this.worker.postMessage({ type: 'reset', epoch: this.epoch } satisfies VoiceActivityRequest)
    }

    push(pcm: Int16Array<ArrayBuffer>) {
        if (this.closed || this.paused || this.muted) return
        if (pcm.length !== INPUT_SAMPLES) return this.fail('input_gap')
        if (this.waiting.length + this.pending.length >= INPUT_BUFFER_FRAMES) return this.fail('input_backpressure')
        this.waiting.push(performance.now())
        this.worker.postMessage({ type: 'frame', epoch: this.epoch, pcm } satisfies VoiceActivityRequest, [pcm.buffer])
    }

    bind(input?: VoiceInput) {
        if (this.closed) return
        if (!isPcmInput(input)) return this.fail('asr_config_mismatch')
        if (this.generation === input.generation && !this.paused) return
        if (input.generation <= this.generation) return this.fail('input_gap')
        if (this.generation) this.resetDetector()
        this.generation = input.generation
        this.paused = false
        this.seq = this.acknowledged = 0
        if (this.muted || this.playing) this.reportState()
        const pending = this.pending
        this.pending = []
        for (const frame of pending) this.deliver(frame)
    }

    ack(generation: number, seq: number) {
        if (this.closed || generation !== this.generation || this.paused) return
        if (!Number.isSafeInteger(seq) || seq <= 0 || seq > this.seq) return this.fail('input_gap')
        this.acknowledged = Math.max(seq, this.acknowledged)
    }

    private deliver(frame: ActivityFrame & { capturedAt: number }) {
        if (this.closed || this.muted || this.paused) return
        // A sleeping tab can have few packets and still be seconds behind.
        if (performance.now() - frame.capturedAt > INPUT_BUFFER_MS) return this.fail('input_backpressure')
        if (this.seq - this.acknowledged >= INPUT_BUFFER_FRAMES) return this.fail('input_backpressure')
        const seq = this.seq + 1
        if (!this.handlers.send(packet(this.generation, seq, frame.pcm))) return this.fail('input_gap')
        this.seq = seq
        if (frame.speaking !== this.speaking) {
            this.speaking = frame.speaking
            this.firstVoiceFrame = frame.speaking
                ? Math.max(1, seq - Math.ceil((frame.onset ?? INPUT_SAMPLES) / INPUT_SAMPLES) + 1)
                : undefined
            this.reportState()
            if (!this.closed) this.handlers.activity(this.speaking)
        }
    }

    private reportState() {
        if (this.generation && !this.closed && !this.paused && !this.handlers.send({
            type: 'voice_input_state', generation: this.generation, last_seq: this.seq,
            playing: this.playing, muted: this.muted, speaking: this.speaking, from_seq: this.firstVoiceFrame,
        })) this.fail('input_gap')
    }

    setMuted(muted: boolean) {
        if (this.closed || muted === this.muted) return
        this.muted = muted
        // The server discards any unprocessed prefix at this explicit
        // boundary. It cannot later generate a turn or a receipt.
        if (muted) this.acknowledged = this.seq
        this.resetDetector()
        this.reportState()
    }

    setPlaying(playing: boolean) {
        if (this.closed || this.playing === playing) return
        this.playing = playing
        this.reportState()
    }

    disconnect() {
        if (this.closed || this.paused) return
        this.paused = true
        this.resetDetector()
    }

    private fail(code: InputFailure) {
        if (!this.closed) {
            this.close()
            this.handlers.failure(code)
        }
    }

    close(tail?: Int16Array) {
        if (this.closed) return
        this.closed = true
        this.worker.terminate()
        const contiguous = !this.pending.length && !this.waiting.length
        this.waiting = []
        this.pending = []
        if (!this.generation || this.paused) return
        let valid = this.seq ? INPUT_SAMPLES : 0
        // A hangup invalidates unsent worker data. Only a contiguous tail
        // from the same open, unmuted capture can finish this stream.
        if (!this.muted && contiguous && this.seq - this.acknowledged < INPUT_BUFFER_FRAMES
            && tail && tail.length > 0 && tail.length < INPUT_SAMPLES) {
            const padded = new Int16Array(INPUT_SAMPLES)
            padded.set(tail)
            if (this.handlers.send(packet(this.generation, this.seq + 1, padded))) {
                valid = tail.length
                this.seq++
            }
        }
        this.handlers.send({
            type: 'voice_input_end', generation: this.generation, last_seq: this.seq, valid_samples: valid,
        })
    }
}
