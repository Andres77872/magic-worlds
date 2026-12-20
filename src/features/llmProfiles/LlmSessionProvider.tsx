import { useEffect, type ReactNode } from 'react'
import { useAuth } from '@/app/hooks'
import { apiService } from '@/infrastructure'
import { authSession } from '@/infrastructure/api/authSession'
import { assertLlmCredentialTransport } from '@/infrastructure/api/llmCredentialTransport'
import { configureLlmPreparation } from '@/infrastructure/api/llmPreparation'
import { forgetLlmKey, hasLlmKey, materializeLlmRequest, providerKeyVault } from '@/infrastructure/api/providerKeyVault'
import { keyRequests } from '@/shared/ai/keyRequests'
import { modelContext } from '@/shared/ai/modelContext'
import { modelFor, resolvedProfile } from '@/shared/ai/resolvedProfile'
import type { AiModel } from '@/shared/types/aiContext.types'
import type { EffectiveLlmProfile } from '@/shared/types/llmProfile.types'
import type { LlmSelection } from '@/shared/types/llm.types'
import { KeyRequestDialog } from './KeyBar'

/**
 * Builds each model request.
 *
 * Which model an activity uses is not held here: it is the caller's saved choice, read from the shared
 * model context. A request on an app model is built from that document with no network at all; only a
 * model on the caller's own key is resolved first, once per published revision, because its key and its
 * revision travel with the request.
 *
 * A request whose key is not held waits in `keyRequests` until the key is entered: in the bar of the
 * composer the user is in (`KeyBar`), in the model picker, or in the dialog below for a screen with no bar.
 */
export function LlmSessionProvider({ children }: { children: ReactNode }) {
    const { accountKey, sessionPhase } = useAuth()

    useEffect(() => {
        const unsubscribe = configureLlmPreparation(async (feature, signal, selection, retryOfExecutionId, recoveryRequestId, workspaceId) => {
            const owner = authSession.getSnapshot()
            const sameSession = () => {
                const now = authSession.getSnapshot()
                return now.accountKey === owner.accountKey && now.authEpoch === owner.authEpoch && now.sessionPhase === 'authenticated'
            }
            // The host's own model (a draft that carries one), else the caller's saved choice: the server reads that itself.
            const intent: LlmSelection = selection ? { ...selection } : { mode: 'inherit' }
            let profile: EffectiveLlmProfile
            if (recoveryRequestId || retryOfExecutionId) {
                // Workspace R1: a content execution's retained profile is read in its origin workspace.
                const retained = workspaceId ? apiService.withWorkspace(workspaceId) : apiService
                profile = recoveryRequestId ? await retained.getLlmRecoveryProfile(feature, recoveryRequestId, signal)
                    : await retained.getLlmRetryProfile(feature, retryOfExecutionId!)
            } else {
                // A pick still on its way decides what this request runs on: wait for the server's answer to it.
                await modelContext.settled(feature)
                signal?.throwIfAborted()
                let model: AiModel | null = null
                // Without a document the request still goes out: the server resolves the choice and answers with its own reason.
                try { model = modelFor(await modelContext.current(), feature, intent) } catch { /* decided by the server */ }
                signal?.throwIfAborted()
                if (!sameSession()) throw new Error('LLM_SESSION_CHANGED')
                if (!model || model.credential_mode !== 'user_byok') {
                    // Freeze a known publication without a resolve call. The selection keeps its own origin.
                    const revision = model?.scope === 'system' ? model.revision_id : undefined
                    providerKeyVault.forgetUse(feature)
                    return () => {
                        signal?.throwIfAborted()
                        if (!sameSession()) throw new Error('LLM_SESSION_CHANGED')
                        return { selection: { ...intent }, ...(revision ? { expected_revision_id: revision } : {}) }
                    }
                }
                profile = await resolvedProfile(feature, intent, model.revision_id)
            }
            signal?.throwIfAborted()
            const current = authSession.getSnapshot()
            if (!sameSession()) throw new Error('LLM_SESSION_CHANGED')
            providerKeyVault.claimProject(profile.project_hash, current.accountKey)
            const initialScope = providerKeyVault.ownerScope()
            const ownKey = profile.credential_mode === 'user_byok'
            // A retry or a recovery of an own-key request asks for the key again (decision D-4, option B).
            if (ownKey && (retryOfExecutionId || recoveryRequestId)) forgetLlmKey(profile)
            if (ownKey && !hasLlmKey(profile)) {
                assertLlmCredentialTransport()
                // Requests waiting on the same endpoint wait together, and one entry lets them all go.
                await keyRequests.wait(feature, profile, signal)
            }
            signal?.throwIfAborted()
            if (authSession.getSnapshot().accountKey !== owner.accountKey || authSession.getSnapshot().sessionPhase !== 'authenticated') {
                throw new Error('LLM_SESSION_CHANGED')
            }
            return () => {
                signal?.throwIfAborted()
                const latest = authSession.getSnapshot()
                if (latest.accountKey !== owner.accountKey || latest.sessionPhase !== 'authenticated') throw new Error('LLM_SESSION_CHANGED')
                if (ownKey && latest.token !== current.token) throw new Error('LLM_SESSION_CHANGED')
                if (ownKey && providerKeyVault.ownerScope() !== initialScope) throw new Error('LLM_SESSION_CHANGED')
                return materializeLlmRequest(feature, profile)
            }
        })
        return () => { unsubscribe(); keyRequests.dismissAll(); providerKeyVault.clear() }
    }, [])

    // Another account or session: a key entry that was open, and every key held, belong to the previous one.
    useEffect(() => { keyRequests.dismissAll(); providerKeyVault.clear() }, [accountKey, sessionPhase])

    return <>
        {children}
        <KeyRequestDialog />
    </>
}
