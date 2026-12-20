/** The real context parser and all fourteen activities. No personal profiles or keys. */
import { parseAiContext } from '@/infrastructure/api/aiContext'
import { withPendingPicks } from '@/shared/ai/modelContext'
import type { AiContext, AiModel, AiPick } from '@/shared/types/aiContext.types'
import type { LlmFeature } from '@/shared/types/llm.types'
import root from './aiContext.root.json'

export function builtinText(): AiContext {
    const base = parseAiContext(root)
    const offers = [
        ['Atlas', 'OpenRouter', 'Anthropic', 'anthropic/claude-haiku-5.5'],
        ['Atlas', 'Northern Star', 'Aurora', 'aurora/atlas'],
        ['Lyra', 'OpenRouter', 'Anthropic', 'anthropic/claude-sonnet-5.5'],
        ['Polaris', 'Northern Star', 'Aurora', 'aurora/polaris'],
    ]
    const models: AiModel[] = base.models.filter(item => item.scope === 'system').map((model, index) => {
        const [name, provider, vendor, id] = offers[index]
        return { ...model, name, vendor, main_model: id, offer: {
            provider_id: provider.toLowerCase().replace(' ', '_'), provider_name: provider, model_id: id,
            result: 'text', credential_mode: 'platform', payer: 'platform', offering_id: String(index + 1).repeat(64),
            offering_revision: String(index + 5).repeat(64),
        } }
    })
    const [first, second, lyra, polaris] = models.map(model => model.profile_id)
    const picks = new Map<LlmFeature, AiPick>(base.activities.map(activity => [activity.feature, { kind: 'inherit' }]))
    picks.set('chat_adventure', { kind: 'profile', profile_id: second })
    picks.set('chat_character', { kind: 'recommended' })
    picks.set('callbot', { kind: 'profile', profile_id: lyra })
    const context = withPendingPicks({
        ...base, selection_version: 2, models,
        activities: base.activities.map(activity => ({ ...activity, recommended_profile_id: first })),
        unfit: {
            [second]: { novel_assistant: { code: 'CREDIT_TARIFF_UNAVAILABLE', role: 'primary' } },
            [polaris]: {
                chat_character: { code: 'PROFILE_INCOMPATIBLE', role: 'preflight', missing: ['json_schema'] },
                chat_adventure: { code: 'CREDIT_TARIFF_UNAVAILABLE', role: 'metadata' },
                callbot: { code: 'PROVIDER_MODEL_UNAVAILABLE', role: 'metadata' },
            },
        },
        policy: { row_version: 1, default_profile_id: first, feature_profiles: {}, unserved: [] },
    }, picks, lyra)
    return parseAiContext(context)
}
