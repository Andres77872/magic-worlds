import type { TFunction } from 'i18next'
import { llmRecoveryMessage } from '@/features/llmProfiles/llmRecovery'
import type { ApiService, ImageJobPublicResponse } from '@/infrastructure/api'
import type { CardPortraitRequest } from '@/shared/types/media.types'
import { generateUUID } from '@/utils/uuid'

export type PortraitApi = Pick<ApiService, 'generateCardPortrait' | 'getCreditReceipt' | 'getImageJob' | 'waitForImageJob'>
/** Kept by the editor. No credential, file or remote address is part of an attempt. */
export type PortraitAttempt = { identity: string; key: string; jobId?: string; reviewAgain?: boolean }

export class PortraitRecovery extends Error {
    readonly reason: 'check' | 'reviewAgain' | 'unavailable'
    constructor(reason: PortraitRecovery['reason']) {
        super(reason)
        this.reason = reason
    }
}

/** A platform refusal cannot open a personal key prompt or display provider diagnostics. */
export function builtinPortraitMessage(error: unknown, t: TFunction) {
    if (error instanceof PortraitRecovery) return t('imageProfiles.portrait.' + error.reason)
    const { status, code } = (error ?? {}) as { status?: number; code?: string }
    const key = code?.toUpperCase()
    if (key === 'IMAGE_PROFILE_NOT_FOUND' || key === 'IMAGE_PROFILE_UNAVAILABLE') return t('imageProfiles.errors.' + key)
    if (status === 503 || key === 'IMAGE_PROVIDER_UNAVAILABLE' || key === 'PROVIDER_CREDENTIALS_MISSING'
        || key === 'PROVIDER_CREDENTIALS_REJECTED') return t('llmProfiles.recovery.PLATFORM_CONNECTION_UNAVAILABLE')
    return llmRecoveryMessage({ code: key }, t) ?? t('charaStudio.failed')
}

/** Known refusals happen before admission. A generic gateway error is ambiguous. */
export function portraitRefusal(error: unknown) {
    const { status, code } = (error ?? {}) as { status?: number; code?: string }
    return (status != null && status >= 400 && status < 500 && status !== 408)
        || ['IMAGE_PROVIDER_UNAVAILABLE', 'PLATFORM_CONNECTION_UNAVAILABLE', 'PROVIDER_NOT_CONFIGURED']
            .includes(code?.toUpperCase() ?? '')
}

export const waitingForPortrait = (job: ImageJobPublicResponse) =>
    ['pending', 'in_progress', 'mirroring'].includes(job.status)

interface Submission {
    api: PortraitApi
    body: CardPortraitRequest
    workspaceId: string | null
    identity: string
    published: boolean
    previous?: PortraitAttempt
    remember: (attempt?: PortraitAttempt) => void
    price?: { maxCredits: number; imageProfileVersion: number; offeringRevision?: string; referenceCount?: number }
    signal: AbortSignal
    current: () => boolean
    onStage: (status: ImageJobPublicResponse['status']) => void
}

/** Recover the original order before considering a new submission. A missing receipt
 * allows another explicit review with the same id. A failed lookup cannot authorize it. */
export async function submitPortrait({ api, body, workspaceId, identity, published, previous, remember, price, signal, current, onStage }: Submission) {
    const attempt: PortraitAttempt = { identity, key: previous?.key ?? generateUUID(), jobId: previous?.jobId }
    const recovering = !!previous && published && !previous.reviewAgain
    const active = () => !signal.aborted && current()
    const validate = (job: ImageJobPublicResponse) => {
        if (!job.job_id || (attempt.jobId && job.job_id !== attempt.jobId) ||
            (workspaceId && job.organization && job.organization.workspace_id !== workspaceId)) throw new PortraitRecovery('check')
    }
    let submitting = false
    try {
        if (!active()) return
        if (recovering && !attempt.jobId) {
            const receipt = await api.getCreditReceipt(attempt.key, signal)
            if (!active()) return
            if (receipt.request_id !== attempt.key || receipt.operation !== 'card_image_generation') throw new PortraitRecovery('check')
            if (receipt.erased || (!receipt.job_id && receipt.status === 'released')) throw new PortraitRecovery('unavailable')
            if (!receipt.job_id) throw new PortraitRecovery('check')
            attempt.jobId = receipt.job_id
        }
        submitting = !attempt.jobId
        const first = attempt.jobId ? await api.getImageJob(attempt.jobId)
            : await api.generateCardPortrait(body, {
                signal, ...price, ...((published || body.studio) && { requestId: attempt.key, idempotencyKey: attempt.key }),
            })
        if (!active()) return
        validate(first)
        attempt.jobId = first.job_id
        const progress = (job: ImageJobPublicResponse) => {
            if (!active()) return
            validate(job)
            if (waitingForPortrait(job)) onStage(job.status)
        }
        progress(first)
        const job = waitingForPortrait(first)
            ? await api.waitForImageJob(first.job_id, { signal, onUpdate: progress })
            : first
        if (!active()) return
        validate(job)
        remember(waitingForPortrait(job) ? attempt : undefined)
        return job
    } catch (error) {
        if (!active()) return
        const { status, code } = (error ?? {}) as { status?: number; code?: string }
        if (recovering && !attempt.jobId && status === 404 && code === 'CREDIT_RECEIPT_NOT_FOUND') {
            remember({ ...attempt, reviewAgain: true })
            throw new PortraitRecovery('reviewAgain')
        }
        const refused = submitting && !attempt.jobId && portraitRefusal(error)
        if (refused || (error instanceof PortraitRecovery && error.reason === 'unavailable')) {
            remember(undefined)
            throw error
        }
        remember(attempt)
        if (published) throw new PortraitRecovery('check')
        throw error
    } finally {
        // Stopping a local wait does not stop an order already admitted by the server.
        if (published && signal.aborted && current() && (submitting || attempt.jobId)) remember(attempt)
    }
}
