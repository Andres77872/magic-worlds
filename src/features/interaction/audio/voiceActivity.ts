/** Silero 6.3 at 16 kHz takes 32 ms per window. The UI's interruption
 * timer starts after the detector has already heard five such windows. */
export const WINDOW_SAMPLES = 512
export const CONFIRM_FRAMES = 5
export const CONFIRMED_VOICE_MS = CONFIRM_FRAMES * WINDOW_SAMPLES / 16

function words(text: string) {
    return text.toLowerCase().normalize('NFD').replace(/\p{M}/gu, '').replace(/[^\p{L}\p{N}]+/gu, ' ').trim()
}

/** A draft that just repeats the playing reply could be speaker echo.
 * Only use this check to decide whether to stop playback. The recognizer's
 * words and the delivered transcript are never filtered or rewritten. */
export function hasDistinctSpeech(draft: string, reply: string) {
    const speech = words(draft)
    return !!speech && !(' ' + words(reply) + ' ').includes(' ' + speech + ' ')
}
