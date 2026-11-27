/** A model context for stories: four app models, two of the writer's own, and one activity in each state. */
import type { AiActivity, AiContext, AiModel } from '@/shared/types/aiContext.types'
import type { LlmFeature } from '@/shared/types/llm.types'

const id = (digit: string) => `${digit.repeat(8)}-${digit.repeat(4)}-4${digit.repeat(3)}-8${digit.repeat(3)}-${digit.repeat(12)}`
const REVISION = id('f')

function appModel(digit: string, name: string, vendor: string, main: string, context: number): AiModel {
    return { profile_id: id(digit), revision_id: REVISION, scope: 'system', name, description: '', vendor, main_model: main,
        supports_tools: true, context_tokens: context, credential_mode: 'platform', key_endpoint: null }
}

export const storyteller = appModel('1', 'Sonnet Storyteller', 'Anthropic', 'claude-sonnet', 200_000)
export const quick = appModel('2', 'Haiku Quick', 'Anthropic', 'claude-haiku', 200_000)
export const narrator = appModel('3', 'GPT Narrator', 'OpenAI', 'gpt-narrator', 400_000)
export const scribe = appModel('4', 'Pocket Scribe', 'Mistral', 'mistral-small', 8_000)
export const mix: AiModel = { profile_id: id('5'), revision_id: REVISION, scope: 'user', name: 'My OpenRouter mix', description: '',
    vendor: 'OpenRouter', main_model: 'openrouter/auto', supports_tools: true, context_tokens: 128_000, credential_mode: 'user_byok',
    key_endpoint: { provider_target_key: 'openrouter', routing: 'openrouter.r1', custom: false, label: 'openrouter' } }
export const llama: AiModel = { profile_id: id('6'), revision_id: REVISION, scope: 'user', name: 'Cabin Llama', description: '',
    vendor: null, main_model: 'llama-3-70b', supports_tools: true, context_tokens: null, credential_mode: 'user_byok',
    key_endpoint: { provider_target_key: `custom:${id('6')}`, routing: 'custom.r1', custom: true, label: 'llm.cabin.example' } }

function activity(feature: LlmFeature, name: string, group: AiActivity['group'], rest: Partial<AiActivity> = {}): AiActivity {
    return { feature, name, group, user_choice: 'any', pick: { kind: 'inherit' }, recommended_profile_id: storyteller.profile_id,
        effective: { profile_id: storyteller.profile_id, revision_id: REVISION, source: 'system_default' }, problem: null, ...rest }
}

export const storyContext: AiContext = {
    version: `ctx-${'a'.repeat(32)}`,
    models: [narrator, quick, scribe, storyteller, llama, mix],
    activities: [
        // Follows the app.
        activity('chat_character', 'Character chat', 'roleplay'),
        // Its own pick.
        activity('novel', 'Novel writing', 'writing', { pick: { kind: 'profile', profile_id: narrator.profile_id },
            effective: { profile_id: narrator.profile_id, revision_id: REVISION, source: 'user_feature' } }),
        // The pick stored here can no longer run it.
        activity('card_generation', 'Card generation', 'creation', { pick: { kind: 'profile', profile_id: scribe.profile_id }, effective: null,
            problem: { code: 'PROFILE_INCOMPATIBLE', role: 'primary', missing: ['json_schema'], profile_id: scribe.profile_id, source: 'user_feature' } }),
        // App models only.
        activity('callbot', 'Voice conversation', 'voice', { user_choice: 'app_models', recommended_profile_id: quick.profile_id,
            effective: { profile_id: quick.profile_id, revision_id: REVISION, source: 'system_feature' } }),
        // The app assigns it.
        activity('image_prompt', 'Image prompt writing', 'media', { user_choice: 'none' }),
        // Nothing is set.
        activity('theme_song_writer', 'Theme song writing', 'media', { user_choice: 'none', recommended_profile_id: null, effective: null,
            problem: { code: 'SYSTEM_PROFILE_NOT_CONFIGURED' } }),
    ],
    unfit: {
        [scribe.profile_id]: {
            chat_character: { code: 'PROFILE_INCOMPATIBLE', role: 'metadata', missing: ['tools'] },
            novel: { code: 'MODEL_CONTEXT_INSUFFICIENT', role: 'primary' },
            card_generation: { code: 'PROFILE_INCOMPATIBLE', role: 'primary', missing: ['json_schema'] },
            callbot: { code: 'MODEL_CONTEXT_INSUFFICIENT', role: 'primary' },
        },
        [mix.profile_id]: { callbot: { code: 'FEATURE_BYOK_DISABLED' } },
        [llama.profile_id]: { callbot: { code: 'FEATURE_BYOK_DISABLED' }, chat_character: { code: 'PROVIDER_MODEL_UNAVAILABLE', role: 'primary' } },
    },
    preferences: { default_profile_id: null, row_version: 3 },
}

/** The same context with a library of app models, enough for the filter to appear. */
export const largeContext: AiContext = {
    ...storyContext,
    models: [...storyContext.models, ...['Ember Quill', 'Lantern Verse', 'Moth & Flame', 'Night Ledger', 'Paper Oracle', 'Quiet Loom']
        .map((name, index) => appModel(String(index + 7 > 9 ? 'abcdef'[index - 3] : index + 7), name, index % 2 ? 'Google' : 'Mistral', `model-${index}`, 128_000))],
}

/** The same context with nothing set for one activity (a fresh install, before root assigns a model). */
export function withNothingSet(context: AiContext, feature: LlmFeature): AiContext {
    return { ...context, activities: context.activities.map(item => item.feature !== feature ? item
        : { ...item, pick: { kind: 'inherit' as const }, recommended_profile_id: null, effective: null, problem: { code: 'SYSTEM_PROFILE_NOT_CONFIGURED' } }) }
}

/** The same context with one more activity that follows the app's choice. */
export function withActivity(context: AiContext, feature: LlmFeature, name: string, group: AiActivity['group']): AiContext {
    return { ...context, activities: [...context.activities.filter(item => item.feature !== feature), activity(feature, name, group)] }
}
