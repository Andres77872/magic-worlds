import { geminiProfile, gptProfile } from '@/features/imageProfiles/imageProfileFixtures'
import type { ChatImageGeneration, ImageProfile, SceneReference } from '@/shared'
import { chatVisual } from './characterVisual'

/** An app model that draws cards and not scenes. */
export function publishedCardOnly(): ImageProfile {
    return { ...geminiProfile, available: true, offer: { ...geminiProfile.offer!, uses: {
        card_image_generation: { selectable: true, executable: true },
        image_generation: { selectable: false, executable: false, reason: 'unsupported_use' },
    } } }
}

export function publishedResult(profile: ImageProfile = gptProfile, used: SceneReference[] = chatVisual.references): ChatImageGeneration {
    return {
        job_id: 'harbor', status: 'completed', trigger: 'regenerate', assets: [], prompt: 'The blue coat.',
        operation: used.length ? 'reference_to_image' : 'text_to_image',
        references_used: used, image_profile_id: profile.profile_id, credential_mode: 'platform', credit_cost: 2,
        model: profile.model_id, provider: profile.provider,
        terms: { profile_version: profile.row_version, offering_revision: profile.offer!.offering_revision,
            provider_name: profile.offer!.provider_name, effective_model: used.length ? profile.offer!.inputs!.model_id : profile.model_id,
            reference_count: used.length, visual_revision: used.length ? chatVisual.revision : null },
        credit: { action_id: '101', status: 'settled', source: 'included', held_credits: 0, net_credits: 2,
            released_credits: 0, refunded_credits: 0 },
    }
}
