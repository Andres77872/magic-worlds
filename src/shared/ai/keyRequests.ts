/**
 * Requests that cannot leave until the caller's own key is entered.
 *
 * A request on an own-key model whose key is not held waits here. Requests
 * waiting on the same endpoint wait together: one entry lets all of them go,
 * and it does not matter where the key is typed (the bar in a composer, the
 * model picker, the settings page). Nothing here holds a key.
 */
import { hasLlmKey, llmKeyEndpoint, providerKeyVault, type KeyEndpoint } from '@/infrastructure/api/providerKeyVault'
import type { LlmFeature } from '@/shared/types/llm.types'
import type { EffectiveLlmProfile } from '@/shared/types/llmProfile.types'

export interface KeyRequest {
    /** The same for as long as this endpoint is waited on. */
    id: string
    endpoint: KeyEndpoint
    /** The model whose key is missing. */
    profile: EffectiveLlmProfile
    /** The activities with a request waiting on it. */
    features: readonly LlmFeature[]
    /** One of those activities shows the entry itself, next to what the user is doing. */
    hosted: boolean
}

interface Waiter { feature: LlmFeature; accept: () => void; reject: (error: Error) => void }
interface Group { id: string; endpoint: KeyEndpoint; profile: EffectiveLlmProfile; owner: string; waiters: Set<Waiter> }

const groups = new Map<string, Group>()
const hosts = new Map<LlmFeature, number>()
const listeners = new Set<() => void>()
let snapshot: readonly KeyRequest[] = []

function publish(): void {
    snapshot = [...groups.values()].map(group => {
        const features = [...new Set([...group.waiters].map(waiter => waiter.feature))]
        return { id: group.id, endpoint: group.endpoint, profile: group.profile, features, hosted: features.some(feature => (hosts.get(feature) ?? 0) > 0) }
    })
    for (const listener of listeners) listener()
}

function cancelled(): Error { return new DOMException('Key entry cancelled.', 'AbortError') }

function settle(group: Group, outcome: (waiter: Waiter) => void): void {
    groups.delete(group.id)
    for (const waiter of [...group.waiters]) outcome(waiter)
}

// A key entered anywhere lets the requests waiting on its endpoint go.
providerKeyVault.subscribe(() => {
    let moved = false
    for (const group of [...groups.values()]) {
        if (!hasLlmKey(group.profile)) continue
        settle(group, waiter => waiter.accept())
        moved = true
    }
    if (moved) publish()
})

export const keyRequests = {
    subscribe(listener: () => void): () => void { listeners.add(listener); return () => { listeners.delete(listener) } },
    getSnapshot(): readonly KeyRequest[] { return snapshot },
    /**
     * Resolves once the key for this model is held. Rejects with an `AbortError` when the entry is dismissed or
     * `signal` aborts. The model's project must already be claimed in the vault.
     */
    wait(feature: LlmFeature, profile: EffectiveLlmProfile, signal?: AbortSignal): Promise<void> {
        if (hasLlmKey(profile)) return Promise.resolve()
        const endpoint = llmKeyEndpoint(profile)
        const id = JSON.stringify([endpoint.provider_target_key, endpoint.routing])
        return new Promise<void>((resolve, reject) => {
            if (signal?.aborted) { reject(cancelled()); return }
            const group = groups.get(id) ?? { id, endpoint, profile, owner: providerKeyVault.ownerScope(), waiters: new Set<Waiter>() }
            groups.set(id, group)
            const aborted = () => {
                group.waiters.delete(waiter)
                if (group.waiters.size === 0 && groups.get(id) === group) groups.delete(id)
                publish()
                reject(cancelled())
            }
            const waiter: Waiter = {
                feature,
                accept: () => { signal?.removeEventListener('abort', aborted); resolve() },
                reject: error => { signal?.removeEventListener('abort', aborted); reject(error) },
            }
            signal?.addEventListener('abort', aborted, { once: true })
            group.waiters.add(waiter)
            publish()
        })
    },
    /**
     * Keeps the key typed for a waiting request; every request waiting on its endpoint goes on. Throws the vault's
     * reason when the key cannot be kept, and the requests keep waiting.
     */
    submit(id: string, key: string): void {
        const group = groups.get(id)
        if (!group) return
        // The owner read when the request began waiting: a key typed for one session is not kept for another.
        providerKeyVault.remember(group.endpoint, key, group.owner)
    },
    /** The user chose not to enter the key: the requests waiting on it stop. */
    dismiss(id: string): void {
        const group = groups.get(id)
        if (!group) return
        settle(group, waiter => waiter.reject(cancelled()))
        publish()
    },
    dismissAll(): void {
        if (groups.size === 0) return
        for (const group of [...groups.values()]) settle(group, waiter => waiter.reject(cancelled()))
        publish()
    },
    /** A screen that shows the entry for an activity itself. Returns the call that ends it. */
    host(feature: LlmFeature): () => void {
        hosts.set(feature, (hosts.get(feature) ?? 0) + 1)
        publish()
        return () => {
            const left = (hosts.get(feature) ?? 1) - 1
            if (left > 0) hosts.set(feature, left); else hosts.delete(feature)
            publish()
        }
    },
}
