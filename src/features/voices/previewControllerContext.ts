/**
 * The page's one preview controller (`PreviewControllerProvider`): one
 * settings render or one voice sample at a time, one allowance and one credit
 * confirmation for every panel on the page (VO-08).
 *
 * Each panel reaches it with its own key (`usePreview(key)`): the editor uses
 * `'editor'`, the performance panel `'performance'`, a saved voice's card its
 * `preset_id`. A panel sees only its own clip; starting another panel's
 * preview takes the clip away from it.
 */
import { createContext } from 'react'
import type { PreviewPlan } from './previewPlan'
import { previewSignature, type VoicePreview, type VoicePreviewInput } from './useVoicePreview'
import type { SamplePlayer } from './useSamplePlayer'

/**
 * Who a preview is, to tell "the clip of what is shown" from "the clip of earlier settings": the sample's address
 * when the plan plays the voice's own sample (any line reads the same sample), else the render's request.
 */
export function playSignature(input: Omit<VoicePreviewInput, 'key'>, plan?: PreviewPlan | null): string {
    return plan?.free && plan.sample ? `sample:${plan.sample.url}` : previewSignature(input)
}

/** The panel that plays now, and what it asked for. */
export interface PreviewOwner {
    key: string
    /** `sample`: the voice's own recording (free); `render`: the settings rendered by the server. */
    mode: 'sample' | 'render'
    /** `previewSignature(input, plan)` of what was asked for. */
    signature: string
    /** The language heard: the sample's, or the rendered line's. */
    language: string
    /** The sample asked for (`sample` mode). */
    sampleUrl: string | null
}

export interface PreviewPlayOptions {
    /** What the player says is playing (a sample). */
    title?: string | null
    /** The voice's catalog attenuation in dB (a sample). */
    gainDb?: number | null
}

export interface PreviewController {
    recipe: VoicePreview
    sample: SamplePlayer
    owner: PreviewOwner | null
    /** Play `input` for `key` as `plan` says: the free sample, else a render. Whatever played before stops. */
    play: (key: string, input: Omit<VoicePreviewInput, 'key'>, plan?: PreviewPlan | null, options?: PreviewPlayOptions) => void
    /** Stop `key`'s request or sample; a finished render's clip stays. Nothing happens for another key. */
    stop: (key: string) => void
    /** Stop `key`'s preview and forget its clip. Nothing happens for another key. */
    reset: (key: string) => void
}

export const PreviewControllerContext = createContext<PreviewController | null>(null)
