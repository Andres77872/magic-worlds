import { describe, expect, it } from 'vitest'
import { buildCommunityHash, parseCommunityHash } from './communityUrl'

describe('community URLs', () => {
    it('reads the index, a type browse and a linked card', () => {
        expect(parseCommunityHash('#/community')).toEqual({ type: null, card: null })
        expect(parseCommunityHash('#/community?card_type=world')).toEqual({ type: 'world', card: null })
        expect(parseCommunityHash('#/community?card_type=character&character_role=persona&card=character%3Ap1')).toEqual({
            type: 'persona',
            card: { cardType: 'character', cardId: 'p1' },
        })
        expect(parseCommunityHash('#/community?card=adventure_template:t1')).toEqual({
            type: null,
            card: { cardType: 'adventure_template', cardId: 't1' },
        })
    })

    it('writes one canonical hash per route, so history entries compare by string', () => {
        expect(buildCommunityHash()).toBe('#/community')
        expect(buildCommunityHash({ type: 'adventure' })).toBe('#/community?card_type=adventure_template')
        const route = { type: 'persona', card: { cardType: 'character', cardId: 'p1' } } as const
        expect(parseCommunityHash(buildCommunityHash(route))).toEqual(route)
    })

    it('ignores a type or card it does not know instead of guessing', () => {
        expect(parseCommunityHash('#/community?card_type=lorebook')).toEqual({ type: null, card: null })
        expect(parseCommunityHash('#/community?card=lorebook:l1')).toEqual({ type: null, card: null })
        expect(parseCommunityHash('#/community?card=character:')).toEqual({ type: null, card: null })
        expect(parseCommunityHash('#/community?card=p1')).toEqual({ type: null, card: null })
    })

    it('is not the route of any other page', () => {
        expect(parseCommunityHash('#/library?card_type=world')).toBeNull()
        expect(parseCommunityHash('#/community/extra')).toBeNull()
    })
})
