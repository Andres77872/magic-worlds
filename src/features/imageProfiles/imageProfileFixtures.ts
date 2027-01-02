/**
 * Image profile fixtures for stories and tests: a slice of the real catalog
 * (magic-worlds-api `catalog.py`) and the profiles root and a user would see.
 */
import type { Eligibility, ImageOffer } from '@/shared/types/builtinSelection.types'
import type { ImageCatalog, ImageDefaultProblem, ImageProfile, ImageProfileList } from '@/shared/types/imageProfile.types'
import type { ImageProfilesConsole } from './useImageProfilesConsole'
import { emptyDraft, draftFrom } from './imageProfileModel'

export const imageCatalog: ImageCatalog = {
    selection_version: 2,
    providers: [
        { provider: 'fal', provider_name: 'fal.ai', personal_allowed: true, platform_available: true },
        { provider: 'openrouter', provider_name: 'OpenRouter', personal_allowed: true, platform_available: false },
    ],
    models: [
        { provider: 'fal', model_id: 'fal-ai/krea-2/turbo', display_name: 'Krea 2 Turbo', vendor: 'Krea',
            summary: 'Fast 8-step model with a strong painterly and photographic eye.', family: 'krea2', supports_negative_prompt: false,
            settings: {
                acceleration: { kind: 'enum', default: 'none', minimum: null, maximum: null, choices: ['none', 'regular'], field: null },
                enable_safety_checker: { kind: 'bool', default: true, minimum: null, maximum: null, choices: [], field: null },
            } },
        { provider: 'fal', model_id: 'openai/gpt-image-2.5/flare/text-to-image', display_name: 'GPT Image 2.5 Flare', vendor: 'OpenAI',
            summary: 'OpenAI’s fast image model; quality comparable to GPT Image 2.', family: 'gpt-image', supports_negative_prompt: false,
            settings: {
                quality: { kind: 'enum', default: 'low', minimum: null, maximum: null, choices: ['auto', 'low', 'medium', 'high', 'xhigh', 'max'], field: null },
                background: { kind: 'enum', default: null, minimum: null, maximum: null, choices: ['auto', 'transparent', 'opaque'], field: null },
                output_compression: { kind: 'int', default: null, minimum: 0, maximum: 100, choices: [], field: null },
            } },
        { provider: 'fal', model_id: 'fal-ai/fast-lightning-sdxl', display_name: 'SDXL Lightning', vendor: 'ByteDance',
            summary: 'Cheapest and fastest; short prompts only (77-token CLIP window).', family: 'sdxl-lightning', supports_negative_prompt: false,
            settings: {
                num_inference_steps: { kind: 'enum', default: 4, minimum: null, maximum: null, choices: [1, 2, 4, 8], field: null },
                // This endpoint calls its output format field "format".
                output_format: { kind: 'enum', default: 'jpeg', minimum: null, maximum: null, choices: ['jpeg', 'png'], field: 'format' },
            } },
        { provider: 'fal', model_id: 'fal-ai/sana', display_name: 'Sana', vendor: 'NVIDIA',
            summary: 'Efficient linear DiT with real guidance and a negative prompt.', family: 'sana', supports_negative_prompt: true,
            settings: {
                num_inference_steps: { kind: 'int', default: 18, minimum: 1, maximum: 50, choices: [], field: null },
                guidance_scale: { kind: 'float', default: 5, minimum: 0, maximum: 20, choices: [], field: null },
            } },
        { provider: 'openrouter', model_id: 'google/gemini-3.1-flash-image', display_name: 'Gemini 3.1 Flash Image', vendor: 'Google',
            summary: 'Nano Banana 2; sharper detail with a choice of resolution.', family: 'gemini-image', supports_negative_prompt: false,
            settings: { resolution: { kind: 'enum', default: '1K', minimum: null, maximum: null, choices: ['512', '1K', '2K', '4K'], field: null } } },
    ],
}

const available: Eligibility = { selectable: true, executable: true }
const unsupported: Eligibility = { selectable: false, executable: false, reason: 'unsupported_use' }
const offline: Eligibility = { selectable: false, executable: false, reason: 'provider_unavailable' }

/** What the app publishes for one of its profiles. `mark` tells one offer from another. */
function offer(provider: 'fal' | 'openrouter', model: string, mark: [id: string, revision: string], rest: Partial<ImageOffer> = {}): ImageOffer {
    return {
        provider_id: provider, provider_name: provider === 'fal' ? 'fal.ai' : 'OpenRouter', model_id: model,
        price_key: provider === 'fal' ? model : `${provider}:${model}`, credential_mode: 'platform', payer: 'platform', result: 'image',
        offering_id: mark[0].repeat(64), offering_revision: mark[1].repeat(64),
        uses: { image_generation: available, card_image_generation: available }, inputs: null, ...rest,
    }
}

const stamp = { created_at: '2026-10-01T10:00:00Z', updated_at: '2026-10-08T16:30:00Z' }

export const kreaProfile: ImageProfile = {
    profile_id: '0b6f1d7e-4f6a-4c55-9a1e-7a3f0c1d2e01', scope: 'system', status: 'active', name: 'Krea 2 Turbo',
    description: 'The house look: painterly portraits in seconds.', provider: 'fal', model_id: 'fal-ai/krea-2/turbo',
    model_display_name: 'Krea 2 Turbo', family: 'krea2', settings: {}, provider_options: {},
    credential_mode: 'platform', key_endpoint: null, available: true, row_version: 3, ...stamp,
    offer: offer('fal', 'fal-ai/krea-2/turbo', ['b', 'd']),
}

export const gptProfile: ImageProfile = {
    ...kreaProfile, profile_id: '0b6f1d7e-4f6a-4c55-9a1e-7a3f0c1d2e02', name: 'GPT Image 2.5 Flare', description: 'Reads long briefs well; slower.',
    model_id: 'openai/gpt-image-2.5/flare/text-to-image', model_display_name: 'GPT Image 2.5 Flare', family: 'gpt-image',
    settings: { quality: 'low' }, row_version: 1, supports_character_reference: true, reference_scene_credits: 2,
    offer: offer('fal', 'openai/gpt-image-2.5/flare/text-to-image', ['a', 'c'], { inputs: {
        model_id: 'openai/gpt-image-2.5/flare/edit', price_key: 'openai/gpt-image-2.5/flare/edit', max_inputs: 16,
        scene_reference: available, card_reference: available, image_edit: available, markup: unsupported,
    } }),
}

export const geminiProfile: ImageProfile = {
    ...kreaProfile, profile_id: '0b6f1d7e-4f6a-4c55-9a1e-7a3f0c1d2e03', name: 'Gemini Flash Image', description: '',
    provider: 'openrouter', model_id: 'google/gemini-3.1-flash-image', model_display_name: 'Gemini 3.1 Flash Image', family: 'gemini-image',
    available: false, row_version: 1,
    offer: offer('openrouter', 'google/gemini-3.1-flash-image', ['e', 'f'], {
        uses: { image_generation: offline, card_image_generation: offline } }),
}

export const archivedProfile: ImageProfile = {
    ...kreaProfile, profile_id: '0b6f1d7e-4f6a-4c55-9a1e-7a3f0c1d2e04', name: 'Sana (retired)', description: 'Kept for the images it made.',
    status: 'archived', model_id: 'fal-ai/sana', model_display_name: 'Sana', family: 'sana', settings: { guidance_scale: 4.5 },
    provider_options: { style_name: 'Cinematic' }, row_version: 5, offer: offer('fal', 'fal-ai/sana', ['9', '8']),
}

export const personalProfile: ImageProfile = {
    ...kreaProfile, offer: undefined, profile_id: '0b6f1d7e-4f6a-4c55-9a1e-7a3f0c1d2e05', scope: 'user', name: 'My Sana', description: 'Moody, cinematic covers on my fal key.',
    model_id: 'fal-ai/sana', model_display_name: 'Sana', family: 'sana', settings: { num_inference_steps: 24 },
    credential_mode: 'user_byok', row_version: 2,
    key_endpoint: { provider_target_key: 'fal', routing: 'image', custom: false, label: 'fal.ai' },
}

/** A list as the server answers it: what runs, and what a scene runs on, follow from the two defaults. */
export function imageList(items: ImageProfile[], { version = 'img-list', system = null, chosen = null, problem = null }: {
    version?: string; system?: string | null; chosen?: string | null; problem?: ImageDefaultProblem | null
} = {}): ImageProfileList {
    const runs = (use: 'card_image_generation' | 'image_generation') => [chosen, system].find(id => items.some(item =>
        item.profile_id === id && item.available && (item.offer ? item.offer.uses[use].executable : use === 'card_image_generation'))) ?? null
    const origin = (id: string | null) => !id ? 'unavailable' as const : id === chosen ? 'user_default' as const : 'system_default' as const
    const active = runs('card_image_generation')
    const scene = runs('image_generation')
    return {
        selection_version: 2, version, items, system_default_profile_id: system, user_default_profile_id: chosen,
        effective_default_profile_id: active, default_problem: problem,
        scene_default: { effective_profile_id: scene, origin: origin(scene), skipped_profile_id: chosen !== scene ? chosen : null },
        selection: {
            preference_version: (chosen ?? '0').replace(/-/g, '').padEnd(64, '0'), origin: origin(active),
            pick: chosen ? { kind: 'profile', profile_id: chosen } : { kind: 'inherit' },
        },
    }
}

export const rootList = imageList([kreaProfile, gptProfile, geminiProfile, archivedProfile], { version: 'img-root-1', system: kreaProfile.profile_id })

export const userList = imageList([kreaProfile, gptProfile, geminiProfile, personalProfile],
    { version: 'img-user-1', system: kreaProfile.profile_id, chosen: personalProfile.profile_id })

/** A user who follows the app's choice. */
export const appList = imageList(userList.items, { version: 'img-user-0', system: kreaProfile.profile_id })

/** A project where nothing is set up yet. */
export const emptyList = imageList([], { version: 'img-empty', problem: { code: 'IMAGE_PROFILE_NOT_CONFIGURED', profile_id: null, source: 'system_default' } })

/** The user's default can no longer run, so the app's is used instead: a different payer. */
export const passedOverList = imageList(userList.items, {
    version: 'img-user-2', system: kreaProfile.profile_id, chosen: geminiProfile.profile_id,
    problem: { code: 'IMAGE_PROVIDER_UNAVAILABLE', profile_id: geminiProfile.profile_id, source: 'user_default' },
})

const noop = () => {}

function consoleState(systemAdmin: boolean, list: ImageProfileList | null): ImageProfilesConsole {
    return {
        systemAdmin, loading: false, busy: false, error: null, notice: null, catalog: imageCatalog, list,
        editor: null, confirm: null, heldKeys: [],
        actions: {
            refresh: noop, openCreate: noop, openEdit: noop, closeEditor: noop, updateDraft: noop, chooseModel: noop, setPropsValid: noop,
            save: noop, requestArchive: noop, cancelArchive: noop, confirmArchive: noop, setUserDefault: noop, setGlobalDefault: noop,
            seedStarter: noop, forgetKeys: noop, clearNotice: noop,
        },
    }
}

export const rootConsole = consoleState(true, rootList)
export const emptyRootConsole = consoleState(true, emptyList)

export const newSystemDraft = emptyDraft(imageCatalog)
export const gptDraft = draftFrom(gptProfile)
export const personalDraft = draftFrom(personalProfile)
