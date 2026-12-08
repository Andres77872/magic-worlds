import { describe, expect, it } from 'vitest'
import type { Lorebook, LorebookResource } from '@/shared'
import { entryToApiPayload, lorebookToApiPayload, normalizeLorebook, validateLorebookLocally } from './lorebookTransforms'

function book(overrides: Partial<Lorebook> = {}): Lorebook {
    return {
        id: 'book-1',
        name: 'Test lore',
        description: null,
        tags: [],
        enabled: true,
        settings: {
            scanDepth: 4,
            tokenBudget: 200,
            recursiveScanning: false,
            matchWholeWords: true,
            caseSensitive: false,
        },
        attachments: [],
        metadata: {},
        entries: [],
        ...overrides,
    }
}

function completedResource(overrides: Partial<LorebookResource> = {}): LorebookResource {
    return {
        id: 'resource-1',
        title: 'Glass archive',
        description: 'Source notes for the glass court.',
        triggers: ['glass archive'],
        fileName: 'glass-archive.md',
        fileType: 'md',
        content: 'The mirror oath binds court names.',
        contentLength: 36,
        extractionStatus: 'completed',
        extraction: {
            keywords: ['mirror court'],
            shortSummary: 'The glass archive describes court oaths.',
            longSummary: 'The mirror oath binds names spoken under the glass court.',
            notes: ['Names are binding.'],
            snippets: [
                {
                    id: 'snippet-1',
                    title: 'Mirror oath',
                    content: 'Names spoken under the mirror oath bind the speaker.',
                    triggers: ['mirror oath'],
                    source: 'glass-archive.md#oaths',
                },
            ],
        },
        ...overrides,
    }
}

describe('lorebook transforms', () => {
    it('preserves saved entry ids and omits temporary draft ids', () => {
        expect(entryToApiPayload({ id: 'entry-1', title: 'Saved' })).toMatchObject({ id: 'entry-1' })
        expect(entryToApiPayload({ id: 'draft-entry-1', title: 'Draft' })).not.toHaveProperty('id')
    })

    it('reads the book the API serves, with its settings, entries and attachments', () => {
        const entry = {
            id: 'entry-1',
            lorebookId: 'book-1',
            title: 'Glass pact',
            entryType: 'rule',
            content: 'The pact binds the mirror court.',
            keys: ['Pact'],
            secondaryKeys: ['mirror court'],
            selectiveLogic: 'and_any',
            enabled: false,
            caseSensitive: true,
            matchWholeWords: false,
            regex: true,
            insertionOrder: 3,
            priority: 7,
            insertionPosition: 'author_note',
            tokenBudget: 40,
            createdAt: '2026-01-02T03:04:05Z',
            updatedAt: '2026-01-03T03:04:05Z',
        }
        const attachment = {
            id: 'attachment-1',
            lorebookId: 'book-1',
            targetKind: 'character_chat',
            targetId: 'chat-1',
            mode: 'linked',
            snapshot: null,
            createdAt: '2026-01-02T03:04:05Z',
            updatedAt: '2026-01-02T03:04:05Z',
        }
        const settings = { scanDepth: 3, tokenBudget: 900, recursiveScanning: true, matchWholeWords: false, caseSensitive: true }

        const lorebook = normalizeLorebook({
            id: 'book-1',
            name: 'Glass court',
            description: 'Court lore.',
            tags: ['court'],
            enabled: true,
            settings,
            entries: [entry],
            attachments: [attachment],
            metadata: { resources: [] },
            createdAt: '2026-01-01T00:00:00Z',
            updatedAt: '2026-01-04T00:00:00Z',
        })

        expect(lorebook.settings).toEqual(settings)
        expect(lorebook.entries).toEqual([{ ...entry, metadata: undefined }])
        expect(lorebook.attachments).toEqual([attachment])
        expect(lorebook).toMatchObject({ id: 'book-1', name: 'Glass court', description: 'Court lore.', tags: ['court'], createdAt: '2026-01-01T00:00:00Z' })
    })

    it('validates invalid regex keys', () => {
        const issues = validateLorebookLocally(book({
            entries: [
                {
                    id: 'entry-1',
                    lorebookId: 'book-1',
                    title: 'Broken pattern',
                    entryType: 'other',
                    content: 'content',
                    keys: ['[broken'],
                    secondaryKeys: [],
                    selectiveLogic: 'any',
                    enabled: true,
                    caseSensitive: false,
                    matchWholeWords: true,
                    regex: true,
                    insertionOrder: 0,
                    priority: 0,
                    insertionPosition: 'before_context',
                    tokenBudget: null,
                },
            ],
        }))
        expect(issues.some((issue) => issue.code === 'entry_regex_invalid')).toBe(true)
    })

    it('does not warn that a resource-only lorebook is empty', () => {
        const issues = validateLorebookLocally(book({
            entries: [],
            metadata: { resources: [completedResource()] },
        }))

        expect(issues.some((issue) => issue.code === 'empty_book')).toBe(false)
    })

    it('counts shared resources as lorebook content without embedding them in save payloads', () => {
        const lorebook = book({
            entries: [],
            metadata: {
                resources: [completedResource({ id: 'embedded-resource' })],
                sharedResources: [completedResource({ id: 'shared-resource', title: 'Shared atlas' })],
                resourceIds: ['shared-resource'],
                ownerNote: 'keep me',
            },
        })

        const issues = validateLorebookLocally(lorebook)
        const payload = lorebookToApiPayload(lorebook)

        expect(issues.some((issue) => issue.code === 'empty_book')).toBe(false)
        expect(payload.metadata).toEqual({
            resources: [{
                id: 'embedded-resource',
                title: 'Glass archive',
                description: 'Source notes for the glass court.',
                fileName: 'glass-archive.md',
                fileType: 'md',
                content: 'The mirror oath binds court names.',
                triggers: ['glass archive'],
            }],
        })
    })
})
