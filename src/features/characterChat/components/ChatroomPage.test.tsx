import { beforeEach as beforeEachGrantedFeatures } from 'vitest'
import { setAllTestFeatureFlags as grantFixtureFeatures } from '@/shared/hooks/testing/featureFlagTestUtils'
beforeEachGrantedFeatures(() => grantFixtureFeatures(true))
import { setTestFeatureFlags } from '@/shared/hooks/testing/featureFlagTestUtils'
import { act, fireEvent, render, screen, waitFor, within } from '@testing-library/react'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import type { Character, CharacterChatSession } from '@/shared'
import { apiService } from '@/infrastructure/api'
import { toVoiceCapabilities } from '@/shared/voice/voiceCapabilities'
import { ChatroomPage } from './ChatroomPage'
import { createWorkspaceTestState, TEST_WORKSPACE_ID, testWorkspace, WorkspaceTestProvider } from '@/shared/hooks/testing/workspaceTestUtils'

const setPage = vi.fn()
const setEditingCharacter = vi.fn()
const openLoginModal = vi.fn()
const resumeCharacterChat = vi.fn()
const startCharacterChat = vi.fn().mockResolvedValue(undefined)
const deleteCharacterChat = vi.fn().mockResolvedValue(undefined)
const loadData = vi.fn().mockResolvedValue(undefined)
let authed = true
let navHash = '#/chatroom'
let characterChats: CharacterChatSession[] = []
let characters: Character[] = []

const CHARACTERS: Character[] = [
    { id: 'c1', name: 'Lyra', race: 'Half-elf', stats: {}, role: 'character' },
    { id: 'c2', name: 'Sable', race: 'Tiefling', stats: {}, role: 'character' },
] as Character[]

const PERSONAS: Character[] = [
    { id: 'p1', name: 'Aria', stats: {}, role: 'persona', is_default_persona: true },
    { id: 'p2', name: 'Rowan', stats: {}, role: 'persona' },
] as Character[]

const CHATS: CharacterChatSession[] = [
    {
        id: 'chat-1',
        character_id: 'c1',
        character: CHARACTERS[0],
        persona: { id: 'p1', name: 'Aria', stats: {}, role: 'persona' } as Character,
        turns: [{ id: 't1', type: 'ai', content: 'The fire knows your name.', timestamp: '' }],
        updatedAt: '2026-06-12 09:00:00',
    },
    {
        id: 'chat-2',
        character_id: 'c2',
        character: CHARACTERS[1],
        turns: [{ id: 't2', type: 'user', content: 'Where is the key?', timestamp: '' }],
        updatedAt: '2026-06-11 09:00:00',
    },
    {
        id: 'chat-3',
        kind: 'character_group',
        character_ids: ['c1', 'c2'],
        title: 'Lyra, Sable',
        characters: CHARACTERS,
        persona: { id: 'p1', name: 'Aria', stats: {}, role: 'persona' } as Character,
        turns: [{ id: 't3', type: 'ai', content: 'Lyra: The door listens.', timestamp: '' }],
        updatedAt: '2026-06-10 09:00:00',
    },
]

vi.mock('@/app/hooks', () => ({
    useAuth: () => ({ isAuthenticated: authed, openLoginModal }),
    useNavigation: () => ({ setPage, currentHash: navHash }),
    useData: () => ({
        characters,
        characterChats,
        startCharacterChat,
        resumeCharacterChat,
        deleteCharacterChat,
        ensurePlayCatalog: vi.fn().mockResolvedValue(undefined),
        loadData,
        loadingState: { isLoading: false, error: null },
        setEditingCharacter,
    }),
}))

beforeEach(() => {
    authed = true
    navHash = '#/chatroom'
    characterChats = CHATS
    characters = [...CHARACTERS, ...PERSONAS]
    startCharacterChat.mockReset().mockResolvedValue(undefined)
    loadData.mockReset().mockResolvedValue(undefined)
    setTestFeatureFlags({ groupChats: true })
    // Call availability reads the capabilities; no network in tests, and a failed read fails open.
    vi.spyOn(apiService, 'getVoiceCapabilities').mockRejectedValue(new Error('offline'))
})

async function renderChatroom() {
    await act(async () => {
        render(<ChatroomPage />)
    })
}

function selectNewChat(characterName = 'Lyra', personaName = 'Rowan') {
    fireEvent.click(screen.getByRole('button', { name: 'New chat' }))
    const dialog = screen.getByRole('dialog', { name: 'New chat' })
    fireEvent.click(within(dialog).getByRole('button', { name: `Chat with ${characterName}` }))
    fireEvent.click(within(dialog).getByRole('button', { name: 'Choose persona' }))
    fireEvent.click(within(dialog).getByRole('button', { name: `Play as ${personaName}` }))
    return dialog
}

afterEach(() => {
    vi.clearAllMocks()
    vi.unstubAllEnvs()
    vi.restoreAllMocks()
})

describe('ChatroomPage', () => {
    it('renders saved character chats and resumes the selected chat', async () => {
        await renderChatroom()

        expect(screen.getByTestId('chatroom-page')).toBeInTheDocument()
        expect(screen.getByText('Lyra')).toBeInTheDocument()
        expect(screen.getByText('Sable')).toBeInTheDocument()
        expect(screen.getByText('Lyra, Sable')).toBeInTheDocument()
        expect(loadData).toHaveBeenCalledWith({ silent: true, entryPage: 'chatroom' })

        fireEvent.click(screen.getByRole('button', { name: 'Resume chat: Lyra' }))

        expect(resumeCharacterChat).toHaveBeenCalledWith(CHATS[0])
        expect(setPage).toHaveBeenCalledWith('character-chat')
    })

    it('filters chats by query and clears the search', async () => {
        await renderChatroom()

        fireEvent.change(screen.getByLabelText('Search chats'), { target: { value: 'sable' } })

        expect(screen.queryByText('Lyra')).not.toBeInTheDocument()
        expect(screen.getByText('Sable')).toBeInTheDocument()
        expect(screen.getByText('Lyra, Sable')).toBeInTheDocument()

        fireEvent.click(screen.getByRole('button', { name: 'Clear search' }))

        expect(screen.getByText('Lyra')).toBeInTheDocument()
    })

    it('opens its group chooser for a new group chat', async () => {
        await renderChatroom()

        fireEvent.click(screen.getByRole('button', { name: 'New group chat' }))

        expect(setPage).toHaveBeenCalledWith('chatroom', { hash: '#/chatroom?mode=group-chat' })
    })

    it('hides voice-call actions while the frontend flag is off', async () => {
        setTestFeatureFlags({ calls: false })
        await renderChatroom()

        fireEvent.click(screen.getByRole('button', { name: 'Actions for Lyra' }))

        expect(await screen.findByRole('menuitem', { name: 'Resume chat' })).toBeInTheDocument()
        expect(screen.queryByRole('menuitem', { name: 'Start voice call' })).not.toBeInTheDocument()
    })

    it('resumes an existing chat in voice mode when the flag is enabled', async () => {
        setTestFeatureFlags({ calls: true })
        await renderChatroom()
        // The availability read failed (offline): calls stay available.
        await waitFor(() => expect(apiService.getVoiceCapabilities).toHaveBeenCalled())

        fireEvent.click(screen.getByRole('button', { name: 'Actions for Lyra' }))
        fireEvent.click(await screen.findByRole('menuitem', { name: 'Start voice call' }))

        expect(resumeCharacterChat).toHaveBeenCalledWith(CHATS[0], { mode: 'voice' })
        expect(setPage).toHaveBeenCalledWith('character-chat')
    })

    it('hides the call start while calls are switched off (calls_available false, 09 §7)', async () => {
        setTestFeatureFlags({ calls: true })
        const read = vi.spyOn(apiService, 'getVoiceCapabilities').mockResolvedValue(toVoiceCapabilities({
            providers: [],
            status: { narration_available: true, calls_available: false, auto_narration_paused: false },
        })!)
        await renderChatroom()
        await waitFor(() => expect(read).toHaveBeenCalled())
        await act(async () => { await Promise.resolve() })

        fireEvent.click(screen.getByRole('button', { name: 'Actions for Lyra' }))

        expect(await screen.findByRole('menuitem', { name: 'Resume chat' })).toBeInTheDocument()
        expect(screen.queryByRole('menuitem', { name: 'Start voice call' })).not.toBeInTheDocument()
        expect(resumeCharacterChat).not.toHaveBeenCalled()
        expect(setPage).not.toHaveBeenCalled()

        // Resuming the chat in text still works.
        fireEvent.click(screen.getByRole('button', { name: 'Resume chat: Lyra' }))
        expect(resumeCharacterChat).toHaveBeenCalledWith(CHATS[0])
    })

    it('fails open on a capabilities read without calls_available', async () => {
        setTestFeatureFlags({ calls: true })
        const read = vi.spyOn(apiService, 'getVoiceCapabilities').mockResolvedValue(toVoiceCapabilities({
            providers: [],
            status: { narration_available: false },
        })!)
        await renderChatroom()
        await waitFor(() => expect(read).toHaveBeenCalled())
        await act(async () => { await Promise.resolve() })

        fireEvent.click(screen.getByRole('button', { name: 'Actions for Lyra' }))
        fireEvent.click(await screen.findByRole('menuitem', { name: 'Start voice call' }))

        expect(resumeCharacterChat).toHaveBeenCalledWith(CHATS[0], { mode: 'voice' })
        expect(screen.queryByText('Voice calls are unavailable right now. Try again later.')).not.toBeInTheDocument()
    })

    it('hides voice-call actions for group chats when the flag is enabled', async () => {
        setTestFeatureFlags({ calls: true })
        await renderChatroom()

        fireEvent.click(screen.getByRole('button', { name: 'Actions for Lyra, Sable' }))

        expect(await screen.findByRole('menuitem', { name: 'Resume chat' })).toBeInTheDocument()
        expect(screen.queryByRole('menuitem', { name: 'Start voice call' })).not.toBeInTheDocument()
    })

    it('deletes a chat after confirmation', async () => {
        await renderChatroom()

        fireEvent.click(screen.getByRole('button', { name: 'Actions for Lyra' }))
        fireEvent.click(await screen.findByRole('menuitem', { name: 'Delete' }))

        const dialog = screen.getByRole('dialog', { name: 'Delete chat' })
        expect(within(dialog).getByText('Delete "Lyra"? This cannot be undone.')).toBeInTheDocument()

        fireEvent.click(within(dialog).getByRole('button', { name: 'Delete' }))

        expect(deleteCharacterChat).toHaveBeenCalledWith('chat-1')
        expect(await screen.findByText('Chat deleted')).toBeInTheDocument()
    })

    it('shows the group title when deleting a group chat', async () => {
        await renderChatroom()

        fireEvent.click(screen.getByRole('button', { name: 'Actions for Lyra, Sable' }))
        fireEvent.click(await screen.findByRole('menuitem', { name: 'Delete' }))

        const dialog = screen.getByRole('dialog', { name: 'Delete chat' })
        expect(within(dialog).getByText('Delete "Lyra, Sable"? This cannot be undone.')).toBeInTheDocument()

        fireEvent.click(within(dialog).getByRole('button', { name: 'Delete' }))

        expect(deleteCharacterChat).toHaveBeenCalledWith('chat-3')
        expect(await screen.findByText('Chat deleted')).toBeInTheDocument()
    })

    it('lets signed-out visitors browse characters and gates starting chats', async () => {
        authed = false
        characterChats = []

        await renderChatroom()

        expect(screen.getByTestId('chatroom-page')).toBeInTheDocument()
        expect(openLoginModal).not.toHaveBeenCalled()
        expect(setPage).not.toHaveBeenCalledWith('landing')

        fireEvent.click(screen.getByRole('button', { name: 'Find characters' }))
        expect(setPage).toHaveBeenCalledWith('library', { hash: '#/library?card_type=character&character_role=character' })
        expect(openLoginModal).not.toHaveBeenCalled()

        fireEvent.click(screen.getByRole('button', { name: 'New chat' }))
        expect(openLoginModal).toHaveBeenCalledTimes(1)
        expect(screen.queryByRole('dialog', { name: 'New chat' })).not.toBeInTheDocument()
        expect(startCharacterChat).not.toHaveBeenCalled()

        fireEvent.click(screen.getByRole('button', { name: 'New group chat' }))
        expect(openLoginModal).toHaveBeenCalledTimes(2)
    })

    it('opens persona creation without starting a conversation when no personas exist', async () => {
        characters = CHARACTERS
        await renderChatroom()
        fireEvent.click(screen.getByRole('button', { name: 'New chat' }))
        fireEvent.click(screen.getByRole('button', { name: 'Chat with Lyra' }))
        fireEvent.click(screen.getByRole('button', { name: 'Choose persona' }))
        expect(screen.getByRole('button', { name: 'Start chat' })).toBeDisabled()
        // Offered once the list read again for this dialog confirms there is none.
        fireEvent.click(await screen.findByRole('button', { name: 'Create persona' }))
        expect(setEditingCharacter).toHaveBeenCalledWith(null)
        expect(setPage).toHaveBeenCalledWith('character', { hash: '#/character?role=persona' })
        expect(startCharacterChat).not.toHaveBeenCalled()
    })

    it('creates a separate chat with the selected character and persona before navigating', async () => {
        let finishStart!: () => void
        startCharacterChat.mockReturnValueOnce(new Promise<void>((resolve) => { finishStart = resolve }))
        await renderChatroom()

        const dialog = selectNewChat('Sable', 'Rowan')
        expect(startCharacterChat).not.toHaveBeenCalled()
        fireEvent.click(within(dialog).getByRole('button', { name: 'Start chat' }))

        expect(startCharacterChat).toHaveBeenCalledExactlyOnceWith(CHARACTERS[1], PERSONAS[1])
        expect(resumeCharacterChat).not.toHaveBeenCalled()
        expect(setPage).not.toHaveBeenCalled()
        expect(within(dialog).getByRole('button', { name: 'Starting chat…' })).toBeDisabled()

        await act(async () => { finishStart() })

        expect(setPage).toHaveBeenCalledExactlyOnceWith('character-chat')
        expect(screen.queryByRole('dialog', { name: 'New chat' })).not.toBeInTheDocument()
    })

    it('keeps the selected cards available for retry after chat creation fails', async () => {
        startCharacterChat.mockRejectedValueOnce(new Error('Service unavailable'))
        await renderChatroom()

        const dialog = selectNewChat()
        fireEvent.click(within(dialog).getByRole('button', { name: 'Start chat' }))

        expect(await within(dialog).findByRole('alert')).toHaveTextContent('Could not start this chat')
        expect(setPage).not.toHaveBeenCalled()
        expect(within(dialog).getByRole('button', { name: 'Play as Rowan' })).toHaveAttribute('aria-pressed', 'true')
        fireEvent.click(within(dialog).getByRole('button', { name: 'Start chat' }))

        await waitFor(() => expect(setPage).toHaveBeenCalledExactlyOnceWith('character-chat'))
        expect(startCharacterChat).toHaveBeenNthCalledWith(1, CHARACTERS[0], PERSONAS[1])
        expect(startCharacterChat).toHaveBeenNthCalledWith(2, CHARACTERS[0], PERSONAS[1])
    })

    it('does not navigate back to chat after the user leaves during creation', async () => {
        let finishStart!: () => void
        startCharacterChat.mockReturnValueOnce(new Promise<void>((resolve) => { finishStart = resolve }))
        const view = render(<ChatroomPage />)
        await act(async () => {})
        const dialog = selectNewChat()
        fireEvent.click(within(dialog).getByRole('button', { name: 'Start chat' }))

        view.unmount()
        await act(async () => { finishStart() })

        expect(startCharacterChat).toHaveBeenCalledExactlyOnceWith(CHARACTERS[0], PERSONAS[1])
        expect(setPage).not.toHaveBeenCalled()
    })

    it('starts one-to-one chats when group chats are disabled', async () => {
        setTestFeatureFlags({ groupChats: false })
        await renderChatroom()

        expect(screen.queryByRole('button', { name: 'New group chat' })).not.toBeInTheDocument()
        expect(screen.queryByRole('button', { name: 'Resume chat: Lyra, Sable' })).not.toBeInTheDocument()
        const dialog = selectNewChat()
        fireEvent.click(within(dialog).getByRole('button', { name: 'Start chat' }))

        await waitFor(() => expect(setPage).toHaveBeenCalledWith('character-chat'))
        expect(startCharacterChat).toHaveBeenCalledExactlyOnceWith(CHARACTERS[0], PERSONAS[1])
    })

    it('shows loading before announcing an empty conversation list', async () => {
        characterChats = []
        let finishLoad!: () => void
        loadData.mockReturnValueOnce(new Promise<void>((resolve) => { finishLoad = resolve }))
        render(<ChatroomPage />)

        expect(screen.getByText('Loading conversations…')).toBeInTheDocument()
        expect(screen.getAllByRole('button', { name: 'New chat' })).toHaveLength(1)

        await act(async () => { finishLoad() })

        expect(screen.queryByText('Loading conversations…')).not.toBeInTheDocument()
        expect(screen.getAllByRole('button', { name: 'New chat' })).toHaveLength(2)
    })
})

describe('ChatroomPage in an archived workspace (Workspace R1)', () => {
    it('keeps chats readable but blocks starting, calling and deleting', async () => {
        setTestFeatureFlags({ calls: true })
        const workspace = createWorkspaceTestState({
            workspaces: [testWorkspace(TEST_WORKSPACE_ID, 'Main library', { archived_at: '2026-10-10T00:00:00Z' })],
        })
        await act(async () => {
            render(<WorkspaceTestProvider state={workspace}><ChatroomPage /></WorkspaceTestProvider>)
        })

        expect(screen.getByRole('button', { name: 'New chat' })).toBeDisabled()
        expect(screen.getByRole('button', { name: 'New group chat' })).toBeDisabled()

        // Resume is the only action left, so the card offers no separate actions menu.
        expect(screen.queryByRole('button', { name: 'Actions for Lyra' })).not.toBeInTheDocument()
        expect(screen.queryByRole('menuitem', { name: 'Start voice call' })).not.toBeInTheDocument()
        expect(screen.queryByRole('menuitem', { name: 'Delete' })).not.toBeInTheDocument()

        fireEvent.click(screen.getByRole('button', { name: 'Resume chat: Lyra' }))
        expect(resumeCharacterChat).toHaveBeenCalledWith(CHATS[0])
        expect(setPage).toHaveBeenCalledWith('character-chat')
    })
})
