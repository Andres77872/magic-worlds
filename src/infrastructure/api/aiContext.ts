/**
 * Wire parser for the model context (`GET /llm/context` and every pick).
 *
 * Strict: a key or value this file does not name is refused, so nothing
 * private or unexpected reaches application state. One exception, on purpose:
 * an activity this build does not know (a server newer than the open tab) is
 * left out, because the tab has no screen that could use it.
 */
import { validTextOffer } from './builtinSelectionContract'
import { isLlmFeature, type LlmFeature } from '@/shared/types/llm.types'
import type {
    AiActivity, AiCapability, AiChoiceSource, AiContext, AiEffective, AiKeyEndpoint, AiModel, AiPick, AiPolicy,
    AiProblem, AiRefusal, AiRole, AiUnserved,
} from '@/shared/types/aiContext.types'

const GROUPS = ['roleplay', 'writing', 'creation', 'assistant', 'voice', 'media', 'internal'] as const
const CHOICES = ['none', 'app_models', 'any'] as const
const SOURCES = ['user_feature', 'user_default', 'system_feature', 'system_default'] as const
const ROLES = ['primary', 'metadata', 'preflight'] as const
const CAPABILITIES = ['chat', 'streaming', 'json', 'json_schema', 'vision'] as const

const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i
const IDENTIFIER = /^[A-Za-z0-9_.:@/-]{1,128}$/
const VERSION = /^ctx-[0-9a-f]{32}$/

type Wire = Record<string, unknown>

function fail(where: string): never {
    throw new Error(`Invalid model context: ${where}.`)
}

/** A plain object with exactly the required keys, plus any of the optional ones. */
function record(value: unknown, where: string, required: readonly string[], optional: readonly string[] = []): Wire {
    if (!value || typeof value !== 'object' || Array.isArray(value)) fail(where)
    const keys = Object.keys(value as Wire)
    if (required.some(key => !keys.includes(key)) || keys.some(key => !required.includes(key) && !optional.includes(key))) fail(where)
    return value as Wire
}

/** A plain object whose keys are data (ids, activity names), each checked by the caller. */
function dictionary(value: unknown, where: string): Wire {
    if (!value || typeof value !== 'object' || Array.isArray(value)) fail(where)
    return value as Wire
}

function list(value: unknown, where: string): unknown[] {
    return Array.isArray(value) ? value : fail(where)
}

function text(value: unknown, where: string): string {
    return typeof value === 'string' ? value : fail(where)
}

function uuid(value: unknown, where: string): string {
    return typeof value === 'string' && UUID.test(value) ? value : fail(where)
}

function identifier(value: unknown, where: string): string {
    return typeof value === 'string' && IDENTIFIER.test(value) ? value : fail(where)
}

function count(value: unknown, where: string): number {
    return typeof value === 'number' && Number.isSafeInteger(value) && value >= 0 ? value : fail(where)
}

function oneOf<T extends string>(value: unknown, allowed: readonly T[], where: string): T {
    return allowed.includes(value as T) ? value as T : fail(where)
}

function nullable<T>(value: unknown, parse: (value: unknown) => T): T | null {
    return value === null ? null : parse(value)
}

function refusal(value: unknown, where: string, extra: readonly string[] = []): AiRefusal {
    const data = record(value, where, ['code'], ['role', 'missing', ...extra])
    const parsed: AiRefusal = { code: identifier(data.code, `${where}.code`) }
    if ('role' in data) parsed.role = oneOf<AiRole>(data.role, ROLES, `${where}.role`)
    if ('missing' in data) {
        parsed.missing = list(data.missing, `${where}.missing`).map(item => oneOf<AiCapability>(item, CAPABILITIES, `${where}.missing`))
    }
    return parsed
}

function problem(value: unknown, where: string): AiProblem {
    const data = value as Wire
    const parsed: AiProblem = refusal(value, where, ['profile_id', 'source'])
    if ('profile_id' in data) parsed.profile_id = uuid(data.profile_id, `${where}.profile_id`)
    if ('source' in data) parsed.source = oneOf<AiChoiceSource>(data.source, SOURCES, `${where}.source`)
    return parsed
}

function pick(value: unknown, where: string): AiPick {
    const data = record(value, where, ['kind'], ['profile_id'])
    if ((data.kind === 'inherit' || data.kind === 'recommended') && !('profile_id' in data)) return { kind: data.kind }
    if (data.kind === 'profile') return { kind: 'profile', profile_id: uuid(data.profile_id, `${where}.profile_id`) }
    return fail(where)
}

function effective(value: unknown, where: string): AiEffective {
    const data = record(value, where, ['profile_id', 'revision_id', 'source'])
    return { profile_id: uuid(data.profile_id, where), revision_id: uuid(data.revision_id, where), source: oneOf<AiChoiceSource>(data.source, SOURCES, where) }
}

function activity(value: unknown, where: string): AiActivity | null {
    const data = record(value, where, ['feature', 'name', 'group', 'user_choice', 'pick', 'recommended_profile_id', 'effective', 'problem'])
    const feature = identifier(data.feature, `${where}.feature`)
    if (!isLlmFeature(feature)) return null
    const parsed: AiActivity = {
        feature, name: text(data.name, `${where}.name`),
        group: oneOf(data.group, GROUPS, `${where}.group`),
        user_choice: oneOf(data.user_choice, CHOICES, `${where}.user_choice`),
        pick: pick(data.pick, `${where}.pick`),
        recommended_profile_id: nullable(data.recommended_profile_id, item => uuid(item, `${where}.recommended_profile_id`)),
        effective: nullable(data.effective, item => effective(item, `${where}.effective`)),
        problem: nullable(data.problem, item => problem(item, `${where}.problem`)),
    }
    // Exactly one of the two: an activity runs on something, or says why it cannot.
    if ((parsed.effective === null) === (parsed.problem === null)) fail(where)
    // Nothing is stored for an activity the app assigns.
    if (parsed.user_choice === 'none' && parsed.pick.kind !== 'inherit') fail(`${where}.pick`)
    // Only an activity that follows a default can be set apart from it.
    if (parsed.pick.kind === 'recommended' && parsed.user_choice !== 'any') fail(`${where}.pick`)
    return parsed
}

function keyEndpoint(value: unknown, where: string): AiKeyEndpoint {
    const data = record(value, where, ['provider_target_key', 'routing', 'custom', 'label'])
    if (typeof data.custom !== 'boolean') fail(`${where}.custom`)
    return {
        provider_target_key: identifier(data.provider_target_key, `${where}.provider_target_key`),
        routing: identifier(data.routing, `${where}.routing`), custom: data.custom, label: text(data.label, `${where}.label`),
    }
}

function model(value: unknown, where: string, expanded: boolean): AiModel {
    const data = record(value, where, ['profile_id', 'revision_id', 'scope', 'name', 'description', 'vendor', 'main_model',
        'context_tokens', 'credential_mode', 'key_endpoint'], expanded ? ['offer'] : [])
    const parsed: AiModel = {
        profile_id: uuid(data.profile_id, `${where}.profile_id`), revision_id: uuid(data.revision_id, `${where}.revision_id`),
        scope: oneOf(data.scope, ['system', 'user'] as const, `${where}.scope`),
        name: text(data.name, `${where}.name`), description: text(data.description, `${where}.description`),
        vendor: nullable(data.vendor, item => text(item, `${where}.vendor`)),
        main_model: nullable(data.main_model, item => text(item, `${where}.main_model`)),
        context_tokens: nullable(data.context_tokens, item => count(item, `${where}.context_tokens`)),
        credential_mode: oneOf(data.credential_mode, ['platform', 'user_byok'] as const, `${where}.credential_mode`),
        key_endpoint: nullable(data.key_endpoint, item => keyEndpoint(item, `${where}.key_endpoint`)),
    }
    // The app pays for its own models; the caller's key pays for theirs. Nothing else is a valid pairing.
    if ((parsed.scope === 'system') !== (parsed.credential_mode === 'platform')) fail(`${where}.credential_mode`)
    if (parsed.scope === 'system' && parsed.key_endpoint !== null) fail(`${where}.key_endpoint`)
    if ('offer' in data) {
        if (parsed.scope !== 'system' || !validTextOffer(data.offer, parsed.main_model)) fail(`${where}.offer`)
        parsed.offer = data.offer
    }
    return parsed
}

function unfit(value: unknown, models: ReadonlySet<string>): AiContext['unfit'] {
    const parsed: AiContext['unfit'] = {}
    for (const [profileId, byFeature] of Object.entries(dictionary(value, 'unfit'))) {
        // Every refusal is about a model the document lists.
        if (!models.has(uuid(profileId, 'unfit'))) fail('unfit')
        const refusals: Partial<Record<LlmFeature, AiRefusal>> = {}
        for (const [feature, item] of Object.entries(dictionary(byFeature, 'unfit'))) {
            if (isLlmFeature(identifier(feature, 'unfit'))) refusals[feature as LlmFeature] = refusal(item, `unfit.${feature}`)
        }
        parsed[profileId] = refusals
    }
    return parsed
}

function policy(value: unknown): AiPolicy {
    const data = record(value, 'policy', ['default_profile_id', 'feature_profiles', 'row_version', 'unserved'])
    const assigned: Partial<Record<LlmFeature, string>> = {}
    for (const [feature, profileId] of Object.entries(dictionary(data.feature_profiles, 'policy.feature_profiles'))) {
        const id = uuid(profileId, 'policy.feature_profiles')
        if (isLlmFeature(identifier(feature, 'policy.feature_profiles'))) assigned[feature as LlmFeature] = id
    }
    const unserved: AiUnserved[] = []
    for (const item of list(data.unserved, 'policy.unserved')) {
        const row = record(item, 'policy.unserved', ['feature', 'code'], ['role'])
        const feature = identifier(row.feature, 'policy.unserved')
        const parsed: AiUnserved = { feature: feature as LlmFeature, code: identifier(row.code, 'policy.unserved') }
        if ('role' in row) parsed.role = oneOf<AiRole>(row.role, ROLES, 'policy.unserved')
        if (isLlmFeature(feature)) unserved.push(parsed)
    }
    return {
        default_profile_id: nullable(data.default_profile_id, item => uuid(item, 'policy.default_profile_id')),
        feature_profiles: assigned, row_version: count(data.row_version, 'policy.row_version'), unserved,
    }
}

/**
 * Fired after anything that can change the model context other than a pick: a
 * model saved, published or archived, a default or the app's assignment
 * changed, or a request refused because this client's view was old. The shared
 * store reads the document again.
 */
export const MODEL_CONTEXT_CHANGED_EVENT = 'llm:context-changed'

export function announceModelContextChange(): void {
    if (typeof window !== 'undefined') window.dispatchEvent(new Event(MODEL_CONTEXT_CHANGED_EVENT))
}

/** Refusals that say the model this client believed in is not what the server would run. */
const STALE_VIEW_CODES = new Set([
    'PROFILE_REVISION_CHANGED', 'PROFILE_UNAVAILABLE', 'PROVIDER_MODEL_UNAVAILABLE', 'PROFILE_INCOMPATIBLE',
    'CREDIT_TARIFF_UNAVAILABLE', 'PLATFORM_CONNECTION_UNAVAILABLE', 'PROFILE_CONFIGURATION_INVALID',
    'PROFILE_ENDPOINT_UNSUPPORTED', 'PROFILE_PARAMETER_UNSUPPORTED',
    'MODEL_CONTEXT_INSUFFICIENT', 'SYSTEM_PROFILE_NOT_CONFIGURED', 'SYSTEM_DEFAULT_REQUIRED', 'BYOK_CREDENTIAL_REQUIRED',
    'FEATURE_BYOK_DISABLED', 'FEATURE_SELECTION_DISABLED', 'PROFILE_CREDENTIAL_MODE_INVALID',
])

/** Tells the shared store to read again when a refusal means its document is old. */
export function noteModelRefusal(code: unknown): void {
    if (typeof code === 'string' && STALE_VIEW_CODES.has(code)) announceModelContextChange()
}

export function parseAiContext(value: unknown): AiContext {
    const data = record(value, 'document', ['version', 'activities', 'models', 'unfit', 'preferences'], ['policy', 'selection_version'])
    if ('selection_version' in data && data.selection_version !== 2) fail('selection_version')
    if (typeof data.version !== 'string' || !VERSION.test(data.version)) fail('version')
    const models = list(data.models, 'models').map((item, index) => model(item, `models.${index}`, data.selection_version === 2))
    const ids = new Set(models.map(item => item.profile_id))
    if (ids.size !== models.length) fail('models')
    const activities = list(data.activities, 'activities')
        .map((item, index) => activity(item, `activities.${index}`))
        .filter((item): item is AiActivity => item !== null)
    if (new Set(activities.map(item => item.feature)).size !== activities.length) fail('activities')
    for (const item of activities) {
        // What an activity runs on is always a model the document lists.
        if (item.effective && !ids.has(item.effective.profile_id)) fail(`activities.${item.feature}.effective`)
    }
    const preferences = record(data.preferences, 'preferences', ['default_profile_id', 'row_version'])
    const parsed: AiContext = {
        ...(data.selection_version === 2 && { selection_version: 2 }),
        version: data.version, activities, models, unfit: unfit(data.unfit, ids),
        preferences: {
            default_profile_id: nullable(preferences.default_profile_id, item => uuid(item, 'preferences.default_profile_id')),
            row_version: count(preferences.row_version, 'preferences.row_version'),
        },
    }
    if ('policy' in data) parsed.policy = policy(data.policy)
    return parsed
}
