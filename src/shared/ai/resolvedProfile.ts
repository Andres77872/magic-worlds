/**
 * A model as the server resolves it for one activity: its roles, their
 * budgets, and where its key belongs.
 *
 * The model context says which model an activity is on. This is the detail two
 * things still need: a screen that fits its own budget to the model's, and a
 * request that runs on the caller's own key. It is read once per activity,
 * model and published revision, shared by everyone who asks, and kept for the
 * tab. A new revision in the context is a new read.
 *
 * "What does this activity run on" is answered from what the server has stored,
 * so the question is not asked while a pick for the activity is still being
 * saved, and an answer for a revision other than the one asked about is not
 * kept: either would file the previous model's answer under the new model.
 */
import { useEffect, useState, useSyncExternalStore } from 'react'
import { apiService } from '@/infrastructure'
import { announceModelContextChange } from '@/infrastructure/api/aiContext'
import { authSession } from '@/infrastructure/api/authSession'
import type { LlmFeature, LlmSelection } from '@/shared/types/llm.types'
import type { AiContext, AiModel } from '@/shared/types/aiContext.types'
import type { EffectiveLlmProfile } from '@/shared/types/llmProfile.types'
import { modelContext, type ModelContextStore } from './modelContext'

const held = new Map<string, Promise<EffectiveLlmProfile>>()
// Nothing read for one account is offered to the next.
authSession.subscribe(next => { if (next.sessionPhase !== 'authenticated') held.clear() })

/** The model a request with this intent runs on, as the document has it. Null when it names none that can run. */
export function modelFor(context: AiContext, feature: LlmFeature, intent: LlmSelection): AiModel | null {
    const profileId = intent.mode === 'profile' ? intent.profile_id
        : context.activities.find(activity => activity.feature === feature)?.effective?.profile_id
    if (!profileId || context.unfit[profileId]?.[feature]) return null
    return context.models.find(model => model.profile_id === profileId) ?? null
}

/**
 * The server's resolution of `intent` for this activity. `revisionId` is the revision the context lists for
 * the model: it keys the read, so a republished model is resolved again, and an answer for any other
 * revision is handed to the caller but not kept.
 */
export function resolvedProfile(feature: LlmFeature, intent: LlmSelection, revisionId: string): Promise<EffectiveLlmProfile> {
    const key = JSON.stringify([authSession.getSnapshot().accountKey, feature, intent.mode === 'profile' ? intent.profile_id : null, revisionId])
    let read = held.get(key)
    if (!read) {
        const asked = read = apiService.resolveLlmProfile(feature, { ...intent })
        held.set(key, asked)
        const drop = () => { if (held.get(key) === asked) held.delete(key) }
        asked.then(profile => {
            if (profile.revision_id === revisionId) return
            // The server runs this activity on another revision than the document says: the document is
            // behind. The caller still gets the server's answer; it is not kept, and the document is read again.
            drop()
            announceModelContextChange()
        // A failed read is dropped so the next caller asks again.
        }, drop)
    }
    return read
}

/**
 * The resolved model for an activity (or for the model a host holds itself), for screens that fit a budget
 * to it. Null while it is being read, when nothing can run, and when the read fails: the caller then keeps
 * its own values and the server still decides at send time. `enabled: false` reads nothing.
 */
export function useResolvedProfile(feature: LlmFeature, selection?: LlmSelection, enabled = true,
    store: ModelContextStore = modelContext): EffectiveLlmProfile | null {
    const snapshot = useSyncExternalStore(store.subscribe, store.getSnapshot, store.getSnapshot)
    const profileId = selection?.mode === 'profile' ? selection.profile_id : null
    // The answer for "what the activity is on" depends on a pick that has not been stored yet.
    const settling = !profileId && (snapshot.saving.has(feature) || snapshot.saving.has('default'))
    const model = enabled && !settling && snapshot.context
        ? modelFor(snapshot.context, feature, profileId ? { mode: 'profile', profile_id: profileId } : { mode: 'inherit' }) : null
    const wanted = model ? JSON.stringify([snapshot.accountKey, feature, profileId, model.revision_id]) : ''
    const [resolved, setResolved] = useState<{ key: string; profile: EffectiveLlmProfile } | null>(null)
    const revisionId = model?.revision_id
    useEffect(() => {
        if (!wanted || !revisionId) return
        let current = true
        resolvedProfile(feature, profileId ? { mode: 'profile', profile_id: profileId } : { mode: 'inherit' }, revisionId)
            .then(profile => { if (current && profile.revision_id === revisionId) setResolved({ key: wanted, profile }) },
                () => { /* The caller keeps its own values. */ })
        return () => { current = false }
    }, [wanted, feature, profileId, revisionId])
    return resolved && resolved.key === wanted ? resolved.profile : null
}
