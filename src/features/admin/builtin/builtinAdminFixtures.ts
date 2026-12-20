import type { OperatorCatalog, OperatorOffer, PublicationReview } from '@/shared/types/builtinAdmin.types'
import { CREDIT_POLICY } from '@/shared/types/credits.types'

export const emptyImpact = { profiles: 0, defaults: 0, preferences: 0, chats: 0, pending: 0, voices: 0 }
export const cardOffer: OperatorOffer = {
    domain: 'image', provider_id: 'demo_media', provider_name: 'Demo Media', connection: 'media', executor: 'magic-worlds-api',
    operation: 'card_image_generation', protocol: 'images_v1', name: 'Iris', model_id: 'sky/iris', model_key: 'sky/iris',
    status: 'configured', route_revision: 'a'.repeat(64), contract_revision: 'b'.repeat(64),
    coverage: 'covered', rates: [{ variant: '3:4', unit: 'credits', amounts: [9] }], gaps: [],
    capabilities: ['aspect_ratio', 'format=3:4', 'setting=quality'], impact: { ...emptyImpact, profiles: 2, preferences: 5 },
}
export const songOffer: OperatorOffer = {
    ...cardOffer, domain: 'music', operation: 'theme_song_generation', protocol: 'chat_audio_v1',
    name: 'Demo Song', model_id: 'studio/song', model_key: 'demo_song',
    coverage: 'missing', rates: [], gaps: ['duration=60'], impact: { ...emptyImpact, pending: 1 },
    capabilities: ['duration=60', 'writer=lyria_4', 'format=stereo_mp3_48k', 'lyrics=1500'],
}
export const textOffer: OperatorOffer = {
    ...cardOffer, provider_id: 'openrouter', provider_name: 'OpenRouter', domain: 'text', operation: 'text',
    connection: 'delegated', executor: 'api.magic_llm', name: 'Storyteller', model_id: 'studio/iris',
    model_key: '@5/studio/iris', protocol: 'agents', status: 'delegated',
    capabilities: ['chat', 'streaming', 'feature=chat_character'], rates: [{ variant: 'chat_character', unit: 'credits', amounts: [2] }],
}
export const operatorCatalog: OperatorCatalog = {
    revision: 'e'.repeat(64), deployment: 'f'.repeat(64), policy_revision: CREDIT_POLICY,
    rows: [cardOffer, songOffer, textOffer,
        { ...cardOffer, provider_name: textOffer.provider_name, provider_id: textOffer.provider_id, status: 'missing_credential' },
        { ...songOffer, provider_name: textOffer.provider_name, provider_id: textOffer.provider_id, model_key: 'lyria_4',
            name: 'Lyria 4', coverage: 'covered', rates: [{ variant: 'duration=60', unit: 'credits', amounts: [10] }], gaps: [] }],
}
export const publication: PublicationReview = {
    review_id: 'd'.repeat(64), action: 'publish', row_version: 1,
    impact: { ...emptyImpact, preferences: 7, chats: 2, pending: 1 }, issues: [], blocked: false,
    parameters: [], initial_default: null, affected_accounts: 6, affected_features: ['chat_character'], changes: ['route', 'price'],
    before: [{ ...textOffer, operation: 'primary', name: 'Aurora', model_key: '@5/studio/aurora', model_id: 'studio/aurora',
        rates: [{ variant: 'chat_character', unit: 'credits', amounts: [3] }] }],
    after: [{ ...textOffer, operation: 'primary' }],
}
