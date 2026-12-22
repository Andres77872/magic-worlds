import { describe, expect, it } from 'vitest'
import type { Lorebook } from '@/shared/types/lorebook.types'
import type { ApiError } from '@/infrastructure/api'
import { lorebookAssistantAdapter } from './lorebookAssistantAdapter'
import { newEntry } from './lorebookDraft'
import { DEFAULT_LOREBOOK_SETTINGS, normalizeLorebookEntry } from './lorebookTransforms'

function lorebook(overrides: Partial<Lorebook> = {}): Lorebook {
    return {
        id: '',
        name: 'Saltmarsh lore',
        description: 'Bells and tides.',
        tags: ['coast'],
        enabled: true,
        settings: { ...DEFAULT_LOREBOOK_SETTINGS },
        entries: [],
        attachments: [],
        metadata: { source: 'import' },
        ...overrides,
    }
}

/** The studio's untouched new book: nothing named, nothing written. */
function blankDraft(overrides: Partial<Lorebook> = {}): Lorebook {
    return lorebook({ name: '', description: '', tags: [], metadata: {}, ...overrides })
}

const TARGET_CAS = { revision: '2026-09-19T00:43:33', content_hash: 'a'.repeat(64) }
const DRAFT_KEY = '00000000-0000-4000-8000-000000000001'
const WRITE_STAMP = 'b'.repeat(64)
const draftBinding = (current: Lorebook, title = 'Untitled lorebook') =>
    ({ targetId: null, title, current, propose: true as const, draftKey: DRAFT_KEY, draftVersion: 0 })
const savedBinding = (current: Lorebook) =>
    ({ targetId: current.id, title: 'Lore', current, propose: true as const, draftKey: DRAFT_KEY, draftVersion: 0 })

describe('lorebookAssistantAdapter', () => {
    it('lists the unbound conversations for a draft and the bound ones once saved', () => {
        expect(lorebookAssistantAdapter.lifecycle).toBe('panel')
        expect(lorebookAssistantAdapter.scope(draftBinding(lorebook(), 'Lore'))).toEqual({ kind: 'lorebook' })
        expect(lorebookAssistantAdapter.scope(savedBinding(lorebook({ id: 'lb-1' }))))
            .toEqual({ kind: 'lorebook', lorebook_id: 'lb-1' })
        expect(lorebookAssistantAdapter.title(draftBinding(lorebook(), 'Lore'), 'Add a guild')).toBe('Lore')
    })

    it('sends an unsaved draft in its stored shape, without metadata or an id', () => {
        const body = lorebookAssistantAdapter.turnBody(draftBinding(lorebook(), 'Lore'), 'Add a guild', null)
        expect(body).toMatchObject({ kind: 'lorebook', message: 'Add a guild', current: { name: 'Saltmarsh lore', tags: ['coast'] } })
        expect(body.current).not.toHaveProperty('metadata')
        expect(body.current).not.toHaveProperty('id')
        expect(body).not.toHaveProperty('expected_revision')
    })

    it('starts from the conversation alone while the draft is still blank', () => {
        // The server refuses a nameless document, so a new book nobody has touched has nothing to send.
        expect(lorebookAssistantAdapter.turnBody(draftBinding(blankDraft()), 'Create a lorebook for the Mirror Court', null)).toEqual({
            kind: 'lorebook', message: 'Create a lorebook for the Mirror Court',
            mode: 'propose', draft_key: DRAFT_KEY, draft_version: 0, current: null,
        })
    })

    it('sends a half-typed book as it is, in values the server takes', () => {
        const typed = { ...newEntry('', 0, 'typed'), content: 'The gate holds at dusk.\nNobody passes. ' }
        const keyed = { ...newEntry('', 10, 'keyed'), keys: [' harbor ', ''], tokenBudget: 0 }
        const started = { ...newEntry('', 20, 'started'), entryType: 'place' as const, priority: 9 }
        const body = lorebookAssistantAdapter.turnBody(draftBinding(blankDraft({
            name: '  ',
            description: ' Bells and tides. ',
            tags: [' coast ', ''],
            settings: { ...DEFAULT_LOREBOOK_SETTINGS, scanDepth: 0, tokenBudget: 50 },
            entries: [typed, keyed, started],
            metadata: { resources: [{ id: 'notes', content: 'Author notes' }] },
        })), 'Tidy this up', null)
        expect(body.current).toMatchObject({
            name: 'Untitled lorebook',
            description: 'Bells and tides.',
            tags: ['coast'],
            // Only non-positive values are lifted to 1; any positive budget is the author's.
            settings: { scanDepth: 1, tokenBudget: 50 },
            // Every row goes under its own id, with or without a title: the reply names it by that.
            entries: [
                { id: 'typed', title: '', content: 'The gate holds at dusk.\nNobody passes. ' },
                { id: 'keyed', title: '', keys: ['harbor'], tokenBudget: null },
                { id: 'started', title: '', entryType: 'place', priority: 9 },
            ],
        })
    })

    it('sends a saved book with its unsaved edits, over the version saved now', () => {
        const saved = lorebook({ id: 'lb-1', writeStamp: WRITE_STAMP, entries: [normalizeLorebookEntry({ id: 'entry-1', title: 'Old gate', content: 'The gate holds.' })] })
        // The editor started from an older version: saving is what finds that conflict.
        const current = { ...saved, writeStamp: 'c'.repeat(64), name: 'Saltmarsh lore, revised',
            entries: [...saved.entries, { ...newEntry('lb-1', 10, 'mine'), title: 'The guild', content: 'Keeps the bells.' }] }
        const body = lorebookAssistantAdapter.turnBody(savedBinding(current), 'Add a guild', { target: saved, cas: TARGET_CAS })
        expect(body).toMatchObject({
            kind: 'lorebook',
            message: 'Add a guild',
            mode: 'propose',
            write_stamp: WRITE_STAMP,
            expected_revision: TARGET_CAS.revision,
            expected_content_hash: TARGET_CAS.content_hash,
            current: { id: 'lb-1', name: 'Saltmarsh lore, revised', entries: [{ id: 'entry-1' }, { id: 'mine', title: 'The guild' }] },
        })
        expect(body).not.toHaveProperty('draft_key')
    })

    it('does not send a turn about a saved book it could not read', () => {
        const saved = lorebook({ id: 'lb-1', writeStamp: WRITE_STAMP })
        for (const target of [null, { ...saved, writeStamp: undefined }]) {
            let thrown: unknown
            try {
                lorebookAssistantAdapter.turnBody(savedBinding(saved), 'Add a guild', { target, cas: TARGET_CAS })
            } catch (error) {
                thrown = error
            }
            expect((thrown as ApiError).code).toBe('ASSISTANT_TARGET_SNAPSHOT_STALE')
        }
    })
})
