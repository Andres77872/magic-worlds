/** A view of an existing platform selection, never a store or permission to spend.
 * The caller's pick and the resource the server would use can differ. Keep
 * both even while the control previews a pending write or a replacement. */
import type { CatalogVoice, SavedVoice, VoiceUsableBySurface, VoiceUsableSurface } from '@/shared/types'
import type { ModelChoice } from './useModelChoice'
import type { Offer } from '@/shared/types/builtinSelection.types'

export type BuiltinReference =
    | { kind: 'text'; profileId: string; revision: string }
    | { kind: 'image'; profileId: string; version: number }
    | { kind: 'music'; alias: string }
    | { kind: 'voice'; voiceKey: string; globalPresetId?: string }

export interface SelectionStatus {
    saving?: boolean
    stale?: boolean
    /** A surface such as narration can only evaluate the actual language at use time. */
    pending?: boolean
    problem?: string | null
    selectable?: boolean
    executable?: boolean
}

/** Keep each domain's typed reference and intent. Unavailable and pending
 * selections are still displayable, and never become an execution fallback. */
export function builtinSelection<T extends BuiltinReference, Pick>(input: SelectionStatus & {
    use: string
    reference: T
    pick: Pick
    origin: string | null
    offer?: Offer
    provider?: string
}) {
    const { use, reference, pick, origin, offer, saving = false, stale = false, pending = false, problem = null } = input
    return {
        use, reference, pick, origin, saving, stale, pending, problem,
        provider: offer?.provider_id ?? input.provider ?? null,
        providerName: offer?.provider_name ?? null,
        model: offer?.model_id ?? null,
        offeringRevision: offer?.offering_revision ?? null,
        credentialMode: 'platform' as const, payer: 'platform' as const,
        selectable: input.selectable ?? !problem,
        executable: !saving && !stale && !pending && (input.executable ?? !problem),
    }
}

/** Project a published text profile only when the activity resolves it.
 * A user-defined profile retains its own key and selection flow. */
export function builtinTextChoice(choice: ModelChoice) {
    const model = choice.current ?? choice.problem?.model
    if (model?.scope !== 'system' || model.credential_mode !== 'platform') return null
    return builtinSelection({
        use: choice.feature, reference: { kind: 'text', profileId: model.profile_id, revision: model.revision_id },
        pick: choice.pickedId ?? (choice.recommend?.chosen ? 'recommended' : null),
        origin: choice.origin, offer: model.offer, problem: choice.problem?.code,
        saving: choice.saving, pending: choice.status !== 'ready', stale: choice.offline,
        selectable: choice.canChoose && !choice.problem,
    })
}

/** A missing verdict or an unknown narration language lets the user
 * select a voice. The server must still authorize the actual performance. */
export function voiceEligibility(usable: VoiceUsableBySurface | null | undefined, surface: VoiceUsableSurface) {
    const answer = usable?.[surface]
    const offer = answer?.offer
    if (offer) return {
        pending: offer.pending, selectable: offer.selectable, executable: offer.executable, problem: offer.reason,
    }
    const pending = !answer || (surface === 'narration' && answer.code === 'language_unsupported')
    return {
        pending, selectable: pending || answer.ok,
        executable: !pending && answer.ok,
        problem: !pending && !answer.ok ? answer.code ?? null : null,
    }
}

export function builtinVoiceChoice(voice: CatalogVoice | SavedVoice, surface: VoiceUsableSurface) {
    const preset = 'preset_id' in voice ? voice : null
    if (preset && preset.is_global !== true) return null
    return builtinSelection({
        ...voiceEligibility(voice.usable, surface),
        use: surface, provider: voice.provider ?? 'elevenlabs', offer: voice.usable?.[surface]?.offer,
        reference: { kind: 'voice', voiceKey: voice.voice_key, ...(preset && { globalPresetId: preset.preset_id }) },
        pick: preset?.preset_id ?? voice.voice_key, origin: preset ? 'global' : 'catalog',
    })
}
