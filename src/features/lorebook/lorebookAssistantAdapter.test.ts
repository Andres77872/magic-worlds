import { describe, expect, it } from 'vitest'
import type { Lorebook } from '@/shared/types/lorebook.types'
import { ApiError } from '@/infrastructure/api'
import { ASSISTANT_UNSAVED_TARGET } from '@/features/creation/common/components/assistant/assistantModel'
import { lorebookAssistantAdapter } from './lorebookAssistantAdapter'
import { blankEntryDraft, DEFAULT_LOREBOOK_SETTINGS, normalizeLorebookEntry } from './lorebookTransforms'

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
    ({ targetId: null, title, current, mode: 'ask' as const, draftKey: DRAFT_KEY, draftVersion: 0 })
const savedBinding = (current: Lorebook) =>
    ({ targetId: current.id, title: 'Lore', current, mode: 'ask' as const, draftKey: DRAFT_KEY, draftVersion: 0 })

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
        // The server refuses a nameless document; a new book that only has blank rows has nothing to send.
        const untouched = lorebookAssistantAdapter.turnBody(draftBinding(blankDraft()), 'Create a lorebook for the Mirror Court', null)
        expect(untouched).toEqual({
            kind: 'lorebook', message: 'Create a lorebook for the Mirror Court',
            mode: 'ask', draft_key: DRAFT_KEY, draft_version: 0, current: null,
        })
        const blankRow = normalizeLorebookEntry({ ...blankEntryDraft(0), id: 'draft-entry-1' })
        expect(lorebookAssistantAdapter.turnBody(draftBinding(blankDraft({ entries: [blankRow] })), 'Start it', null).current).toBeNull()
    })

    it('sends a half-typed draft as a document the server can save', () => {
        const typed = normalizeLorebookEntry({ ...blankEntryDraft(0), id: 'draft-entry-1', content: 'The gate holds at dusk.\nNobody passes.' })
        const keyed = { ...normalizeLorebookEntry({ ...blankEntryDraft(10), id: 'draft-entry-2' }), keys: [' harbor ', ''], tokenBudget: 0 }
        const blankRow = normalizeLorebookEntry({ ...blankEntryDraft(20), id: 'draft-entry-3' })
        const current = blankDraft({
            name: '  ',
            description: ' Bells and tides. ',
            tags: [' coast ', ''],
            settings: { ...DEFAULT_LOREBOOK_SETTINGS, scanDepth: 0, tokenBudget: 50 },
            entries: [typed, keyed, blankRow],
        })
        const body = lorebookAssistantAdapter.turnBody(draftBinding(current), 'Tidy this up', null)
        expect(body.current).toMatchObject({
            name: 'Untitled lorebook',
            description: 'Bells and tides.',
            tags: ['coast'],
            // Only non-positive values are lifted to 1; any positive budget is the author's.
            settings: { scanDepth: 1, tokenBudget: 50 },
        })
        const entries = body.current!.entries as Record<string, unknown>[]
        // The blank row is not part of the book yet; untitled entries are named after their first line or key.
        expect(entries.map((entry) => entry.title)).toEqual(['The gate holds at dusk.', 'harbor'])
        expect(entries[1]).toMatchObject({ keys: ['harbor'], tokenBudget: null })
        expect(entries.every((entry) => !('id' in entry))).toBe(true)
    })

    it('never silently drops or renames incomplete rows when proposing a first save', () => {
        const configured = normalizeLorebookEntry({ ...blankEntryDraft(0), id:'draft-entry-1', entryType:'place', priority:9 })
        const draft = draftBinding(blankDraft({entries:[configured]}))
        expect(lorebookAssistantAdapter.turnBody({...draft,mode:'propose'},'Add a shop',null).current)
            .toMatchObject({entries:[{title:'',entryType:'place',priority:9}]})
        const withFile = {...draft, current:{...draft.current,metadata:{resources:[{id:'notes',content:'Author notes'}]}}}
        expect(() => lorebookAssistantAdapter.turnBody({...withFile,mode:'propose'},'Add a shop',null)).toThrow(ApiError)
    })

    it('edits a saved book from its saved version, guarded by the revision', () => {
        const saved = lorebook({ id: 'lb-1', writeStamp: WRITE_STAMP, entries: [normalizeLorebookEntry({ id: 'entry-1', title: 'Old gate', content: 'The gate holds.' })] })
        const body = lorebookAssistantAdapter.turnBody(savedBinding(saved), 'Add a guild', { target: saved, cas: TARGET_CAS })
        expect(body).toEqual({
            kind: 'lorebook',
            message: 'Add a guild',
            mode: 'ask',
            write_stamp: WRITE_STAMP,
            expected_revision: TARGET_CAS.revision,
            expected_content_hash: TARGET_CAS.content_hash,
        })
        // Blank rows and the listing order are not edits.
        const reordered = { ...saved, entries: [normalizeLorebookEntry({ ...blankEntryDraft(10), id: 'draft-entry-9' }), ...saved.entries] }
        expect(() => lorebookAssistantAdapter.turnBody(savedBinding(reordered), 'Add a guild', { target: saved, cas: TARGET_CAS })).not.toThrow()
    })

    it('does not send a saved book whose write stamp is not the saved one', () => {
        const saved = lorebook({ id: 'lb-1', writeStamp: WRITE_STAMP })
        for (const writeStamp of [undefined, 'c'.repeat(64)]) {
            let thrown: unknown
            try {
                lorebookAssistantAdapter.turnBody(savedBinding({ ...saved, writeStamp }), 'Add a guild', { target: saved, cas: TARGET_CAS })
            } catch (error) {
                thrown = error
            }
            expect((thrown as ApiError).code).toBe('ASSISTANT_TARGET_SNAPSHOT_STALE')
        }
    })

    it('does not send a turn while a saved book has unsaved studio edits', () => {
        const saved = lorebook({ id: 'lb-1', writeStamp: WRITE_STAMP, entries: [normalizeLorebookEntry({ id: 'entry-1', title: 'Old gate', content: 'The gate holds.' })] })
        const edits: Lorebook[] = [
            { ...saved, name: 'Saltmarsh lore, revised' },
            { ...saved, entries: [{ ...saved.entries[0], title: 'New gate' }] },
            { ...saved, entries: [...saved.entries, normalizeLorebookEntry({ id: 'draft-entry-2', title: 'The guild', content: 'Keeps the bells.' })] },
            { ...saved, entries: [] },
        ]
        for (const current of edits) {
            let thrown: unknown
            try {
                lorebookAssistantAdapter.turnBody(savedBinding(current), 'Edit these entries', { target: saved, cas: TARGET_CAS })
            } catch (error) {
                thrown = error
            }
            expect(thrown).toBeInstanceOf(ApiError)
            expect((thrown as ApiError).code).toBe(ASSISTANT_UNSAVED_TARGET)
        }
    })
})
