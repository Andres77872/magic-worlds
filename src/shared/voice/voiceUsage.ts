import type { CreditSnapshot } from '@/shared/types/credits.types'

export interface VoiceUsageMeter {
    used: number
    limit: number
    remaining: number
}

export interface VoiceUsageView {
    narration: VoiceUsageMeter | null
    call: VoiceUsageMeter | null
    previewsLeft: number | null
}

function meter(row: CreditSnapshot['limits'][string], divisor = 1): VoiceUsageMeter | null {
    if (row?.quantity_limit == null) return null
    const used = Math.ceil((row.quantity_used + row.quantity_pending) / divisor)
    const limit = row.quantity_limit / divisor
    return { used, limit, remaining: Math.max(0, limit - used) }
}

/** Voice actions use the same account snapshot as the credit panel, including pending work. */
export function readVoiceUsage(data: CreditSnapshot | null | undefined): VoiceUsageView | null {
    if (!data) return null
    const preview = data.limits.voice_preview
    return {
        narration: meter(data.limits.tts_generation),
        call: meter(data.limits.voice_call, 1000),
        previewsLeft: preview ? Math.max(0, preview.daily_limit - preview.used - preview.pending) : null,
    }
}
