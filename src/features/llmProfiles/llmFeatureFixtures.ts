import type { LlmProfileSummary } from '@/shared/types/llmProfile.types'

export const applicationProfile: LlmProfileSummary = {
    profile_id: '11111111-1111-4111-8111-111111111111', revision_id: '22222222-2222-4222-8222-222222222222',
    name: 'Application storyteller', description: 'Storybook fixture', scope: 'system', status: 'active', row_version: 1, updated_at: '2026-10-09T00:00:00Z',
}
export const personalProfile: LlmProfileSummary = { ...applicationProfile, profile_id: '33333333-3333-4333-8333-333333333333',
    revision_id: '44444444-4444-4444-8444-444444444444', scope: 'user', name: 'My storyteller' }
