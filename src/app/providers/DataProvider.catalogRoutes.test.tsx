import { useContext, type ContextType, type ReactNode } from 'react'
import { act, renderHook, waitFor } from '@testing-library/react'
import { beforeEach, expect, it, vi } from 'vitest'
import type { PageType as Page } from '@/shared'
import { setAllTestFeatureFlags, setTestFeatureFlags } from '@/shared/hooks/testing/featureFlagTestUtils'
import { featureFlagRuntime } from '@/shared/featureFlagRuntime'
import { TEST_WORKSPACE_ID } from '@/shared/hooks/testing/workspaceTestUtils'
import { testAuthValue } from '@/test-utils/authSession'

const session = vi.hoisted(() => ({
    userHash: 'catalog-owner', accountKey: 'catalog-owner', authEpoch: 1,
    workspaceId: '0f1e2d3c-4b5a-4978-8a6b-5c4d3e2f1a0b', workspaceEpoch: 1, ready: true,
}))
const api = vi.hoisted(() => ({
    getPlayCounts: vi.fn(),
    getCharacters: vi.fn(), getWorlds: vi.fn(), getItems: vi.fn(), getAdventureTemplates: vi.fn(),
    getAdventureSessions: vi.fn(), getCharacterChats: vi.fn(), getLorebooks: vi.fn(), getStories: vi.fn(),
}))
vi.mock('../hooks/useAuth', () => ({ useAuth: () => testAuthValue(session) }))
vi.mock('../hooks/useWorkspace', () => ({
    useWorkspace: () => ({ status: session.ready ? 'ready' : 'loading', selectedWorkspaceId: session.ready ? session.workspaceId : null, workspaceEpoch: session.workspaceEpoch, api }),
}))
vi.mock('../hooks/usePageFocus', () => ({ usePageFocus: () => true, isPageFocused: () => true }))
vi.mock('@/infrastructure', async (importOriginal) => ({
    ...await importOriginal<typeof import('@/infrastructure')>(), apiService: api,
}))

import { DataContext, DataProvider } from './DataProvider'
import { NavigationContext } from './NavigationProvider'

type Navigation = NonNullable<ContextType<typeof NavigationContext>>
let currentPage: Page = 'landing'
function Wrapper({ children }: { children: ReactNode }) {
    const navigation: Navigation = {
        currentPage, currentHash: `#/${currentPage}`, setPage: vi.fn(), goBack: vi.fn(),
        cardEdit: null, resourceEdit: null, replaceHash: vi.fn(), registerNavigationInterceptor: () => () => {},
    }
    return <NavigationContext.Provider value={navigation}><DataProvider>{children}</DataProvider></NavigationContext.Provider>
}
const mount = () => renderHook(() => useContext(DataContext)!, { wrapper: Wrapper })
type View = ReturnType<typeof mount>

const card = (prefix: string, index: number, extra: Record<string, unknown> = {}) => ({ id: `${prefix}${index}`, name: `${prefix} ${index}`, ...extra })
const rows = (prefix: string, count: number, extra: Record<string, unknown> = {}) => Array.from({ length: count }, (_, index) => card(prefix, index, extra))
const chat = (id: number) => ({
    chat_id: id, kind: 'character', character_ids: ['c0'], title: `Chat ${id}`,
    organization: { workspace_id: TEST_WORKSPACE_ID }, created_at: '2026-10-18T00:00:00Z', updated_at: '2026-10-18T00:00:00Z',
})
const loadCalls = () => Object.fromEntries(Object.entries(api).map(([name, method]) => [name, method.mock.calls.length]))

async function openOn(page: Page): Promise<View> {
    currentPage = page
    const view = mount()
    await waitFor(() => {
        expect(view.result.current.isLoading).toBe(false)
        expect(view.result.current.characterChats.length).toBeGreaterThan(0)
    })
    return view
}
async function goTo(view: View, page: Page) {
    currentPage = page
    await act(async () => { view.rerender() })
}

beforeEach(() => {
    vi.resetAllMocks()
    localStorage.clear()
    setAllTestFeatureFlags(true)
    Object.assign(session, { workspaceId: TEST_WORKSPACE_ID, workspaceEpoch: 1, ready: true })
    api.getPlayCounts.mockResolvedValue({ worlds: 30, items: 0, chats: 30, adventures: 0, novels: 0, lorebooks: 0 })
    // The landing page reads the first 24 of each list; a full page means more exist.
    api.getCharacters.mockImplementation(async (skip: number, limit: number, _search?: string, role?: string) =>
        role ? rows(role === 'persona' ? 'p' : 'c', limit, { role }) : rows('c', skip === 0 ? 30 : 0, { role: 'character' }))
    api.getWorlds.mockImplementation(async (_skip: number, limit: number) => rows('w', Math.min(limit, 30)))
    for (const method of [api.getItems, api.getAdventureTemplates, api.getLorebooks, api.getStories]) method.mockResolvedValue([])
    api.getAdventureSessions.mockResolvedValue([])
    api.getCharacterChats.mockImplementation(async (skip?: number, limit?: number) =>
        limit === undefined ? Array.from({ length: 30 }, (_, index) => chat(index + 1)) : Array.from({ length: limit }, (_, index) => chat((skip ?? 0) + index + 1)))
})

it('fetches the room list once when Chara Studio follows a direct character chat link', async () => {
    currentPage = 'character-chat'
    const view = mount()
    await waitFor(() => expect(view.result.current.isLoading).toBe(false))
    expect(api.getCharacterChats).not.toHaveBeenCalled()
    await goTo(view, 'chara-studio')
    await act(async () => { await view.result.current.ensurePlayCatalog('chats') })
    expect(view.result.current.characterChats).toHaveLength(30)
    await act(async () => { await view.result.current.ensurePlayCatalog('chats') })
    expect(api.getCharacterChats).toHaveBeenCalledExactlyOnceWith()
})

const sessionRow = (id: number) => ({
    adventure_id: id, template_snapshot: { schema_version: 2, source: 'resolved_library_clone',
        template_card_id: 'tmpl', template: { id: 'tmpl', name: 'Gate', description: 'Island', characters: [], world: [] } },
})

it.each(['permissions', 'workspace'])('opens started adventures once when %s arrive last', async last => {
    currentPage = 'active-adventures'
    session.ready = false
    featureFlagRuntime.invalidate()
    api.getAdventureSessions.mockResolvedValue([sessionRow(42)])
    const view = mount()
    async function commit(part: string) {
        await act(async () => {
            if (part === 'permissions') setTestFeatureFlags({ adventures: true })
            else session.ready = true
            view.rerender()
        })
    }
    await commit(last === 'permissions' ? 'workspace' : 'permissions')
    expect(api.getAdventureSessions).not.toHaveBeenCalled()
    expect(view.result.current.isLoading).toBe(true)
    await commit(last)
    await waitFor(() => expect(view.result.current.inProgressAdventures[0]?.id).toBe('42'))
    await act(async () => { await view.result.current.loadData({ silent: true, entryPage: 'active-adventures' }) })
    await act(async () => { setTestFeatureFlags({ adventures: true }) })
    expect(api.getAdventureSessions).toHaveBeenCalledExactlyOnceWith(0, 24)
})

it('does not treat a denied list as loaded or accept a response from the last workspace', async () => {
    currentPage = 'active-adventures'
    setTestFeatureFlags({ adventures: false })
    let finishEarlier!: (rows: ReturnType<typeof sessionRow>[]) => void
    const earlier = new Promise<ReturnType<typeof sessionRow>[]>(resolve => { finishEarlier = resolve })
    api.getAdventureSessions.mockReturnValueOnce(earlier).mockResolvedValue([sessionRow(2)])
    const view = mount()
    await act(async () => { await view.result.current.loadData({ silent: true, entryPage: 'active-adventures' }) })
    expect(api.getAdventureSessions).not.toHaveBeenCalled()
    await act(async () => { setTestFeatureFlags({ adventures: true }) })
    expect(api.getAdventureSessions).toHaveBeenCalledTimes(1)
    session.workspaceId = '0f1e2d3c-4b5a-4978-8a6b-5c4d3e2f1a0c'
    session.workspaceEpoch++
    await act(async () => { view.rerender() })
    await waitFor(() => expect(view.result.current.inProgressAdventures[0]?.id).toBe('2'))
    await act(async () => { finishEarlier([sessionRow(1)]) })
    expect(view.result.current.inProgressAdventures.map(row => row.id)).toEqual(['2'])
    expect(api.getAdventureSessions).toHaveBeenCalledTimes(2)
})

it('opens the library with every character and reads no other list', async () => {
    const view = await openOn('landing')
    const before = loadCalls()
    await goTo(view, 'library')
    await waitFor(() => expect(view.result.current.characters).toHaveLength(30))
    expect(api.getCharacters).toHaveBeenLastCalledWith(0, 100)
    expect({ ...loadCalls(), getCharacters: 0 }).toEqual({ ...before, getCharacters: 0 })
})

it('reads the complete character list again only for a picker that asks for a fresh one', async () => {
    const view = await openOn('landing')
    await goTo(view, 'library')
    await waitFor(() => expect(view.result.current.characters).toHaveLength(30))
    // A connected app saves a persona after this tab read the whole list.
    api.getCharacters.mockImplementation(async (skip: number) =>
        skip === 0 ? [...rows('c', 30, { role: 'character' }), card('p', 0, { role: 'persona' })] : [])

    await act(async () => { await view.result.current.ensurePlayCatalog('characters') })
    expect(view.result.current.characters).toHaveLength(30)

    await act(async () => { await view.result.current.ensurePlayCatalog('characters', { fresh: true }) })
    expect(view.result.current.characters.map(character => character.id)).toContain('p0')
})

it('keeps the character list it holds when reading it again fails', async () => {
    const view = await openOn('landing')
    await goTo(view, 'library')
    await waitFor(() => expect(view.result.current.characters).toHaveLength(30))
    api.getCharacters.mockRejectedValue(new Error('offline'))
    const warn = vi.spyOn(console, 'warn').mockImplementation(() => {})

    await act(async () => { await view.result.current.ensurePlayCatalog('characters', { fresh: true }) })
    expect(view.result.current.characters).toHaveLength(30)
    expect(view.result.current.loadingState.error).toBeUndefined()
    warn.mockRestore()
})

it('reads every card list once for a page that needs them, and play paging does not read them again', async () => {
    const view = await openOn('landing')
    expect(view.result.current.worlds).toHaveLength(24)
    const landing = loadCalls()
    await goTo(view, 'gallery-media')
    await waitFor(() => expect(view.result.current.worlds).toHaveLength(30))
    expect(api.getWorlds).toHaveBeenLastCalledWith(0, 100)
    expect(api.getAdventureSessions).toHaveBeenCalledTimes(landing.getAdventureSessions)
    expect(api.getCharacterChats).toHaveBeenCalledTimes(landing.getCharacterChats)
    expect(view.result.current.playCounts).toMatchObject({ worlds: 30 })

    await goTo(view, 'chatroom')
    await act(async () => { await view.result.current.loadData({ silent: true, nextPage: 'chatroom' }) })
    const afterChatroom = loadCalls()
    await goTo(view, 'assistant')
    await goTo(view, 'adventure')
    expect(loadCalls()).toEqual(afterChatroom)
    expect(view.result.current.worlds).toHaveLength(30)
})

it('completes the chats for Calls without reading the cards or the adventures', async () => {
    const view = await openOn('chatroom')
    expect(view.result.current.hasMoreChats).toBe(true)
    const before = loadCalls()
    await goTo(view, 'calls')
    await waitFor(() => expect(view.result.current.characterChats).toHaveLength(30))
    expect(api.getCharacterChats).toHaveBeenLastCalledWith()
    expect(view.result.current.hasMoreChats).toBe(false)
    expect(api.getWorlds).toHaveBeenCalledTimes(before.getWorlds)
    expect(api.getAdventureSessions).toHaveBeenCalledTimes(before.getAdventureSessions)

    const complete = loadCalls()
    await goTo(view, 'library')
    await goTo(view, 'calls')
    expect(api.getCharacterChats).toHaveBeenCalledTimes(complete.getCharacterChats)
})

it.each(['gallery-lorebooks', 'gallery-stories', 'world', 'item', 'lorebook', 'story', 'voice-studio'] as const)(
    'reads nothing more on %s, which loads its own records',
    async (page) => {
        const view = await openOn('landing')
        const before = loadCalls()
        await goTo(view, page)
        await act(async () => { await Promise.resolve() })
        expect(loadCalls()).toEqual(before)
    },
)
