import { useCallback, useContext, useEffect, useRef, useState } from 'react'
import { useCredits } from '@/features/credits/context'
import { creditsChanged } from '@/infrastructure/api/creditTransport'
import { readVoiceUsage } from '@/shared/voice/voiceUsage'
import type { CreditBalance } from '@/shared/types/credits.types'
import { PreviewAllowanceContext, type PreviewAllowance } from './previewAllowanceContext'

interface PreviewReply {
    snapshot: CreditBalance | null
    left: number | null
    free: number | null
}

/** A preview response is authoritative while the account snapshot refreshes.
 * A failed preview can return a free slot but still consume a daily attempt. */
export function useLocalPreviewAllowance(userHash: string | null): PreviewAllowance {
    const { balance, failed, reload, lastRead } = useCredits()
    const [reply, setReply] = useState<PreviewReply | null>(null)
    // The first balance can arrive during a render. Associate the response
    // with the snapshot visible when it lands, not the one at dispatch.
    const requests = useRef(0)
    const lastAnswer = useRef(0)
    const live = useRef(true)

    useEffect(() => {
        live.current = true
        return () => { live.current = false }
    }, [])
    const refreshAllowance = useCallback(async () => { reload() }, [reload])
    const invalidate = useCallback(() => {
        if (!live.current) return
        setReply(null)
        creditsChanged()
    }, [])
    const beginRequest = useCallback(() => ++requests.current, [])
    const setAllowance = useCallback((left: number | null, free: number | null = null, request?: number) => {
        if (!live.current || (request !== undefined && request < lastAnswer.current)) return
        if (request !== undefined) lastAnswer.current = request
        setReply({ snapshot: lastRead ? lastRead() : balance, left, free: left !== null && free !== null ? Math.min(left, free) : null })
        creditsChanged()
    }, [lastRead, balance])

    const current = failed ? null : balance
    const usage = readVoiceUsage(current)
    const latest = reply?.snapshot === balance ? reply : null
    const previewsLeft = latest ? latest.left : usage?.previewsLeft ?? null
    const freePreviewsLeft = latest ? latest.free : current?.free_previews_left ?? null
    return {
        previewsLeft, freePreviewsLeft, usage: usage && { ...usage, previewsLeft }, userHash,
        beginRequest, setAllowance, refreshAllowance, invalidate,
    }
}

export function usePreviewAllowance(enabled: boolean, userHash: string | null): PreviewAllowance {
    const shared = useContext(PreviewAllowanceContext)
    const local = useLocalPreviewAllowance(userHash)
    const allowance = shared ?? local
    const refresh = allowance.refreshAllowance
    useEffect(() => {
        if (!enabled) return
        const visible = () => { if (document.visibilityState === 'visible') void refresh() }
        document.addEventListener('visibilitychange', visible)
        return () => document.removeEventListener('visibilitychange', visible)
    }, [enabled, refresh])
    return allowance
}
