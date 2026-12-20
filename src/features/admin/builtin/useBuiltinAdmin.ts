import { useCallback, useRef, useState } from 'react'
import { ApiError, apiService } from '@/infrastructure/api'
import { impactFields, type BuiltinImpact, type OperatorCatalog, type OperatorOffer,
    type PublicationReview, type ReviewRequest } from '@/shared/types/builtinAdmin.types'

export const hasImpact = (impact: BuiltinImpact) => impactFields.some(k => impact[k] > 0)
export const ready = (row: OperatorOffer) => row.status === 'delegated' || row.status === 'configured'

interface Read<T> {
    result: T | null
    failed: boolean
    code?: string
    cancel: () => void
    retry: () => void
}

/** No background sync. A newer request, cancellation or approval invalidates every earlier response. */
function useOperatorRead<T, Input>() {
    const [state, setState] = useState<(Read<T> & Input & { consume: () => boolean }) | null>(null)
    const current = useRef(0)
    const cancel = useCallback(() => { current.current++; setState(null) }, [])
    const start = useCallback((input: Input, fetch: () => Promise<T>) => {
        const run = () => {
            const id = ++current.current
            const consume = () => {
                if (current.current !== id) return false
                cancel()
                return true
            }
            const pending = { ...input, result: null, failed: false, cancel, retry: run, consume }
            setState(pending)
            void fetch().then(result => {
                if (current.current === id) setState({ ...pending, result })
            }, (reason: unknown) => {
                const code = reason instanceof ApiError ? reason.code : undefined
                if (current.current === id) setState({ ...pending, failed: true, code })
            })
        }
        run()
    }, [cancel])
    return { state, start, cancel }
}

export type Inventory = Read<OperatorCatalog>
export function useOperatorCatalog() {
    const { state, start } = useOperatorRead<OperatorCatalog, object>()
    return { inventory: state, open: () => start({}, () => apiService.getBuiltinCatalog()) }
}

interface Proposal {
    name: string
    request: ReviewRequest
    warning?: string
    commit: (reviewId: string) => void
}

export interface ReviewState extends Read<PublicationReview> {
    action: PublicationReview['action']
    name: string
    warning?: string
    approve: () => void
}

export function useBuiltinReview() {
    const { state, start, cancel } = useOperatorRead<PublicationReview, Proposal>()
    const propose = useCallback((input: Proposal) => {
        start(input, () => apiService.reviewBuiltinChange(input.request))
    }, [start])
    const review: ReviewState | null = state && {
        result: state.result, failed: state.failed, code: state.code, cancel, retry: state.retry,
        action: state.request.payload.action, name: state.name, warning: state.warning,
        approve: () => {
            if (!state.result || state.result.blocked || !state.consume()) return
            state.commit(state.result.review_id)
        },
    }
    return { review, propose, cancel }
}
