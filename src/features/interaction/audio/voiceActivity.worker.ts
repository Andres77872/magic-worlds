/** One Silero 6.3 inference stream per call. No microphone data leaves this worker except
 * to the owning tab. Model and runtime assets are served by the application itself. */
import { env, InferenceSession, Tensor } from 'onnxruntime-web/wasm'
import wasmUrl from 'onnxruntime-web/ort-wasm-simd-threaded.wasm?url'
import modelUrl from '@/assets/silero/silero-vad-6.3.onnx?url'
import { CONFIRM_FRAMES, WINDOW_SAMPLES as WINDOW } from './voiceActivity'
import type { VoiceActivityRequest, VoiceActivityResult } from './voiceInputFrames'

const SAMPLE_RATE = 16_000
// Silero v6's 16 kHz ONNX contract takes 32 ms and 64 preceding samples.
const CONTEXT = 64
const PROBABILITY = 0.5
const QUIET_FRAMES = 5
const worker = self as unknown as {
    postMessage: (result: VoiceActivityResult, transfer?: Transferable[]) => void
    onmessage: (event: MessageEvent<VoiceActivityRequest>) => void
}
env.wasm.numThreads = 1
env.wasm.proxy = false
env.wasm.wasmPaths = { wasm: new URL(wasmUrl, self.location.href).href }

const sr = new Tensor('int64', BigInt64Array.of(BigInt(SAMPLE_RATE)), [])
const samples = new Float32Array(CONTEXT + WINDOW)
const input = new Tensor('float32', samples, [1, samples.length])
const initialState = () => new Tensor('float32', new Float32Array(2 * 128), [2, 1, 128])
let state: Tensor = initialState()
let length = 0
let voice = 0
let quiet = 0
let speaking = false
let epoch = 0

function reset(next: number) {
    epoch = next
    state = initialState()
    samples.fill(0)
    length = voice = quiet = 0
    speaking = false
}

async function classify(session: InferenceSession, message: Extract<VoiceActivityRequest, { type: 'frame' }>) {
    const { pcm } = message
    let onset: number | undefined
    for (let i = 0; i < pcm.length; i++) {
        samples[CONTEXT + length++] = pcm[i] / 32768
        if (length !== WINDOW) continue
        const result = await session.run({ input, state, sr })
        state = result.stateN
        const probability = Number(result.output.data[0])
        if (!Number.isFinite(probability)) throw new Error('Invalid activity probability')
        samples.copyWithin(0, WINDOW)
        length = 0
        if (probability >= PROBABILITY) {
            quiet = 0
            if (!speaking && ++voice >= CONFIRM_FRAMES) {
                speaking = true
                // Offset from the end of this packet back to the first positive window.
                onset = CONFIRM_FRAMES * WINDOW + pcm.length - i - 1
            }
        } else {
            voice = 0
            if (speaking && ++quiet >= QUIET_FRAMES) speaking = false
        }
    }
    worker.postMessage({ type: 'frame', epoch, pcm, speaking, onset }, [pcm.buffer])
}

function failed() {
    worker.postMessage({ type: 'failed' })
}

// Preserve recurrent state order even if a run spans more than one worklet message.
const ready = InferenceSession.create(new URL(modelUrl, self.location.href).href, { executionProviders: ['wasm'] })
let serial = ready.then(() => worker.postMessage({ type: 'ready' })).catch(failed)
worker.onmessage = ({ data }) => {
    serial = serial.then(async () => {
        if (data.type === 'reset') reset(data.epoch)
        else if (data.epoch === epoch) await classify(await ready, data)
    }).catch(failed)
}
