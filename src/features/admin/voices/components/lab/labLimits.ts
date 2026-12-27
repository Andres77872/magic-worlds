/**
 * The lab has its own provider limits. A narration clip budget does not
 * describe an admin synthesis request. Prefer the model listing and honor
 * any lower limit returned by the server on a 422.
 */
import type { VoiceCapabilities } from '@/shared'
import { providerSurface } from '@/shared/voice'
import { LAB_TEXT_MAX, type LabModelProfile } from '../../constants'

const positive = (value: number | null | undefined): value is number => typeof value === 'number' && Number.isFinite(value) && value > 0

export function listedLabLimit(model: LabModelProfile, capabilities: VoiceCapabilities | null | undefined): number | null {
    const lab = providerSurface(capabilities, model.provider, 'admin_lab')?.max_chars
    return positive(lab) ? lab : null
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
    if (positive(model.maxChars)) return Math.min(...[LAB_TEXT_MAX, model.maxChars, learned].filter(positive))
    return Math.min(...[LAB_TEXT_MAX, listedLabLimit(model, capabilities), learned].filter(positive))
}
