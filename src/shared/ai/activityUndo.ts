import type { AiContext, AiPick } from '@/shared/types/aiContext.types'
import type { LlmFeature } from '@/shared/types/llm.types'
import { isRefusal, type ModelContextStore } from './modelContext'

export interface RestoreReport {
    restored: LlmFeature[]
    remaining: LlmFeature[]
    unverified: boolean
}

export type UndoPick = (saved: AiPick) => Promise<RestoreReport | void>

function matches(context: AiContext | null, feature: LlmFeature, pick: AiPick) {
    const actual = context?.activities.find(item => item.feature === feature)?.pick
    return actual?.kind === pick.kind && (actual.kind !== 'profile' || (pick.kind === 'profile' && actual.profile_id === pick.profile_id))
}

/** Remember intentions, never just the model they happened to resolve to. */
export function rememberActivities(store: ModelContextStore, features: readonly LlmFeature[]): UndoPick {
    const view = store.getSnapshot()
    const before = (view.confirmed ?? view.context)?.activities.filter(item => features.includes(item.feature)) ?? []
    const groups = new Map<string, { pick: AiPick; members: LlmFeature[] }>()
    for (const { feature, pick } of before) {
        const key = pick.kind === 'profile' ? 'profile|' + pick.profile_id : pick.kind
        const group = groups.get(key) ?? { pick, members: [] }
        group.members.push(feature)
        groups.set(key, group)
    }
    return async saved => {
        let failed = false
        for (const { pick, members } of groups.values()) {
            if (!store.owns(view)) return
            // A newer pick wins, including one that is still being saved.
            const current = store.getSnapshot()
            const writable = members.filter(feature => !current.saving.has(feature) && matches(current.confirmed ?? current.context, feature, saved))
            if (writable.length !== members.length) failed = true
            if (!writable.length) continue
            try {
                if (pick.kind === 'recommended') await store.pickRecommended(writable)
                else await store.pickFor(writable, pick.kind === 'profile' ? pick.profile_id : null)
            } catch (error) {
                failed = true
                // A refusal of one subset says nothing about the others. Stop on a lost connection or session.
                if (!isRefusal(error) || error.status === 401 || error.status === 403) break
            }
        }
        if (!failed || !store.owns(view)) return
        const verified = await store.reconcile()
        if (!store.owns(view)) return
        const result: RestoreReport = { restored: [], remaining: [], unverified: !verified }
        for (const { feature, pick } of before) {
            const list = matches(verified, feature, pick) ? result.restored : result.remaining
            list.push(feature)
        }
        if (result.remaining.length) return result
    }
}
