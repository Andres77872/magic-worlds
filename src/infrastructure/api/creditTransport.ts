import { validNarrationEstimate } from './creditsContract'
import { narrationCost } from '@/shared/ai/narrationCost'
import { generateUUID } from '@/utils/uuid'
import { CREDIT_POLICY, type CreditPrompt, type FundingOption, type NarrationPrompt, type TaskCredit } from '@/shared/types/credits.types'

export function creditHeaders(requestId = generateUUID()) {
    return { 'X-Credit-Policy': CREDIT_POLICY, 'X-Credit-Request': requestId }
}

export function creditsChanged(receipt?: TaskCredit) {
    window.dispatchEvent(new CustomEvent('credits:changed', { detail: receipt }))
}

/** Only a refused, unadmitted command can be submitted again with explicit consent. */
export async function authorizeAdditional(response: Response, signal?: AbortSignal | null): Promise<string | null> {
    if (![402, 409].includes(response.status) || signal?.aborted) return null
    const body = await response.clone().json().catch(() => null)
    return chooseFunding(body?.detail, signal)
}

export function chooseFunding(detail: { policy_revision?: string; funding_options?: FundingOption[]; code: string; operation: string; quantity?: number; unit?: string; narration?: unknown },
    signal?: AbortSignal | null): Promise<string | null> | null {
    if (detail?.policy_revision !== CREDIT_POLICY || !Array.isArray(detail.funding_options)
        || !['CREDIT_DAY_EXHAUSTED', 'CREDIT_CYCLE_EXHAUSTED', 'CREDIT_AUTH_REQUIRED'].includes(detail.code)) return null
    const included = detail.code === 'CREDIT_AUTH_REQUIRED'
    const options = detail.funding_options.filter((item: FundingOption) => item
        && (included ? item.source === 'included' : item.source === 'promotional' || item.source === 'dev_pack')
        && Number.isSafeInteger(item.max_credits) && item.max_credits > 0
        && typeof item.quote_id === 'string' && item.quote_id.length > 0
        && Number.isSafeInteger(item.expires_at) && item.expires_at * 1000 > Date.now())
    if (!options.length || signal?.aborted) return null
    const narration = detail.narration
    if (narration !== undefined) {
        if (detail.operation !== 'tts_generation' || !validNarrationEstimate(narration)) return null
        const { credits } = narrationCost(narration)
        if (options.some(row => row.max_credits !== credits)) return null
    }
    return new Promise<string | null>(resolve => {
        const abort = () => prompt.resolve(null)
        const finish = (choice: string | null) => {
            signal?.removeEventListener('abort', abort)
            window.clearTimeout(timer)
            resolve(choice)
        }
        const timer = window.setTimeout(abort, Math.max(0, options[0].expires_at * 1000 - Date.now()))
        signal?.addEventListener('abort', abort, { once: true })
        const prompt: CreditPrompt = { operation: detail.operation, quantity: detail.quantity, unit: detail.unit,
            ...(narration && { narration }), options, resolve: finish }
        const event = new CustomEvent('credits:consent', { detail: prompt, cancelable: true })
        if (window.dispatchEvent(event)) abort()
    })
}

/** A selection never spends. The server quotes the selected, still uncached clips again. */
export function chooseNarration(value: unknown, signal: AbortSignal): Promise<number[] | null> | null {
    const detail = value as NarrationPrompt & { policy_revision: string; code: string; operation: string }
    if (signal.aborted || detail?.policy_revision !== CREDIT_POLICY || detail.operation !== 'tts_generation'
        || detail.code !== 'CREDIT_QUANTITY_LIMIT' || !Number.isSafeInteger(detail.available) || detail.available <= 0
        || !Number.isSafeInteger(detail.max_segments) || detail.max_segments < 1
        || !Array.isArray(detail.segments) || !detail.segments.length
        || !detail.segments.every((row, i) => row && Number.isSafeInteger(row.index)
            && row.index >= 0 && (i === 0 || row.index > detail.segments[i-1].index)
            && Number.isSafeInteger(row.characters) && row.characters > 0 && row.characters <= detail.available)) return null
    const narration = detail.narration
    if (narration !== undefined && (!validNarrationEstimate(narration) || narration.parts.length !== detail.segments.length
        || !narration.parts.every((part, i) => part.index === detail.segments[i].index))) return null
    return new Promise(resolve => {
        const abort = () => prompt.resolve(null)
        const prompt: NarrationPrompt = {
            ...(narration && { narration }),
            segments: detail.segments, available: detail.available, max_segments: detail.max_segments,
            resolve: choice => {
                signal.removeEventListener('abort', abort)
                resolve(choice)
            },
        }
        signal.addEventListener('abort', abort, { once: true })
        if (window.dispatchEvent(new CustomEvent('credits:consent', { detail: prompt, cancelable: true }))) abort()
    })
}
