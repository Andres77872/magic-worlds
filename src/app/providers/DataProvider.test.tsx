import { beforeEach as beforeEachGrantedFeatures } from 'vitest'
import { setAllTestFeatureFlags as grantFixtureFeatures } from '@/shared/hooks/testing/featureFlagTestUtils'
beforeEachGrantedFeatures(() => grantFixtureFeatures(true))
import { setTestFeatureFlags } from '@/shared/hooks/testing/featureFlagTestUtils'
import { useContext, useState, type ContextType } from 'react'
import { act, fireEvent, render, renderHook, screen, waitFor } from '@testing-library/react'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import type { Adventure, AdventureSnapshot } from '../../shared'
import { SessionPersonaError } from '@/utils/characterRoles'

import { sessionAuthValue, signInTestUser } from '@/test-utils/authSession'

// Auth: a signed-in session from the real coordinator, so private writes proceed.
vi.mock('@/app/hooks', () => ({
    useAuth: () => sessionAuthValue(),
    useData: () => ({}),
    useNavigation: () => ({}),
}))

vi.mock('../hooks/useAuth', () => ({
    useAuth: () => sessionAuthValue(),
}))
beforeEach(() => signInTestUser())

// API: stub the reads loadData performs, and spy on the writes we care about.
// Workspace R1: the handshake already selected a workspace; its scoped client is the stub below.
const workspaceMock = vi.hoisted(() => ({
    status: 'ready' as 'idle' | 'loading' | 'ready' | 'unavailable' | 'stale',
    selectedWorkspaceId: '0f1e2d3c-4b5a-4978-8a6b-5c4d3e2f1a0b' as string | null,
    workspaceEpoch: 1,
    api: null as unknown,
}))
vi.mock('../hooks/useWorkspace', async () => {
    const { apiService } = await import('@/infrastructure')
    workspaceMock.api = apiService
    return { useWorkspace: () => ({ ...workspaceMock }) }
})

vi.mock('@/infrastructure', () => {
    class ApiError extends Error {
        isTransient = false
    }
    return {
        ApiError,
        apiService: {
            getPlayCounts: vi.fn().mockResolvedValue({ worlds: 0, items: 0, chats: 0, adventures: 0, novels: 0, lorebooks: 0 }),
            getCharacters: vi.fn().mockResolvedValue([]),
            getWorlds: vi.fn().mockResolvedValue([]),
            getItems: vi.fn().mockResolvedValue([]),
            getAdventureTemplates: vi.fn().mockResolvedValue([]),
            getAdventureSessions: vi.fn().mockResolvedValue([]),
            getCharacterChats: vi.fn().mockResolvedValue([]),
            getLorebooks: vi.fn().mockResolvedValue([]),
            getStories: vi.fn().mockResolvedValue([]),
            createAdventureSession: vi.fn().mockResolvedValue({}),
            createCharacterChat: vi.fn().mockResolvedValue({}),
            createCharacterGroupChat: vi.fn().mockResolvedValue({}),
            updateAdventureSnapshot: vi.fn().mockResolvedValue({}),
            updateCharacter: vi.fn().mockResolvedValue({}),
            setDefaultPersona: vi.fn().mockResolvedValue({}),
            updateWorld: vi.fn().mockResolvedValue({}),
            updateItem: vi.fn().mockResolvedValue({}),
            addCharacterChatCodexCards: vi.fn().mockResolvedValue({}),
            updateCharacterChatCodexCard: vi.fn().mockResolvedValue({}),
            deleteCharacterChatCodexCard: vi.fn().mockResolvedValue({}),
            deleteAllUserData: vi.fn().mockResolvedValue({ message: 'ok', deleted: {} }),
            deleteCharacter: vi.fn().mockResolvedValue({}),
            deleteWorld: vi.fn().mockResolvedValue({}),
            deleteItem: vi.fn().mockResolvedValue({}),
            deleteAdventureTemplate: vi.fn().mockResolvedValue({}),
            deleteAdventureSession: vi.fn().mockResolvedValue({}),
            deleteCharacterChat: vi.fn().mockResolvedValue({}),
        },
    }
})

import { apiService } from '@/infrastructure'
import { DataContext, DataProvider } from './DataProvider'

const SNAPSHOT: AdventureSnapshot = {
    schema_version: 2,
    source: 'resolved_library_clone',
    template_card_id: 'tpl-1',
    template: {
        id: 'tpl-1',
        description: 'Edited scenario',
        characters: [{ id: 'c1', name: 'Dorn the Bold', race: 'Dwarf' }],
    },
}

function Saver() {
    const ctx = useContext(DataContext)
    return <button onClick={() => ctx?.saveInProgressSnapshot('7', SNAPSHOT)}>save</button>
}

describe('DataProvider.saveInProgressSnapshot', () => {
    beforeEach(() => {
        vi.clearAllMocks()
        setTestFeatureFlags({ adventures: true })
    })

    afterEach(() => {
        vi.unstubAllEnvs()
    })

    it('persists to the adventure snapshot endpoint, never the library card endpoints', async () => {
        render(
            <DataProvider>
                <Saver />
            </DataProvider>,
        )

        fireEvent.click(screen.getByText('save'))

        await waitFor(() => {
            expect(apiService.updateAdventureSnapshot).toHaveBeenCalledWith(7, expect.objectContaining({
                schema_version: 2,
                source: 'resolved_library_clone',
                template: expect.objectContaining({ id: 'tpl-1', description: 'Edited scenario' }),
            }))
        })
    })
})

/** A chat row as GET /character-chats/ returns it. */
const CHAT_ROW = {
    chat_id: 9,
    character_id: 'c1',
    persona_id: 'p1',
    character: { id: 'c1', name: 'Lyra', greeting: 'Well met.' },
    persona: { id: 'p1', name: 'Aria', role: 'persona' },
    codex_cards: [
        {
            id: 'codex-1',
            kind: 'world',
            card_id: 'w1',
            enabled: true,
            precedence: 0,
            snapshot: { name: 'Moon Gate', description: 'A city under silver weather.' },
        },
    ],
    created_at: '2026-06-09T00:00:00',
    updated_at: '2026-06-09T00:00:00',
}

const CHAT_CHARACTER = { id: 'c1', name: 'Lyra', race: 'Elf', description: 'A ranger.', role: 'character' as const, stats: {} }
const CHAT_PERSONA = { id: 'p1', name: 'Aria', race: 'Human', description: 'A traveler.', role: 'persona' as const, stats: {} }
const TEMPLATE = { id: 't1', scenario: 'Open the gate', characters: [], turns: [], status: 'draft' as const }

function ChatProbe() {
    const ctx = useContext(DataContext)
    return (
        <div>
            <span data-testid="chat-count">{ctx?.characterChats.length}</span>
            <span data-testid="active-chat">{ctx?.activeCharacterChat?.id ?? 'none'}</span>
            <span data-testid="active-chat-mode">{ctx?.activeCharacterChatMode ?? 'none'}</span>
            <span data-testid="active-persona">{ctx?.activeCharacterChat?.persona?.name ?? 'none'}</span>
            <span data-testid="active-codex-count">{ctx?.activeCharacterChat?.codexCards?.length ?? 0}</span>
            <span data-testid="first-chat-codex-count">{ctx?.characterChats[0]?.codexCards?.length ?? 0}</span>
            {ctx?.characterChats.map((chat) => (
                <span key={chat.id} data-testid={`chat-${chat.id}`}>{chat.character?.name}</span>
            ))}
            <button onClick={() => { if (ctx?.activeCharacterChat) void ctx.ensureCharacterChatSession(ctx.activeCharacterChat).catch(() => {}) }}>interact</button>
            <button onClick={() => ctx?.setWorlds([{ id: 'w2', name: 'Harbor', type: 'City', details: {} }])}>load draft world</button>
            <button onClick={() => { if (ctx?.activeCharacterChat) void ctx.addCharacterChatCodexCards(ctx.activeCharacterChat.id, [{ kind: 'world', cardId: 'w2' }]) }}>draft add codex</button>
            <button onClick={() => { if (ctx?.activeCharacterChat?.codexCards?.[0]) void ctx.toggleCharacterChatCodexCard(ctx.activeCharacterChat.id, ctx.activeCharacterChat.codexCards[0].id, false) }}>draft toggle codex</button>
            <button onClick={() => { if (ctx?.activeCharacterChat?.codexCards?.[0]) void ctx.removeCharacterChatCodexCard(ctx.activeCharacterChat.id, ctx.activeCharacterChat.codexCards[0].id) }}>draft remove codex</button>
            <button onClick={() => ctx?.startCharacterChat(CHAT_CHARACTER, CHAT_PERSONA)}>start chat</button>
            <button onClick={() => ctx?.startCharacterGroupChat([CHAT_CHARACTER, { id: 'c2', name: 'Dorn', race: 'Dwarf', role: 'character' as const, stats: {} }], CHAT_PERSONA)}>
                start group chat
            </button>
            <button onClick={() => ctx?.resumeCharacterChat(ctx.characterChats[0])}>resume</button>
            <button onClick={() => ctx?.resumeCharacterChat(ctx.characterChats[0], { mode: 'voice' })}>resume voice</button>
            <button
                onClick={() =>
                    ctx?.resumeCharacterChat(
                        {
                            id: '77',
                            kind: 'character_group',
                            characters: [CHAT_CHARACTER, { id: 'c2', name: 'Dorn', race: 'Dwarf', role: 'character', stats: {} }],
                            persona: CHAT_PERSONA,
                            turns: [],
                        },
                        { mode: 'voice' },
                    )
                }
            >
                resume group voice
            </button>
            <button onClick={() => ctx?.addCharacterChatCodexCards('9', [{ kind: 'item', cardId: 'i1' }])}>add codex</button>
            <button onClick={() => ctx?.toggleCharacterChatCodexCard('9', 'codex-1', false)}>toggle codex</button>
            <button onClick={() => ctx?.removeCharacterChatCodexCard('9', 'codex-1')}>remove codex</button>
            <button onClick={() => ctx?.deleteCharacterChat('9')}>delete</button>
        </div>
    )
}

describe('DataProvider character chats', () => {
    beforeEach(() => {
        vi.clearAllMocks()
        setTestFeatureFlags({ calls: true })
        setTestFeatureFlags({ groupChats: true })
        vi.mocked(apiService.getCharacterChats).mockResolvedValue([CHAT_ROW])
    })

    afterEach(() => {
        vi.unstubAllEnvs()
    })

    it('displays the frozen cast/persona and their provenance while retaining the separate live library', async () => {
        let data!: NonNullable<ContextType<typeof DataContext>>
        function Capture() { data = useContext(DataContext)!; return null }
        vi.mocked(apiService.getCharacters).mockResolvedValueOnce([
            { ...CHAT_CHARACTER, name: 'Library name', description: 'Library v5', latest_version_number: 5 },
            { ...CHAT_PERSONA, name: 'Library persona' },
        ])
        vi.mocked(apiService.getCharacterChats).mockResolvedValueOnce([{ ...CHAT_ROW,
            characters: [{ ...CHAT_CHARACTER, name: 'Frozen name', description: 'Frozen v3',
                source_card_id: 'c1', source_card_version_id: 'v3', source_card_version_number: 3, newer_version_available: true }],
            persona: { ...CHAT_PERSONA, name: 'Frozen persona', source_card_version_number: 1 },
        }])
        render(<DataProvider><ChatProbe /><Capture /></DataProvider>)
        await waitFor(() => expect(data.characterChats).toHaveLength(1))
        expect(data.characters[0].name).toBe('Library name')
        expect(data.characterChats[0].character).toMatchObject({ name: 'Frozen name', description: 'Frozen v3',
            source_card_version_number: 3, source_card_version_id: 'v3', newer_version_available: true })
        expect(data.characterChats[0].persona?.name).toBe('Frozen persona')
        act(() => data.resumeCharacterChat(data.characterChats[0]))
        expect(data.activeCharacterChat?.character?.name).toBe('Frozen name')
    })

    it('rejects participant and persona Codex additions in a group draft without creating a server chat', async () => {
        let data!: NonNullable<ContextType<typeof DataContext>>
        function Capture() { data = useContext(DataContext)!; return null }
        render(<DataProvider><ChatProbe /><Capture /></DataProvider>)
        await waitFor(() => expect(screen.getByTestId('chat-count')).toHaveTextContent('1'))
        await act(async () => {
            await data.startCharacterGroupChat([CHAT_CHARACTER, { ...CHAT_CHARACTER, id: 'c2' }], CHAT_PERSONA)
        })
        for (const cardId of ['c1', 'c2', 'p1']) {
            await expect(data.addCharacterChatCodexCards(data.activeCharacterChat!.id, [{ kind: 'character', cardId }])).rejects.toThrow('already included')
        }
        expect(data.activeCharacterChat?.codexCards).toHaveLength(0)
        expect(apiService.addCharacterChatCodexCards).not.toHaveBeenCalled()
        expect(apiService.createCharacterGroupChat).not.toHaveBeenCalled()
    })

    it('blocks materializing an affected draft and re-enabling its duplicate while allowing manual disabling', async () => {
        let data!: NonNullable<ContextType<typeof DataContext>>
        function Capture() { data = useContext(DataContext)!; return null }
        render(<DataProvider><ChatProbe /><Capture /></DataProvider>)
        await waitFor(() => expect(screen.getByTestId('chat-count')).toHaveTextContent('1'))
        await act(async () => { await data.startCharacterChat(CHAT_CHARACTER, CHAT_PERSONA) })
        act(() => data.resumeCharacterChat({ ...data.activeCharacterChat!, codexCards: [{
            id: 'legacy', kind: 'character', cardId: 'p1', enabled: true, precedence: 0, snapshot: {},
        }] }))
        await expect(data.ensureCharacterChatSession(data.activeCharacterChat!)).rejects.toThrow('already included')
        expect(apiService.createCharacterChat).not.toHaveBeenCalled()
        await act(async () => { await data.toggleCharacterChatCodexCard(data.activeCharacterChat!.id, 'legacy', false) })
        await expect(data.toggleCharacterChatCodexCard(data.activeCharacterChat!.id, 'legacy', true)).rejects.toThrow('already included')
        expect(data.activeCharacterChat?.codexCards?.[0].enabled).toBe(false)
    })

    it('loads the chat list and its character metadata', async () => {
        render(
            <DataProvider>
                <ChatProbe />
            </DataProvider>,
        )

        await waitFor(() => expect(screen.getByTestId('chat-count')).toHaveTextContent('1'))
        expect(screen.getByTestId('chat-9')).toHaveTextContent('Lyra')
        expect(screen.getByTestId('first-chat-codex-count')).toHaveTextContent('1')
    })

    it('opens a local draft and creates the chat only on the first interaction', async () => {
        vi.mocked(apiService.createCharacterChat).mockResolvedValue({
            chat_id: 10,
            character_id: 'c1',
            persona_id: 'p1',
            persona: CHAT_PERSONA,
            created_at: '2026-06-10T00:00:00',
            updated_at: '2026-06-10T00:00:00',
        })
        render(
            <DataProvider>
                <ChatProbe />
            </DataProvider>,
        )
        await waitFor(() => expect(screen.getByTestId('chat-count')).toHaveTextContent('1'))

        fireEvent.click(screen.getByText('start chat'))

        expect(apiService.createCharacterChat).not.toHaveBeenCalled()
        expect(screen.getByTestId('active-chat')).toHaveTextContent('draft-')
        expect(screen.getByTestId('chat-count')).toHaveTextContent('1')
        fireEvent.click(screen.getByText('interact'))
        fireEvent.click(screen.getByText('interact'))
        await waitFor(() => expect(apiService.createCharacterChat).toHaveBeenCalledExactlyOnceWith('c1', 'p1'))
        await waitFor(() => expect(screen.getByTestId('active-chat')).toHaveTextContent('10'))
        expect(screen.getByTestId('active-chat-mode')).toHaveTextContent('text')
        expect(screen.getByTestId('active-persona')).toHaveTextContent('Aria')
        expect(screen.getByTestId('chat-count')).toHaveTextContent('2')
    })

    it('opens a group draft without creating a saved chat until an interaction', async () => {
        vi.mocked(apiService.createCharacterGroupChat).mockResolvedValue({
            chat_id: 12,
            kind: 'character_group',
            character_ids: ['c1', 'c2'],
            characters: [
                CHAT_CHARACTER,
                { id: 'c2', name: 'Dorn', race: 'Dwarf', role: 'character', stats: {} },
            ],
            persona_id: 'p1',
            persona: CHAT_PERSONA,
            title: 'Lyra, Dorn',
            created_at: '2026-06-10T00:00:00',
            updated_at: '2026-06-10T00:00:00',
        })
        render(
            <DataProvider>
                <ChatProbe />
            </DataProvider>,
        )

        fireEvent.click(screen.getByText('start group chat'))

        expect(apiService.createCharacterGroupChat).not.toHaveBeenCalled()
        expect(screen.getByTestId('active-chat')).toHaveTextContent('draft-')
        fireEvent.click(screen.getByText('interact'))
        fireEvent.click(screen.getByText('interact'))
        await waitFor(() => expect(apiService.createCharacterGroupChat).toHaveBeenCalledExactlyOnceWith(['c1', 'c2'], 'p1'))
        await waitFor(() => expect(screen.getByTestId('active-chat')).toHaveTextContent('12'))
        expect(screen.getByTestId('active-chat-mode')).toHaveTextContent('text')
        expect(screen.getByTestId('active-persona')).toHaveTextContent('Aria')
    })

    it('opening multiple new chats leaves the saved list unchanged', async () => {
        render(<DataProvider><ChatProbe /></DataProvider>)
        await waitFor(() => expect(screen.getByTestId('chat-count')).toHaveTextContent('1'))
        for (let i = 0; i < 5; i++) fireEvent.click(screen.getByText('start chat'))
        expect(apiService.createCharacterChat).not.toHaveBeenCalled()
        expect(screen.getByTestId('chat-count')).toHaveTextContent('1')
    })

    it('stages Codex selections without saving a chat and applies them before its first message', async () => {
        const saved = { chat_id: 10, character_id: 'c1', persona_id: 'p1', codex_cards: [] }
        const card = { id: 'server-codex', kind: 'world', card_id: 'w2', enabled: true, snapshot: { name: 'Harbor' } }
        vi.mocked(apiService.createCharacterChat).mockResolvedValueOnce(saved)
        vi.mocked(apiService.addCharacterChatCodexCards).mockRejectedValueOnce(new Error('offline')).mockResolvedValueOnce({ ...saved, codex_cards: [card] })
        vi.mocked(apiService.updateCharacterChatCodexCard).mockResolvedValueOnce({ ...saved, codex_cards: [{ ...card, enabled: false }] })
        render(<DataProvider><ChatProbe /></DataProvider>)
        await waitFor(() => expect(screen.getByTestId('chat-count')).toHaveTextContent('1'))
        fireEvent.click(screen.getByText('start chat'))
        fireEvent.click(screen.getByText('load draft world'))
        fireEvent.click(screen.getByText('draft add codex'))
        fireEvent.click(screen.getByText('draft toggle codex'))
        expect(screen.getByTestId('active-codex-count')).toHaveTextContent('1')
        expect(apiService.createCharacterChat).not.toHaveBeenCalled()
        expect(apiService.addCharacterChatCodexCards).not.toHaveBeenCalled()
        expect(apiService.updateCharacterChatCodexCard).not.toHaveBeenCalled()
        await act(async () => { fireEvent.click(screen.getByText('interact')) })
        expect(screen.getByTestId('active-chat')).toHaveTextContent('draft-')
        fireEvent.click(screen.getByText('interact'))
        await waitFor(() => expect(screen.getByTestId('active-chat')).toHaveTextContent('10'))
        expect(apiService.createCharacterChat).toHaveBeenCalledTimes(1)
        expect(apiService.addCharacterChatCodexCards).toHaveBeenLastCalledWith(10, [{ kind: 'world', cardId: 'w2' }])
        expect(apiService.updateCharacterChatCodexCard).toHaveBeenCalledWith(10, 'server-codex', false)
    })

    it('removing a staged Codex card never creates a saved chat', async () => {
        render(<DataProvider><ChatProbe /></DataProvider>)
        await waitFor(() => expect(screen.getByTestId('chat-count')).toHaveTextContent('1'))
        fireEvent.click(screen.getByText('start chat'))
        fireEvent.click(screen.getByText('load draft world'))
        fireEvent.click(screen.getByText('draft add codex'))
        fireEvent.click(screen.getByText('draft remove codex'))
        expect(screen.getByTestId('active-codex-count')).toHaveTextContent('0')
        expect(apiService.createCharacterChat).not.toHaveBeenCalled()
        expect(apiService.deleteCharacterChatCodexCard).not.toHaveBeenCalled()
    })

    it('keeps the draft after a failed creation and allows retry', async () => {
        vi.mocked(apiService.createCharacterChat).mockRejectedValueOnce(new Error('offline')).mockResolvedValueOnce({ chat_id: 10, character_id: 'c1', persona_id: 'p1' })
        render(<DataProvider><ChatProbe /></DataProvider>)
        await waitFor(() => expect(screen.getByTestId('chat-count')).toHaveTextContent('1'))
        fireEvent.click(screen.getByText('start chat'))
        await act(async () => { fireEvent.click(screen.getByText('interact')) })
        expect(screen.getByTestId('active-chat')).toHaveTextContent('draft-')
        expect(screen.getByTestId('chat-count')).toHaveTextContent('1')
        fireEvent.click(screen.getByText('interact'))
        await waitFor(() => expect(screen.getByTestId('active-chat')).toHaveTextContent('10'))
        expect(apiService.createCharacterChat).toHaveBeenCalledTimes(2)
    })

    it('does not replace a newer draft when an older interaction finishes', async () => {
        let finish!: (chat: unknown) => void
        vi.mocked(apiService.createCharacterChat).mockReturnValueOnce(new Promise((resolve) => { finish = resolve }))
        render(<DataProvider><ChatProbe /></DataProvider>)
        await waitFor(() => expect(screen.getByTestId('chat-count')).toHaveTextContent('1'))
        fireEvent.click(screen.getByText('start chat'))
        fireEvent.click(screen.getByText('interact'))
        fireEvent.click(screen.getByText('start chat'))
        const newerDraft = screen.getByTestId('active-chat').textContent
        await act(async () => { finish({ chat_id: 10, character_id: 'c1', persona_id: 'p1' }) })
        expect(screen.getByTestId('active-chat')).toHaveTextContent(newerDraft!)
        expect(apiService.createCharacterChat).toHaveBeenCalledTimes(1)
    })

    it('forces text mode when resuming a group chat with a voice intent', async () => {
        render(
            <DataProvider>
                <ChatProbe />
            </DataProvider>,
        )
        await waitFor(() => expect(screen.getByTestId('chat-count')).toHaveTextContent('1'))

        // A stale voice intent must not mount the 1:1 CallScreen for a group room.
        fireEvent.click(screen.getByText('resume group voice'))

        await waitFor(() => expect(screen.getByTestId('active-chat')).toHaveTextContent('77'))
        expect(screen.getByTestId('active-chat-mode')).toHaveTextContent('text')
    })

    it('resume sets the active chat without any network call', async () => {
        render(
            <DataProvider>
                <ChatProbe />
            </DataProvider>,
        )
        await waitFor(() => expect(screen.getByTestId('chat-count')).toHaveTextContent('1'))

        fireEvent.click(screen.getByText('resume'))

        await waitFor(() => expect(screen.getByTestId('active-chat')).toHaveTextContent('9'))
        expect(screen.getByTestId('active-chat-mode')).toHaveTextContent('text')
        expect(apiService.getCharacterChats).toHaveBeenCalledTimes(1) // only the initial load
    })

    it('resume can mark an existing character chat as voice mode without network calls', async () => {
        render(
            <DataProvider>
                <ChatProbe />
            </DataProvider>,
        )
        await waitFor(() => expect(screen.getByTestId('chat-count')).toHaveTextContent('1'))

        fireEvent.click(screen.getByText('resume voice'))

        await waitFor(() => expect(screen.getByTestId('active-chat')).toHaveTextContent('9'))
        expect(screen.getByTestId('active-chat-mode')).toHaveTextContent('voice')
        expect(apiService.getCharacterChats).toHaveBeenCalledTimes(1)
    })

    it('updates active chat and list when chat codex changes', async () => {
        vi.mocked(apiService.addCharacterChatCodexCards).mockResolvedValue({
            ...CHAT_ROW,
            codex_cards: [
                ...(CHAT_ROW.codex_cards),
                {
                    id: 'codex-2',
                    kind: 'item',
                    card_id: 'i1',
                    enabled: true,
                    precedence: 1,
                    snapshot: { name: 'Glass Key', description: 'Opens locked weather.' },
                },
            ],
        })
        render(
            <DataProvider>
                <ChatProbe />
            </DataProvider>,
        )
        await waitFor(() => expect(screen.getByTestId('chat-count')).toHaveTextContent('1'))
        fireEvent.click(screen.getByText('resume'))
        await waitFor(() => expect(screen.getByTestId('active-codex-count')).toHaveTextContent('1'))

        fireEvent.click(screen.getByText('add codex'))

        await waitFor(() => expect(apiService.addCharacterChatCodexCards).toHaveBeenCalledWith(9, [{ kind: 'item', cardId: 'i1' }]))
        await waitFor(() => expect(screen.getByTestId('active-codex-count')).toHaveTextContent('2'))
        expect(screen.getByTestId('first-chat-codex-count')).toHaveTextContent('2')
    })

    it('delete removes the row and clears a matching active chat', async () => {
        render(
            <DataProvider>
                <ChatProbe />
            </DataProvider>,
        )
        await waitFor(() => expect(screen.getByTestId('chat-count')).toHaveTextContent('1'))
        fireEvent.click(screen.getByText('resume'))
        await waitFor(() => expect(screen.getByTestId('active-chat')).toHaveTextContent('9'))

        fireEvent.click(screen.getByText('delete'))

        await waitFor(() => expect(apiService.deleteCharacterChat).toHaveBeenCalledWith(9))
        await waitFor(() => expect(screen.getByTestId('chat-count')).toHaveTextContent('0'))
        expect(screen.getByTestId('active-chat')).toHaveTextContent('none')
    })
})

function AdventureProbe() {
    const ctx = useContext(DataContext)
    const [startedId, setStartedId] = useState('none')
    const [error, setError] = useState('')
    return (
        <div>
            <span data-testid="started-adventure">{startedId}</span>
            <span data-testid="adventure-count">{ctx?.inProgressAdventures.length}</span>
            <span data-testid="active-adventure">{ctx?.editingInProgress?.id}</span>
            <button onClick={() => { if (ctx?.editingInProgress) void ctx.ensureAdventureSession(ctx.editingInProgress).catch((err: Error) => setError(err.message)) }}>adventure interact</button>
            <button onClick={() => { if (ctx?.editingInProgress) void ctx.saveInProgressSnapshot(ctx.editingInProgress.id, SNAPSHOT) }}>edit draft snapshot</button>
            {error && <span role="alert">{error}</span>}
            <button
                onClick={() => {
                    void ctx?.startTemplate(TEMPLATE, CHAT_PERSONA)
                        .then((adventure) => setStartedId(adventure.id))
                        .catch((err: unknown) => setError(err instanceof Error ? err.message : 'Failed to start adventure'))
                }}
            >
                start adventure
            </button>
        </div>
    )
}

describe('DataProvider adventure starts', () => {
    beforeEach(() => {
        vi.clearAllMocks()
        setTestFeatureFlags({ adventures: true })
        vi.mocked(apiService.createAdventureSession).mockResolvedValue({
            adventure_id: 11,
            adventure_template: 't1',
            template_snapshot: {
                schema_version: 2,
                source: 'resolved_library_clone',
                template_card_id: 't1',
                template: { id: 't1', description: 'Open the gate', persona: CHAT_PERSONA, characters: [] },
            },
        })
    })

    afterEach(() => {
        vi.unstubAllEnvs()
    })

    it('opens an adventure draft and creates it only on the first interaction', async () => {
        render(
            <DataProvider>
                <AdventureProbe />
            </DataProvider>,
        )

        fireEvent.click(screen.getByText('start adventure'))

        await waitFor(() => expect(screen.getByTestId('started-adventure')).toHaveTextContent('draft-'))
        expect(apiService.createAdventureSession).not.toHaveBeenCalled()
        fireEvent.click(screen.getByText('adventure interact'))
        fireEvent.click(screen.getByText('adventure interact'))
        await waitFor(() => expect(apiService.createAdventureSession).toHaveBeenCalledExactlyOnceWith('t1', 'p1'))
        await waitFor(() => expect(screen.getByTestId('active-adventure')).toHaveTextContent('11'))
    })

    it('stages adventure edits locally and reuses the session if saving them fails', async () => {
        vi.mocked(apiService.updateAdventureSnapshot).mockRejectedValueOnce(new Error('offline')).mockResolvedValueOnce({ template_snapshot: SNAPSHOT })
        render(<DataProvider><AdventureProbe /></DataProvider>)
        fireEvent.click(screen.getByText('start adventure'))
        await waitFor(() => expect(screen.getByTestId('started-adventure')).toHaveTextContent('draft-'))
        fireEvent.click(screen.getByText('edit draft snapshot'))
        expect(apiService.createAdventureSession).not.toHaveBeenCalled()
        expect(apiService.updateAdventureSnapshot).not.toHaveBeenCalled()
        fireEvent.click(screen.getByText('adventure interact'))
        expect(await screen.findByRole('alert')).toHaveTextContent('offline')
        fireEvent.click(screen.getByText('adventure interact'))
        await waitFor(() => expect(screen.getByTestId('active-adventure')).toHaveTextContent('11'))
        expect(apiService.createAdventureSession).toHaveBeenCalledTimes(1)
        expect(apiService.updateAdventureSnapshot).toHaveBeenCalledTimes(2)
    })

    it('keeps the adventure draft when its first interaction fails to create a session', async () => {
        vi.mocked(apiService.createAdventureSession).mockRejectedValueOnce(new Error('session failed'))
        render(
            <DataProvider>
                <AdventureProbe />
            </DataProvider>,
        )

        fireEvent.click(screen.getByText('start adventure'))

        await waitFor(() => expect(screen.getByTestId('started-adventure')).toHaveTextContent('draft-'))
        fireEvent.click(screen.getByText('adventure interact'))
        expect(await screen.findByRole('alert')).toHaveTextContent('session failed')
        expect(screen.getByTestId('active-adventure')).toHaveTextContent('draft-')
        expect(screen.getByTestId('started-adventure')).toHaveTextContent('draft-')
    })
})

const PERSONA_DEFAULT = { id: 'p1', name: 'Aria', race: 'Human', role: 'persona' as const, is_default_persona: true, stats: {} }
const PERSONA_DRAFT = { id: 'p2', name: 'Bryn', race: 'Gnome', role: 'persona' as const, is_default_persona: false, has_draft: true, triggers: ['scout'], stats: {} }

function PersonaProbe() {
    const ctx = useContext(DataContext)
    return (
        <div>
            {ctx?.characters.map((c) => (
                <span key={c.id} data-testid={`persona-${c.id}`}>
                    {c.is_default_persona ? 'default' : 'normal'}
                    {c.has_draft ? ':draft' : ''}
                </span>
            ))}
            <button onClick={() => void ctx?.setDefaultPersona(PERSONA_DRAFT)}>promote</button>
        </div>
    )
}

describe('DataProvider.setDefaultPersona', () => {
    beforeEach(() => {
        vi.clearAllMocks()
    })

    it('sets the persona as default and mirrors the single-default rule locally', async () => {
        // Seed the library through the initial load so it isn't overwritten mid-test.
        vi.mocked(apiService.getCharacters).mockResolvedValue([PERSONA_DEFAULT, PERSONA_DRAFT])
        vi.mocked(apiService.setDefaultPersona).mockResolvedValue({
            id: 'p2',
            name: 'Bryn',
            race: 'Gnome',
            role: 'persona',
            is_default_persona: true,
        })
        render(
            <DataProvider>
                <PersonaProbe />
            </DataProvider>,
        )

        // Wait for the initial load to settle: Aria default, Bryn a non-default draft.
        await waitFor(() => expect(screen.getByTestId('persona-p1')).toHaveTextContent('default'))
        expect(screen.getByTestId('persona-p2')).toHaveTextContent('normal:draft')

        fireEvent.click(screen.getByText('promote'))

        await waitFor(() => expect(apiService.setDefaultPersona).toHaveBeenCalledWith('p2'))
        // Target becomes default (draft cleared); the previous default is demoted.
        await waitFor(() => expect(screen.getByTestId('persona-p2')).toHaveTextContent('default'))
        expect(screen.getByTestId('persona-p2')).not.toHaveTextContent('draft')
        expect(screen.getByTestId('persona-p1')).toHaveTextContent('normal')
    })
})

function Clearer() {
    const ctx = useContext(DataContext)
    return <button onClick={() => ctx?.clearAllData()}>clear</button>
}

describe('DataProvider.clearAllData', () => {
    beforeEach(() => {
        vi.clearAllMocks()
    })

    it('wipes all data through the single DELETE /user/data endpoint, not item-by-item', async () => {
        render(
            <DataProvider>
                <Clearer />
            </DataProvider>,
        )

        fireEvent.click(screen.getByText('clear'))

        await waitFor(() => {
            expect(apiService.deleteAllUserData).toHaveBeenCalledTimes(1)
        })
        // The legacy per-item delete path must no longer be used.
        expect(apiService.deleteCharacter).not.toHaveBeenCalled()
        expect(apiService.deleteWorld).not.toHaveBeenCalled()
        expect(apiService.deleteItem).not.toHaveBeenCalled()
        expect(apiService.deleteAdventureTemplate).not.toHaveBeenCalled()
        expect(apiService.deleteAdventureSession).not.toHaveBeenCalled()
    })
})

describe('DataProvider session persona boundaries and adventure recovery', () => {
    const savedSnapshot: AdventureSnapshot = { ...SNAPSHOT, template: { ...SNAPSHOT.template, id: 't1', persona: CHAT_PERSONA } }
    const savedSession = { adventure_id: 11, adventure_template: 't1', template_snapshot: savedSnapshot }
    const withPersona = (persona: AdventureSnapshot['template']['persona']): AdventureSnapshot => ({
        ...savedSnapshot, template: { ...savedSnapshot.template, persona },
    })
    let context: { current: NonNullable<ContextType<typeof DataContext>> }

    async function mount() {
        const rendered = renderHook(() => useContext(DataContext)!, { wrapper: DataProvider })
        context = rendered.result
        await act(async () => {})
    }

    beforeEach(() => {
        vi.clearAllMocks()
        setTestFeatureFlags({ adventures: true, groupChats: true })
        workspaceMock.status = 'ready'
        vi.mocked(apiService.getCharacters).mockResolvedValue([])
        vi.mocked(apiService.getCharacterChats).mockResolvedValue([])
        vi.mocked(apiService.createAdventureSession).mockReset().mockResolvedValue(savedSession)
        vi.mocked(apiService.updateAdventureSnapshot).mockReset().mockResolvedValue({ template_snapshot: savedSnapshot })
    })

    it.each(['chat', 'group', 'adventure'] as const)('rejects invalid %s personas without changing active state or calling creation APIs', async (kind) => {
        await mount()
        for (const persona of [CHAT_CHARACTER, { ...CHAT_PERSONA, role: undefined }, { ...CHAT_PERSONA, id: '' }, { ...CHAT_PERSONA, id: ' padded ' }]) {
            const start = () => kind === 'adventure' ? context.current.startTemplate(TEMPLATE, persona)
                : kind === 'group' ? context.current.startCharacterGroupChat([CHAT_CHARACTER, { ...CHAT_CHARACTER, id: 'c2' }], persona)
                : context.current.startCharacterChat(CHAT_CHARACTER, persona)
            await expect(start()).rejects.toBeInstanceOf(SessionPersonaError)
        }
        expect(context.current.activeCharacterChat).toBeNull()
        expect(context.current.editingInProgress).toBeNull()
        expect(apiService.createAdventureSession).not.toHaveBeenCalled()
        expect(apiService.createCharacterChat).not.toHaveBeenCalled()
        expect(apiService.createCharacterGroupChat).not.toHaveBeenCalled()
    })

    it('rejects a stale invalid chat draft before sending its persona id', async () => {
        await mount()
        act(() => context.current.resumeCharacterChat({ id: 'draft-legacy', isDraft: true, character_id: 'c1', persona_id: 'c2', persona: CHAT_CHARACTER }))
        await expect(context.current.ensureCharacterChatSession(context.current.activeCharacterChat!)).rejects.toBeInstanceOf(SessionPersonaError)
        expect(apiService.createCharacterChat).not.toHaveBeenCalled()
    })

    it('resumes saved sessions without requiring live library source cards', async () => {
        await mount()
        const savedChat = { id: '9', character: CHAT_CHARACTER, persona: CHAT_PERSONA }
        const savedAdventure: Adventure = { ...TEMPLATE, id: '11', status: 'in-progress', persona: CHAT_PERSONA, snapshot: savedSnapshot }
        act(() => { context.current.resumeCharacterChat(savedChat); context.current.editInProgress(savedAdventure) })
        await expect(context.current.ensureCharacterChatSession(savedChat)).resolves.toBe(9)
        await expect(context.current.ensureAdventureSession(savedAdventure)).resolves.toBe(11)
        expect(apiService.createAdventureSession).not.toHaveBeenCalled()
        expect(apiService.createCharacterChat).not.toHaveBeenCalled()
    })

    it('repairs a legacy adventure draft after replacing an invalid persona', async () => {
        await mount()
        let draft!: Adventure
        await act(async () => { draft = await context.current.startTemplate(TEMPLATE, CHAT_PERSONA) })
        act(() => context.current.editInProgress({ ...draft, persona: CHAT_CHARACTER,
            draft: { ...draft.draft!, personaId: 'c1' }, snapshot: withPersona(CHAT_CHARACTER) }))
        await expect(context.current.ensureAdventureSession(context.current.editingInProgress!)).rejects.toBeInstanceOf(SessionPersonaError)
        expect(apiService.createAdventureSession).not.toHaveBeenCalled()
        const corrected = withPersona({ ...CHAT_PERSONA, id: 'p2', source_card_id: 'p2' })
        vi.mocked(apiService.updateAdventureSnapshot).mockResolvedValue({ template_snapshot: corrected })
        await act(async () => { await context.current.saveInProgressSnapshot(draft.id, corrected) })
        expect(context.current.editingInProgress?.draft?.personaId).toBe('p2')
        await act(async () => { await context.current.ensureAdventureSession(context.current.editingInProgress!) })
        expect(apiService.createAdventureSession).toHaveBeenCalledExactlyOnceWith('t1', 'p2')
        expect(context.current.editingInProgress?.persona?.id).toBe('p2')
    })

    it('preserves the valid creation seed when the final snapshot persona is removed', async () => {
        await mount()
        await act(async () => { await context.current.startTemplate(TEMPLATE, CHAT_PERSONA) })
        const cleared = withPersona(null)
        vi.mocked(apiService.updateAdventureSnapshot).mockResolvedValue({ template_snapshot: cleared })
        await act(async () => { await context.current.saveInProgressSnapshot(context.current.editingInProgress!.id, cleared) })
        expect(context.current.editingInProgress?.draft?.personaId).toBe('p1')
        await act(async () => { await context.current.ensureAdventureSession(context.current.editingInProgress!) })
        expect(apiService.createAdventureSession).toHaveBeenCalledExactlyOnceWith('t1', 'p1')
        expect(apiService.updateAdventureSnapshot).toHaveBeenCalledWith(11, expect.objectContaining({ template: expect.objectContaining({ persona: null }) }))
        expect(context.current.editingInProgress?.persona).toBeUndefined()
    })

    it('never refills a session from a renamed live template, even after clearing its persona or worlds', async () => {
        const live = { id: 't1', name: 'Different', description: 'New library premise', image_url: '/new-image',
            theme_song_url: '/new-song', characters: [{ name: 'Library name' }] }
        const session = { ...savedSession, template_snapshot: { ...savedSnapshot,
            template: { ...savedSnapshot.template, world: [{ id: 'w1', name: 'Bay' }] } } }
        vi.mocked(apiService.getAdventureTemplates).mockResolvedValueOnce([live])
        vi.mocked(apiService.getAdventureSessions).mockResolvedValueOnce([session])
        await mount()
        const original = context.current.inProgressAdventures[0]
        expect(original.characters[0].name).toBe('Dorn the Bold')
        expect(original.image_url).toBeUndefined()
        expect(original.theme_song_url).toBeUndefined()
        expect(original.world?.name).toBe('Bay')
        act(() => context.current.editInProgress(original))
        const cleared = { ...savedSnapshot, template: { ...savedSnapshot.template, persona: null, characters: [], world: [] } }
        vi.mocked(apiService.updateAdventureSnapshot).mockResolvedValue({ template_snapshot: cleared })
        await act(async () => { await context.current.saveInProgressSnapshot('11', cleared) })
        for (const adventure of [context.current.inProgressAdventures[0], context.current.editingInProgress!]) {
            expect(adventure.characters).toEqual([])
            expect(adventure.worlds).toEqual([])
            expect(adventure.world).toBeUndefined()
            expect(adventure.persona).toBeUndefined()
        }
        expect(context.current.templateAdventures[0].image_url).toBe(live.image_url)
    })

    it('keeps the server template name when saving cast edits made before the first adventure message', async () => {
        const namedSnapshot = { ...savedSnapshot, template: { ...savedSnapshot.template, name: 'Gathering of wizards' } }
        vi.mocked(apiService.createAdventureSession).mockResolvedValue({ ...savedSession, template_snapshot: namedSnapshot })
        vi.mocked(apiService.updateAdventureSnapshot).mockImplementation(async (_id, snapshot) => {
            if (!snapshot.template.name) throw new Error('template.name is required')
            return { template_snapshot: snapshot }
        })
        await mount()
        await act(async () => { await context.current.startTemplate(TEMPLATE, CHAT_PERSONA) })
        const draft = context.current.editingInProgress!
        expect(draft.snapshot?.template.name).toBeUndefined()
        const edited = { ...draft.snapshot!, template: {
            ...draft.snapshot!.template,
            description: 'The river has fallen silent.',
            characters: [{ ...CHAT_CHARACTER, source_card_id: CHAT_CHARACTER.id }],
        } }
        await act(async () => { await context.current.saveInProgressSnapshot(draft.id, edited) })
        await act(async () => { await context.current.ensureAdventureSession(context.current.editingInProgress!) })
        expect(apiService.createAdventureSession).toHaveBeenCalledExactlyOnceWith('t1', 'p1')
        expect(apiService.updateAdventureSnapshot).toHaveBeenCalledWith(11, expect.objectContaining({ template: expect.objectContaining({
            name: 'Gathering of wizards', description: 'The river has fallen silent.',
            characters: [expect.objectContaining({ id: CHAT_CHARACTER.id })],
        }) }))
        expect(context.current.editingInProgress?.snapshot?.template.name).toBe('Gathering of wizards')
    })

    it('rejects non-persona snapshot additions for both local drafts and saved sessions', async () => {
        await mount()
        await act(async () => { await context.current.startTemplate(TEMPLATE, CHAT_PERSONA) })
        for (const id of [context.current.editingInProgress!.id, '11']) {
            await expect(context.current.saveInProgressSnapshot(id, withPersona(CHAT_CHARACTER))).rejects.toBeInstanceOf(SessionPersonaError)
        }
        expect(context.current.editingInProgress?.persona).toEqual(CHAT_PERSONA)
        expect(apiService.updateAdventureSnapshot).not.toHaveBeenCalled()
    })

    it('rejects draft edits while creation is pending and still creates only once', async () => {
        await mount()
        await act(async () => { await context.current.startTemplate(TEMPLATE, CHAT_PERSONA) })
        let finish!: (value: typeof savedSession) => void
        vi.mocked(apiService.createAdventureSession).mockReturnValue(new Promise((resolve) => { finish = resolve }))
        let request!: Promise<number>
        act(() => { request = context.current.ensureAdventureSession(context.current.editingInProgress!) })
        await expect(context.current.saveInProgressSnapshot(context.current.editingInProgress!.id, withPersona({ ...CHAT_PERSONA, id: 'p2' }))).rejects.toThrow('Wait for session setup')
        expect(context.current.editingInProgress?.draft?.personaId).toBe('p1')
        await act(async () => { finish(savedSession); await request })
        expect(apiService.createAdventureSession).toHaveBeenCalledTimes(1)
        expect(context.current.editingInProgress?.id).toBe('11')
    })

    it('reuses the created session when a corrected snapshot save fails, even if the persona is edited again', async () => {
        await mount()
        await act(async () => { await context.current.startTemplate(TEMPLATE, CHAT_PERSONA) })
        await act(async () => { await context.current.saveInProgressSnapshot(context.current.editingInProgress!.id, withPersona({ ...CHAT_PERSONA, id: 'p2' })) })
        vi.mocked(apiService.updateAdventureSnapshot).mockRejectedValueOnce(new Error('offline'))
        await act(async () => { await expect(context.current.ensureAdventureSession(context.current.editingInProgress!)).rejects.toThrow('offline') })
        const edited = withPersona({ ...CHAT_PERSONA, id: 'p3' })
        vi.mocked(apiService.updateAdventureSnapshot).mockResolvedValue({ template_snapshot: edited })
        await act(async () => { await context.current.saveInProgressSnapshot(context.current.editingInProgress!.id, edited) })
        await act(async () => { await context.current.ensureAdventureSession(context.current.editingInProgress!) })
        expect(apiService.createAdventureSession).toHaveBeenCalledExactlyOnceWith('t1', 'p2')
        expect(apiService.updateAdventureSnapshot).toHaveBeenCalledTimes(2)
        expect(context.current.editingInProgress?.persona?.id).toBe('p3')
    })
})
