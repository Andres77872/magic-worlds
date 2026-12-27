import { setTestFeatureFlags } from '@/shared/hooks/testing/featureFlagTestUtils'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { cleanup, fireEvent, render, screen, waitFor, within } from '@testing-library/react'
import type { Adventure, Character, CharacterChatSession, Lorebook, Story, World } from '@/shared'
import { apiService } from '@/infrastructure/api'
import { LandingPage } from './LandingPage'
import { rememberGuestIntent, takeGuestIntent } from '../guestIntent'
import { createWorkspaceTestState, TEST_WORKSPACE_ID, testWorkspace, WorkspaceTestProvider } from '@/shared/hooks/testing/workspaceTestUtils'

const setPage = vi.fn()
const editCharacter = vi.fn()
const setEditingCharacter = vi.fn()
const deleteCharacter = vi.fn().mockResolvedValue(undefined)
const editWorld = vi.fn()
const setEditingWorld = vi.fn()
const deleteWorld = vi.fn().mockResolvedValue(undefined)
const editItem = vi.fn()
const setEditingItem = vi.fn()
const deleteItem = vi.fn().mockResolvedValue(undefined)
const editTemplate = vi.fn()
const setEditingTemplate = vi.fn()
const startTemplate = vi.fn().mockResolvedValue(undefined)
const deleteTemplate = vi.fn()
const editInProgress = vi.fn()
const deleteInProgress = vi.fn().mockResolvedValue(undefined)
const startCharacterChat = vi.fn().mockResolvedValue(undefined)
const resumeCharacterChat = vi.fn()
const deleteCharacterChat = vi.fn().mockResolvedValue(undefined)
const openStory = vi.fn().mockResolvedValue(undefined)
const createStory = vi.fn().mockResolvedValue(undefined)
const editLorebook = vi.fn()
const setEditingLorebook = vi.fn()
const deleteLorebook = vi.fn().mockResolvedValue(undefined)
const loadData = vi.fn().mockResolvedValue(undefined)
let emptyShelves = false
let dataError: string | undefined
let loginModalOpen = false
const openLoginModal = vi.fn()

// GalleryCard reaches usePlaylist through a deep import that bypasses the
// barrel, so it needs its own mock alongside @/app/hooks.
vi.mock('@/app/hooks/usePlaylist', () => ({
    usePlaylist: () => ({
        currentTrack: null,
        isPlaying: false,
        playNow: vi.fn(),
        enqueue: vi.fn(),
        isQueued: () => false,
    }),
}))

// LandingFooter reaches useCookieConsent through a deep import too.
vi.mock('@/app/hooks/useCookieConsent', () => ({
    useCookieConsent: () => ({ openPreferences: vi.fn() }),
}))

const CHARACTERS: Character[] = [
    { id: 'p1', name: 'Aria', race: 'Human', stats: {}, role: 'persona', is_default_persona: true },
    { id: 'c1', name: 'Lyra', race: 'Half-elf', stats: {}, role: 'character', triggers: ['innkeeper'] },
] as Character[]

const TEMPLATES: Adventure[] = [
    {
        id: 't1',
        name: 'The Last Watch',
        persona: CHARACTERS[0],
        scenario: 'The Tavern at the Edge of Sleep',
        characters: [],
        turns: [],
        triggers: ['Mystery'],
    },
    { id: 't2', scenario: 'A Letter Never Sent', characters: [], turns: [], triggers: ['Romance'] },
] as unknown as Adventure[]

const IN_PROGRESS: Adventure[] = [
    {
        id: 'a1',
        scenario: 'The Hollow Wood Vigil',
        characters: [],
        turns: [],
        updatedAt: '2026-06-12 09:00:00',
    },
] as unknown as Adventure[]

const CHATS: CharacterChatSession[] = [
    {
        id: 'chat1',
        character_id: 'c1',
        character: CHARACTERS[1],
        turns: [],
        updatedAt: '2026-06-11 09:00:00',
    },
] as CharacterChatSession[]

const STORIES: Story[] = [
    { id: 's1', title: 'The Long Night', scenes: [], activeCardRefs: [], activeContext: {} },
] as unknown as Story[]

const WORLDS: World[] = [{ id: 'w1', name: 'The Ember Coast', type: 'Region', details: {} }] as unknown as World[]
const LOREBOOKS: Lorebook[] = [
    { id: 'lb1', name: 'The Ember Codex', entries: [], attachments: [], tags: [], enabled: true, settings: {} },
] as unknown as Lorebook[]

let inProgressAdventures = IN_PROGRESS
let characterChats = CHATS
let stories = STORIES
let characters = CHARACTERS

vi.mock('@/app/hooks', () => ({
    useAuth: () => ({ isAuthenticated: true, isLoginModalOpen: loginModalOpen, openLoginModal }),
    useNavigation: () => ({ setPage }),
    useData: () => ({
        characters,
        worlds: emptyShelves ? [] : WORLDS,
        items: [],
        templateAdventures: emptyShelves ? [] : TEMPLATES,
        inProgressAdventures,
        isLoading: false,
        editCharacter,
        setEditingCharacter,
        deleteCharacter,
        editWorld,
        setEditingWorld,
        deleteWorld,
        editItem,
        setEditingItem,
        deleteItem,
        editTemplate,
        setEditingTemplate,
        startTemplate,
        deleteTemplate,
        editInProgress,
        deleteInProgress,
        startCharacterChat,
        characterChats,
        resumeCharacterChat,
        deleteCharacterChat,
        stories,
        openStory,
        createStory,
        lorebooks: emptyShelves ? [] : LOREBOOKS,
        editLorebook,
        setEditingLorebook,
        deleteLorebook,
        ensurePlayCatalog: vi.fn().mockResolvedValue(undefined),
        loadData,
        loadingState: { isLoading: false, error: dataError },
    }),
}))

beforeEach(() => {
    dataError = undefined
    emptyShelves = false
    loginModalOpen = false
    sessionStorage.clear()
    characters = CHARACTERS
    inProgressAdventures = IN_PROGRESS
    characterChats = CHATS
    stories = STORIES
    setTestFeatureFlags({ lorebooks: true })
    setTestFeatureFlags({ lorebookResources: true })
    setTestFeatureFlags({ voices: true })
    setTestFeatureFlags({ calls: true })
    setTestFeatureFlags({ novels: true })
    setTestFeatureFlags({ groupChats: true })
    setTestFeatureFlags({ adventures: true })
})

afterEach(() => {
    cleanup()
    vi.clearAllMocks()
    vi.unstubAllEnvs()
})

describe('LandingPage (returning dashboard)', () => {
    it('renders the section stack in order: carousel, create band, active rails, begin zone, cast, library', () => {
        render(<LandingPage />)

        expect(screen.getByTestId('hero-session-gallery')).toBeTruthy()
        expect(screen.getByTestId('create-band')).toBeTruthy()
        expect(screen.getByTestId('active-adventures')).toBeTruthy()
        expect(screen.getByTestId('active-chats')).toBeTruthy()
        expect(screen.getByTestId('active-novels')).toBeTruthy()
        expect(screen.getByTestId('begin-zone')).toBeTruthy()
        expect(screen.getByTestId('cast-rail')).toBeTruthy()
        expect(screen.getByTestId('worlds-rail')).toBeTruthy()
        expect(screen.getByTestId('lorebook-rail')).toBeTruthy()
        // items collection is empty in this fixture → its rail folds away.
        expect(screen.queryByTestId('items-rail')).toBeNull()

        fireEvent.click(screen.getByRole('button', { name: 'Open Chats' }))
        expect(setPage).toHaveBeenCalledWith('chatroom')
    })

    it('hides the adventure rail and begin zone when the adventures feature is off', () => {
        setTestFeatureFlags({ adventures: false })
        render(<LandingPage />)

        expect(screen.queryByTestId('active-adventures')).toBeNull()
        expect(screen.queryByTestId('begin-zone')).toBeNull()
        // The carousel's "Begin something new" CTA scrolls to the begin zone,
        // so it must disappear along with its target.
        expect(screen.getByTestId('hero-session-gallery')).toBeTruthy()
        expect(screen.queryByRole('button', { name: 'Begin something new' })).toBeNull()
        // The rest of the dashboard still renders.
        expect(screen.getByTestId('create-band')).toBeTruthy()
        expect(screen.getByTestId('active-chats')).toBeTruthy()
        expect(screen.getByTestId('active-novels')).toBeTruthy()
    })

    it('uses the begin-mode hero when the user has no resumable threads', () => {
        inProgressAdventures = []
        characterChats = []
        stories = []

        render(<LandingPage />)

        expect(screen.queryByTestId('hero-session-gallery')).toBeNull()
        expect(screen.getByTestId('hero-scene')).toBeTruthy()
    })

    it('swaps the sections for grouped results while searching, and restores them on clear', () => {
        render(<LandingPage />)
        const input = screen.getByLabelText('Search your library')

        fireEvent.change(input, { target: { value: 'lyra' } })
        expect(screen.getByTestId('search-results')).toBeTruthy()
        expect(screen.queryByTestId('begin-zone')).toBeNull()
        expect(screen.queryByTestId('create-band')).toBeNull()

        fireEvent.keyDown(input, { key: 'Escape' })
        expect(screen.queryByTestId('search-results')).toBeNull()
        expect(screen.getByTestId('begin-zone')).toBeTruthy()
    })

    it('offers a clear-search empty state when nothing matches', () => {
        render(<LandingPage />)
        fireEvent.change(screen.getByLabelText('Search your library'), { target: { value: 'zzz-no-match' } })

        expect(screen.getByText('Nothing matches "zzz-no-match"')).toBeTruthy()
        fireEvent.click(screen.getByRole('button', { name: 'Clear search' }))
        expect(screen.getByTestId('begin-zone')).toBeTruthy()
    })

    it('starts a fresh character chat from the cast rail', async () => {
        render(<LandingPage />)

        fireEvent.click(within(screen.getByTestId('cast-rail')).getByRole('button', { name: 'Start chat' }))

        await waitFor(() => expect(startCharacterChat).toHaveBeenCalledWith(CHARACTERS[1], CHARACTERS[0]))
        expect(resumeCharacterChat).not.toHaveBeenCalled()
        expect(setPage).toHaveBeenCalledWith('character-chat')
        expect(screen.queryByRole('dialog', { name: 'Choose your persona' })).toBeNull()
    })

    it('disables the cast rail and search Call buttons with the Calls page copy while calls are switched off', async () => {
        const capabilities = vi.spyOn(apiService, 'getVoiceCapabilities').mockResolvedValue({
            providers: [],
            consent_version_required: 'voice-v2',
            status: { narration_available: true, calls_available: false, auto_narration_paused: false },
        })
        try {
            render(<LandingPage />)
            const copy = 'Voice calls are unavailable right now. Try again later.'
            const railCall = within(screen.getByTestId('cast-rail')).getByRole('button', { name: 'Call' })
            await waitFor(() => expect(railCall).toBeDisabled())
            expect(railCall).toHaveAttribute('title', copy)
            expect(railCall).toHaveAccessibleDescription(copy)
            expect(within(screen.getByTestId('cast-rail')).getByRole('button', { name: 'Start chat' })).toBeEnabled()

            fireEvent.change(screen.getByLabelText('Search your library'), { target: { value: 'lyra' } })
            const searchCall = within(screen.getByTestId('search-results')).getByRole('button', { name: 'Call' })
            expect(searchCall).toBeDisabled()
            expect(searchCall).toHaveAccessibleDescription(copy)
        } finally {
            capabilities.mockRestore()
        }
    })

    it('keeps the cast rail Call button enabled when capabilities carry no status (fail open)', async () => {
        const capabilities = vi.spyOn(apiService, 'getVoiceCapabilities').mockResolvedValue({} as never)
        try {
            render(<LandingPage />)
            await waitFor(() => expect(capabilities).toHaveBeenCalled())
            const railCall = within(screen.getByTestId('cast-rail')).getByRole('button', { name: 'Call' })
            expect(railCall).toBeEnabled()
            expect(railCall).not.toHaveAttribute('aria-describedby')
        } finally {
            capabilities.mockRestore()
        }
    })

    it('starts a fresh character chat from search character results', async () => {
        render(<LandingPage />)

        fireEvent.change(screen.getByLabelText('Search your library'), { target: { value: 'lyra' } })
        fireEvent.click(within(screen.getByTestId('search-results')).getByRole('button', { name: 'Start chat' }))

        await waitFor(() => expect(startCharacterChat).toHaveBeenCalledWith(CHARACTERS[1], CHARACTERS[0]))
        expect(resumeCharacterChat).not.toHaveBeenCalled()
        expect(setPage).toHaveBeenCalledWith('character-chat')
        expect(screen.queryByRole('dialog', { name: 'Choose your persona' })).toBeNull()
    })

    it('offers persona creation from the cast rail when the library has no persona cards', async () => {
        characters = [CHARACTERS[1]]
        render(<LandingPage />)
        fireEvent.click(within(screen.getByTestId('cast-rail')).getByRole('button', { name: 'Start chat' }))
        expect(startCharacterChat).not.toHaveBeenCalled()
        // Offered once the list read again for this pick confirms there is none.
        fireEvent.click(await screen.findByRole('button', { name: 'Create persona' }))
        expect(setEditingCharacter).toHaveBeenCalledWith(null)
        expect(setPage).toHaveBeenCalledWith('character', { hash: '#/character?role=persona' })
    })

    it('starts a fresh character chat with a card-specific default persona from the cast rail', async () => {
        const cardPersona = { id: 'p2', name: 'Sera', race: 'Elf', stats: {}, role: 'persona' } as Character
        const target = { ...CHARACTERS[1], default_persona_id: 'p2' } as Character
        characters = [CHARACTERS[0], target, cardPersona]
        render(<LandingPage />)

        fireEvent.click(within(screen.getByTestId('cast-rail')).getByRole('button', { name: 'Start chat' }))

        await waitFor(() => expect(startCharacterChat).toHaveBeenCalledWith(target, cardPersona))
        expect(setPage).toHaveBeenCalledWith('character-chat')
    })

    it('resumes saved chat cards from the continue rail', () => {
        render(<LandingPage />)

        fireEvent.click(within(screen.getByTestId('active-chats')).getByRole('button', { name: 'Resume chat' }))

        expect(resumeCharacterChat).toHaveBeenCalledWith(CHATS[0])
        expect(startCharacterChat).not.toHaveBeenCalled()
        expect(setPage).toHaveBeenCalledWith('character-chat')
    })

    it('names the same adventure on the card and in the delete confirmation', async () => {
        render(<LandingPage />)
        const templates = within(screen.getByTestId('begin-zone'))
        expect(templates.getByRole('heading', { name: 'The Last Watch' })).toBeInTheDocument()
        fireEvent.click(templates.getByRole('button', { name: 'Actions for The Last Watch' }))
        fireEvent.click(await screen.findByRole('menuitem', { name: 'Delete' }))
        const dialog = screen.getByRole('dialog', { name: 'Delete adventure' })
        expect(within(dialog).getByText('Delete "The Last Watch"? This cannot be undone.')).toBeInTheDocument()
        expect(deleteTemplate).not.toHaveBeenCalled()
    })

    it('shows the group title in the chat delete dialog', async () => {
        const sable = { id: 'c2', name: 'Sable', race: 'Tiefling', stats: {}, role: 'character' } as Character
        characterChats = [
            ...CHATS,
            {
                id: 'chat2',
                kind: 'character_group',
                character_ids: ['c1', 'c2'],
                title: 'Lyra, Sable',
                characters: [CHARACTERS[1], sable],
                turns: [],
                updatedAt: '2026-06-10 09:00:00',
            } as CharacterChatSession,
        ]
        render(<LandingPage />)

        const rail = within(screen.getByTestId('active-chats'))
        const card = rail.getByRole('heading', { name: 'Lyra, Sable' }).closest('[data-testid="continue-card"]') as HTMLElement
        fireEvent.click(within(card).getByRole('button', { name: 'Delete' }))

        const dialog = screen.getByRole('dialog', { name: 'Delete chat' })
        expect(within(dialog).getByText('Delete "Lyra, Sable"? This cannot be undone.')).toBeInTheDocument()

        fireEvent.click(within(dialog).getByRole('button', { name: 'Delete' }))
        await waitFor(() => expect(deleteCharacterChat).toHaveBeenCalledWith('chat2'))
    })
})

describe('Signed-in home and invitation', () => {
    function emptyWorkspace() {
        characters = []
        characterChats = []
        inProgressAdventures = []
        stories = []
        emptyShelves = true
    }

    it('waits for a silent first read and offers independent creation in a confirmed empty workspace', async () => {
        emptyWorkspace()
        let done!: () => void
        loadData.mockReturnValueOnce(new Promise<void>(resolve => { done = resolve }))
        render(<LandingPage />)
        expect(screen.queryByRole('button', { name: 'Set up my first chat' })).toBeNull()
        done()
        expect(await screen.findByRole('button', { name: 'Set up my first chat' })).toBeVisible()
        expect(screen.queryByRole('dialog')).toBeNull()
        fireEvent.click(screen.getByRole('button', { name: 'Build a world' }))
        expect(setEditingWorld).toHaveBeenCalledWith(null)
        expect(setPage).toHaveBeenCalledWith('world')
    })

    it('keeps independent writing in the empty workspace', async () => {
        emptyWorkspace()
        const workspace = createWorkspaceTestState({ api: apiService })
        render(<WorkspaceTestProvider state={workspace}><LandingPage /></WorkspaceTestProvider>)
        fireEvent.click(await screen.findByRole('button', { name: 'Write a novel' }))
        expect(await screen.findByRole('dialog')).toBeVisible()
    })

    it('does not mistake an error for a new account', async () => {
        emptyWorkspace()
        dataError = 'offline'
        render(<LandingPage />)
        expect(await screen.findByText(/couldn’t check this workspace/)).toBeVisible()
        expect(screen.queryByRole('button', { name: 'Set up my first chat' })).toBeNull()
        expect(screen.queryByRole('button', { name: 'Create a character' })).toBeNull()
    })

    it('offers an optional setup alongside a partial library without reopening it automatically', async () => {
        emptyWorkspace()
        characters = [CHARACTERS[0]]
        const workspace = createWorkspaceTestState({ api: apiService })
        render(<WorkspaceTestProvider state={workspace}><LandingPage /></WorkspaceTestProvider>)
        fireEvent.click(screen.getByRole('button', { name: 'Set up a chat' }))
        expect(await screen.findByRole('button', { name: 'Save character' })).toBeVisible()
        fireEvent.click(screen.getByRole('button', { name: 'Leave setup' }))
        expect(screen.queryByRole('dialog')).toBeNull()
        expect(screen.getByTestId('create-band')).toBeVisible()
        expect(startCharacterChat).not.toHaveBeenCalled()
        expect(setPage).not.toHaveBeenCalled()
    })

    it('opens the remembered creator only once after signup, even in an empty workspace', async () => {
        emptyWorkspace()
        rememberGuestIntent('character')
        loginModalOpen = true
        const view = render(<LandingPage />)
        await screen.findByRole('button', { name: 'Set up my first chat' })
        expect(setPage).not.toHaveBeenCalled()
        loginModalOpen = false
        view.rerender(<LandingPage />)
        await waitFor(() => expect(setEditingCharacter).toHaveBeenCalledWith(null))
        expect(setPage).toHaveBeenCalledExactlyOnceWith('character')
        expect(takeGuestIntent()).toBeNull()
    })

    it('discards a destination without its grant and stays home', async () => {
        setTestFeatureFlags({ adventures: false })
        rememberGuestIntent('adventure')
        render(<LandingPage />)
        expect(await screen.findByText(/This creator isn’t available/)).toBeVisible()
        expect(setPage).not.toHaveBeenCalled()
        expect(takeGuestIntent()).toBeNull()
    })
})

describe('LandingPage in an archived workspace (Workspace R1)', () => {
    function renderArchived() {
        const workspace = createWorkspaceTestState({
            workspaces: [testWorkspace(TEST_WORKSPACE_ID, 'Main library', { archived_at: '2026-10-10T00:00:00Z' })],
        })
        render(<WorkspaceTestProvider state={workspace}><LandingPage /></WorkspaceTestProvider>)
    }

    it('keeps the dashboard browsable but hides creation and deletion', () => {
        renderArchived()

        expect(screen.queryByTestId('create-band')).toBeNull()
        expect(screen.getByTestId('active-chats')).toBeTruthy()
        const card = within(screen.getByTestId('active-chats')).getAllByTestId('continue-card')[0]
        expect(within(card).queryByRole('button', { name: 'Delete' })).toBeNull()

        fireEvent.click(screen.getByRole('button', { name: 'Open Chats' }))
        expect(setPage).toHaveBeenCalledWith('chatroom')
    })

    it('keeps an archived empty workspace read-only even after an invitation', async () => {
        emptyShelves = true
        characters = []
        characterChats = []
        inProgressAdventures = []
        stories = []
        rememberGuestIntent('character')
        renderArchived()
        expect(await screen.findByRole('heading', { name: 'Your workspace' })).toBeVisible()
        expect(screen.queryByRole('button', { name: 'Set up my first chat' })).toBeNull()
        expect(screen.queryByRole('button', { name: 'Build a world' })).toBeNull()
        expect(setPage).not.toHaveBeenCalled()
        expect(takeGuestIntent()).toBeNull()
    })

    it('explains instead of starting a chat from the cast rail', async () => {
        renderArchived()

        fireEvent.click(within(screen.getByTestId('cast-rail')).getByRole('button', { name: 'Start chat' }))

        expect(await screen.findByText('This workspace is archived. Restore it to create or edit content.')).toBeInTheDocument()
        expect(startCharacterChat).not.toHaveBeenCalled()
        expect(setPage).not.toHaveBeenCalledWith('character-chat')
    })
})
