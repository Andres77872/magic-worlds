import { setTestFeatureFlags, setAllTestFeatureFlags } from '@/shared/hooks/testing/featureFlagTestUtils'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { OTHER_WORKSPACE_ID, TEST_WORKSPACE_ID, testWorkspace } from '@/shared/hooks/testing/workspaceTestUtils'
import {
    normalizeRoute,
    preferredLandingPage,
    readNavigationStamp,
    stampedHistoryState,
    stampWorkspaceHash,
    switchDestination,
    NAV_STATE_KEY,
} from './workspaceRouting'

const other = testWorkspace(OTHER_WORKSPACE_ID, 'Novel A', { preferred_use: 'writing' })

describe('workspace routing helpers', () => {
    beforeEach(() => setAllTestFeatureFlags(true))
    afterEach(() => vi.unstubAllEnvs())

    it('names the route an old type-gallery link opens, regardless of the account permissions', () => {
        // Access is judged afterwards, on the route this returns (`isRouteFeatureEnabled`).
        setAllTestFeatureFlags(false)
        expect(normalizeRoute('library', '#/gallery/characters?card=abc')).toEqual({
            page: 'library', hash: '#/library?card_type=character&character_role=character&reveal=character%3Aabc',
        })
        expect(normalizeRoute('library', '#/gallery/adventures?card=tpl_1')).toEqual({
            page: 'library', hash: '#/library?card_type=adventure_template&reveal=adventure_template%3Atpl_1',
        })
        expect(normalizeRoute('community', '#/gallery/characters?view=public')).toEqual({
            page: 'community', hash: '#/community?card_type=character&character_role=character',
        })
        expect(normalizeRoute('chatroom', '#/gallery/characters?mode=group-chat')).toEqual({
            page: 'chatroom', hash: '#/chatroom?mode=group-chat',
        })
    })

    it('keeps the workspace an old owned link carried and leaves other routes unchanged', () => {
        expect(normalizeRoute('library', `#/gallery/personas?workspace=${OTHER_WORKSPACE_ID}`)).toEqual({
            page: 'library',
            hash: `#/library?workspace=${OTHER_WORKSPACE_ID}&card_type=character&character_role=persona`,
        })
        expect(normalizeRoute('gallery-stories', '#/gallery/stories')).toEqual({ page: 'gallery-stories', hash: '#/gallery/stories' })
        expect(normalizeRoute('library', '#/library?q=elf')).toEqual({ page: 'library', hash: '#/library?q=elf' })
    })

    it('stamps the workspace on content pages only, never over an existing one', () => {

        expect(stampWorkspaceHash('library', '#/library?q=elf', TEST_WORKSPACE_ID)).toBe(`#/library?workspace=${TEST_WORKSPACE_ID}&q=elf`)
        expect(stampWorkspaceHash('library', `#/library?workspace=${OTHER_WORKSPACE_ID}`, TEST_WORKSPACE_ID))
            .toBe(`#/library?workspace=${OTHER_WORKSPACE_ID}`)
        expect(stampWorkspaceHash('profile', '#/profile', TEST_WORKSPACE_ID)).toBe('#/profile')
    })

    it('lands a switch on list pages in place, records on the preferred page, account pages stay', () => {

        setTestFeatureFlags({ novels: true })
        expect(switchDestination('library', other)).toEqual({ page: 'library', hash: `#/library?workspace=${OTHER_WORKSPACE_ID}` })
        expect(switchDestination('character', other)?.page).toBe(preferredLandingPage(other))
        expect(switchDestination('profile', other)).toBeNull()
        expect(preferredLandingPage(testWorkspace(OTHER_WORKSPACE_ID, 'Play', { preferred_use: 'roleplay' }))).toBe('active-adventures')
        expect(preferredLandingPage(testWorkspace(OTHER_WORKSPACE_ID, 'Sandbox', { preferred_use: 'sandbox' }))).toBe('library')
    })

    it('reads and writes only its own namespaced history state', () => {
        const stamp = { id: 'a', index: 3, workspaceId: TEST_WORKSPACE_ID, hash: '#/library' }
        const state = stampedHistoryState({ other: 1 }, stamp, true)
        expect(state).toEqual({ other: 1, [NAV_STATE_KEY]: stamp })
        expect(stampedHistoryState({ other: 1 }, stamp, false)).toEqual({ [NAV_STATE_KEY]: stamp })
        expect(readNavigationStamp(state)).toEqual(stamp)
        expect(readNavigationStamp({ [NAV_STATE_KEY]: { id: 'a', index: 1.5, hash: '#/' } })).toBeNull()
        expect(readNavigationStamp(null)).toBeNull()
    })
})
