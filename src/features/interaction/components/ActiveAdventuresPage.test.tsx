import { fireEvent, render, screen, within } from '@testing-library/react'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import type { Adventure, Character, World } from '@/shared'
import { ActiveAdventuresPage } from './ActiveAdventuresPage'
import { createWorkspaceTestState, TEST_WORKSPACE_ID, testWorkspace, WorkspaceTestProvider } from '@/shared/hooks/testing/workspaceTestUtils'

const setPage = vi.fn()
const openLoginModal = vi.fn()
const editInProgress = vi.fn()
const deleteInProgress = vi.fn().mockResolvedValue(undefined)
const loadData = vi.fn().mockResolvedValue(undefined)
let adventuresPending = false
let authed = true
let currentHash = '#/active-adventures'
let inProgressAdventures: Adventure[] = []

const PERSONA = { id: 'p1', name: 'Aria', stats: {}, role: 'persona' } as Character
const WORLDS = [
    { id: 'w1', name: 'Eldergrove', type: 'forest', details: {} },
    { id: 'w2', name: 'Frostglass', type: 'city', details: {} },
] as World[]

const ADVENTURES: Adventure[] = [
    {
        id: 'a1',
        scenario: 'Lost Keep',
        persona: PERSONA,
        world: WORLDS[0],
        turns: [{ id: 't1', type: 'ai', content: 'The gate burns with quiet light.', timestamp: '' }],
        status: 'in-progress',
        updatedAt: '2026-06-12 09:00:00',
    },
    {
        id: 'a2',
        scenario: 'Sunken Gate',
        persona: PERSONA,
        world: WORLDS[1],
        turns: [{ id: 't2', type: 'user', content: 'I cross the bridge.', timestamp: '' }],
        status: 'in-progress',
        updatedAt: '2026-06-11 09:00:00',
    },
] as Adventure[]

vi.mock('@/app/hooks', () => ({
    useAuth: () => ({ isAuthenticated: authed, openLoginModal }),
    useNavigation: () => ({ currentHash, setPage }),
    useData: () => ({
        inProgressAdventures,
        adventuresPending,
        editInProgress,
        deleteInProgress,
        ensurePlayCatalog: vi.fn().mockResolvedValue(undefined),
        loadData,
        loadingState: { isLoading: false },
    }),
}))

beforeEach(() => {
    authed = true
    adventuresPending = false
    currentHash = '#/active-adventures'
    inProgressAdventures = ADVENTURES
})

afterEach(() => {
    vi.clearAllMocks()
})

describe('ActiveAdventuresPage', () => {
    it('renders active adventures and resumes the selected session', () => {
        render(<ActiveAdventuresPage />)

        expect(screen.getByTestId('active-adventures-page')).toBeInTheDocument()
        expect(screen.getByText('Lost Keep')).toBeInTheDocument()
        expect(screen.getByText('Sunken Gate')).toBeInTheDocument()
        expect(loadData).toHaveBeenCalledWith({ silent: true, entryPage: 'active-adventures' })

        fireEvent.click(screen.getByRole('button', { name: 'Continue the tale: Lost Keep' }))

        expect(editInProgress).toHaveBeenCalledWith(ADVENTURES[0])
        expect(setPage).toHaveBeenCalledWith('interaction')
    })

    it('waits for the current workspace before showing a list or opening a linked adventure', () => {
        currentHash = `#/active-adventures?workspace=${TEST_WORKSPACE_ID}&session=42`
        adventuresPending = true
        inProgressAdventures = [{ ...ADVENTURES[0], id: '42' }]
        const { rerender } = render(<ActiveAdventuresPage />)
        expect(screen.queryByTestId('active-adventures-gallery')).not.toBeInTheDocument()
        expect(screen.queryByText('No active adventures yet')).not.toBeInTheDocument()
        expect(editInProgress).not.toHaveBeenCalled()
        inProgressAdventures = [{ ...ADVENTURES[1], id: '42' }]
        adventuresPending = false
        rerender(<ActiveAdventuresPage />)
        expect(editInProgress).toHaveBeenCalledExactlyOnceWith(inProgressAdventures[0])
    })

    it('opens the exact saved adventure linked in an assistant citation', () => {
        const linkedAdventure = { ...ADVENTURES[1], id: '42' }
        inProgressAdventures = [ADVENTURES[0], linkedAdventure]
        currentHash = `#/active-adventures?workspace=${TEST_WORKSPACE_ID}&session=42`
        render(<ActiveAdventuresPage />)
        expect(editInProgress).toHaveBeenCalledExactlyOnceWith(linkedAdventure)
        expect(setPage).toHaveBeenCalledWith('interaction', { hash: currentHash, replace: true })
    })

    it('filters adventures by query and clears the search', () => {
        render(<ActiveAdventuresPage />)

        fireEvent.change(screen.getByLabelText('Search adventures'), { target: { value: 'frost' } })

        expect(screen.queryByText('Lost Keep')).not.toBeInTheDocument()
        expect(screen.getByText('Sunken Gate')).toBeInTheDocument()

        fireEvent.click(screen.getByRole('button', { name: 'Clear search' }))

        expect(screen.getByText('Lost Keep')).toBeInTheDocument()
    })

    it('deletes an adventure after confirmation', async () => {
        render(<ActiveAdventuresPage />)

        fireEvent.click(screen.getByRole('button', { name: 'Actions for Sunken Gate' }))
        fireEvent.click(await screen.findByRole('menuitem', { name: 'Delete' }))

        const dialog = screen.getByRole('dialog', { name: 'Delete adventure' })
        expect(within(dialog).getByText('Delete "Sunken Gate"? This cannot be undone.')).toBeInTheDocument()

        fireEvent.click(within(dialog).getByRole('button', { name: 'Delete' }))

        expect(deleteInProgress).toHaveBeenCalledWith(1)
    })

    it('opens the Library on adventures from the empty state', () => {
        inProgressAdventures = []

        render(<ActiveAdventuresPage />)

        expect(screen.getByText('No active adventures yet')).toBeInTheDocument()

        fireEvent.click(screen.getByRole('button', { name: 'Browse adventures' }))

        expect(setPage).toHaveBeenCalledWith('library', { hash: '#/library?card_type=adventure_template' })
    })

    it('renders signed-out visitors and keeps browse navigation open', () => {
        authed = false
        inProgressAdventures = []

        render(<ActiveAdventuresPage />)

        expect(screen.getByTestId('active-adventures-page')).toBeInTheDocument()
        expect(openLoginModal).not.toHaveBeenCalled()
        expect(setPage).not.toHaveBeenCalledWith('landing')

        fireEvent.click(screen.getByRole('button', { name: 'Browse adventures' }))
        expect(setPage).toHaveBeenCalledWith('library', { hash: '#/library?card_type=adventure_template' })
        expect(openLoginModal).not.toHaveBeenCalled()
    })
})

describe('ActiveAdventuresPage in an archived workspace (Workspace R1)', () => {
    it('keeps adventures resumable for reading but offers no delete', () => {
        const workspace = createWorkspaceTestState({
            workspaces: [testWorkspace(TEST_WORKSPACE_ID, 'Main library', { archived_at: '2026-10-10T00:00:00Z' })],
        })
        render(<WorkspaceTestProvider state={workspace}><ActiveAdventuresPage /></WorkspaceTestProvider>)

        expect(screen.queryByRole('button', { name: 'Actions for Sunken Gate' })).not.toBeInTheDocument()
        expect(screen.queryByRole('menuitem', { name: 'Delete' })).not.toBeInTheDocument()

        fireEvent.click(screen.getByRole('button', { name: 'Continue the tale: Lost Keep' }))
        expect(editInProgress).toHaveBeenCalledWith(ADVENTURES[0])
        expect(deleteInProgress).not.toHaveBeenCalled()
    })
})
