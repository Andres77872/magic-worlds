import { expect, it } from 'vitest'
import { creditFixture } from '@/features/credits/credit.fixtures'
import { readVoiceUsage } from './voiceUsage'

it('shows pending and delivered quantities without rounding individual audio blocks', () => {
    const balance = creditFixture()
    Object.assign(balance.limits.voice_call, { quantity_used: 7_430, quantity_pending: 2_570 })
    Object.assign(balance.limits.tts_generation, { quantity_used: 400, quantity_pending: 20 })
    Object.assign(balance.limits.voice_preview, { used: 2, pending: 1 })
    expect(readVoiceUsage(balance)).toEqual({
        call: { used: 10, limit: 300, remaining: 290 },
        narration: { used: 420, limit: 2400, remaining: 1980 },
        previewsLeft: 3,
    })
    expect(readVoiceUsage(null)).toBeNull()
})
