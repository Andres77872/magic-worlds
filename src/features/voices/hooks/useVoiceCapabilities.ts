/**
 * The account's voice capabilities (what each provider, model and surface
 * offers, the kill switches, the safeguards), as the shared voice data holds
 * them: `context.capabilities` of `GET /voices/context`. Any number of these
 * on a page share that one read with the voice picker and Voice Studio.
 *
 * `capabilities` is null while the first read is under way (`loading`), when
 * it failed (`error`), and when the server's capabilities part could not be
 * read; the V2 surfaces then show their read-only settings and a retry
 * (`retry` asks the server again).
 */
import { useVoiceContext, voiceStore, type VoiceStore } from '@/shared/voice/voiceStore'
import type { VoiceCapabilities } from '@/shared'

export interface VoiceCapabilitiesState {
    capabilities: VoiceCapabilities | null
    /** The first read is under way. */
    loading: boolean
    /** The last read failed (with capabilities held, those are still shown). */
    error: boolean
    /** Ask the server again now. */
    retry: () => void
}

export interface UseVoiceCapabilitiesOptions {
    /** Read only while true (default true). */
    enabled?: boolean
    /** The voice data to read from (tests); default the shared store. */
    store?: VoiceStore
}

export function useVoiceCapabilities({ enabled = true, store = voiceStore }: UseVoiceCapabilitiesOptions = {}): VoiceCapabilitiesState {
    const read = useVoiceContext({ enabled, store })
    return {
        capabilities: read.context?.capabilities ?? null,
        // Signed out, nothing is read: nothing is loading either.
        loading: enabled && store.accountKey() !== null && read.context === null && !read.failed,
        error: read.failed,
        retry: read.reload,
    }
}
