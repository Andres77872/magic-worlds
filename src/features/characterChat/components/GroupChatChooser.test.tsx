import { beforeEach as beforeEachGrantedFeatures } from 'vitest'
import { setAllTestFeatureFlags as grantFixtureFeatures } from '@/shared/hooks/testing/featureFlagTestUtils'
beforeEachGrantedFeatures(() => grantFixtureFeatures(true))
import { fireEvent, render, screen, waitFor, within } from '@testing-library/react'
import { beforeEach, describe, expect, it, vi } from 'vitest'
import type { ApiService } from '@/infrastructure/api'
import type { Character } from '@/shared'
import {
    createWorkspaceTestState,
    OTHER_WORKSPACE_ID,
    TEST_WORKSPACE_ID,
    testWorkspace,
    WorkspaceTestProvider,
    type WorkspaceTestState,
} from '@/shared/hooks/testing/workspaceTestUtils'
import { forgetLibraryCards } from '@/features/library/hooks/useLibraryCards'

const nav = vi.hoisted(() => ({ hash: '#/chatroom?mode=group-chat', setPage: vi.fn(), goBack: vi.fn() }))
const session = vi.hoisted(() => ({ accountKey: 'account-a' }))
const data = vi.hoisted(() => ({
    characters: [] as unknown[],
    startCharacterGroupChat: vi.fn(),
    ensurePlayCatalog: vi.fn(),
    setEditingCharacter: vi.fn(),
}))

vi.mock('@/app/hooks/usePlaylist', () => ({
    usePlaylist: () => ({ currentTrack: null, isPlaying: false, playNow: vi.fn(), enqueue: vi.fn(), isQueued: () => false }),
}))
vi.mock('@/app/hooks', () => ({
    useAuth: () => ({ isAuthenticated: true, openLoginModal: vi.fn(), accountKey: session.accountKey }),
    useNavigation: () => ({ currentHash: nav.hash, setPage: nav.setPage, goBack: nav.goBack }),
    useData: () => ({
        characters: data.characters,
        characterChats: [],
        startCharacterGroupChat: data.startCharacterGroupChat,
        ensurePlayCatalog: data.ensurePlayCatalog,
        setEditingCharacter: data.setEditingCharacter,
        loadData: vi.fn().mockResolvedValue(undefined),
        loadingState: { isLoading: false, error: null },
    }),
}))

import { ChatroomPage } from './ChatroomPage'

const listLibraryCards = vi.fn()
const api = { listLibraryCards } as unknown as ApiService

const PERSONAS = [
    { id: 'p1', name: 'Aria', stats: {}, role: 'persona', is_default_persona: true },
] as unknown as Character[]

function character(index: number, name = `Hero ${index}`) {
    return { card_type: 'character', card: { id: `c${index}`, name, race: 'Human', role: 'character', triggers: [] } }
}

const CAST = [character(1, 'Lyra'), character(2, 'Sable'), character(3, 'Dorn')]

/** A `GET /workspaces/{id}/cards` page. */
function page(items: unknown[], total = items.length, offset = 0) {
    return { items, total, limit: 24, offset }
}

let workspace: WorkspaceTestState

function tree() {
    return <WorkspaceTestProvider state={workspace}><ChatroomPage /></WorkspaceTestProvider>
}

async function openChooser() {
    const view = render(tree())
    await screen.findByText('Lyra')
    return view
}

const add = (name: string) => fireEvent.click(screen.getByRole('button', { name: `Add to group chat: ${name}` }))
const startButton = () => within(screen.getByTestId('group-chat-selection')).getByRole('button', { name: 'Start group chat' })

describe('Chatroom group chooser', () => {
    beforeEach(() => {
        vi.clearAllMocks()
        nav.hash = '#/chatroom?mode=group-chat'
        session.accountKey = 'account-a'
        data.characters = PERSONAS
        data.startCharacterGroupChat.mockResolvedValue(undefined)
        data.ensurePlayCatalog.mockResolvedValue(undefined)
        forgetLibraryCards(TEST_WORKSPACE_ID)
        forgetLibraryCards(OTHER_WORKSPACE_ID)
        listLibraryCards.mockResolvedValue(page(CAST))
        workspace = createWorkspaceTestState({ api })
        if (!globalThis.IntersectionObserver) {
            vi.stubGlobal('IntersectionObserver', class IntersectionObserver {
                observe() {}
                unobserve() {}
                disconnect() {}
            })
        }
    })

    it('replaces the chat list and lists only the workspace\'s character cards', async () => {
        await openChooser()

        expect(screen.getByTestId('group-chat-chooser')).toBeInTheDocument()
        expect(screen.queryByTestId('chatroom-page')).not.toBeInTheDocument()
        // Characters only: personas speak for the user and are chosen afterwards.
        expect(listLibraryCards).toHaveBeenCalledWith(
            TEST_WORKSPACE_ID,
            { card_type: 'character', character_role: 'character', limit: 24, offset: 0 },
            expect.objectContaining({ signal: expect.anything() }),
        )
        expect(screen.getByText('0 selected for group chat')).toBeInTheDocument()
        expect(startButton()).toBeDisabled()
    })

    it('starts a group chat with the chosen characters and persona', async () => {
        await openChooser()

        add('Lyra')
        expect(startButton()).toBeDisabled()
        add('Sable')
        expect(screen.getByText('2 selected for group chat')).toBeInTheDocument()

        fireEvent.click(startButton())
        const dialog = await screen.findByRole('dialog', { name: 'Choose your persona' })
        // The picker reads personas from the whole character catalog, again as it opens.
        expect(data.ensurePlayCatalog).toHaveBeenCalledWith('characters', { fresh: true })
        fireEvent.click(within(dialog).getByRole('button', { name: 'Start group chat' }))

        await waitFor(() => expect(data.startCharacterGroupChat).toHaveBeenCalledWith(
            [expect.objectContaining({ id: 'c1' }), expect.objectContaining({ id: 'c2' })],
            expect.objectContaining({ id: 'p1' }),
        ))
        await waitFor(() => expect(nav.setPage).toHaveBeenCalledWith('character-chat'))
    })

    it('lets a chosen character be taken out again, from its card or from the selection', async () => {
        await openChooser()

        add('Lyra')
        add('Sable')
        // Each chosen card carries a pressed "Selected" button; the first is Lyra's.
        fireEvent.click(screen.getAllByRole('button', { name: 'Selected', pressed: true })[0])
        expect(screen.getByText('1 selected for group chat')).toBeInTheDocument()
        expect(screen.getByRole('button', { name: 'Add to group chat: Lyra' })).toBeInTheDocument()

        const selection = screen.getByTestId('group-chat-selection')
        fireEvent.click(within(selection).getByRole('button', { name: /^Remove from group chat: / }))
        expect(screen.getByText('0 selected for group chat')).toBeInTheDocument()
        expect(startButton()).toBeDisabled()
    })

    it('stops at six characters and says why', async () => {
        listLibraryCards.mockResolvedValue(page(Array.from({ length: 7 }, (_, index) => character(index + 1))))
        render(tree())
        await screen.findByText('Hero 1')

        for (let index = 1; index <= 6; index += 1) add(`Hero ${index}`)
        expect(screen.getByText('6 selected for group chat')).toBeInTheDocument()

        add('Hero 7')
        expect(await screen.findByText('Group chat is full')).toBeInTheDocument()
        expect(screen.getByText('Choose up to 6 characters.')).toBeInTheDocument()
        expect(screen.getByText('6 selected for group chat')).toBeInTheDocument()
        expect(screen.getByRole('button', { name: 'Add to group chat: Hero 7' })).toBeInTheDocument()
    })

    it('keeps the selection while searching and paging', async () => {
        const first = Array.from({ length: 24 }, (_, index) => character(index + 1))
        listLibraryCards.mockImplementation(async (_workspaceId: string, query: { q?: string; offset?: number }) => {
            if (query.q === 'sab') return page([character(40, 'Sable')])
            if (query.offset === 24) return page([character(25)], 25, 24)
            return page(first, 25)
        })
        render(tree())
        await screen.findByText('Hero 1')
        add('Hero 1')

        // Another page of the same list.
        fireEvent.click(screen.getByRole('button', { name: 'Load more cards' }))
        await screen.findByText('Hero 25')
        add('Hero 25')
        expect(screen.getByText('2 selected for group chat')).toBeInTheDocument()

        fireEvent.change(screen.getByTestId('group-chat-search-input'), { target: { value: 'sab' } })
        await screen.findByText('Sable')
        expect(listLibraryCards).toHaveBeenLastCalledWith(
            TEST_WORKSPACE_ID,
            { card_type: 'character', character_role: 'character', q: 'sab', limit: 24, offset: 0 },
            expect.anything(),
        )
        // Hero 1 is not in these results, and is still chosen.
        expect(screen.queryByText('Hero 2')).not.toBeInTheDocument()
        expect(screen.getByRole('button', { name: 'Remove from group chat: Hero 1' })).toBeInTheDocument()
        expect(screen.getByText('2 selected for group chat')).toBeInTheDocument()
        add('Sable')

        fireEvent.click(startButton())
        const dialog = await screen.findByRole('dialog', { name: 'Choose your persona' })
        fireEvent.click(within(dialog).getByRole('button', { name: 'Start group chat' }))
        await waitFor(() => expect(data.startCharacterGroupChat).toHaveBeenCalledWith(
            [expect.objectContaining({ id: 'c1' }), expect.objectContaining({ id: 'c25' }), expect.objectContaining({ id: 'c40' })],
            expect.objectContaining({ id: 'p1' }),
        ))
    })

    it('drops the selection when the workspace changes', async () => {
        const view = await openChooser()
        add('Lyra')
        add('Sable')
        expect(screen.getByText('2 selected for group chat')).toBeInTheDocument()

        listLibraryCards.mockResolvedValue(page([character(9, 'Mira'), character(10, 'Oren')]))
        workspace.switchTo(OTHER_WORKSPACE_ID)
        view.rerender(tree())

        expect(await screen.findByText('Mira')).toBeInTheDocument()
        expect(screen.getByText('0 selected for group chat')).toBeInTheDocument()
        expect(startButton()).toBeDisabled()
        expect(listLibraryCards).toHaveBeenLastCalledWith(OTHER_WORKSPACE_ID, expect.anything(), expect.anything())
    })

    it('drops the selection when another account takes over the tab', async () => {
        const view = await openChooser()
        add('Lyra')
        add('Sable')

        session.accountKey = 'account-b'
        view.rerender(tree())

        expect(screen.getByText('0 selected for group chat')).toBeInTheDocument()
        expect(startButton()).toBeDisabled()
    })

    it('keeps the picker open and reports a start that failed', async () => {
        data.startCharacterGroupChat.mockRejectedValueOnce(new Error('Chat service down'))
        await openChooser()
        add('Lyra')
        add('Sable')

        fireEvent.click(startButton())
        const dialog = await screen.findByRole('dialog', { name: 'Choose your persona' })
        fireEvent.click(within(dialog).getByRole('button', { name: 'Start group chat' }))

        expect(await within(dialog).findByRole('alert')).toHaveTextContent('Chat service down')
        expect(nav.setPage).not.toHaveBeenCalledWith('character-chat')
        expect(screen.getByText('2 selected for group chat')).toBeInTheDocument()
    })

    it('offers nothing to choose in an archived workspace', async () => {
        workspace = createWorkspaceTestState({
            api,
            workspaces: [testWorkspace(TEST_WORKSPACE_ID, 'Main library', { archived_at: '2026-10-10T00:00:00Z' })],
        })
        render(tree())

        expect(await screen.findByText('This workspace is archived. Restore it to create or edit content.')).toBeInTheDocument()
        expect(listLibraryCards).not.toHaveBeenCalled()
        expect(screen.queryByRole('button', { name: 'Start group chat' })).not.toBeInTheDocument()
    })

    it('goes back to where the user came from on Cancel', async () => {
        await openChooser()
        fireEvent.click(screen.getByRole('button', { name: 'Cancel' }))
        expect(nav.goBack).toHaveBeenCalledWith('chatroom')
    })
})
