/**
 * Synth lab text limit (05 §8.11). The server is the authority: the BFF lab cap
 * (`LAB_TEXT_MAX`), the `max_chars` that `capabilities` of `GET /voices/context` lists for the
 * model's provider, and a `max_chars` the BFF answered with a 422
 * `text_over_model_limit` for that model. The lowest known value wins; nothing
 * here is a per-model literal. When the A4 lab model list answers, its
 * `max_chars` stands in for the cap and the capabilities (R1-FE-06).
 *
 * No provider entry lists an `admin_lab` surface today (narration, call,
 * preview only). The BFF lab plays the same `tts_http` row as narration
 * (`_SURFACE_MAP`), so the provider's narration `max_chars` is the lab's limit
 * too; an `admin_lab` surface, when one is listed, wins.
 */
import type { VoiceCapabilities } from '@/shared'
import { providerSurface } from '@/shared/voice'
import { LAB_TEXT_MAX, type LabModelProfile } from '../../constants'

const positive = (value: number | null | undefined): value is number => typeof value === 'number' && Number.isFinite(value) && value > 0

/**
 * The limit the capabilities list for this model: its provider's `admin_lab`
 * surface, else that provider's narration surface (the same model row on the BFF).
 */
export function listedLabLimit(model: LabModelProfile, capabilities: VoiceCapabilities | null | undefined): number | null {
    const lab = providerSurface(capabilities, model.provider, 'admin_lab')?.max_chars
    if (positive(lab)) return lab
    const narration = providerSurface(capabilities, model.provider, 'narration')?.max_chars
    return positive(narration) ? narration : null
}

/**
 * The lowest known limit. With the A4 model list (R1-FE-06) the model's own
 * `max_chars` replaces the R0 sources: min(A4 `max_chars`, the learned 422).
 */
export function labTextLimit(
    model: LabModelProfile & { maxChars?: number | null },
    capabilities: VoiceCapabilities | null | undefined,
    learned?: number | null,
): number {
    if (positive(model.maxChars)) return Math.min(...[model.maxChars, learned].filter(positive))
    return Math.min(...[LAB_TEXT_MAX, listedLabLimit(model, capabilities), learned].filter(positive))
}
