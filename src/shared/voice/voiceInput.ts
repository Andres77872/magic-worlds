import type { VoiceInput, VoicePcmInput } from '@/shared/types/voice.types'

export const INPUT_FRAME_MS = 40
export const INPUT_SAMPLES = 640 // mono PCM16 at 16 kHz
// Bound microphone memory and time waiting for the negotiated route or
// a transport acknowledgement. Never evict the beginning of an utterance.
export const INPUT_BUFFER_MS = 2000
export const INPUT_BUFFER_FRAMES = INPUT_BUFFER_MS / INPUT_FRAME_MS
export const INPUT_HEADER_BYTES = 8 // unsigned generation and sequence in network order
export const INPUT_PACKET_BYTES = INPUT_HEADER_BYTES + INPUT_SAMPLES * 2
export const INPUT_BACKLOG_BYTES = INPUT_BUFFER_FRAMES * INPUT_PACKET_BYTES

export function isPcmInput(input?: VoiceInput): input is VoicePcmInput {
    return input?.mode === 'pcm_v1' && input.provider === 'fish' && input.model === 'transcribe-stream-2'
        && input.sample_rate === 16000 && input.channels === 1 && input.frame_ms === INPUT_FRAME_MS
        && Number.isSafeInteger(input.generation) && input.generation > 0 && input.generation <= 0xffffffff
}

export function isSegmentInput(input?: VoiceInput): boolean {
    // Servers predating microphone streaming omit input entirely.
    return input === undefined || (input?.mode === 'segment_v1'
        && input.provider === 'groq' && input.model === 'whisper-large-v3')
}
