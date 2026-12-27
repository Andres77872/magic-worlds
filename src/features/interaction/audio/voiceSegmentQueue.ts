import type { VoiceSegmentUploadRequest, VoiceSegmentUploadResponse } from '@/shared/types/voice.types'
import { segmentUploadVad } from './speechEndLag'
import type { CapturedVoiceSegment } from './voiceVadWorklet'

// The API accepts at most three simultaneous POSTs per call, including
// admitted turns that are still finishing their replies.
const MAX_IN_FLIGHT = 3
const RETRY_DELAY_MS = 300

interface CallUploads {
    voiceSessionId: string
    clientCallId: string
    current: () => boolean
    send: (body: VoiceSegmentUploadRequest, signal: AbortSignal) => Promise<VoiceSegmentUploadResponse>
    rejected: (seq: number, reason?: string) => void
    failed: (error: unknown) => void
}

interface Pending {
    segment: CapturedVoiceSegment
    /** A single retry uses the exact first request, including the original speech-end lag. */
    retry?: VoiceSegmentUploadRequest
}

function canRetry(error: unknown): boolean {
    if (error instanceof TypeError) return true // fetch had no HTTP response
    if (!error || typeof error !== 'object') return false
    const failure = error as { status?: unknown; category?: unknown }
    return failure.status === 504 && failure.category === 'stt_timeout'
}

/** Owns the temporary WAVs of one capture session, including pre-ready audio. */
export class VoiceSegmentQueue {
    private call: CallUploads | null = null
    private waiting: Pending[] = []
    private readonly sending = new Map<number, AbortController>()
    private awaitingReceipt: number | null = null
    private latest = 0
    private paused = true
    private retryTimer: ReturnType<typeof setTimeout> | null = null
    private readonly onDepth: (count: number) => void

    constructor(onDepth: (count: number) => void) {
        this.onDepth = onDepth
    }

    get size(): number {
        return this.sending.size + this.waiting.length
    }

    ready(call: CallUploads): void {
        this.call = call
        this.paused = false
        this.pump()
    }

    pause(): void {
        this.paused = true
    }

    resume(voiceSessionId: string, confirmedSeq?: number): void {
        if (this.call?.voiceSessionId !== voiceSessionId || !this.call.current()) return
        // A receipt only covers the matching POST. It says nothing about a
        // skipped sequence or the outcome of recognition.
        if (confirmedSeq === this.awaitingReceipt) this.awaitingReceipt = null
        this.paused = false
        this.pump()
    }

    capture(segment: CapturedVoiceSegment): void {
        if (this.sending.has(segment.seq) || this.waiting.some((item) => item.segment.seq === segment.seq)) return
        this.latest = Math.max(this.latest, segment.seq)
        this.waiting.push({ segment })
        this.waiting.sort((a, b) => a.segment.seq - b.segment.seq)
        this.pump()
    }

    /** An ack, transcript or turn start can release the next upload while the first POST still runs. */
    acknowledge(seq: number): void {
        if (seq !== this.awaitingReceipt) return
        this.awaitingReceipt = null
        this.pump()
    }

    close(): void {
        this.paused = true
        this.call = null
        if (this.retryTimer !== null) clearTimeout(this.retryTimer)
        this.retryTimer = null
        this.waiting = []
        for (const controller of this.sending.values()) controller.abort()
        this.sending.clear()
        this.onDepth(0)
    }

    private pump(): void {
        const call = this.call
        if (call && !this.paused && call.current() && this.awaitingReceipt === null && this.sending.size < MAX_IN_FLIGHT) {
            const retry = this.waiting[0]?.retry
            if (retry && retry.seq < this.latest) {
                if (this.retryTimer !== null) clearTimeout(this.retryTimer)
                this.retryTimer = null
                this.waiting.shift()
                call.rejected(retry.seq, 'superseded')
            }
            if (this.retryTimer === null && this.waiting.length) void this.upload(call, this.waiting.shift()!)
        }
        this.onDepth(this.size)
    }

    private async upload(call: CallUploads, item: Pending): Promise<void> {
        const { segment } = item
        const { seq } = segment
        const controller = new AbortController()
        this.awaitingReceipt = seq
        this.sending.set(seq, controller)
        const body = item.retry ?? {
            voice_session_id: call.voiceSessionId,
            client_call_id: call.clientCallId,
            seq,
            started_at_ms: segment.started_at_ms,
            duration_ms: segment.duration_ms,
            encoding: segment.encoding,
            sample_rate: segment.sample_rate,
            channels: segment.channels,
            audio_sha256: segment.audio_sha256,
            vad: segmentUploadVad(segment, { sentAtMs: performance.now() }),
            audio: segment.audio,
        }
        try {
            const response = await call.send(body, controller.signal)
            if (this.call !== call || !call.current()) return
            if (response.status === 'rejected') call.rejected(seq, response.reason)
            if (response.status === 'duplicate' && response.reason === 'failed') call.rejected(seq, 'failed')
        } catch (error) {
            if (this.call !== call || controller.signal.aborted || !call.current()) return
            if (!item.retry && canRetry(error)) {
                if (seq < this.latest) {
                    call.rejected(seq, 'superseded')
                } else {
                    this.waiting.unshift({ segment, retry: body })
                    this.retryTimer = setTimeout(() => {
                        this.retryTimer = null
                        this.pump()
                    }, RETRY_DELAY_MS)
                }
            } else {
                call.failed(error)
            }
        } finally {
            if (this.sending.get(seq) === controller) {
                this.sending.delete(seq)
                // A lost WS acknowledgement can also be settled by the HTTP result.
                if (this.awaitingReceipt === seq) this.awaitingReceipt = null
                this.pump()
            }
        }
    }
}
