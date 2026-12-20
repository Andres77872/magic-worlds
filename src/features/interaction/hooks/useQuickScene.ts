import { useCallback, useEffect, useRef } from 'react'
import { assessMediaQuote, requestMediaQuote } from '@/features/credits/useMediaQuote'
import type { ApiService } from '@/infrastructure/api'
import type { ChatImageRegenerateOptions, ImageProfile } from '@/shared'
import type { CreditBalance } from '@/shared/types/credits.types'
import { imageQuoteMatches } from '@/features/credits/imagePrice'
import { sceneQuote } from '../utils/manualScene'
import type { ChatImagesApi } from './useChatImages'

interface Options {
    api: Pick<ApiService, 'quoteMedia'>
    profile?: ImageProfile
    balance: CreditBalance | null
    sessionId: number
    workspaceId: string
    enabled: boolean
    visualRevision?: number
    generate: ChatImagesApi['regenerate']
    review: (messageId: number, options: ChatImageRegenerateOptions) => void
}

/** Check only the shortcut the player clicked. A changed price, source of
 * funds or destination always goes back to review, never to a second POST. */
export function useQuickScene({ api, profile, balance, sessionId, workspaceId, enabled, visualRevision, generate, review }: Options) {
    const pending = useRef(new Map<number, AbortController>())
    useEffect(() => {
        const requests = pending.current
        return () => {
            for (const controller of requests.values()) controller.abort()
            requests.clear()
        }
    }, [profile, balance, sessionId, workspaceId, enabled, visualRevision])

    return useCallback(async (messageId: number, options: ChatImageRegenerateOptions) => {
        if (!enabled || pending.current.has(messageId)) return
        const input = sceneQuote(options)
        if (!balance || !input || options.maxCredits == null || !options.offeringRevision) {
            review(messageId, options)
            return
        }
        const controller = new AbortController()
        pending.current.set(messageId, controller)
        try {
            const result = await requestMediaQuote(api, input, controller.signal).catch(() => undefined)
            if (controller.signal.aborted) return
            const { quote } = assessMediaQuote(balance, input, options.maxCredits, result?.quote)
            if (!quote || !imageQuoteMatches(profile, options.referenceCount ?? 0, quote)
                || quote.requires_confirmation || quote.funding_options[0]?.source !== 'included') {
                review(messageId, options)
                return
            }
            await generate(messageId, options)
        } finally {
            if (pending.current.get(messageId) === controller) pending.current.delete(messageId)
        }
    }, [api, profile, enabled, balance, generate, review])
}
