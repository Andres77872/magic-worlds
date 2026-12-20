import { useEffect, useState } from 'react'
import { apiService } from '@/infrastructure/api'
import { llmRecoveryCode } from '@/features/llmProfiles/llmRecovery'
import type { CreditBalance, MediaQuote, MediaQuoteRequest } from '@/shared/types/credits.types'
import type { Offer } from '@/shared/types/builtinSelection.types'
import { matchesMediaOffer } from '@/shared/ai/mediaOffers'
import { useCredits } from './context'

export interface MediaEstimate {
    quote?: MediaQuote
    validUntil?: number
    refusal?: string
    changed?: boolean
}

/** Measure the server's validity window on receipt, discounting the time
 * spent waiting for the response. A preview never authorizes a payment. */
export async function requestMediaQuote(api: Pick<typeof apiService, 'quoteMedia'>, input: MediaQuoteRequest, signal: AbortSignal) {
    const started = Date.now()
    const quote = await api.quoteMedia(input, signal)
    if (!input.expected_offering_revision) return { quote }
    const asOf = quote.as_of ? Date.parse(quote.as_of) : started
    const remaining = quote.expires_at * 1000 - asOf - (Date.now() - started)
    return Number.isFinite(remaining) && remaining > 0 ? { quote, remaining } : {}
}

/** The control and its explanation use the same account revision and model. */
export function useMediaQuote(input: MediaQuoteRequest | null, amount: number | null | undefined, refresh = 0, offer?: Offer, scope?: string): MediaEstimate {
    const { balance, failed } = useCredits()
    const payload = JSON.stringify(input)
    // A failed read can be retried even if the balance and model have not changed.
    const identity = JSON.stringify([payload, scope, balance?.activation_revision, balance?.account_sequence, balance?.day.id, refresh])
    const [snapshot, setSnapshot] = useState<MediaEstimate & { key: string } | null>(null)
    const active = balance?.mode === 'active' && !failed && !!input && amount != null
    useEffect(() => {
        if (!active) return
        const controller = new AbortController()
        let timer: number | undefined
        void requestMediaQuote(apiService, JSON.parse(payload), controller.signal).then(({ quote, remaining }) => {
            if (controller.signal.aborted) return
            setSnapshot({ key: identity, quote, validUntil: remaining === undefined ? undefined : Date.now() + remaining })
            if (remaining !== undefined) {
                // Browser timers take a signed 32-bit millisecond delay. Expire conservatively.
                timer = window.setTimeout(() => setSnapshot({ key: identity }), Math.min(remaining, 2 ** 31 - 1))
            }
        }).catch(error => {
            if (!controller.signal.aborted) setSnapshot({ key: identity, refusal: llmRecoveryCode(error) ?? undefined })
        })
        return () => {
            controller.abort()
            window.clearTimeout(timer)
        }
    }, [active, identity, payload])
    if (!active || !balance) return {}
    const limits = balance.limits[input.activity]
    if (limits && limits.used + limits.pending >= limits.daily_limit) return { refusal: 'CREDIT_OPERATION_LIMIT' }
    if (limits && limits.in_flight >= limits.max_in_flight) return { refusal: 'CREDIT_CONCURRENCY_LIMIT' }
    if (snapshot?.key !== identity) return {}
    if (snapshot.refusal) return { refusal: snapshot.refusal }
    if (offer && snapshot.quote && !matchesMediaOffer(snapshot.quote, offer)) return { changed: true }
    return { ...assessMediaQuote(balance, input, amount, snapshot.quote), validUntil: snapshot.validUntil }
}

/** Use the same account, tariff and capacity snapshot on explicit click and in the dialog. */
export function assessMediaQuote(balance: CreditBalance, input: MediaQuoteRequest, amount: number, q?: MediaQuote): MediaEstimate {
    if (balance.mode !== 'active' || !q || q.operation !== input.activity || q.mode !== 'active' || q.policy_hash !== balance.policy_hash || q.activation_revision !== balance.activation_revision
        || q.max_credits !== amount || q.account_sequence !== balance.account_sequence) {
        return { changed: true }
    }
    return q.eligible ? { quote: q } : { refusal: q.reason_code ?? 'CREDIT_POLICY_UNAVAILABLE' }
}
