import type { NarrationTier, VoiceCapabilities } from '@/shared'

/** The preview tier to start from: the stored preference, when the plan allows it. */
export function defaultPreviewTier(capabilities: VoiceCapabilities | null | undefined): NarrationTier {
    const tier = capabilities?.narration_tier ?? 'standard'
    return capabilities?.tiers_allowed.includes(tier) ? tier : 'standard'
}
