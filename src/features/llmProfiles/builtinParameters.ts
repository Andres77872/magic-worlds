import type { LlmCatalogModel, LlmProfileConfig, LlmProfileRole, LlmSettings } from '@/shared/types/llmProfile.types'
import { MAX_MESSAGES, ROLE_ORDER } from './llmProfileModel'

export const LIMITS = ['max_input_tokens', 'max_output_tokens', 'max_messages', 'timeout_seconds'] as const
export const SAMPLING = ['temperature', 'top_p', 'reasoning_effort'] as const
export const EFFORTS = ['none', 'minimal', 'low', 'medium', 'high', 'xhigh'] as const
export const ENDPOINTS = ['chat_completions', 'responses'] as const
export const STRATEGIES = ['token_budget', 'tail'] as const
type Sampling = typeof SAMPLING[number]
type Numeric = typeof LIMITS[number] | Exclude<Sampling, 'reasoning_effort'>

// ExecutionSettings bounds the transport and wait time. A model or activity may have less room.
const BOUNDS: Record<Numeric, [number, number]> = {
    max_input_tokens: [1, 2_000_000], max_output_tokens: [1, 131_072], max_messages: [1, MAX_MESSAGES],
    timeout_seconds: [0, 600], temperature: [0, 2], top_p: [0, 1],
}

export function bounds(key: Numeric, model?: LlmCatalogModel) {
    const rule = key === 'temperature' || key === 'top_p' ? model?.metadata?.parameters?.[key] : null
    const [min, max] = BOUNDS[key]
    return { min: Math.max(min, rule?.minimum ?? min), max: Math.min(max, rule?.maximum ?? max),
        integer: key === 'max_input_tokens' || key === 'max_output_tokens' || key === 'max_messages',
        positive: key === 'top_p' || key === 'timeout_seconds' }
}

export function efforts(model?: LlmCatalogModel) {
    const allowed = model?.metadata?.parameters?.reasoning_effort?.allowed_values
    return allowed ? EFFORTS.filter(value => allowed.includes(value)) : EFFORTS
}

export function excludes(key: Sampling, settings: LlmSettings, model?: LlmCatalogModel) {
    const rules = model?.metadata?.parameters
    return SAMPLING.find(other => other !== key && settings[other] != null &&
        (rules?.[key]?.exclusive_with?.includes(other) || rules?.[other]?.exclusive_with?.includes(key)))
}

export function invalidParameter(key: keyof LlmSettings, settings: LlmSettings, model?: LlmCatalogModel) {
    const value = settings[key]
    if (key === 'truncation_strategy') return !STRATEGIES.includes(settings.truncation_strategy)
    if (key === 'temperature' || key === 'top_p' || key === 'reasoning_effort') {
        if (value == null) return !!model?.metadata?.parameters?.[key]?.required
        if (!model?.supported_parameters.includes(key) || excludes(key, settings, model)) return true
        if (key === 'reasoning_effort') return !efforts(model).some(effort => effort === value)
    }
    const { min, max, integer, positive } = bounds(key, model)
    return typeof value !== 'number' || !Number.isFinite(value) || (integer && !Number.isInteger(value))
        || value < min || value > max || (positive && value === 0)
}

const KEYS = [...LIMITS, 'truncation_strategy', ...SAMPLING] as const
export function validSettings(value: LlmProfileRole, model?: LlmCatalogModel) {
    return !!model && ENDPOINTS.includes(value.endpoint) && model.compatible_endpoints.includes(value.endpoint)
        && !KEYS.some(key => invalidParameter(key, value.settings, model))
}

/** Keep unrecognized saved settings visible. Never recreate a role with data the editor cannot represent. */
export function checkBuiltin(config: LlmProfileConfig, modelOf: (key: string) => LlmCatalogModel | undefined) {
    const unknown: string[] = []
    const missing: string[] = []
    const invalid: string[] = []
    for (const [name, role] of Object.entries(config.roles)) {
        if (!ROLE_ORDER.some(key => key === name) || !role?.settings) {
            unknown.push(name)
            continue
        }
        const model = modelOf(role.catalog_model_key)
        for (const field of Object.keys(role.settings)) {
            if (!KEYS.some(key => key === field)) unknown.push(name + '.' + field)
        }
        if (!model) {
            missing.push(role.catalog_model_key)
            continue
        }
        for (const [key, rule] of Object.entries(model.metadata?.parameters ?? {})) {
            if (rule?.required && (!SAMPLING.some(field => field === key) || !model.supported_parameters.includes(key))) {
                unknown.push(name + '.' + key)
            }
        }
        if (!validSettings(role, model)) invalid.push(name)
    }
    return { unknown, missing, invalid, blocked: !!(unknown.length || missing.length || invalid.length) }
}
