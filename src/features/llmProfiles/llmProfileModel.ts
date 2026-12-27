/**
 * Pure helpers for the LLM profile screens: role defaults, feature grouping,
 * where a profile is used, stable config comparison, custom provider props
 * validation (mirrors the server rules) and assignment-error mapping.
 */
import { isLlmFeatureEnabled } from '@/shared/featureFlags'
import { isCustomProviderBaseUrl } from '@/shared/llmCustomProvider'
import type { TFunction } from 'i18next'
import { ApiError } from '@/infrastructure/api'
import { isLlmFeature, type LlmFeature } from '@/shared/types/llm.types'
import type { SelectOption } from '@/ui/primitives'
import type {
    LlmCatalogModel,
    LlmPreferences,
    LlmProfileConfig,
    LlmProfileRole,
    LlmRole,
} from '@/shared/types/llmProfile.types'

/** Display order: the reply, then what runs before it, then what runs after it. */
export const ROLE_ORDER: readonly LlmRole[] = ['primary', 'preflight', 'metadata']
/** Roles that only roleplay chats and voice call use. */
export const HELPER_ROLES: readonly Exclude<LlmRole, 'primary'>[] = ['preflight', 'metadata']

/** The server's limits on a model's name and description (the profile request's `name` and `description`). */
export const PROFILE_NAME_MAX = 160
export const PROFILE_DESCRIPTION_MAX = 2000
/** The server's limit on a provider's model ID (`provider_model_id`). */
export const MODEL_ID_MAX = 256
/** The server's limit on a custom provider's base URL. */
export const BASE_URL_MAX = 2048

/** The room the server keeps free between a role's budgets and the model's context window (its CONTEXT_MARGIN). */
const CONTEXT_MARGIN = 256
/** The widest conversation window a profile may request (the server's MAX_MESSAGES). */
export const MAX_MESSAGES = 1000

/**
 * Default role settings for a catalog model. These numbers are the profile's own
 * limits on reply length and history, so a new profile starts at what the model
 * itself allows: its whole output limit (never more than half its context
 * window, so the conversation keeps at least as much room as the reply), all
 * the context that leaves, and the widest message window. The author lowers
 * them to spend less; nothing smaller is chosen for them.
 */
export function roleFor(model: LlmCatalogModel): LlmProfileRole {
    const output = Math.max(1, Math.min(model.max_output_tokens, Math.floor(model.context_window / 2)))
    return { catalog_model_key: model.catalog_model_key, endpoint: model.compatible_endpoints[0],
        settings: { max_input_tokens: Math.max(1, model.context_window - output - CONTEXT_MARGIN),
            max_output_tokens: output, max_messages: MAX_MESSAGES, timeout_seconds: 120, truncation_strategy: 'token_budget' } }
}

/** A model a new profile can start from. */
export function usableModels(models: LlmCatalogModel[]): LlmCatalogModel[] {
    return models.filter(model => model.status === 'active' && model.compatible_endpoints.length > 0)
}

/**
 * A custom provider's model has no catalog metadata, so its real limits are
 * unknown here: the token numbers are only a starting guess shown in the form
 * for the author to replace with the model's own.
 */
export function customRole(modelId = '', endpoint: LlmProfileRole['endpoint'] = 'chat_completions'): LlmProfileRole {
    return { catalog_model_key: 'custom/manual', provider_model_id: modelId, endpoint,
        settings: { max_input_tokens: 32768, max_output_tokens: 4096, max_messages: MAX_MESSAGES,
            timeout_seconds: 120, truncation_strategy: 'token_budget' } }
}

export function customProfileConfig(): LlmProfileConfig {
    return { moderation_enabled: true, provider_target_key: 'custom', routing_revision: 'custom', platform_connection_key: null,
        custom_provider: { protocol: 'openai', base_url: '', endpoint: 'chat_completions' }, roles: { primary: customRole() } }
}

export function customProfileReady(config: LlmProfileConfig): boolean {
    return !config.custom_provider || isCustomProviderBaseUrl(config.custom_provider.base_url)
        && Object.values(config.roles).every(role => {
            const id = role?.provider_model_id
            return typeof id === 'string' && id.length > 0 && id.length <= MODEL_ID_MAX && id === id.trim()
                && !/[\x00-\x1f\x7f]|\{\{|\}\}/.test(id)
        })
}

/** The extra roles (beyond the response model) a feature contract uses, in display order. */
export function helperRolesOf(roles: readonly LlmRole[]): Exclude<LlmRole, 'primary'>[] {
    return HELPER_ROLES.filter(role => roles.includes(role))
}

export interface ProfileUsage { isDefault: boolean; features: LlmFeature[] }

/** Where a profile is assigned in a saved preference map. */
export function profileUsage(profileId: string, preferences: LlmPreferences | null | undefined): ProfileUsage {
    if (!preferences) return { isDefault: false, features: [] }
    return {
        isDefault: preferences.default_profile_id === profileId,
        features: (Object.entries(preferences.feature_profiles) as [LlmFeature, string | undefined][])
            .filter(([feature, id]) => isLlmFeatureEnabled(feature) && id === profileId).map(([feature]) => feature),
    }
}

function stable(value: unknown): unknown {
    if (Array.isArray(value)) return value.map(stable)
    if (value && typeof value === 'object') {
        return Object.fromEntries(Object.keys(value as Record<string, unknown>).sort()
            .map(key => [key, stable((value as Record<string, unknown>)[key])]))
    }
    return value
}

/** JSON with object keys sorted, for order-independent comparison. */
export function stableJson(value: unknown): string {
    return JSON.stringify(stable(value))
}

/** Order-independent identity of a configuration; an empty `provider_options` equals none. */
export function configKey(config: LlmProfileConfig | null | undefined): string {
    if (!config) return ''
    const { provider_options: options, ...fields } = config
    const rest = { ...fields, moderation_enabled: config.moderation_enabled ?? true }
    return JSON.stringify(stable(options && Object.keys(options).length > 0 ? { ...rest, provider_options: options } : rest))
}

export function providerOptionCount(config: LlmProfileConfig | null | undefined): number {
    return config?.provider_options ? Object.keys(config.provider_options).length : 0
}

/** Returns the config with `provider_options` set, or removed when empty. */
export function withProviderOptions(config: LlmProfileConfig, options: Record<string, unknown> | undefined): LlmProfileConfig {
    const next = { ...config }
    if (options && Object.keys(options).length > 0) next.provider_options = options
    else delete next.provider_options
    return next
}

// Mirrors magic-worlds-api RESERVED_PROVIDER_OPTIONS (fields owned by the graph or the transport).
const SERVER_RESERVED = ['moderation', 'moderation_enabled', 'model', 'messages', 'stream', 'stream_options', 'tools', 'tool_choice', 'functions', 'function_call',
    'top_k', 'thinking', 'output_config', 'max_output_tokens', 'config', 'extra_data',
    'parallel_tool_calls', 'response_format', 'json_mode', 'json_output', 'max_tokens', 'max_completion_tokens',
    'temperature', 'top_p', 'reasoning_effort', 'reasoning', 'n', 'user', 'engine', 'endpoint', 'api_key',
    'private_key', 'base_url', 'headers', 'extra_headers', 'extra_body', 'callback', 'fallback', 'timeout',
    'organization', 'project', 'private_transport', 'private_limits', 'custom_provider', 'openai_adapter', 'stream_usage',
    'input', 'instructions', 'previous_response_id', 'conversation', 'include', 'text', 'retries', 'credential_binding', 'request_credentials']
// The client refuses to send these anywhere in a profile payload (see llmProfileContract).
export const CLIENT_PRIVATE = ['credentials', 'api_key', 'provider_key', 'secret', 'secret_ref', 'secret_alias',
    'base_url', 'url', 'headers', 'authorization', 'api_info', 'env', 'graph', 'agt', '__proto__', 'constructor']
const RESERVED_KEYS = new Set([...SERVER_RESERVED, ...CLIENT_PRIVATE])
const PRIVATE_KEYS = new Set([...CLIENT_PRIVATE, 'moderation', 'moderation_enabled'])
const KEY_PATTERN = /^[a-z][a-z0-9_]{0,63}$/
export const MAX_PROVIDER_OPTIONS = 16
export const MAX_PROVIDER_OPTIONS_BYTES = 4096

export type ProviderOptionsIssue =
    | { code: 'syntax' } | { code: 'notObject' } | { code: 'tooMany' } | { code: 'tooLarge' } | { code: 'tooDeep' }
    | { code: 'placeholder' } | { code: 'value' }
    | { code: 'key'; key: string } | { code: 'reserved'; key: string }

export type ProviderOptionsResult = { ok: true; value: Record<string, unknown> } | { ok: false; issue: ProviderOptionsIssue }

function checkValue(value: unknown, depth: number): ProviderOptionsIssue | null {
    if (depth > 5) return { code: 'tooDeep' }
    if (Array.isArray(value)) {
        for (const item of value) { const issue = checkValue(item, depth + 1); if (issue) return issue }
        return null
    }
    if (value && typeof value === 'object') {
        for (const [key, item] of Object.entries(value as Record<string, unknown>)) {
            if (key.includes('{{') || key.includes('}}')) return { code: 'placeholder' }
            if (PRIVATE_KEYS.has(key.toLowerCase())) return { code: 'reserved', key }
            const issue = checkValue(item, depth + 1)
            if (issue) return issue
        }
        return null
    }
    if (typeof value === 'string') return value.includes('{{') || value.includes('}}') ? { code: 'placeholder' } : null
    if (typeof value === 'number') return Number.isFinite(value) ? null : { code: 'value' }
    return value === null || typeof value === 'boolean' ? null : { code: 'value' }
}

/**
 * Parses the custom provider props text. Empty text means "none". `reserved`
 * defaults to the LLM transport's fields; image profiles pass their own.
 */
export function parseProviderOptions(text: string, reserved: ReadonlySet<string> = RESERVED_KEYS): ProviderOptionsResult {
    if (!text.trim()) return { ok: true, value: {} }
    let parsed: unknown
    try { parsed = JSON.parse(text) } catch { return { ok: false, issue: { code: 'syntax' } } }
    if (!parsed || typeof parsed !== 'object' || Array.isArray(parsed)) return { ok: false, issue: { code: 'notObject' } }
    const record = parsed as Record<string, unknown>
    const keys = Object.keys(record)
    if (keys.length > MAX_PROVIDER_OPTIONS) return { ok: false, issue: { code: 'tooMany' } }
    for (const key of keys) {
        if (reserved.has(key)) return { ok: false, issue: { code: 'reserved', key } }
        if (!KEY_PATTERN.test(key)) return { ok: false, issue: { code: 'key', key } }
    }
    for (const key of keys) {
        const issue = checkValue(record[key], 1)
        if (issue) return { ok: false, issue }
    }
    if (new TextEncoder().encode(JSON.stringify(record)).length > MAX_PROVIDER_OPTIONS_BYTES) return { ok: false, issue: { code: 'tooLarge' } }
    return { ok: true, value: record }
}

export function formatProviderOptions(options: Record<string, unknown> | undefined): string {
    return options && Object.keys(options).length > 0 ? JSON.stringify(options, null, 2) : ''
}

const CAPABILITY_KEYS = new Set(['chat', 'streaming', 'json', 'json_schema', 'vision', 'reasoning', 'agent'])

/** Human label for a model capability; unknown ones are shown as their code. */
export function capabilityLabel(capability: string, t: TFunction): string {
    return CAPABILITY_KEYS.has(capability) ? t(`llmProfiles.capabilities.${capability}`) : capability.replace(/_/g, ' ')
}

/** Options for a model picker; a saved model missing from the loaded catalog stays visible but disabled. */
export function modelOptions(models: LlmCatalogModel[], t: TFunction, locale: string | undefined, selectedKey?: string): SelectOption[] {
    const options: SelectOption[] = models.map(model => ({
        value: model.catalog_model_key, label: model.display_name, textValue: model.display_name,
        description: [model.vendor_name ?? model.provider_target_key,
            t('llmProfiles.editor.context', { value: formatTokens(model.context_window, locale) }),
            model.capabilities.filter(capability => capability !== 'chat').map(capability => capabilityLabel(capability, t)).join(', ')]
            .filter(Boolean).join(' · '),
        disabled: model.status === 'retired' || model.status === 'blocked',
    }))
    if (selectedKey && !models.some(model => model.catalog_model_key === selectedKey)) {
        options.unshift({ value: selectedKey, label: selectedKey, disabled: true })
    }
    return options
}

/** Compact token count, e.g. 128K. */
export function formatTokens(value: number, locale?: string): string {
    return new Intl.NumberFormat(locale, { notation: 'compact', maximumFractionDigits: 1 }).format(value)
}

/** Why the server refused an assignment, per row. */
export interface AssignmentIssue { code: string; role: LlmRole | null }
export interface AssignmentIssues {
    default?: AssignmentIssue
    features: Partial<Record<LlmFeature, AssignmentIssue>>
    /** An error that is not about a single row (a fixed code; the page swaps it for a message). */
    general?: string
}

function issueOf(value: unknown): { feature?: LlmFeature; issue: AssignmentIssue } | null {
    if (!value || typeof value !== 'object') return null
    const record = value as Record<string, unknown>
    if (typeof record.code !== 'string') return null
    const role = record.role === 'primary' || record.role === 'metadata' || record.role === 'preflight' ? record.role : null
    return { feature: isLlmFeature(record.feature) ? record.feature : undefined, issue: { code: record.code, role } }
}

/** Maps a failed preference/policy save to the rows it concerns; null for non-API failures. */
export function assignmentIssuesFrom(failure: unknown): AssignmentIssues | null {
    if (!(failure instanceof ApiError) || !failure.code) return null
    const result: AssignmentIssues = { features: {} }
    if (failure.code === 'SYSTEM_DEFAULT_REQUIRED') {
        result.default = { code: failure.code, role: null }
        return result
    }
    const details = failure.details ?? {}
    const listed = Array.isArray(details.issues) ? details.issues : [details]
    for (const entry of listed) {
        const parsed = issueOf(entry)
        if (parsed?.feature) result.features[parsed.feature] = parsed.issue
    }
    if (Object.keys(result.features).length === 0) result.general = failure.code
    return result
}
