/**
 * The caller's own provider keys, for this tab only: one vault for text and
 * image models.
 *
 * A key belongs to a provider endpoint, never to an activity, so moving one
 * activity to another model leaves alone a key that another activity uses.
 * Keys live in memory. They are never written to browser storage, and they
 * leave this module only inside a request that needs them. Every key is
 * dropped when the signed-in owner changes (sign-out, expiry, another account,
 * another API). Token rotation within that login preserves its keys.
 */
import type { LlmFeature, LlmRequest } from '@/shared/types/llm.types'
import type { EffectiveLlmProfile } from '@/shared/types/llmProfile.types'
import { authSession } from './authSession'
import { API_BASE_URL } from './baseUrl'
import { assertLlmCredentialTransport } from './llmCredentialTransport'

export type KeyKind = 'text' | 'image'

/** Where a key belongs. The target and its routing are the server's own values and are compared, never read. */
export interface KeyEndpoint {
    kind: KeyKind
    provider_target_key: string
    /** A target whose routing changed is another endpoint: its key is asked for again. */
    routing: string
    /** What the endpoint is called on screen. Not part of its identity. */
    label: string
}

/** A text model's endpoint, as the model context or a resolution names it. */
export function textKeyEndpoint(endpoint: { provider_target_key: string; routing: string; label?: string }): KeyEndpoint {
    return { kind: 'text', provider_target_key: endpoint.provider_target_key, routing: endpoint.routing, label: endpoint.label ?? endpoint.provider_target_key }
}

/** An image provider's endpoint: one key per provider. */
export function imageKeyEndpoint(provider: string, label: string = provider): KeyEndpoint {
    return { kind: 'image', provider_target_key: provider, routing: 'image', label }
}

interface Held { key: string; generation: number; endpoint: KeyEndpoint }

const held = new Map<string, Held>()
let generation = 0
/** The project a text key was entered under. Text keys do not outlive it. */
let project: { account: string; project: string } | null = null
/** The key each activity's last request carried: its slot and generation, never the key. */
const lastUsed = new Map<string, { slot: string; generation: number }>()
const listeners = new Set<() => void>()
let version = 0

function changed(): void { version++; for (const listener of listeners) listener() }

function clear(): void {
    lastUsed.clear()
    if (held.size === 0) return
    held.clear()
    changed()
}

function account(): string | null {
    const owner = authSession.getSnapshot()
    if (owner.sessionPhase !== 'authenticated' || !owner.userHash || !owner.token) return null
    return JSON.stringify([owner.accountKey, owner.userHash, API_BASE_URL])
}

let rememberedAccount = account()
function synchronize(): void {
    const current = account()
    if (current !== rememberedAccount) clear()
    rememberedAccount = current
}
authSession.subscribe(synchronize)
/** The owner a text key is entered for. Throws when signed out or before a project is claimed. */
function ownerScope(): string {
    const owner = authSession.getSnapshot()
    if (owner.sessionPhase !== 'authenticated' || !owner.userHash || !owner.token) throw new Error('LLM_SESSION_UNAVAILABLE')
    if (!project || project.account !== owner.accountKey) throw new Error('LLM_SESSION_SCOPE_UNAVAILABLE')
    return JSON.stringify([owner.accountKey, owner.userHash, API_BASE_URL, project.project])
}

/** The slot of an endpoint for the current owner, or null when nothing can be held for it now. */
function slot(endpoint: KeyEndpoint): string | null {
    try {
        if (endpoint.kind === 'text') return JSON.stringify([ownerScope(), 'text', endpoint.provider_target_key, endpoint.routing])
        const owner = account()
        return owner === null ? null : JSON.stringify([owner, 'image', endpoint.provider_target_key, endpoint.routing])
    } catch {
        return null
    }
}

function dropTextKeys(): void {
    let dropped = false
    for (const [id, entry] of held) if (entry.endpoint.kind === 'text') { held.delete(id); dropped = true }
    if (dropped) changed()
}

/** Whether this deployment may carry a key for this endpoint at all. */
function canHold(endpoint: KeyEndpoint): boolean {
    // An image key travels only over HTTPS. A text key may also use loopback HTTP during development.
    if (endpoint.kind === 'image') return API_BASE_URL.startsWith('https://')
    try { assertLlmCredentialTransport(); return true } catch { return false }
}

function validKey(key: string): boolean {
    // 4096: the server's limit for a provider key in a request body.
    return Boolean(key) && key.length <= 4096 && key === key.trim()
        && ![...key].some(char => { const code = char.charCodeAt(0); return code < 0x20 || code === 0x7f })
}

/** A key only goes to a model of the caller's own that brings its own endpoint. */
function profileEndpoint(profile: EffectiveLlmProfile): KeyEndpoint {
    if (profile.credential_mode !== 'user_byok' || profile.profile_scope !== 'user' || profile.platform_connection_key !== null) {
        throw new Error('LLM_PERSONAL_CREDENTIAL_FORBIDDEN')
    }
    if (profile.project_hash !== project?.project) throw new Error('LLM_SESSION_CHANGED')
    return textKeyEndpoint({
        provider_target_key: profile.provider_target_key, routing: profile.catalog_revision,
        label: profile.custom_provider ? hostOf(profile.custom_provider.base_url) : profile.provider_target_key,
    })
}

function hostOf(url: string): string {
    try { return new URL(url).hostname || url } catch { return url }
}

export const providerKeyVault = {
    subscribe(listener: () => void): () => void { listeners.add(listener); return () => { listeners.delete(listener) } },
    getVersion(): number { return version },
    ownerScope,
    /** The project a resolved text model belongs to. Text keys entered under another project are dropped. */
    claimProject(next: string, expectedAccount: string): void {
        const owner = authSession.getSnapshot()
        if (owner.sessionPhase !== 'authenticated' || owner.accountKey !== expectedAccount) throw new Error('LLM_SESSION_CHANGED')
        if (!/^[A-Za-z0-9_.:@/-]{1,128}$/.test(next)) throw new Error('LLM_SESSION_SCOPE_UNAVAILABLE')
        if (!project || project.account !== expectedAccount || project.project !== next) dropTextKeys()
        project = { account: expectedAccount, project: next }
        synchronize()
    },
    canHold,
    has(endpoint: KeyEndpoint): boolean {
        synchronize()
        const id = slot(endpoint)
        return id !== null && held.has(id)
    },
    /**
     * Holds `key` for an endpoint. `expectedOwner` is the owner scope read when the key was asked for: a key typed
     * for one session is not kept for another. Throws LLM_CREDENTIAL_HTTPS_REQUIRED or IMAGE_CREDENTIAL_HTTPS_REQUIRED,
     * KEY_SESSION_UNAVAILABLE, LLM_SESSION_CHANGED and KEY_INVALID.
     */
    remember(endpoint: KeyEndpoint, key: string, expectedOwner?: string): void {
        synchronize()
        if (endpoint.kind === 'image' && !canHold(endpoint)) throw new Error('IMAGE_CREDENTIAL_HTTPS_REQUIRED')
        if (expectedOwner !== undefined) {
            let owner: string
            try { owner = ownerScope() } catch { throw new Error('LLM_SESSION_CHANGED') }
            if (owner !== expectedOwner) throw new Error('LLM_SESSION_CHANGED')
        }
        if (endpoint.kind === 'text') assertLlmCredentialTransport()
        const id = slot(endpoint)
        if (id === null) throw new Error('KEY_SESSION_UNAVAILABLE')
        if (!validKey(key)) throw new Error('KEY_INVALID')
        // A target has one routing at a time: a key held for its earlier routing can no longer be used.
        for (const [other, entry] of held) {
            if (other !== id && entry.endpoint.kind === endpoint.kind && entry.endpoint.provider_target_key === endpoint.provider_target_key) held.delete(other)
        }
        held.set(id, { key, generation: ++generation, endpoint: { ...endpoint } })
        changed()
    },
    /** The request credentials for an endpoint, or undefined when no key is held or it cannot travel. */
    credentials(endpoint: KeyEndpoint): { api_key: string } | undefined {
        synchronize()
        if (!canHold(endpoint)) return undefined
        const id = slot(endpoint)
        const key = id === null ? undefined : held.get(id)?.key
        return key ? { api_key: key } : undefined
    },
    forget(endpoint: KeyEndpoint): void {
        synchronize()
        const id = slot(endpoint)
        if (id !== null && held.delete(id)) changed()
    },
    clear,
    /** The endpoints a key is held for, for a list on screen. Never a key. */
    held(): KeyEndpoint[] {
        synchronize()
        return [...held.values()].map(entry => ({ ...entry.endpoint }))
    },
    /** The activity's request carries no key of the caller's: a refusal of it is not about one. */
    forgetUse(feature: LlmFeature): void { lastUsed.delete(feature) },
    /**
     * Drops the key the activity's last request carried, when the provider refuses it. A late refusal must not
     * erase a key entered since, so this keeps the slot and its generation, never the key.
     */
    rejectionHandler(feature: LlmFeature): () => void {
        synchronize()
        const used = lastUsed.get(feature)
        return () => {
            if (used && held.get(used.slot)?.generation === used.generation) {
                held.delete(used.slot)
                changed()
            }
        }
    },
}

/** The endpoint a resolved text model's key belongs to. Throws for a model that takes no key of the caller's. */
export function llmKeyEndpoint(profile: EffectiveLlmProfile): KeyEndpoint {
    synchronize()
    return profileEndpoint(profile)
}

/** Whether the key for a resolved text model is held. False for a model that takes none. */
export function hasLlmKey(profile: EffectiveLlmProfile): boolean {
    synchronize()
    try { return providerKeyVault.has(profileEndpoint(profile)) } catch { return false }
}

/**
 * Holds the key typed for a resolved text model. The model's project is claimed first, so this also works
 * before any request was sent. Throws like `providerKeyVault.remember`, and for a model that takes no key.
 */
export function rememberLlmKey(profile: EffectiveLlmProfile, key: string): void {
    providerKeyVault.claimProject(profile.project_hash, authSession.getSnapshot().accountKey)
    providerKeyVault.remember(profileEndpoint(profile), key)
}

/** Forgets the key held for a resolved text model, if any. */
export function forgetLlmKey(profile: EffectiveLlmProfile): void {
    synchronize()
    try { providerKeyVault.forget(profileEndpoint(profile)) } catch { /* It takes no key, or belongs to another project: nothing is held for it. */ }
}

/** The request for a resolved model: its revision, and the caller's key when it runs on one. */
export function materializeLlmRequest(feature: LlmFeature, profile: EffectiveLlmProfile): LlmRequest {
    synchronize()
    const selection = { mode: 'profile' as const, profile_id: profile.profile_id }
    if (profile.credential_mode === 'platform') {
        lastUsed.delete(feature)
        return { selection, expected_revision_id: profile.revision_id }
    }
    assertLlmCredentialTransport()
    const id = slot(profileEndpoint(profile))
    const entry = id === null ? undefined : held.get(id)
    if (!id || !entry) throw new Error('BYOK_CREDENTIAL_REQUIRED')
    lastUsed.set(feature, { slot: id, generation: entry.generation })
    return { selection, expected_revision_id: profile.revision_id, credentials: { api_key: entry.key } }
}
