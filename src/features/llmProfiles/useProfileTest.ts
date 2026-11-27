/**
 * One short request through a saved model, to see that it answers. Its own
 * busy state: a test never blocks saving or the rest of the page.
 *
 * Asking again for the same model and activity replays the same intent, so a
 * retry after a dropped connection is not billed as a second test.
 */
import { useCallback, useEffect, useRef, useState } from 'react'
import { useAuth } from '@/app/hooks'
import { ApiError, apiService } from '@/infrastructure/api'
import { prepareLlmRequest, prepareRetainedLlmRequest } from '@/infrastructure/api/llmPreparation'
import { providerKeyVault } from '@/infrastructure/api/providerKeyVault'
import type { LlmFeature, LlmRequest } from '@/shared/types/llm.types'
import type { LlmProfileDetail, LlmProfileTestResult, LlmProfileTestTarget } from '@/shared/types/llmProfile.types'
import { useProfileError } from './profileErrors'

export interface ProfileTest {
    busy: boolean
    error: string
    result: LlmProfileTestResult | null
    /** `draft`: root's saved draft. `published`: what everyone runs. A model of the caller's own sends their key. */
    run: (profile: LlmProfileDetail, kind: LlmProfileTestTarget['kind'], feature: LlmFeature) => void
    reset: () => void
}

export function useProfileTest(systemAdmin: boolean): ProfileTest {
    const { accountKey } = useAuth()
    const message = useProfileError()
    const [busy, setBusy] = useState(false)
    const [error, setError] = useState('')
    const [result, setResult] = useState<LlmProfileTestResult | null>(null)
    const running = useRef(false)
    const intent = useRef<{ key: string; request: string; parent?: string; nextRetry?: LlmRequest } | null>(null)
    const owner = useRef(accountKey)
    // Another account's test is not this one's to retry.
    useEffect(() => { owner.current = accountKey; intent.current = null; setResult(null); setError('') }, [accountKey])

    const reset = useCallback(() => { setResult(null); setError('') }, [])

    const run = useCallback((profile: LlmProfileDetail, kind: LlmProfileTestTarget['kind'], feature: LlmFeature) => {
        const target: LlmProfileTestTarget | null = kind === 'draft' ? { kind, draftVersion: profile.row_version }
            : profile.current ? { kind, revisionId: profile.current.revision_id } : null
        if (!target || running.current) return
        running.current = true
        setBusy(true); setError(''); setResult(null)
        const expectedOwner = owner.current
        void (async () => {
            const key = `${expectedOwner}|${profile.profile_id}|${target.kind === 'draft' ? `draft:${target.draftVersion}` : target.revisionId}|${feature}`
            const retained = intent.current?.key === key
            if (!retained) intent.current = { key, request: crypto.randomUUID() }
            const retry = intent.current!.nextRetry
            if (retry) intent.current = { key, request: crypto.randomUUID(), parent: retry.retry_of_execution_id }
            const attempt = intent.current!
            const llm = systemAdmin ? undefined : retry ? await prepareRetainedLlmRequest(feature, retry)
                : await prepareLlmRequest(feature, { selection: { mode: 'profile', profile_id: profile.profile_id },
                    ...(attempt.parent ? { retry_of_execution_id: attempt.parent, expected_revision_id: target.kind === 'published' ? target.revisionId : undefined } : {}) },
                undefined, retained && !retry ? attempt.request : undefined)
            const rejectCredential = providerKeyVault.rejectionHandler(feature)
            try {
                if (owner.current !== expectedOwner) return
                if (target.kind === 'published' && llm?.expected_revision_id && llm.expected_revision_id !== target.revisionId) throw new Error('PROFILE_REVISION_CHANGED')
                const answer = await apiService.testLlmProfile(profile.profile_id, target, feature, attempt.request, systemAdmin, llm?.credentials, attempt.parent)
                if (owner.current !== expectedOwner) return
                intent.current = null
                setResult(answer)
            } catch (failure) {
                // The provider refused the key: it is dropped, and asked for again.
                if (failure instanceof ApiError && ['BYOK_CREDENTIAL_REJECTED', 'PROVIDER_AUTHENTICATION_REJECTED'].includes(failure.code || '')) rejectCredential()
                if (failure instanceof ApiError && failure.llmRetry && owner.current === expectedOwner && intent.current === attempt) attempt.nextRetry = { ...failure.llmRetry }
                throw failure
            } finally { if (llm) delete llm.credentials }
        })().catch((failure: unknown) => { if (owner.current === expectedOwner) setError(message(failure)) })
            .finally(() => { running.current = false; if (owner.current === expectedOwner) setBusy(false) })
    }, [systemAdmin, message])

    return { busy, error, result, run, reset }
}
