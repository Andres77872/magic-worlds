import { describe, expect, it } from 'vitest'
import type { PageType } from '@/shared'
import {
    buildCardEditHash,
    buildGroupChatHash,
    buildLinkedEditorHash,
    cardEditTypeFor,
    buildOwnedCardsHash,
    buildResourceHash,
    buildSharedCardHash,
    isGroupChatHash,
    unstampedContentRef,
    pageFromHash,
    pageHash,
    parseCardEditHash,
    parseLinkedEditorId,
    parseResourceEditHash,
    parseSharedCardToken,
} from './galleryLinks'

const WORKSPACE_ID = '0f1e2d3c-4b5a-4978-8a6b-5c4d3e2f1a0b'

const STATIC_PAGE_HASHES: Array<[PageType, string]> = [
    ['chatroom', '#/chatroom'],
    ['active-adventures', '#/active-adventures'],
    ['community', '#/community'],
    ['assistant', '#/assistant'],
    ['admin-voices', '#/admin/voices'],
    ['admin-llm-profiles', '#/admin/llm-profiles'],
    ['admin-image-profiles', '#/admin/image-profiles'],
    ['admin-credit-codes', '#/admin/credit-codes'],
    ['admin-accounts', '#/admin/accounts'],
    ['admin-moderation', '#/admin/moderation'],
    ['about', '#/about'],
    ['contact', '#/contact'],
    ['privacy', '#/privacy'],
    ['disclaimer', '#/disclaimer'],
    ['terms', '#/terms'],
]

describe('galleryLinks static page routes', () => {
    it.each(STATIC_PAGE_HASHES)('maps %s to %s and back', (page, hash) => {
        expect(pageHash(page)).toBe(hash)
        expect(pageFromHash(hash)).toBe(page)
    })
})

describe('galleryLinks card browsing routes', () => {
    it('builds the Library link for one card type, revealing a card when asked', () => {
        expect(buildOwnedCardsHash('character')).toBe('#/library?card_type=character&character_role=character')
        expect(buildOwnedCardsHash('persona', { cardId: 'p1' })).toBe('#/library?card_type=character&character_role=persona&reveal=character%3Ap1')
        expect(buildOwnedCardsHash('adventure', { cardId: 't1', workspaceId: WORKSPACE_ID }))
            .toBe(`#/library?workspace=${WORKSPACE_ID}&card_type=adventure_template&reveal=adventure_template%3At1`)
    })

    it('recognizes the Chatroom group chooser, stamped or not', () => {
        expect(buildGroupChatHash()).toBe('#/chatroom?mode=group-chat')
        expect(isGroupChatHash(buildGroupChatHash())).toBe(true)
        expect(isGroupChatHash(`#/chatroom?workspace=${WORKSPACE_ID}&mode=group-chat`)).toBe(true)
        expect(isGroupChatHash('#/chatroom')).toBe(false)
        expect(isGroupChatHash('#/library?mode=group-chat')).toBe(false)
    })

    it('names the card a Library reveal points at, so its workspace can be looked up', () => {
        expect(unstampedContentRef('library', buildOwnedCardsHash('persona', { cardId: 'p1' }))).toEqual({ kind: 'card', id: 'p1', card_type: 'character' })
        expect(unstampedContentRef('library', buildOwnedCardsHash('adventure', { cardId: 't1' }))).toEqual({ kind: 'card', id: 't1', card_type: 'adventure_template' })
        expect(unstampedContentRef('library', buildOwnedCardsHash('world'))).toBeNull()
    })

    it('builds and parses unlisted shared card tokens', () => {
        const hash = buildSharedCardHash('token/with spaces')

        expect(hash).toBe('#/shared/token%2Fwith%20spaces')
        expect(parseSharedCardToken(hash)).toBe('token/with spaces')
        expect(pageFromHash(hash)).toBe('shared-card')
    })
})

describe('galleryLinks card-editor routes', () => {
    it('builds and parses a bare card-edit hash', () => {
        const hash = buildCardEditHash('character', 'char-1')
        expect(hash).toBe('#/character?card=char-1')
        expect(parseCardEditHash(hash)).toEqual({
            page: 'character',
            cardType: 'character',
            cardId: 'char-1',
            version: undefined,
        })
        // The page still resolves to the bare creator page.
        expect(pageFromHash(hash)).toBe('character')
    })

    it('round-trips the version selector (draft / latest / number)', () => {
        for (const [version, raw] of [['draft', 'draft'], ['latest', 'latest'], [7, '7']] as const) {
            const hash = buildCardEditHash('world', 'w-1', version)
            expect(hash).toBe(`#/world?card=w-1&version=${raw}`)
            expect(parseCardEditHash(hash)).toMatchObject({ cardType: 'world', cardId: 'w-1', version })
        }
    })

    it('normalizes a bad version to undefined and ignores non-card-edit hashes', () => {
        expect(parseCardEditHash('#/item?card=i-1&version=garbage')?.version).toBeUndefined()
        expect(parseCardEditHash('#/item?card=i-1&version=0')?.version).toBeUndefined()
        // No `card` param → not a card-edit route (the bare create page).
        expect(parseCardEditHash('#/character')).toBeNull()
        // `#/character-chat` must not be mistaken for the character editor.
        expect(parseCardEditHash('#/character-chat?card=x')).toBeNull()
    })

    it('addresses an adventure template’s versions on the adventure editor link', () => {
        const hash = buildCardEditHash(cardEditTypeFor('adventure_template'), 'tpl-1', 3)
        expect(hash).toBe('#/adventure?card=tpl-1&version=3')
        expect(parseCardEditHash(hash)).toEqual({ page: 'adventure', cardType: 'adventure', cardId: 'tpl-1', version: 3 })
        // The same link still opens the template through the adventure editor's gate.
        expect(parseLinkedEditorId('adventure', hash)).toBe('tpl-1')
        expect(buildCardEditHash('adventure', 'tpl-1')).toBe(buildLinkedEditorHash('adventure', 'tpl-1'))
        expect(pageFromHash(hash)).toBe('adventure')
        expect(parseCardEditHash('#/adventure')).toBeNull()
    })

    it('keeps the bare creator page resolving to "character" (create mode)', () => {
        expect(pageFromHash('#/character')).toBe('character')
        expect(pageFromHash('#/character?card=char-1')).toBe('character')
    })
})

describe('galleryLinks resource deep-links', () => {
    it('builds and parses an existing-resource hash', () => {
        const hash = buildResourceHash('res-1')
        expect(hash).toBe('#/gallery/resources?resource=res-1')
        expect(parseResourceEditHash(hash)).toEqual({
            page: 'gallery-resources',
            resourceId: 'res-1',
            createType: undefined,
        })
        // The page still resolves to the bare resources gallery.
        expect(pageFromHash(hash)).toBe('gallery-resources')
    })

    it('carries the create file type only for the "new" form', () => {
        expect(buildResourceHash('new', 'md')).toBe('#/gallery/resources?resource=new&type=md')
        expect(parseResourceEditHash('#/gallery/resources?resource=new&type=md')).toEqual({
            page: 'gallery-resources',
            resourceId: 'new',
            createType: 'md',
        })
        // `type` is meaningless without `resource=new` and is not appended.
        expect(buildResourceHash('res-1', 'md')).toBe('#/gallery/resources?resource=res-1')
        // A bad `type` value normalizes away.
        expect(parseResourceEditHash('#/gallery/resources?resource=new&type=pdf')?.createType).toBeUndefined()
    })

    it('ignores non-resource hashes and the bare gallery (no resource param)', () => {
        expect(parseResourceEditHash('#/gallery/resources')).toBeNull()
        expect(parseResourceEditHash('#/gallery/lorebooks?resource=res-1')).toBeNull()
        // The bare resources gallery still resolves to its page.
        expect(pageFromHash('#/gallery/resources')).toBe('gallery-resources')
    })
})
