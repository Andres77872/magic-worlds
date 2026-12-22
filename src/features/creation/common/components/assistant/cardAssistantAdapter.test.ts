import { describe, expect, it } from 'vitest'
import type { AssistantCardDocument, AssistantCardType } from '@/shared/types/assistant.types'
import { cardAssistantAdapter } from './cardAssistantAdapter'

const TARGET_CAS = { revision: '2026-09-19T00:43:33', content_hash: 'a'.repeat(64) }
const PUBLISHED_REVISION = {
    latest_version_id: 'version-3', latest_version_number: 3, has_draft: false,
    draft_updated_at: null, draft_based_on_version_number: null,
}

function binding(cardType: AssistantCardType, targetId: string | null, current: Record<string, unknown> = { name: 'Unsaved name' }) {
    return { cardType, targetId, title: 'Untitled', current }
}

function saved(card: Record<string, unknown>): AssistantCardDocument {
    return card as unknown as AssistantCardDocument
}

describe('cardAssistantAdapter', () => {
    it('scopes conversations by card type, and by card once saved', () => {
        expect(cardAssistantAdapter.lifecycle).toBe('panel')
        expect(cardAssistantAdapter.scope(binding('world', null))).toEqual({ kind: 'card', card_type: 'world' })
        expect(cardAssistantAdapter.scope(binding('item', 'item-1'))).toEqual({ kind: 'card', card_type: 'item', card_id: 'item-1' })
        expect(cardAssistantAdapter.title(binding('world', null), 'Invent a world')).toBe('Untitled')
    })

    it('carries the persona role without disclosing an unsaved draft or changing the account default', () => {
        const persona = binding('character', null, { role: 'persona', name: 'Local draft', is_default_persona: true })
        expect(cardAssistantAdapter.turnBody(persona, 'Create my persona', null)).toEqual({
            kind: 'card', message: 'Create my persona', card_type: 'character', current: null, creation_role: 'persona',
        })
    })

    it('protects unrelated local edits while preserving the saved revision guard', () => {
        const dirty = { ...binding('world', 'card-1'), savedOnly: true }
        const body = cardAssistantAdapter.turnBody(dirty, 'Describe the sky', { target: saved({ id: 'card-1' }), cas: TARGET_CAS })
        expect(body).toMatchObject({ current: null, expected_revision: TARGET_CAS.revision, expected_content_hash: TARGET_CAS.content_hash })
    })

    describe('in an editor whose turns propose', () => {
        const form = { name: 'Glass', description: 'A sea of fused sand.', type: undefined, place_type: 'desert', organization: { workspace_id: 'ws-1', collection_ids: [] } }
        const written = { name: 'Glass', description: 'A sea of fused sand.' }

        it('sends the form as it is on screen, saved or not, and never an id', () => {
            expect(cardAssistantAdapter.turnBody({ ...binding('world', null, form), propose: true }, 'Colder', null))
                .toEqual({ kind: 'card', message: 'Colder', card_type: 'world', apply: 'propose', current: written })
            // A saved card also says which revision the form was read from.
            expect(cardAssistantAdapter.turnBody({ ...binding('world', 'world-1', form), propose: true }, 'Colder', { target: saved({ id: 'world-1' }), cas: TARGET_CAS }))
                .toEqual({ kind: 'card', message: 'Colder', card_type: 'world', apply: 'propose', current: written,
                    expected_revision: TARGET_CAS.revision, expected_content_hash: TARGET_CAS.content_hash })
        })

        it('says what a button asks for', () => {
            const ask = { kind: 'write' as const, places: [{ field: 'description' }] }
            expect(cardAssistantAdapter.turnBody({ ...binding('world', null, form), propose: true }, 'Improve it', null, ask)).toMatchObject({ ask })
        })
    })

    it('sends no current card for an unsaved form', () => {
        expect(cardAssistantAdapter.turnBody(binding('world', null), 'Invent a world', null))
            .toEqual({ kind: 'card', message: 'Invent a world', card_type: 'world', current: null })
    })

    it.each(['character', 'world', 'item', 'adventure_template'] as const)('sends server revision metadata and preserves unsaved %s fields', (cardType) => {
        const body = cardAssistantAdapter.turnBody(
            binding(cardType, 'card-1', { name: 'Unsaved name', category: null, place_type: 'country', is_draft: false }),
            'Refine this',
            { target: saved({ id: 'card-1', name: 'Saved name', ...PUBLISHED_REVISION, is_draft: false }), cas: TARGET_CAS },
        )
        // An adventure also says what its scene leaves out (see below).
        const scene = cardType === 'adventure_template' ? { persona: null, characters: [], world: null } : {}
        expect(body).toEqual({
            kind: 'card', message: 'Refine this', card_type: cardType,
            current: { id: 'card-1', name: 'Unsaved name', category: null, ...scene, ...PUBLISHED_REVISION },
            expected_revision: TARGET_CAS.revision, expected_content_hash: TARGET_CAS.content_hash,
        })
    })

    it('carries the private draft markers when the saved card has a draft', () => {
        const revision = { ...PUBLISHED_REVISION, has_draft: true, is_draft: true,
            draft_updated_at: '2026-09-19T00:45:00', draft_based_on_version_number: 3, based_on_version_number: 3 }
        const body = cardAssistantAdapter.turnBody(binding('world', 'world-1', { name: 'Glass' }), 'Edit',
            { target: saved({ id: 'world-1', ...revision }), cas: TARGET_CAS })
        expect(body.current).toEqual({ id: 'world-1', name: 'Glass', ...revision })
    })

    it('sends an adventure’s whole scene with its draft revision, like any versioned card', () => {
        const revision = { ...PUBLISHED_REVISION, has_draft: true, is_draft: true,
            draft_updated_at: '2026-09-19T00:45:00', draft_based_on_version_number: 3, based_on_version_number: 3 }
        const body = cardAssistantAdapter.turnBody(binding('adventure_template', 'adventure-1', { name: 'A quest' }), 'Add a twist',
            { target: saved({ id: 'adventure-1', name: 'Saved quest', ...revision }), cas: TARGET_CAS })
        expect(body).toEqual({
            kind: 'card', message: 'Add a twist', card_type: 'adventure_template',
            // An adventure without a protagonist, cast or world says so; the server requires the whole scene.
            current: { id: 'adventure-1', name: 'A quest', persona: null, characters: [], world: null, category: null, ...revision },
            expected_revision: TARGET_CAS.revision, expected_content_hash: TARGET_CAS.content_hash,
        })
    })

    it('refuses a bound adventure turn without the saved template’s revision', () => {
        expect(() => cardAssistantAdapter.turnBody(binding('adventure_template', 'adventure-1'), 'Edit',
            { target: null, cas: TARGET_CAS })).toThrow('Missing card assistant revision metadata')
    })

    it('refuses a bound turn whose saved snapshot has no revision metadata', () => {
        expect(() => cardAssistantAdapter.turnBody(binding('world', 'world-1'), 'Edit',
            { target: saved({ id: 'world-1', name: 'Glass' }), cas: TARGET_CAS })).toThrow('Missing card assistant revision metadata')
    })
})
