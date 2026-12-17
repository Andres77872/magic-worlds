import { useFeatureFlags } from '@/shared/hooks/useFeatureFlags'
import { isVoicesFeatureEnabled } from '@/shared/featureFlags'
import { useCredits } from '@/features/credits/context'
import type { TurnEntry } from '@/shared/types'
import { readVoiceUsage, type VoiceUsageMeter } from '@/shared/voice/voiceUsage'

export interface NarrationAllowance {
    /** Today's narration characters against the account cap, once the server reports them (D24). */
    meter: VoiceUsageMeter | null
    /** The daily cap is used up: the meter says so, or a clip failed with `daily_limit_reached`. */
    limitReached: boolean
}

function hitDailyLimit(turns: readonly TurnEntry[]): boolean {
    return turns.some((turn) =>
        turn.ttsError?.code === 'daily_limit_reached'
        || turn.ttsSegments?.some((segment) => segment.error?.code === 'daily_limit_reached') === true)
}

export function useNarrationAllowance(turns: readonly TurnEntry[], requestedActive: boolean): NarrationAllowance {
    useFeatureFlags()
    const { balance, failed } = useCredits()
    const active = requestedActive && isVoicesFeatureEnabled() && !failed
    const meter = active ? readVoiceUsage(balance)?.narration ?? null : null
    return { meter, limitReached: hitDailyLimit(turns) || meter?.remaining === 0 }
}
