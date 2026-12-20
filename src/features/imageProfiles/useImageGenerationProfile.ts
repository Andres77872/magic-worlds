/**
 * The image profile a portrait generation runs on: the caller's effective
 * default until they pick another one. A personal (BYOK) profile needs the
 * user's provider key; when none is held for this tab, `request` asks for it
 * first and runs once the key is entered.
 */
import { useCallback, useEffect, useRef, useState } from 'react'
import type { ImageProfile, ImageProfileList, ImageProvider } from '@/shared/types/imageProfile.types'
import { imageKeyEndpoint, providerKeyVault } from '@/infrastructure/api/providerKeyVault'
import { useWorkspace } from '@/app/hooks/useWorkspace'
import { imageModels, useImageModels } from '@/shared/ai/imageModels'
import { useHeldImageKeys } from '@/shared/ai/useProviderKey'
import { pickableProfiles } from './imageProfileModel'

export interface ImageGenerationSelection {
    image_profile_id?: string
    credentials?: { api_key: string }
}

/** `byokProvider` is set when the request carries the user's own key. */
type GenerationRun = (selection: ImageGenerationSelection, byokProvider?: ImageProvider) => void

interface PendingKey {
    provider: ImageProvider
    run: GenerationRun
    profileId: string
}

function defaultProfile(list: ImageProfileList): ImageProfile | undefined {
    return pickableProfiles(list.items).find(profile => profile.profile_id === list.effective_default_profile_id)
}

export interface ImageChoice {
    value: string | null
    onChange: (id: string | null) => void
}

/** A temporary pick belongs to this editor, including its captured workspace.
 * Sharing it between the card and Studio never writes an account preference. */
function useScopedChoice(sessionEpoch: number, workspaceId?: string | null): ImageChoice {
    const workspace = useWorkspace()
    const scope = JSON.stringify([sessionEpoch, workspaceId ?? workspace.selectedWorkspaceId, workspaceId ? null : workspace.workspaceEpoch])
    const [pick, setPick] = useState<{ scope: string; value: string | null }>()
    const onChange = useCallback((value: string | null) => setPick({ scope, value }), [scope])
    return { value: pick?.scope === scope ? pick.value : null, onChange }
}

export function useEditorImageChoice(workspaceId: string | null) {
    const { sessionEpoch } = useImageModels(false)
    return useScopedChoice(sessionEpoch, workspaceId)
}

export function useImageGenerationProfile(enabled: boolean, preference?: ImageChoice, workspaceId?: string | null) {
    // The shared list: this hook adds no read of its own.
    const { list, status, reload, saving, refreshFailed, sessionEpoch } = useImageModels(enabled)
    const local = useScopedChoice(sessionEpoch, workspaceId)
    const { value: chosen, onChange: setChosen } = preference ?? local
    const [pending, setPending] = useState<PendingKey | null>(null)
    // A generation waiting for the list to load before it runs.
    const [preparing, setPreparing] = useState(false)
    const heldKeys = useHeldImageKeys()
    // Bumped when the hook is disabled or unmounted, so a late answer is dropped.
    const generation = useRef(0)
    useEffect(() => {
        if (!enabled) return
        return () => { generation.current += 1 }
    }, [enabled, sessionEpoch, workspaceId])

    /** The list, read if it is not held yet; null when it cannot be read. */
    const load = useCallback((): Promise<ImageProfileList | null> => imageModels.current(), [])
    /** The list after asking the server again. */
    const reloaded = useCallback(async (): Promise<ImageProfileList | null> => {
        await imageModels.refresh()
        return imageModels.getSnapshot().list
    }, [])

    const profiles = pickableProfiles(list?.items ?? [])
    const defaultId = list?.effective_default_profile_id ?? null
    // A shared studio pick remains explicit when its profile is withdrawn.
    // Require a new choice before quoting or submitting on another payer.
    const selectedId = chosen && (preference || list?.selection || profiles.some(profile => profile.profile_id === chosen)) ? chosen : defaultId
    const selected: ImageProfile | undefined = profiles.find(profile => profile.profile_id === selectedId)

    const skipped = list?.selection && list.default_problem && selected?.offer ? list.default_problem : null
    const blocked = !!list?.selection && (saving || refreshFailed || !selected || (!chosen && !!skipped))
    // A skipped default stays visible until the editor explicitly accepts a specific replacement.
    const shownChoice = chosen || (skipped && list?.items.some(p => p.offer && p.profile_id === skipped.profile_id)
        ? skipped.profile_id : null)

    /** Runs on `profile`, asking for the user's key first for a personal one; without one the server resolves the default. */
    const runOn = useCallback((profile: ImageProfile | undefined, run: GenerationRun) => {
        if (!profile) { run({}); return }
        if (profile.credential_mode !== 'user_byok') { run({ image_profile_id: profile.profile_id }); return }
        const credentials = providerKeyVault.credentials(imageKeyEndpoint(profile.provider))
        if (credentials) run({ image_profile_id: profile.profile_id, credentials }, profile.provider)
        else setPending({ provider: profile.provider, run, profileId: profile.profile_id })
    }, [])

    /** Runs `run` with the request fields for the selected profile, asking for a key first when needed. */
    const request = useCallback((run: GenerationRun) => {
        if (blocked) return
        if (list) { runOn(selected, run); return }
        // Still loading or failed: load first, so a personal default asks for its key.
        const current = generation.current
        setPreparing(true)
        void load().then(next => {
            setPreparing(false)
            // Dropped when the hook was disabled or unmounted meanwhile.
            // A newly loaded builtin offer still needs its visible price and revision.
            if (current === generation.current && next && !next.selection) runOn(defaultProfile(next), run)
        })
    }, [list, selected, load, runOn, blocked])

    /**
     * Recovers from a generation error about the profile itself. An archived or
     * deleted profile reloads the list and falls back to the default; a missing
     * key (the server ran a personal default the list did not know about)
     * reloads and asks for that profile's key.
     */
    const recover = useCallback((code: string | null | undefined, run: GenerationRun) => {
        const upper = code?.toUpperCase()
        if (upper === 'IMAGE_PROFILE_UNAVAILABLE' || upper === 'IMAGE_PROFILE_NOT_FOUND') {
            if (!preference && !list?.selection) setChosen(null)
            void reloaded()
        } else if (upper === 'PROVIDER_CREDENTIALS_MISSING') {
            if (selected?.offer || preference?.value) {
                void reloaded()
                return
            }
            void reloaded().then(next => {
                const profile = next ? defaultProfile(next) : undefined
                if (profile?.credential_mode === 'user_byok') runOn(profile, run)
            })
        }
    }, [reloaded, runOn, setChosen, preference, list?.selection, selected?.offer])

    /** Stores the entered key and continues the waiting generation. Throws the session error codes. */
    const submitKey = useCallback((key: string) => {
        if (!pending) return
        providerKeyVault.remember(imageKeyEndpoint(pending.provider), key)
        const credentials = providerKeyVault.credentials(imageKeyEndpoint(pending.provider))
        setPending(null)
        pending.run({ image_profile_id: pending.profileId, credentials }, pending.provider)
    }, [pending])

    return {
        profiles,
        sessionEpoch,
        /** Every profile the list names, to name a default that was passed over. */
        known: list?.items ?? [],
        /** The pick for this generation; null follows the default. */
        chosen: selectedId === chosen || skipped ? shownChoice : null,
        selected,
        defaultId,
        /** Whether the default in force is the caller's own or the app's choice. */
        follows: (defaultId !== null && defaultId === list?.user_default_profile_id ? 'default' : 'recommended') as 'default' | 'recommended',
        problem: list?.default_problem ?? null,
        loaded: list !== null,
        blocked,
        refreshFailed,
        failed: !list && (status === 'failed' || status === 'unavailable'),
        preparing,
        keyHeld: selected ? heldKeys.includes(selected.provider) : false,
        keyPrompt: pending?.provider ?? null,
        select: (id: string | null) => setChosen(id ?? (skipped ? defaultId : null)),
        request,
        requestProfile: runOn,
        recover,
        reload,
        submitKey,
        cancelKey: () => setPending(null),
        forgetKey: (provider: ImageProvider) => providerKeyVault.forget(imageKeyEndpoint(provider)),
        forgetSelectedKey: () => { if (selected) providerKeyVault.forget(imageKeyEndpoint(selected.provider)) },
    }
}
