/**
 * Key status for screens: what is held in this tab, and entry for one endpoint.
 * The keys themselves stay in the vault.
 */
import { useMemo, useSyncExternalStore } from 'react'
import { providerKeyVault, type KeyEndpoint } from '@/infrastructure/api/providerKeyVault'
import type { ImageProvider } from '@/shared/types/imageProfile.types'
import { keyRequests, type KeyRequest } from './keyRequests'

/** Re-renders when a key is entered or forgotten. */
export function useKeyVaultVersion(): number {
    return useSyncExternalStore(providerKeyVault.subscribe, providerKeyVault.getVersion, providerKeyVault.getVersion)
}

/** The endpoints a key is held for in this tab. */
export function useHeldKeys(): KeyEndpoint[] {
    const version = useKeyVaultVersion()
    // eslint-disable-next-line react-hooks/exhaustive-deps -- the vault's version is what changes the list
    return useMemo(() => providerKeyVault.held(), [version])
}

/** The image providers whose key is held in this tab. */
export function useHeldImageKeys(): ImageProvider[] {
    const held = useHeldKeys()
    return useMemo(() => held.filter(endpoint => endpoint.kind === 'image').map(endpoint => endpoint.provider_target_key as ImageProvider), [held])
}

/** Status and entry for one endpoint (an image provider, or a text endpoint the vault can already hold). */
export function useProviderKey(endpoint: KeyEndpoint | null) {
    useKeyVaultVersion()
    return {
        held: endpoint ? providerKeyVault.has(endpoint) : false,
        /** False when this deployment cannot carry a key for the endpoint (no HTTPS). */
        canHold: endpoint ? providerKeyVault.canHold(endpoint) : false,
        /** Throws the vault's reason when the key cannot be kept. */
        enter: (key: string) => { if (endpoint) providerKeyVault.remember(endpoint, key) },
        forget: () => { if (endpoint) providerKeyVault.forget(endpoint) },
    }
}

/** The requests waiting for a key. */
export function useKeyRequests(): readonly KeyRequest[] {
    return useSyncExternalStore(keyRequests.subscribe, keyRequests.getSnapshot, keyRequests.getSnapshot)
}
