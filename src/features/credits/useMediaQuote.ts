import { useEffect, useState } from 'react'
import { apiService } from '@/infrastructure/api'
import { llmRecoveryCode } from '@/features/llmProfiles/llmRecovery'
import type { MediaQuote, MediaQuoteRequest } from '@/shared/types/credits.types'
import { useCredits } from './context'

export interface MediaEstimate {
    quote?: MediaQuote
    refusal?: string
    changed?: boolean
}

/** The control and its explanation use the same account revision and model. */
export function useMediaQuote(input: MediaQuoteRequest | null, amount: number | null | undefined): MediaEstimate {
    const { balance, failed } = useCredits()
    const payload = JSON.stringify(input)
    const identity = JSON.stringify([payload, balance?.activation_revision, balance?.account_sequence, balance?.day.id])
    const [snapshot, setSnapshot] = useState<{ key: string; quote?: MediaQuote; refusal?: string } | null>(null)
    const active = balance?.mode === 'active' && !failed && !!input && amount != null
    useEffect(() => {
        if (!active) return
        const controller = new AbortController()
        void apiService.quoteMedia(JSON.parse(payload), controller.signal).then(quote => {
            if (!controller.signal.aborted) setSnapshot({ key: identity, quote })
        }).catch(error => {
            if (!controller.signal.aborted) setSnapshot({ key: identity, refusal: llmRecoveryCode(error) ?? undefined })
        })
        return () => controller.abort()
    }, [active, identity, payload])
    if (!active || !balance) return {}
    const limits = balance.limits[input.activity]
    if (limits && limits.used + limits.pending >= limits.daily_limit) return { refusal: 'CREDIT_OPERATION_LIMIT' }
    if (limits && limits.in_flight >= limits.max_in_flight) return { refusal: 'CREDIT_CONCURRENCY_LIMIT' }
    if (snapshot?.key !== identity) return {}
    if (snapshot.refusal) return { refusal: snapshot.refusal }
    const q = snapshot.quote
    if (!q || q.operation !== input.activity || q.mode !== 'active' || q.policy_hash !== balance.policy_hash || q.activation_revision !== balance.activation_revision
        || q.max_credits !== amount || q.account_sequence !== balance.account_sequence) {
        return { changed: true }
    }
    return q.eligible ? { quote: q } : { refusal: q.reason_code ?? 'CREDIT_POLICY_UNAVAILABLE' }
}
