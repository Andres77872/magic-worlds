/**
 * Storybook fixtures for the LLM profile pages: a small approved catalog, app
 * and personal profiles (summary + detail), a policy, user preferences and an
 * audit trail. Builds on llmFeatureFixtures,
 * llmCompatibilityFixtures and llmCapacityFixtures. No credentials anywhere.
 */
import type {
    LlmAuditEvent,
    LlmCatalogMetadata,
    LlmCatalogModel,
    LlmConnection,
    LlmPreferencesView,
    LlmProfileConfig,
    LlmProfileDetail,
    LlmProfileSummary,
} from '@/shared/types/llmProfile.types'
import { mixedCompatibility } from './llmCompatibilityFixtures'
import { applicationProfile, personalProfile } from './llmFeatureFixtures'
import { roleFor } from './llmProfileModel'
import type { CatalogSearch } from './catalogSearch'
import type { ConsoleActivity } from './useConsoleActivity'
import type { ProfileEditorState } from './useProfileEditor'
import type { ProfileList } from './useProfileList'
import type { ProfileTest } from './useProfileTest'

const metadata: LlmCatalogMetadata = { parameters: {}, evaluations: [] }
const model = (key: string, name: string, extra: Partial<LlmCatalogModel> = {}): LlmCatalogModel => ({
    catalog_model_key: key, provider_target_key: 'fixture-router', catalog_revision: 'fixture-catalog', provider_model_id: key,
    display_name: name, vendor_name: 'Fixture Labs', metadata, status: 'active', context_window: 200_000, max_output_tokens: 32_000,
    supported_parameters: ['temperature', 'top_p'], compatible_endpoints: ['chat_completions'],
    capabilities: ['chat', 'streaming', 'tools', 'json'], verified_features: [], credential_modes: ['platform', 'user_byok'], ...extra,
})

export const catalogModels: LlmCatalogModel[] = [
    model('fixture-storyteller', 'Storyteller Large', { capabilities: ['chat', 'streaming', 'tools', 'json', 'reasoning'],
        supported_parameters: ['temperature', 'top_p', 'reasoning_effort'], compatible_endpoints: ['chat_completions', 'responses'] }),
    model('fixture-swift', 'Swift Small', { context_window: 128_000, max_output_tokens: 16_000 }),
    model('fixture-scribe', 'Scribe Mini', { context_window: 32_000, max_output_tokens: 8_000, capabilities: ['chat', 'streaming'] }),
    model('fixture-legacy', 'Legacy Bard', { status: 'deprecated', capabilities: ['chat', 'streaming', 'json'] }),
]

export const fixtureConnections: LlmConnection[] = [{ connection_key: 'fixture-platform', provider_target_key: 'fixture-router', available: true }]

const settings = { max_input_tokens: 32_768, max_output_tokens: 4_096, max_messages: 100, timeout_seconds: 120, truncation_strategy: 'token_budget' as const }
export const storytellerConfig: LlmProfileConfig = {
    provider_target_key: 'fixture-router', catalog_revision: 'fixture-catalog', platform_connection_key: 'fixture-platform',
    roles: {
        primary: { catalog_model_key: 'fixture-storyteller', endpoint: 'chat_completions', settings: { ...settings, temperature: 0.9 } },
        preflight: { catalog_model_key: 'fixture-swift', endpoint: 'chat_completions', settings: { ...settings, max_output_tokens: 1_024, timeout_seconds: 30 } },
        metadata: { catalog_model_key: 'fixture-swift', endpoint: 'chat_completions', settings: { ...settings, max_output_tokens: 2_048 } },
    },
    provider_options: { provider_routing: { order: ['fast', 'cheap'] }, transforms: ['middle-out'] },
}
const swiftConfig: LlmProfileConfig = {
    provider_target_key: 'fixture-router', catalog_revision: 'fixture-catalog', platform_connection_key: 'fixture-platform',
    roles: { primary: { catalog_model_key: 'fixture-swift', endpoint: 'chat_completions', settings } },
}

export const appStoryteller: LlmProfileSummary = { ...applicationProfile, name: 'Application storyteller',
    description: 'Rich prose for roleplay, with a fast model planning and tracking each turn.', row_version: 6,
    revision_number: 3, main_model: 'Storyteller Large', provider_target_key: 'fixture-router', credential_mode: 'platform',
    helper_roles: ['preflight', 'metadata'], provider_option_count: 2, draft_ahead: true }
export const appWriterDraft: LlmProfileSummary = { ...applicationProfile, profile_id: '55555555-5555-4555-8555-555555555555',
    revision_id: null, name: 'Quick card writer', description: 'Draft: a cheaper model for card generation.', status: 'draft', row_version: 2,
    revision_number: null, main_model: 'Swift Small', provider_target_key: 'fixture-router', credential_mode: 'platform',
    helper_roles: [], provider_option_count: 0, draft_ahead: false }
export const appArchived: LlmProfileSummary = { ...applicationProfile, profile_id: '66666666-6666-4666-8666-666666666666',
    revision_id: null, name: 'Retired narrator', description: '', status: 'archived', row_version: 9 }
export const personalStoryteller: LlmProfileSummary = { ...personalProfile, description: 'My own key, tuned for long scenes.' }

const revisions = [
    { revision_id: '22222222-2222-4222-8222-222222222222', revision_number: 3, created_at: '2026-10-08T18:30:00Z' },
    { revision_id: '77777777-7777-4777-8777-777777777777', revision_number: 2, created_at: '2026-10-02T09:12:00Z' },
    { revision_id: '88888888-8888-4888-8888-888888888888', revision_number: 1, created_at: '2026-09-21T14:00:00Z' },
]
export const appStorytellerDetail: LlmProfileDetail = {
    ...appStoryteller, created_at: '2026-09-21T14:00:00Z',
    current: { revision_id: revisions[0].revision_id, revision_number: 3, publication_generation: 4, config: storytellerConfig },
    revisions, draft_config: { ...storytellerConfig, roles: { ...storytellerConfig.roles, primary: { ...storytellerConfig.roles.primary, settings: { ...settings, temperature: 1 } } } },
    impact: { system_defaults: 1, system_features: 3, user_defaults: 2, user_features: 1, affected_features: ['chat_adventure', 'chat_character', 'chat_group', 'novel'] },
}
export const appWriterDraftDetail: LlmProfileDetail = {
    ...appWriterDraft, created_at: '2026-10-09T10:00:00Z', current: null, revisions: [], draft_config: swiftConfig,
    impact: { system_defaults: 0, system_features: 0, user_defaults: 0, user_features: 0, affected_features: [] },
}
export const appArchivedDetail: LlmProfileDetail = { ...appArchived, created_at: '2026-08-01T10:00:00Z', current: null, revisions: [], draft_config: swiftConfig }
export const personalStorytellerDetail: LlmProfileDetail = {
    ...personalStoryteller, created_at: '2026-10-05T10:00:00Z',
    current: { revision_id: personalStoryteller.revision_id!, revision_number: 2, publication_generation: 2,
        config: { ...storytellerConfig, platform_connection_key: null, provider_options: {} } },
    revisions: [{ revision_id: personalStoryteller.revision_id!, revision_number: 2, created_at: '2026-10-07T10:00:00Z' }],
}
/** As the user page sees an app profile: only its published configuration. */
export const appStorytellerPublicDetail: LlmProfileDetail = {
    ...appStoryteller, created_at: appStorytellerDetail.created_at, current: appStorytellerDetail.current, revisions: [],
}

export const appPolicy: LlmPreferencesView = {
    default_profile_id: appStoryteller.profile_id,
    feature_profiles: { chat_adventure: appStoryteller.profile_id, chat_character: appStoryteller.profile_id, chat_group: appStoryteller.profile_id },
    row_version: 12,
}
export const userPreferences: LlmPreferencesView = {
    default_profile_id: null, feature_profiles: { chat_adventure: personalStoryteller.profile_id }, row_version: 3,
}

export const auditTrail: LlmAuditEvent[] = [
    { event_id: 'a1', actor_user_id: 1, profile_id: appStoryteller.profile_id, revision_id: revisions[0].revision_id, event_type: 'profile_published',
        change_summary: { revision_number: 3 }, created_at: '2026-10-08T18:30:00Z' },
    { event_id: 'a2', actor_user_id: 1, profile_id: null, revision_id: null, event_type: 'system_policy_changed', change_summary: { feature_count: 3 },
        created_at: '2026-10-08T18:10:00Z' },
    { event_id: 'a3', actor_user_id: 1, profile_id: appWriterDraft.profile_id, revision_id: null, event_type: 'draft_updated', change_summary: {},
        created_at: '2026-10-07T11:00:00Z' },
    { event_id: 'a4', actor_user_id: 1, profile_id: null, revision_id: null, event_type: 'system_catalog_synced',
        change_summary: { model_count: 4, connection_count: 1 }, created_at: '2026-10-07T10:00:00Z' },
]

const noop = () => {}

/** A catalog search that already answered, with no server behind it. */
export function fixtureSearch(items: LlmCatalogModel[] = catalogModels, total = items.length): CatalogSearch {
    return { status: 'ready', items, total, providers: ['fixture-router'], seen: new Map(items.map(model => [model.catalog_model_key, model])), search: noop, reload: noop }
}

const noEditorActions: ProfileEditorState['actions'] = {
    create: noop, open: noop, close: noop, update: noop, chooseModel: noop, setPropsValidity: noop, showHelpers: noop, save: noop, validate: noop,
    rollback: noop, requestPublish: noop, requestArchive: noop, cancelConfirm: noop, confirm: noop, clearNotice: noop,
}

/** The editor as it opens on a saved app model (`null`: a new one, started from the first catalog model). */
export function editorState(detail: LlmProfileDetail | null, overrides: Partial<ProfileEditorState> = {}): ProfileEditorState {
    const first = catalogModels[0]
    return {
        open: true, editing: detail, busy: false, error: '', notice: '', unsaved: detail === null,
        draft: detail ? { name: detail.name, description: detail.description, config: structuredClone(detail.draft_config!) }
            : { name: '', description: '', config: { provider_target_key: first.provider_target_key, catalog_revision: first.catalog_revision,
                platform_connection_key: fixtureConnections[0].connection_key, roles: { primary: roleFor(first) } } },
        compatibility: { status: 'ready', report: mixedCompatibility }, propsKey: 0, propsInvalid: false,
        mainSearch: fixtureSearch(), helperSearch: fixtureSearch(), connections: fixtureConnections,
        modelOf: key => catalogModels.find(model => model.catalog_model_key === key),
        confirm: null, actions: noEditorActions, ...overrides,
    }
}
export const closedEditor: ProfileEditorState = editorState(null, { open: false, draft: null })

export const idleTest: ProfileTest = { busy: false, error: '', result: null, run: noop, reset: noop }

export const rootProfiles = [appStoryteller, appWriterDraft, appArchived]
export function listState(overrides: Partial<ProfileList> = {}): ProfileList {
    return { profiles: rootProfiles, page: { offset: 0, total: rootProfiles.length, size: 25 }, loading: false, error: '',
        setOffset: noop, reload: () => Promise.resolve(), ...overrides }
}

export function activityState(overrides: Partial<ConsoleActivity> = {}): ConsoleActivity {
    return { modelCount: catalogModels.length, audit: auditTrail, loading: false, syncing: false, error: '', notice: '',
        show: noop, sync: noop, clearNotice: noop, ...overrides }
}
