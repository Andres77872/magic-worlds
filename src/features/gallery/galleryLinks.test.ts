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
    legacyContentRef,
    legacyGalleryRoute,
    pageFromHash,
    pageHash,
    parseCardEditHash,
    parseGalleryHash,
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

describe('galleryLinks retired type-gallery links', () => {
    it('reads the type, card, mode and view an old link named', () => {
        expect(parseGalleryHash('#/gallery/characters?card=c99')).toEqual({
            type: 'character',
            cardId: 'c99',
            mode: undefined,
            view: undefined,
        })
        expect(parseGalleryHash('#/gallery/characters?mode=group-chat')?.mode).toBe('group-chat')
        expect(parseGalleryHash('#/gallery/worlds?view=public')?.view).toBe('public')
    })

    it('opens an owned type link in the Library with that type filter and the card revealed', () => {
        expect(legacyGalleryRoute('#/gallery/worlds')).toEqual({ page: 'library', hash: '#/library?card_type=world' })
        expect(legacyGalleryRoute('#/gallery/characters?card=c99')).toEqual({
            page: 'library',
            hash: '#/library?card_type=character&character_role=character&reveal=character%3Ac99',
        })
        // A persona is a character card: the role filter is what keeps it a persona link.
        expect(legacyGalleryRoute('#/gallery/personas?card=p1')).toEqual({
            page: 'library',
            hash: '#/library?card_type=character&character_role=persona&reveal=character%3Ap1',
        })
        expect(legacyGalleryRoute('#/gallery/adventures?card=tpl_1')?.hash)
            .toBe('#/library?card_type=adventure_template&reveal=adventure_template%3Atpl_1')
    })

    it('keeps the workspace an owned link already carried', () => {
        expect(legacyGalleryRoute(`#/gallery/items?workspace=${WORKSPACE_ID}&card=i1`)).toEqual({
            page: 'library',
            hash: `#/library?workspace=${WORKSPACE_ID}&card_type=item&reveal=item%3Ai1`,
        })
    })

    it('opens a public link in Community, previewing the linked card', () => {
        expect(legacyGalleryRoute('#/gallery/worlds?view=public')).toEqual({ page: 'community', hash: '#/community?card_type=world' })
        expect(legacyGalleryRoute('#/gallery/personas?view=public&card=p1')).toEqual({
            page: 'community',
            hash: '#/community?card_type=character&character_role=persona&card=character%3Ap1',
        })
        // Public cards are not workspace content: the stamp is dropped.
        expect(legacyGalleryRoute(`#/gallery/worlds?workspace=${WORKSPACE_ID}&view=public`)?.hash).toBe('#/community?card_type=world')
    })

    it('opens the character group mode in the Chatroom chooser', () => {
        expect(legacyGalleryRoute('#/gallery/characters?mode=group-chat')).toEqual({ page: 'chatroom', hash: '#/chatroom?mode=group-chat' })
        expect(legacyGalleryRoute(`#/gallery/characters?workspace=${WORKSPACE_ID}&mode=group-chat`)?.hash)
            .toBe(`#/chatroom?workspace=${WORKSPACE_ID}&mode=group-chat`)
        // Only characters had a group mode; on another type the parameter meant nothing.
        expect(legacyGalleryRoute('#/gallery/worlds?mode=group-chat')).toEqual({ page: 'library', hash: '#/library?card_type=world' })
    })

    it('lets the public view win when a link names both modes', () => {
        expect(legacyGalleryRoute('#/gallery/characters?view=public&mode=group-chat')).toEqual({
            page: 'community',
            hash: '#/community?card_type=character&character_role=character',
        })
    })

    it('leaves every other hash alone, including an unknown gallery type', () => {
        for (const hash of ['#/gallery/assets', '#/gallery/lorebooks', '#/gallery/stories', '#/library', '#/community', '#/chatroom']) {
            expect(legacyGalleryRoute(hash)).toBeNull()
        }
    })

    it('resolves an old link to the page it opens now', () => {
        expect(pageFromHash('#/gallery/characters?card=c99')).toBe('library')
        expect(pageFromHash('#/gallery/characters?view=public')).toBe('community')
        expect(pageFromHash('#/gallery/characters?mode=group-chat')).toBe('chatroom')
        expect(pageFromHash('#/gallery/lorebooks')).toBe('gallery-lorebooks')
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
        expect(legacyContentRef('library', buildOwnedCardsHash('persona', { cardId: 'p1' }))).toEqual({ kind: 'card', id: 'p1', card_type: 'character' })
        expect(legacyContentRef('library', buildOwnedCardsHash('adventure', { cardId: 't1' }))).toEqual({ kind: 'card', id: 't1', card_type: 'adventure_template' })
        expect(legacyContentRef('library', buildOwnedCardsHash('world'))).toBeNull()
    })

    it('builds and parses unlisted shared card tokens', () => {
        const hash = buildSharedCardHash('token/with spaces')

        expect(hash).toBe('#/shared/token%2Fwith%20spaces')
        expect(parseSharedCardToken(hash)).toBe('token/with spaces')
        expect(pageFromHash(hash)).toBe('shared-card')
    })

    it('does not resolve the removed assets hub route', () => {
        expect(parseGalleryHash('#/gallery/assets')).toBeNull()
        expect(pageFromHash('#/gallery/assets')).toBeNull()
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
        expect(parseCardEditHash('#/gallery/characters?card=c1')).toBeNull()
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
        expect(parseResourceEditHash('#/gallery/characters?resource=res-1')).toBeNull()
        expect(parseResourceEditHash('#/gallery/lorebooks?resource=res-1')).toBeNull()
        // The bare resources gallery still resolves to its page.
        expect(pageFromHash('#/gallery/resources')).toBe('gallery-resources')
    })
})
