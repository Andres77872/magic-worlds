/**
 * A real model context store over a server that lives in memory, for stories
 * and tests only: it keeps one document, answers reads with it, and applies
 * each pick and each policy change the way the real server does. Nothing is
 * read from or sent to a network.
 */
import type { AiContext, AiPick } from '@/shared/types/aiContext.types'
import type { LlmFeature } from '@/shared/types/llm.types'
import { createModelContextStore, toPick, withPendingPicks, type ContextApi } from './modelContext'

/** The server's side: the document and the calls that read and change it. */
export function pretendModelApi(initial: AiContext) {
    let document = initial
    let writes = 0
    const put = (next: AiContext) => { document = { ...next, version: `ctx-${String(++writes).padStart(32, '0')}` }; return document }
    const pick = (features: readonly LlmFeature[], stored: AiPick) =>
        put(withPendingPicks(document, new Map(features.map(feature => [feature, stored]))))
    const api: ContextApi = {
        getAiContext: async () => document,
        pickAiModel: async (feature: LlmFeature, profileId: string | null) => pick([feature], toPick(profileId)),
        pickAiModelFor: async (features: readonly LlmFeature[], profileId: string | null) => pick(features, toPick(profileId)),
        pickAiRecommended: async (features: readonly LlmFeature[]) => pick(features, { kind: 'recommended' }),
        pickAiDefault: async (profileId: string | null) => put({ ...document, preferences: { ...document.preferences, default_profile_id: profileId } }),
        getLlmPreferences: async () => ({ default_profile_id: document.policy?.default_profile_id ?? null,
            feature_profiles: { ...document.policy?.feature_profiles }, row_version: document.policy?.row_version ?? 1 }),
        saveLlmPreferences: async (payload, version) => {
            put({ ...document, policy: { unserved: [], ...document.policy, ...payload, row_version: version + 1 } })
            return {}
        },
    }
    return { api, document: () => document, named: (name: string) => document.models.find(model => model.name === name)! }
}

/** A store for one signed-in account over `api`, with no waiting and no wake-ups. */
export function pretendModelStore(api: ContextApi) {
    return createModelContextStore({
        api, now: () => Date.now(),
        session: { getSnapshot: () => ({ accountKey: 'user:alice:1', authEpoch: 1, sessionPhase: 'authenticated' }), subscribe: () => () => {} },
        wait: async () => {}, onWake: () => () => {},
    })
}
