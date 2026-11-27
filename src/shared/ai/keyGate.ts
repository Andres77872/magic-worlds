/**
 * The check a composer makes before a message leaves it.
 *
 * A model that runs on the caller's own key cannot send without the key, and
 * the key is gone after a reload. Asking for it once the message has already
 * become a turn is too late: the input is empty and a cancelled entry leaves a
 * failed turn behind. A composer asks this gate first, so the message stays
 * typed while the key is entered in the bar above it.
 *
 * The gate only spares the user a lost message. The request itself checks the
 * key again when it is built, and the server decides.
 */
import { useCallback, useEffect, useRef, useState } from 'react'
import { authSession } from '@/infrastructure/api/authSession'
import { assertLlmCredentialTransport } from '@/infrastructure/api/llmCredentialTransport'
import { hasLlmKey, providerKeyVault } from '@/infrastructure/api/providerKeyVault'
import type { LlmFeature, LlmSelection } from '@/shared/types/llm.types'
import { keyRequests } from './keyRequests'
import { modelContext } from './modelContext'
import { modelFor, resolvedProfile } from './resolvedProfile'

const INHERIT: LlmSelection = { mode: 'inherit' }

/** True when the document already says the next request needs no key of the caller's, so there is nothing to wait for. */
function needsNoKey(feature: LlmFeature, intent: LlmSelection): boolean {
    const snapshot = modelContext.getSnapshot()
    // Without a document the server decides, as it does for the request itself.
    if (!snapshot.context) return true
    // A pick on its way decides what the request runs on.
    if (intent.mode === 'inherit' && (snapshot.saving.has(feature) || snapshot.saving.has('default'))) return false
    return modelFor(snapshot.context, feature, intent)?.credential_mode !== 'user_byok'
}

/**
 * Resolves true once a request for this activity can leave: its model needs no key of the caller's, or the
 * key is held (entered now, if it was missing). Resolves false when the user chose not to enter it. Anything
 * else that goes wrong is the request's to report, in the screen's own words, so it also resolves true.
 */
export async function ensureModelKey(feature: LlmFeature, selection?: LlmSelection, signal?: AbortSignal): Promise<boolean> {
    const intent = selection ?? INHERIT
    try {
        const owner = authSession.getSnapshot().accountKey
        await modelContext.settled(feature)
        signal?.throwIfAborted()
        const model = modelFor(await modelContext.current(), feature, intent)
        signal?.throwIfAborted()
        if (model?.credential_mode !== 'user_byok') return true
        const profile = await resolvedProfile(feature, intent, model.revision_id)
        signal?.throwIfAborted()
        if (profile.credential_mode !== 'user_byok') return true
        providerKeyVault.claimProject(profile.project_hash, owner)
        if (hasLlmKey(profile)) return true
        assertLlmCredentialTransport()
        await keyRequests.wait(feature, profile, signal)
        return true
    } catch (failure) {
        return !(failure instanceof DOMException && failure.name === 'AbortError')
    }
}

/**
 * The gate for one composer. `ensure()` answers `true` at once when nothing has to be asked, and otherwise a
 * promise that settles when the key is entered (true) or the entry is dismissed (false). `waiting` is true
 * in between: the composer keeps its text and does not send twice.
 */
export function useKeyGate(feature: LlmFeature, selection?: LlmSelection) {
    const [waiting, setWaiting] = useState(false)
    const pending = useRef<AbortController | null>(null)
    const mode = selection?.mode ?? 'inherit'
    const profileId = selection?.mode === 'profile' ? selection.profile_id : null

    useEffect(() => () => { pending.current?.abort(); pending.current = null }, [feature])

    const ensure = useCallback((): true | Promise<boolean> => {
        const intent: LlmSelection = mode === 'profile' && profileId ? { mode: 'profile', profile_id: profileId } : INHERIT
        if (needsNoKey(feature, intent)) return true
        pending.current?.abort()
        const controller = new AbortController()
        pending.current = controller
        setWaiting(true)
        return ensureModelKey(feature, intent, controller.signal).then(ready => {
            if (pending.current !== controller) return false
            pending.current = null
            setWaiting(false)
            return ready
        })
    }, [feature, mode, profileId])

    /** Stops waiting: nothing is sent. */
    const cancel = useCallback(() => {
        if (!pending.current) return
        pending.current.abort()
        pending.current = null
        setWaiting(false)
    }, [])

    return { waiting, ensure, cancel }
}
