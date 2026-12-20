import { geminiProfile, gptProfile, kreaProfile } from '@/features/imageProfiles/imageProfileFixtures'
import type { ChatImageGeneration, ImageProfile, SceneReference } from '@/shared'
import { chatVisual } from './characterVisual'

const available = { selectable: true, executable: true }

export function publishedScene(profile: ImageProfile = kreaProfile): ImageProfile {
    const reference = profile.supports_character_reference
    const editor = 'openai/gpt-image-2.5/flare/edit'
    return { ...profile, offer: {
        provider_id: profile.provider, provider_name: 'fal.ai', model_id: profile.model_id, price_key: profile.model_id,
        credential_mode: 'platform', payer: 'platform', result: 'image',
        offering_id: (reference ? 'a' : 'b').repeat(64), offering_revision: (reference ? 'c' : 'd').repeat(64),
        uses: { image_generation: available, card_image_generation: available },
        inputs: reference ? { model_id: editor, price_key: editor, max_inputs: 16, scene_reference: available,
            card_reference: available, image_edit: available, markup: { selectable: false, executable: false, reason: 'unsupported_use' } } : null,
    } }
}

export function publishedCardOnly() {
    const profile = publishedScene({ ...geminiProfile, available: true })
    const offer = profile.offer!
    offer.provider_name = 'OpenRouter'
    offer.offering_id = 'e'.repeat(64)
    offer.offering_revision = 'f'.repeat(64)
    offer.price_key = profile.provider + ':' + profile.model_id
    offer.uses.image_generation = { selectable: false, executable: false, reason: 'unsupported_use' }
    return profile
}

export function publishedResult(profile = publishedScene(gptProfile), used: SceneReference[] = chatVisual.references): ChatImageGeneration {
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
