import { setTestFeatureFlags } from '@/shared/hooks/testing/featureFlagTestUtils'
import { act, fireEvent, render, screen, waitFor, within } from '@testing-library/react'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import type { MediaQuoteRequest } from '@/shared/types/credits.types'
import { generateImage, renderWithCredits } from '@/test-utils/generateImage'
import { resetTestSession, signInTestUser } from '@/test-utils/authSession'
import { openCardRequest } from '@/test/openCardFixture'

const mocks = vi.hoisted(() => ({
    // Workspace R1: the committed workspace, the captured creation origin and scoped clients.
    workspace: null as unknown as WorkspaceTestState,
    origin: {
        origin: null as { workspaceId: string; collectionId: string | null; returnTo: null } | null,
        isCaptured: false,
        capture: vi.fn(),
        clear: vi.fn(),
        registerReturnHandler: vi.fn(),
        returnToLibrary: vi.fn<(created: unknown) => boolean>(() => false),
    },
    withWorkspace: vi.fn(),
    getCollection: vi.fn(),
    setPage: vi.fn(),
    goBack: vi.fn(),
    loadData: vi.fn(),
    openLoginModal: vi.fn(),
    registerThemeSongJob: vi.fn(),
    currentPage: 'character',
    currentHash: '',
    writeOpenCard: vi.fn(),
    createAssistantConversation: vi.fn(),
    listAssistantConversations: vi.fn(),
    getAssistantConversation: vi.fn(),
    streamAssistantMessage: vi.fn(),
    setEditingCharacter: vi.fn(),
    replaceHash: vi.fn(),
    createCharacter: vi.fn(),
    updateCharacter: vi.fn(),
    deleteCharacter: vi.fn(),
    generateCardPortrait: vi.fn(),
    getImageProfiles: vi.fn(async () => (await import('@/features/imageProfiles/imageProfileFixtures')).appList),
    getCharacter: vi.fn(),
    getCardDraft: vi.fn(),
    saveCardDraft: vi.fn(),
    discardCardDraft: vi.fn(),
    publishCardDraft: vi.fn(),
    restoreVersionIntoDraft: vi.fn(),
    getCardVersion: vi.fn(),
    getPublishedBody: vi.fn(),
    setCardMedia: vi.fn(),
    listWorkspaceMedia: vi.fn(),
    listCardVersions: vi.fn(),
    isAuthenticated: true,
    // The signed-in account: what the browser remembers for a creator is kept per account.
    userHash: 'author-1' as string | null,
    editingCharacter: null as Record<string, unknown> | null,
    cardEdit: null as Record<string, unknown> | null,
    characters: [] as Record<string, unknown>[],
    // The props the creator passes to the voice picker (a spy around the real picker).
    pickerProps: null as Record<string, unknown> | null,
}))

vi.mock('@/features/voices', async (importOriginal) => {
    const actual = await importOriginal<typeof import('@/features/voices')>()
    const { createElement } = await import('react')
    return {
        ...actual,
        VoicePicker: (props: Parameters<typeof actual.VoicePicker>[0]) => {
            mocks.pickerProps = props as unknown as Record<string, unknown>
            return createElement(actual.VoicePicker, props)
        },
    }
})

vi.mock('@/features/workspaces/originNavigation', () => ({
    useOriginNavigation: () => ({ navigateToOrigin: vi.fn(), registerOriginNavigator: () => () => undefined }),
}))

vi.mock('@/app/hooks', () => ({
    useNavigation: () => ({ currentPage: mocks.currentPage, setPage: mocks.setPage, goBack: mocks.goBack, cardEdit: mocks.cardEdit, currentHash: mocks.currentHash, replaceHash: mocks.replaceHash, registerNavigationInterceptor: () => () => {} }),
    useData: () => ({
        editingCharacter: mocks.editingCharacter,
        setEditingCharacter: mocks.setEditingCharacter,
        loadData: mocks.loadData,
        characters: mocks.characters,
    }),
    useAuth: () => ({ isAuthenticated: mocks.isAuthenticated, openLoginModal: mocks.openLoginModal, userHash: mocks.userHash }),
    useBackgroundTasks: () => ({ tasks: [], registerThemeSongJob: mocks.registerThemeSongJob }),
}))

vi.mock('@/app/hooks/useWorkspace', () => ({ useWorkspace: () => mocks.workspace.value() }))

vi.mock('@/features/library/creationOrigin', async (importOriginal) => ({
    ...(await importOriginal<typeof import('@/features/library/creationOrigin')>()),
    useCreationOrigin: () => mocks.origin,
}))

vi.mock('@/infrastructure/api', () => ({
    ApiError: class ApiError extends Error { status = 500; isTransient = true },
    NOTIFICATIONS_CHANGED_EVENT: 'notifications:changed',
    resolveMediaUrl: (url?: string | null) => url ?? undefined,
    isProtectedMediaUrl: () => false,
    isWorkspaceApiError: (error: unknown, code: string) => (error as { code?: string } | null)?.code === code,
    apiService: {
        withWorkspace: mocks.withWorkspace,
        getCollection: mocks.getCollection,
        writeOpenCard: mocks.writeOpenCard,
        createAssistantConversation: mocks.createAssistantConversation,
        listAssistantConversations: mocks.listAssistantConversations,
        getAssistantConversation: mocks.getAssistantConversation,
        streamAssistantMessage: mocks.streamAssistantMessage,
        createCharacter: mocks.createCharacter,
        updateCharacter: mocks.updateCharacter,
        deleteCharacter: mocks.deleteCharacter,
        generateCardPortrait: mocks.generateCardPortrait,
        getImageProfiles: mocks.getImageProfiles,
        quoteMedia: vi.fn(async (request: MediaQuoteRequest) => (await import('@/test/fixtures/mediaQuote')).mediaQuote(request)),
        getCharacter: mocks.getCharacter,
        getCardDraft: mocks.getCardDraft,
        saveCardDraft: mocks.saveCardDraft,
        discardCardDraft: mocks.discardCardDraft,
        publishCardDraft: mocks.publishCardDraft,
        restoreVersionIntoDraft: mocks.restoreVersionIntoDraft,
        getCardVersion: mocks.getCardVersion,
        getPublishedBody: mocks.getPublishedBody,
        setCardMedia: mocks.setCardMedia,
        listWorkspaceMedia: mocks.listWorkspaceMedia,
        listCardVersions: mocks.listCardVersions,
        waitForImageJob: vi.fn(),
        listThemeSongs: vi.fn().mockResolvedValue({ items: [] }),
        // The media section's music models (`useMusicModels`).
        getThemeSongModels: vi.fn(async () => (await import('@/features/musicModels/musicModelFixtures')).musicModelList),
        setThemeSongPreference: vi.fn(async () => (await import('@/features/musicModels/musicModelFixtures')).musicModelList),
    },
}))

import { i18n } from '@/app/i18n'
import { ApiError, apiService } from '@/infrastructure/api'
import { authSession } from '@/infrastructure/api/authSession'

let voiceAccount = 0
import {
    createWorkspaceTestState,
    OTHER_WORKSPACE_ID,
    TEST_COLLECTION_ID,
    TEST_WORKSPACE_ID,
    testWorkspace,
    type WorkspaceTestState,
} from '@/shared/hooks/testing/workspaceTestUtils'
import { ELEVENLABS_CAPABILITIES, CATALOG_MAREN_HOUSE, CATALOG_SELA_LEAVING, VOICE_KEY_MAREN, VOICE_KEY_SELA } from '@/features/voices/fixtures'
import { CharacterCreator } from './CharacterCreator'

beforeEach(() => {
    mocks.withWorkspace.mockImplementation((workspaceId: string, options: { initialCollectionIds?: readonly string[] } = {}) =>
        Object.assign(Object.create(apiService), { workspaceScope: { workspaceId, initialCollectionIds: [...(options.initialCollectionIds ?? [])] } }))
    mocks.workspace = createWorkspaceTestState({ api: mocks.withWorkspace(TEST_WORKSPACE_ID) })
    mocks.withWorkspace.mockClear()
    mocks.origin.origin = { workspaceId: TEST_WORKSPACE_ID, collectionId: null, returnTo: null }
    mocks.origin.isCaptured = false
    mocks.origin.returnToLibrary.mockImplementation(() => false)
    mocks.getCollection.mockResolvedValue({ id: TEST_COLLECTION_ID, name: 'Heroes' })
    mocks.getCharacter.mockImplementation(async id => ({ id, visual: { revision: 0, primary_asset_id: null } }))
})

/** The workspace scope (id + initial collections) a mocked API call was made through. */
function scopeOf(fn: { mock: { contexts: unknown[] } }, index = 0) {
    return (fn.mock.contexts[index] as { workspaceScope?: unknown } | undefined)?.workspaceScope
}

/** The other workspace is archived (read-only until restored). */
function archiveOtherWorkspace() {
    mocks.workspace = createWorkspaceTestState({
        api: mocks.withWorkspace(TEST_WORKSPACE_ID),
        workspaces: [
            testWorkspace(TEST_WORKSPACE_ID, 'Main library'),
            testWorkspace(OTHER_WORKSPACE_ID, 'Novel A', { archived_at: '2026-10-10T00:00:00Z' }),
        ],
    })
}

/** Opened from a Library folder: saves there and returns to the Library afterwards. */
function captureFolderOrigin() {
    mocks.origin.origin = { workspaceId: TEST_WORKSPACE_ID, collectionId: TEST_COLLECTION_ID, returnTo: null }
    mocks.origin.isCaptured = true
    mocks.origin.returnToLibrary.mockImplementation(() => true)
}

beforeEach(() => {
    mocks.characters = []
})

/** The optional categories are closed rows under the essentials: open one to reach its fields. */
function openRow(name: string) {
    const header = screen.getByRole('button', { name })
    if (header.getAttribute('aria-expanded') !== 'true') fireEvent.click(header)
}

/** A new card needs a name and a description; everything else is optional. */
function fillEssentials(name: string) {
    fireEvent.change(screen.getByPlaceholderText(/lyra emberwind/i), { target: { value: name } })
    fireEvent.change(screen.getByRole('textbox', { name: /^description/i }), {
        target: { value: `${name} keeps the forge lit and never leaves a job half done.` },
    })
}

/** A whole card being written for the open form, held until the test lets it arrive. */
const openCard = (card: Record<string, unknown>) => openCardRequest(mocks.writeOpenCard, card)

describe('CharacterCreator AI generation', () => {
    beforeEach(() => {
        vi.clearAllMocks()
        mocks.isAuthenticated = true
        mocks.editingCharacter = null
        mocks.cardEdit = null
        mocks.listAssistantConversations.mockResolvedValue({ conversations: [] })
        mocks.createAssistantConversation.mockResolvedValue({
            conversation: { conversation_id: 1, kind: 'card', card_type: 'character', card_id: null, title: 'Untitled Character' },
            messages: [],
            target: null,
            target_cas: null,
        })
        const assistantResponse = {
            conversation: { conversation_id: 1, kind: 'card', card_type: 'character', card_id: 'char-1', title: 'Untitled Character' },
            messages: [
                { message_id: 10, conversation_id: 1, sequence_no: 1, role: 'user', status: 'completed', content: 'Generate a moon scout' },
                { message_id: 11, conversation_id: 1, sequence_no: 2, role: 'assistant', status: 'completed', content: 'Created Nyra.' },
            ],
            target: {
                id: 'char-1',
                name: 'Nyra',
                race: 'moon elf',
                description: 'A quiet scout of the lunar dunes.',
                triggers: ['scout', 'moon'],
                category: [{ name: 'Stats', attributes: [{ Agility: '8', Wisdom: '6' }] }],
            },
        }
        mocks.streamAssistantMessage.mockImplementation(async (_conversationId: number, _body: unknown, onEvent: (event: Record<string, unknown>) => void) => {
            onEvent({ type: 'final', ...assistantResponse })
        })
        mocks.loadData.mockResolvedValue(undefined)
        mocks.createCharacter.mockResolvedValue({ id: 'char-1', name: 'Nyra', race: 'moon elf' })
    })

    it('opens Chara Studio from the character assistant over the unsaved form and returns to the same message', async () => {
        render(<CharacterCreator />)
        fireEvent.click(screen.getByRole('button', { name: /open the copilot/i }))
        const chat = within(screen.getByRole('dialog', { name: 'Copilot' }))
        const input = chat.getByRole('textbox')
        fireEvent.change(input, { target: { value: 'Crea un retrato bajo la lluvia' } })
        const studio = chat.getByRole('button', { name: 'Chara Studio' })
        await waitFor(() => expect(studio).toBeEnabled())
        fireEvent.click(studio)
        // The studio dialog is a lazy chunk: under a full parallel run its import takes more than a second.
        const editor = within(await screen.findByRole('dialog', { name: 'Chara Studio' }, { timeout: 5000 }))
        expect(editor.getByRole('button', { name: 'Create' })).toHaveAttribute('aria-pressed', 'true')
        expect(editor.getByRole('textbox', { name: 'Art direction' })).toHaveValue('Crea un retrato bajo la lluvia')
        fireEvent.click(editor.getByRole('button', { name: 'Back to the assistant' }))
        expect(input).toHaveValue('Crea un retrato bajo la lluvia')
        expect(mocks.setPage).not.toHaveBeenCalled()
        expect(mocks.streamAssistantMessage).not.toHaveBeenCalled()
        expect(mocks.createCharacter).not.toHaveBeenCalled()
        expect(mocks.generateCardPortrait).not.toHaveBeenCalled()
    })

    it('asks Chara Studio for the description of a character that does not exist yet before it saves', async () => {
        render(<CharacterCreator />)
        fireEvent.click(screen.getByRole('button', { name: /open the copilot/i }))
        const chat = within(screen.getByRole('dialog', { name: 'Copilot' }))
        fireEvent.change(chat.getByRole('textbox'), { target: { value: 'A portrait in the rain' } })
        const studio = chat.getByRole('button', { name: 'Chara Studio' })
        await waitFor(() => expect(studio).toBeEnabled())
        fireEvent.click(studio)
        const editor = within(await screen.findByRole('dialog', { name: 'Chara Studio' }, { timeout: 5000 }))

        // The idea opens on the image editor; the sheet is where the character is saved.
        fireEvent.click(editor.getByRole('button', { name: 'Visual sheet' }))
        fireEvent.click(editor.getByRole('button', { name: 'Save character' }))
        const details = within(await screen.findByRole('dialog', { name: 'Edit character details' }))
        expect(details.getByText('Enter a name, a species and a description to save this character.')).toBeInTheDocument()
        fireEvent.change(details.getByRole('textbox', { name: 'Name' }), { target: { value: 'Nyra' } })
        fireEvent.change(details.getByRole('textbox', { name: 'Race / Species' }), { target: { value: 'Moon elf' } })
        // Name and species were enough before; a new card needs its description too.
        expect(details.getByRole('button', { name: 'Save character' })).toBeDisabled()
        fireEvent.change(details.getByRole('textbox', { name: 'Description' }), { target: { value: '   ' } })
        expect(details.getByRole('button', { name: 'Save character' })).toBeDisabled()
        expect(mocks.createCharacter).not.toHaveBeenCalled()

        fireEvent.change(details.getByRole('textbox', { name: 'Description' }), { target: { value: 'A scout who maps the ice roads.' } })
        fireEvent.click(details.getByRole('button', { name: 'Save character' }))

        await waitFor(() => expect(mocks.createCharacter).toHaveBeenCalledTimes(1))
        expect(mocks.createCharacter.mock.calls[0][0]).toMatchObject({
            name: 'Nyra', race: 'Moon elf', description: 'A scout who maps the ice roads.',
        })
    })

    it('writes the whole card from the first message to the copilot, and saves nothing', async () => {
        const write = openCard({
            name: 'Nyra', race: 'moon elf', description: 'A quiet scout of the lunar dunes.', triggers: ['scout', 'moon'],
            category: [{ name: 'Stats', attributes: [{ Agility: '8', Wisdom: '6' }] }],
        })
        render(<CharacterCreator />)
        fireEvent.click(screen.getByRole('button', { name: /open the copilot/i }))
        const chat = within(screen.getByRole('dialog', { name: 'Copilot' }))
        fireEvent.change(chat.getByPlaceholderText(/describe the character in one sentence/i), { target: { value: 'Generate a moon scout' } })
        fireEvent.click(chat.getByRole('button', { name: /send message/i }))

        await waitFor(() => expect(mocks.writeOpenCard).toHaveBeenCalledOnce())
        expect(mocks.writeOpenCard.mock.calls[0].slice(0, 2)).toEqual(['character', 'Generate a moon scout'])
        expect(mocks.streamAssistantMessage).not.toHaveBeenCalled()

        await act(async () => write.finish())
        expect(screen.getByDisplayValue('Nyra')).toBeInTheDocument()
        expect(screen.getByDisplayValue('moon elf')).toBeInTheDocument()
        expect(mocks.createCharacter).not.toHaveBeenCalled()
        expect(mocks.setEditingCharacter).not.toHaveBeenCalledWith(expect.anything())

        // It reaches the library when the author creates it, traits included.
        fireEvent.click(screen.getByRole('button', { name: /^create character$/i }))
        await waitFor(() => expect(mocks.createCharacter).toHaveBeenCalledWith(expect.objectContaining({ name: 'Nyra', race: 'moon elf', triggers: ['scout', 'moon'] })))
        const stats = mocks.createCharacter.mock.calls[0][0].category.find((category: { name: string }) => category.name === 'Stats')
        expect(stats.attributes).toEqual(expect.arrayContaining([{ Agility: '8' }, { Wisdom: '6' }]))
    })

    it('keeps the author’s words when it writes the rest, and takes back only its own', async () => {
        const write = openCard({ name: 'Nyra', race: 'moon elf', description: 'A quiet scout of the lunar dunes.', greeting: 'You came.' })
        render(<CharacterCreator />)
        fireEvent.click(screen.getByRole('button', { name: /^start blank$/i }))
        fireEvent.change(screen.getByPlaceholderText(/lyra emberwind/i), { target: { value: 'Ysolde' } })
        fireEvent.click(screen.getByRole('button', { name: 'Back' }))
        fireEvent.change(screen.getByRole('textbox'), { target: { value: 'Generate a moon scout' } })
        fireEvent.click(screen.getByRole('button', { name: /write the card/i }))
        await waitFor(() => expect(mocks.writeOpenCard).toHaveBeenCalledOnce())
        expect(mocks.writeOpenCard.mock.calls[0][2]).toMatchObject({ current: { name: 'Ysolde' } })
        await act(async () => write.finish())
        expect(screen.getByDisplayValue('Ysolde')).toBeInTheDocument()
        expect(screen.getByDisplayValue('You came.')).toBeInTheDocument()

        // One field goes back on its own; the rest of the turn stays.
        fireEvent.click(screen.getByRole('button', { name: 'Undo: First message' }))
        expect(screen.queryByDisplayValue('You came.')).toBeNull()
        expect(screen.getByDisplayValue('A quiet scout of the lunar dunes.')).toBeInTheDocument()
        expect(screen.getByDisplayValue('Ysolde')).toBeInTheDocument()
    })

    it('opens login modal instead of opening the assistant when unauthenticated', async () => {
        mocks.isAuthenticated = false
        render(<CharacterCreator />)

        fireEvent.click(screen.getByRole('button', { name: /open the copilot/i }))

        await waitFor(() => expect(mocks.openLoginModal).toHaveBeenCalledTimes(1))
        expect(mocks.createAssistantConversation).not.toHaveBeenCalled()
        expect(mocks.streamAssistantMessage).not.toHaveBeenCalled()
        expect(mocks.loadData).not.toHaveBeenCalled()
    })
})

describe('CharacterCreator role payload', () => {
    beforeEach(() => {
        vi.clearAllMocks()
        mocks.isAuthenticated = true
        mocks.editingCharacter = null
        mocks.cardEdit = null
        mocks.listAssistantConversations.mockResolvedValue({ conversations: [] })
        mocks.createCharacter.mockResolvedValue({ id: 'p1', name: 'Aria', race: 'Human', role: 'persona', is_default_persona: true })
        mocks.loadData.mockResolvedValue(undefined)
    })

    it('creates a default persona card when the persona role is selected', async () => {
        render(<CharacterCreator />)

        // Create mode opens on the template gallery — continue with the standard fields.
        fireEvent.click(screen.getByRole('button', { name: /^start blank$/i }))

        fireEvent.click(screen.getByText('User persona').closest('button')!)
        openRow('Chat settings')
        fireEvent.click(screen.getByLabelText(/use as default persona/i))
        fillEssentials('Aria')
        openRow('Portrait and theme')
        fireEvent.change(screen.getByPlaceholderText(/elf, human, construct/i), { target: { value: 'Human' } })
        fireEvent.click(screen.getByRole('button', { name: /^Create Character$/i }))

        await waitFor(() =>
            expect(mocks.createCharacter).toHaveBeenCalledWith(
                expect.objectContaining({
                    name: 'Aria',
                    race: 'Human',
                    role: 'persona',
                    is_default_persona: true,
                }),
            ),
        )
    })

    it('creates an AI character with a card-specific default chat persona', async () => {
        mocks.characters = [{ id: 'p2', name: 'Sera', race: 'Elf', role: 'persona' }]
        mocks.createCharacter.mockResolvedValue({ id: 'c1', name: 'Lyra', race: 'Human', role: 'character', default_persona_id: 'p2' })
        render(<CharacterCreator />)

        fireEvent.click(screen.getByRole('button', { name: /^start blank$/i }))
        openRow('Chat settings')
        fireEvent.click(screen.getByRole('combobox', { name: /default 1:1 chat persona/i }))
        fireEvent.click(screen.getByText('Sera'))
        fillEssentials('Lyra')
        openRow('Portrait and theme')
        fireEvent.change(screen.getByPlaceholderText(/elf, human, construct/i), { target: { value: 'Human' } })
        fireEvent.click(screen.getByRole('button', { name: /^Create Character$/i }))

        await waitFor(() =>
            expect(mocks.createCharacter).toHaveBeenCalledWith(
                expect.objectContaining({
                    name: 'Lyra',
                    race: 'Human',
                    role: 'character',
                    default_persona_id: 'p2',
                }),
            ),
        )
    })

    it('serializes guided template fields into the category payload via "use example"', async () => {
        mocks.createCharacter.mockResolvedValue({ id: 'c2', name: 'Mara' })
        const { container } = render(<CharacterCreator />)

        // Pick a starting shape from the gallery.
        fireEvent.click(screen.getByRole('button', { name: /^start from a template$/i }))
        fireEvent.click(screen.getByRole('menuitem', { name: /the adversary/i }))

        fillEssentials('Mara')

        // The template's guided fields are active with ghost examples; copy one in.
        openRow('Drives & Fears')
        const motivation = screen.getByLabelText('Motivation')
        expect(motivation).toHaveAttribute(
            'placeholder',
            'To finish the great work — they genuinely believe the world will thank them.',
        )
        const motivationRow = container.querySelector('[data-guided-field="personality.motivation"]') as HTMLElement
        fireEvent.click(within(motivationRow).getByRole('button', { name: /use example/i }))

        fireEvent.click(screen.getByRole('button', { name: /^Create Character$/i }))

        await waitFor(() => expect(mocks.createCharacter).toHaveBeenCalledTimes(1))
        const payload = mocks.createCharacter.mock.calls[0][0]
        const personality = payload.category.find((c: { name: string }) => c.name === 'Personality')
        expect(personality).toBeDefined()
        expect(personality.description).toBe('What drives this character in play.')
        expect(personality.attributes).toContainEqual({
            Motivation: 'To finish the great work — they genuinely believe the world will thank them.',
        })
    })

    it('removes a guided field so it no longer serializes', async () => {
        mocks.createCharacter.mockResolvedValue({ id: 'c3', name: 'Bren' })
        render(<CharacterCreator />)

        fireEvent.click(screen.getByRole('button', { name: /^start blank$/i }))
        fillEssentials('Bren')

        openRow('Drives & Fears')
        const motivation = screen.getByLabelText('Motivation')
        fireEvent.change(motivation, { target: { value: 'Win the contest' } })
        // Remove the filled field — confirm in the dialog — then save.
        fireEvent.click(screen.getByRole('button', { name: /remove motivation/i }))
        fireEvent.click(screen.getByRole('button', { name: /^Discard$/ }))

        fireEvent.click(screen.getByRole('button', { name: /^Create Character$/i }))

        await waitFor(() => expect(mocks.createCharacter).toHaveBeenCalledTimes(1))
        const payload = mocks.createCharacter.mock.calls[0][0]
        expect(payload.category.find((c: { name: string }) => c.name === 'Personality')).toBeUndefined()
    })
})

describe('CharacterCreator navigation', () => {
    beforeEach(() => {
        vi.clearAllMocks()
        mocks.isAuthenticated = true
        mocks.editingCharacter = null
        mocks.cardEdit = null
        mocks.createCharacter.mockResolvedValue({ id: 'c4', name: 'Bren', race: 'Dwarf' })
        mocks.loadData.mockResolvedValue(undefined)
        mocks.listAssistantConversations.mockResolvedValue({ conversations: [] })
    })

    it('stays in the editor after creating a new character (draft/publish from here)', async () => {
        render(<CharacterCreator />)

        fireEvent.click(screen.getByRole('button', { name: /^start blank$/i }))
        fillEssentials('Bren')
        fireEvent.click(screen.getByRole('button', { name: /^Create Character$/i }))

        await waitFor(() => expect(mocks.createCharacter).toHaveBeenCalledTimes(1))
        // New model: creating transitions into edit mode (so Publish/history are available)
        // instead of navigating away.
        await waitFor(() => expect(mocks.setEditingCharacter).toHaveBeenCalledWith(expect.objectContaining({ id: 'c4' })))
        expect(mocks.goBack).not.toHaveBeenCalledWith('landing')
        expect(mocks.setPage).not.toHaveBeenCalledWith('landing')
    })

    it('returns to the origin from edit back and from Escape', () => {
        mocks.editingCharacter = { id: 'char-1', name: 'Nyra', race: 'moon elf', description: '', triggers: [] }
        const { rerender } = render(<CharacterCreator />)

        fireEvent.click(screen.getByRole('button', { name: /^Back$/i }))
        expect(mocks.setEditingCharacter).toHaveBeenCalledWith(null)
        expect(mocks.goBack).toHaveBeenCalledWith('landing')

        vi.clearAllMocks()
        mocks.editingCharacter = { id: 'char-1', name: 'Nyra', race: 'moon elf', description: '', triggers: [] }
        rerender(<CharacterCreator />)

        // The form has no cancel button: the bar's Back and Escape leave it.
        fireEvent.keyDown(screen.getByDisplayValue('Nyra'), { key: 'Escape' })
        expect(mocks.setEditingCharacter).toHaveBeenCalledWith(null)
        expect(mocks.goBack).toHaveBeenCalledWith('landing')
    })

    it('returns to the template picker before leaving an unsaved create form', () => {
        render(<CharacterCreator />)

        fireEvent.click(screen.getByRole('button', { name: /^start blank$/i }))
        fireEvent.click(screen.getByRole('button', { name: /^Back$/i }))

        expect(mocks.goBack).not.toHaveBeenCalled()
        expect(screen.getByRole('button', { name: /^start blank$/i })).toBeInTheDocument()
    })

    it('flags a required field on blur, before any submit', () => {
        render(<CharacterCreator />)
        fireEvent.click(screen.getByRole('button', { name: /^start blank$/i }))

        const nameInput = screen.getByPlaceholderText(/lyra emberwind/i)
        expect(screen.queryByText(/name is required/i)).toBeNull()

        fireEvent.blur(nameInput)
        expect(screen.getByText(/name is required/i)).toBeInTheDocument()

        fireEvent.change(nameInput, { target: { value: 'Bren' } })
        expect(screen.queryByText(/name is required/i)).toBeNull()

        // The untouched description is flagged on submit, and the focus moves to it.
        fireEvent.click(screen.getByRole('button', { name: /^Create Character$/i }))
        expect(screen.getByText(/a description is required to create the card/i)).toBeInTheDocument()
        expect(screen.getByRole('textbox', { name: /^description/i })).toHaveFocus()
        expect(mocks.createCharacter).not.toHaveBeenCalled()
    })

    it('asks before leaving when the form has unsaved changes', () => {
        mocks.editingCharacter = { id: 'char-1', name: 'Nyra', race: 'moon elf', description: '', triggers: [] }
        render(<CharacterCreator />)

        fireEvent.change(screen.getByPlaceholderText(/lyra emberwind/i), { target: { value: 'Nyra Renamed' } })
        fireEvent.click(screen.getByRole('button', { name: /^Back$/i }))

        // Blocked: the confirm dialog is up, nothing navigated yet.
        expect(mocks.goBack).not.toHaveBeenCalled()
        expect(screen.getByText('Leave without saving?')).toBeInTheDocument()

        // Stay: dialog closes, still no navigation, edits intact.
        fireEvent.click(screen.getByRole('button', { name: /keep editing/i }))
        expect(mocks.goBack).not.toHaveBeenCalled()
        expect(screen.getByDisplayValue('Nyra Renamed')).toBeInTheDocument()

        // Leave: navigation completes.
        fireEvent.click(screen.getByRole('button', { name: /^Back$/i }))
        fireEvent.click(screen.getByRole('button', { name: /^Leave$/i }))
        expect(mocks.setEditingCharacter).toHaveBeenCalledWith(null)
        expect(mocks.goBack).toHaveBeenCalledWith('landing')
    })
})

describe('CharacterCreator portrait persistence', () => {
    afterEach(resetTestSession)

    beforeEach(() => {
        vi.clearAllMocks()
        mocks.isAuthenticated = true
        signInTestUser()
        mocks.editingCharacter = { id: 'char-1', name: 'Nyra', race: 'moon elf', description: '', triggers: [] }
        mocks.cardEdit = null
        mocks.getCardDraft.mockResolvedValue({ id: 'char-1', is_draft: false, latest_version_number: 0 })
        mocks.setCardMedia.mockResolvedValue({})
        mocks.generateCardPortrait.mockResolvedValue({
            job_id: 'job-1',
            status: 'completed',
            assets: [{ url: '/generated-images/p.png' }],
        })
    })

    it('persists a generated portrait to the published body immediately (no Save click)', async () => {
        renderWithCredits(<CharacterCreator />)

        openRow('Portrait and theme')
        await generateImage(/generate portrait/i)

        // Media is a published-body property — persisted via setCardMedia, not staged in the draft.
        await waitFor(() =>
            expect(mocks.setCardMedia).toHaveBeenCalledWith(
                'character',
                'char-1',
                expect.objectContaining({ image_url: '/generated-images/p.png' }),
            ),
        )
    })

    async function chooseFace() {
        mocks.listWorkspaceMedia.mockResolvedValue({
            items: [{ media_kind: 'image', asset_id: 'face', job_id: null, organization: { workspace_id: TEST_WORKSPACE_ID },
                asset: { asset_id: 'face', url: '/images/assets/face' } }],
            total: 1, limit: 24, offset: 0,
        })
        openRow('Portrait and theme')
        await waitFor(() => expect(screen.getByRole('button', { name: 'Choose reference' })).toBeEnabled())
        fireEvent.click(screen.getByRole('button', { name: 'Choose reference' }))
        const picker = await screen.findByRole('dialog', { name: 'Choose a chat reference' })
        fireEvent.click(await within(picker).findByRole('button', { name: 'Image 1' }))
        expect(mocks.setCardMedia).not.toHaveBeenCalled()
        fireEvent.click(within(picker).getByRole('button', { name: 'Use in chats' }))
    }

    it('shows saved image drafts on the character before the author chooses a chat reference', async () => {
        mocks.getCharacter.mockResolvedValue({ id: 'char-1', visual: {
            revision: 2, primary_asset_id: null, drafts: [
                { asset_id: 'walking', label: '', kind: 'poses' },
                { asset_id: 'portrait', label: '', kind: 'portrait' },
            ],
        } })
        render(<CharacterCreator />)
        openRow('Portrait and theme')
        const panel = within(screen.getByRole('region', { name: 'Character images' }))
        expect(await panel.findByText('Saved drafts (2)')).toBeVisible()
        expect(panel.getByText('Poses')).toBeVisible()
        expect(panel.getByText('Cover')).toBeVisible()
        expect(panel.getByRole('button', { name: 'Open Chara Studio' })).toBeEnabled()
        expect(mocks.setCardMedia).not.toHaveBeenCalled()
    })

    it('binds a gallery image separately from the cover and can remove and undo without generation', async () => {
        mocks.getCharacter.mockResolvedValue({ id: 'char-1', image_url: '/images/assets/cover', visual: { revision: 2, primary_asset_id: null } })
        mocks.setCardMedia.mockImplementation(async (_type, id, body) => ({
            id, visual: { revision: body.expected_visual_revision + 1, ...body.visual },
        }))
        render(<CharacterCreator />)
        await chooseFace()
        await screen.findByText('For chats')
        expect(mocks.setCardMedia).toHaveBeenCalledWith('character', 'char-1', {
            visual: { primary_asset_id: 'face' }, expected_visual_revision: 2,
        })
        expect(scopeOf(mocks.setCardMedia)).toEqual({ workspaceId: TEST_WORKSPACE_ID, initialCollectionIds: [] })
        fireEvent.click(screen.getByRole('button', { name: 'Remove reference' }))
        await waitFor(() => expect(screen.getByRole('button', { name: 'Undo' })).toBeEnabled())
        expect(mocks.setCardMedia).toHaveBeenLastCalledWith('character', 'char-1', {
            visual: { primary_asset_id: null }, expected_visual_revision: 3,
        })
        fireEvent.click(screen.getByRole('button', { name: 'Undo' }))
        await screen.findByText('For chats')
        expect(mocks.setCardMedia).toHaveBeenLastCalledWith('character', 'char-1', {
            visual: { primary_asset_id: 'face' }, expected_visual_revision: 4,
        })
        expect(mocks.generateCardPortrait).not.toHaveBeenCalled()
        expect(mocks.saveCardDraft).not.toHaveBeenCalled()
    })

    it('preserves the candidate alongside the newer saved reference and waits for an explicit retry', async () => {
        mocks.getCharacter.mockResolvedValueOnce({ id: 'char-1', visual: { revision: 1, primary_asset_id: null } })
            .mockResolvedValue({ id: 'char-1', visual: { revision: 2, primary_asset_id: 'other' } })
        mocks.setCardMedia.mockRejectedValueOnce(Object.assign(new ApiError(409, 'Conflict'), { code: 'VISUAL_REVISION_CONFLICT' }))
            .mockResolvedValueOnce({ id: 'char-1', visual: { revision: 3, primary_asset_id: 'face' } })
        render(<CharacterCreator />)
        await chooseFace()
        fireEvent.click(await screen.findByRole('button', { name: 'Reload reference' }))
        expect(await screen.findByText('Saved reference')).toBeInTheDocument()
        expect(screen.getByText('Your choice')).toBeInTheDocument()
        expect(mocks.setCardMedia).toHaveBeenCalledOnce()
        fireEvent.click(screen.getByRole('button', { name: 'Retry saving' }))
        await screen.findByText('For chats')
        expect(mocks.setCardMedia).toHaveBeenLastCalledWith('character', 'char-1', {
            visual: { primary_asset_id: 'face' }, expected_visual_revision: 2,
        })
    })

    it('keeps an unsaved choice out of the authored card and retries only the failed link after creation', async () => {
        mocks.editingCharacter = null
        captureFolderOrigin()
        mocks.createCharacter.mockResolvedValue({ id: 'new-card', name: 'Mara', race: 'Elf' })
        mocks.setEditingCharacter.mockImplementationOnce(card => { mocks.editingCharacter = card })
        mocks.setCardMedia.mockRejectedValueOnce(new Error('offline')).mockResolvedValueOnce({
            id: 'new-card', visual: { revision: 1, primary_asset_id: 'face' },
        })
        render(<CharacterCreator />)
        fireEvent.click(screen.getByRole('button', { name: /^start blank$/i }))
        await chooseFace()
        expect(screen.getByText(/will be saved when you create/)).toBeInTheDocument()
        fillEssentials('Mara')
        fireEvent.click(screen.getByRole('button', { name: /^Create Character$/i }))
        await screen.findByText(/Character created. The chat reference still needs/)
        expect(mocks.origin.returnToLibrary).not.toHaveBeenCalled()
        expect(mocks.createCharacter.mock.calls[0][0]).not.toHaveProperty('visual')
        fireEvent.click(screen.getByRole('button', { name: 'Retry saving' }))
        await screen.findByText('For chats')
        expect(mocks.createCharacter).toHaveBeenCalledOnce()
        expect(mocks.setCardMedia).toHaveBeenCalledTimes(2)
        expect(mocks.setCardMedia).toHaveBeenLastCalledWith('character', 'new-card', {
            visual: { primary_asset_id: 'face' }, expected_visual_revision: 0,
        })
    })
})

describe('CharacterCreator deep-link bootstrap', () => {
    beforeEach(() => {
        vi.clearAllMocks()
        mocks.isAuthenticated = true
        mocks.editingCharacter = null
        mocks.cardEdit = null
        mocks.listAssistantConversations.mockResolvedValue({ conversations: [] })
        mocks.getCardDraft.mockResolvedValue({ id: 'char-1', is_draft: false, latest_version_number: 2 })
        // Reflect the editing card back into the mocked DataProvider so the editor re-renders
        // (the real provider does this; here setEditingCharacter is a stub).
        mocks.setEditingCharacter.mockImplementation((card: Record<string, unknown> | null) => {
            mocks.editingCharacter = card
        })
    })

    it.each([false, true])('restores the editor from `?card=<id>` on refresh (StrictMode: %s) without flashing the create gallery', async (reactStrictMode) => {
        // Deep-link / cold refresh: route carries the id but no card is in memory yet.
        mocks.cardEdit = { cardType: 'character', cardId: 'char-1' }
        mocks.getCharacter.mockResolvedValue({ id: 'char-1', name: 'Nyra', race: 'moon elf', description: 'Scout', triggers: [] })

        render(<CharacterCreator />, { reactStrictMode })

        // No "create" template gallery flash — the fetched card hydrates the edit form instead.
        expect(screen.queryByRole('button', { name: /^start blank$/i })).not.toBeInTheDocument()
        await waitFor(() => expect(mocks.getCharacter).toHaveBeenCalledWith('char-1'))
        await waitFor(() => expect(mocks.setEditingCharacter).toHaveBeenCalledWith(expect.objectContaining({ id: 'char-1', name: 'Nyra' })))
        await waitFor(() => expect(screen.getByDisplayValue('Nyra')).toBeInTheDocument())
    })

    it('bounces to the Library when the deep-linked card cannot be loaded', async () => {
        mocks.cardEdit = { cardType: 'character', cardId: 'gone' }
        mocks.getCharacter.mockRejectedValue(new Error('404'))

        render(<CharacterCreator />)

        await waitFor(() => expect(mocks.setPage).toHaveBeenCalledWith('library', { hash: '#/library?card_type=character&character_role=character' }))
    })

    it('prompts login for a deep-link while unauthenticated (no fetch)', async () => {
        mocks.isAuthenticated = false
        mocks.cardEdit = { cardType: 'character', cardId: 'char-1' }

        render(<CharacterCreator />)

        await waitFor(() => expect(mocks.openLoginModal).toHaveBeenCalled())
        expect(mocks.getCharacter).not.toHaveBeenCalled()
    })

    it('shows a read-only version banner for `?version=<n>` and never clobbers the draft', async () => {
        mocks.editingCharacter = { id: 'char-1', name: 'Nyra', race: 'moon elf', description: 'Scout', triggers: [] }
        mocks.cardEdit = { cardType: 'character', cardId: 'char-1', version: 2 }
        mocks.getCardVersion.mockResolvedValue({ id: 'char-1', name: 'Nyra v2', race: 'moon elf', description: 'Older scout', triggers: [], is_historical: true, viewing_version_number: 2 })

        render(<CharacterCreator />)

        await waitFor(() => expect(mocks.getCardVersion).toHaveBeenCalledWith('character', 'char-1', 2))
        await waitFor(() => expect(screen.getByDisplayValue('Nyra v2')).toBeInTheDocument())
        // Read-only view must not stage/overwrite the draft.
        expect(mocks.saveCardDraft).not.toHaveBeenCalled()
        expect(mocks.restoreVersionIntoDraft).not.toHaveBeenCalled()
        // A "restore this version to edit" affordance is offered.
        expect(screen.getByRole('button', { name: /restore this version to edit/i })).toBeInTheDocument()
    })
})

describe('CharacterCreator workspace origin', () => {
    beforeEach(() => {
        vi.clearAllMocks()
        mocks.isAuthenticated = true
        mocks.editingCharacter = null
        mocks.cardEdit = null
        mocks.createCharacter.mockResolvedValue({ id: 'c4', name: 'Bren', race: 'Dwarf' })
        mocks.loadData.mockResolvedValue(undefined)
        mocks.listAssistantConversations.mockResolvedValue({ conversations: [] })
    })

    function fillAndCreate() {
        fireEvent.click(screen.getByRole('button', { name: /^start blank$/i }))
        fillEssentials('Bren')
        fireEvent.click(screen.getByRole('button', { name: /^Create Character$/i }))
    }

    it('shows where a new card will be saved before any submission', async () => {
        const { unmount } = render(<CharacterCreator />)
        expect(screen.getByTestId('creation-destination')).toHaveTextContent('Will be saved in Main library / Library')
        unmount()

        captureFolderOrigin()
        render(<CharacterCreator />)
        await waitFor(() => expect(screen.getByTestId('creation-destination')).toHaveTextContent('Will be saved in Main library / Heroes'))
        expect(mocks.getCollection).toHaveBeenCalledWith(TEST_WORKSPACE_ID, TEST_COLLECTION_ID)
    })

    it('creates at the captured origin with its collection and returns to the Library', async () => {
        captureFolderOrigin()
        render(<CharacterCreator />)
        fillAndCreate()

        await waitFor(() => expect(mocks.origin.returnToLibrary).toHaveBeenCalledWith({ cardType: 'character', cardId: 'c4' }))
        expect(scopeOf(mocks.createCharacter)).toEqual({ workspaceId: TEST_WORKSPACE_ID, initialCollectionIds: [TEST_COLLECTION_ID] })
        // The Library took over: no transition into this editor.
        expect(mocks.setEditingCharacter).not.toHaveBeenCalledWith(expect.objectContaining({ id: 'c4' }))
        expect(mocks.replaceHash).not.toHaveBeenCalled()
        expect(mocks.goBack).not.toHaveBeenCalled()
    })

    it('keeps the existing behavior when no Library location was captured', async () => {
        render(<CharacterCreator />)
        fillAndCreate()

        await waitFor(() => expect(mocks.setEditingCharacter).toHaveBeenCalledWith(expect.objectContaining({ id: 'c4' })))
        expect(mocks.origin.returnToLibrary).toHaveBeenCalledWith({ cardType: 'character', cardId: 'c4' })
        expect(scopeOf(mocks.createCharacter)).toEqual({ workspaceId: TEST_WORKSPACE_ID, initialCollectionIds: [] })
    })

    it("saves an existing card's draft in its own workspace, never with initial collections", async () => {
        captureFolderOrigin()
        mocks.editingCharacter = {
            id: 'char-1', name: 'Nyra', race: 'moon elf', description: '', triggers: [],
            organization: { workspace_id: OTHER_WORKSPACE_ID, collection_ids: [] },
        }
        mocks.getCardDraft.mockResolvedValue({ id: 'char-1', is_draft: false, latest_version_number: 1 })
        mocks.saveCardDraft.mockResolvedValue({ id: 'char-1', is_draft: true, latest_version_number: 1 })
        render(<CharacterCreator />)

        expect(screen.queryByTestId('creation-destination')).toBeNull()
        await waitFor(() => expect(mocks.getCardDraft).toHaveBeenCalled())
        fireEvent.click(screen.getAllByRole('button', { name: /^Save draft$/i })[0])

        await waitFor(() => expect(mocks.saveCardDraft).toHaveBeenCalledTimes(1))
        expect(scopeOf(mocks.saveCardDraft)).toEqual({ workspaceId: OTHER_WORKSPACE_ID, initialCollectionIds: [] })
        expect(scopeOf(mocks.getCardDraft)).toEqual({ workspaceId: OTHER_WORKSPACE_ID, initialCollectionIds: [] })
    })

    it('tells in the editor what Chara Studio’s chat saved, and deletes it only after asking', async () => {
        captureFolderOrigin()
        // The data provider keeps the card the creator hands it, as the app's does.
        mocks.setEditingCharacter.mockImplementation((next: Record<string, unknown> | null) => { mocks.editingCharacter = next })
        mocks.getCardDraft.mockResolvedValue({ id: 'char-1', is_draft: false, latest_version_number: 1 })
        mocks.deleteCharacter.mockResolvedValue({})
        mocks.createAssistantConversation.mockResolvedValue({
            conversation: { conversation_id: 1, kind: 'card', card_type: 'character', card_id: null, title: 'Untitled Character' },
            messages: [], target: null, target_cas: null,
        })
        mocks.streamAssistantMessage.mockImplementation(async (_id: number, _body: unknown, onEvent: (event: Record<string, unknown>) => void) => {
            onEvent({
                type: 'final',
                conversation: { conversation_id: 1, kind: 'card', card_type: 'character', card_id: 'char-1', title: 'Untitled Character' },
                messages: [],
                target: { id: 'char-1', name: 'Nyra', race: 'moon elf', description: '', triggers: [] },
                organization_warnings: [{ code: 'COLLECTION_REMOVED', collection_id: TEST_COLLECTION_ID }],
            })
        })
        try {
            // The studio works on the saved card itself, so its chat still creates one.
            Object.assign(mocks, { currentPage: 'chara-studio', currentHash: '#/chara-studio?view=chat' })
            const view = render(<CharacterCreator />)
            const box = await screen.findByPlaceholderText(/describe your character or ask for a change/i, {}, { timeout: 4000 })
            fireEvent.change(box, { target: { value: 'Generate a moon scout' } })
            fireEvent.click(screen.getByRole('button', { name: /send message/i }))
            await waitFor(() => expect(mocks.editingCharacter).toMatchObject({ id: 'char-1' }))
            expect(scopeOf(mocks.streamAssistantMessage)).toEqual({ workspaceId: TEST_WORKSPACE_ID, initialCollectionIds: [TEST_COLLECTION_ID] })

            // Back in the editor, the author learns the card exists, where it did not go, and how to drop it.
            Object.assign(mocks, { currentPage: 'character', currentHash: '' })
            view.rerender(<CharacterCreator />)
            expect(await screen.findByTestId('organization-warning')).toHaveTextContent(/collection it was going into was deleted/i)
            expect(screen.getByText('The AI wrote this card and it is already saved in your library.')).toBeInTheDocument()
            fireEvent.click(screen.getByRole('button', { name: 'Discard it' }))
            const dialog = within(screen.getByRole('dialog', { name: 'Discard “Nyra”?' }))
            expect(dialog.getByText('The card is deleted from your library. This cannot be undone.')).toBeInTheDocument()
            expect(mocks.deleteCharacter).not.toHaveBeenCalled()

            fireEvent.click(dialog.getByRole('button', { name: 'Discard card' }))
            await waitFor(() => expect(mocks.deleteCharacter).toHaveBeenCalledWith('char-1'))
            expect(await screen.findByRole('button', { name: /^start blank$/i })).toBeInTheDocument()
            expect(mocks.editingCharacter).toBeNull()
        } finally {
            Object.assign(mocks, { currentPage: 'character', currentHash: '' })
            mocks.setEditingCharacter.mockReset()
            mocks.editingCharacter = null
        }
    })

    it('Back returns to the captured Library location', () => {
        captureFolderOrigin()
        render(<CharacterCreator />)

        fireEvent.click(screen.getByRole('button', { name: /^Back$/i }))
        expect(mocks.origin.returnToLibrary).toHaveBeenCalledWith(null)
        expect(mocks.goBack).not.toHaveBeenCalled()
    })

    it('a committed workspace switch resets the form and saves to the new workspace root', () => {
        captureFolderOrigin()
        const { rerender } = render(<CharacterCreator />)
        fireEvent.click(screen.getByRole('button', { name: /^start blank$/i }))
        fireEvent.change(screen.getByPlaceholderText(/lyra emberwind/i), { target: { value: 'Bren' } })

        mocks.workspace.switchTo(OTHER_WORKSPACE_ID)
        rerender(<CharacterCreator />)

        // Fresh form on the template gallery; the old folder origin is dropped.
        expect(screen.getByRole('button', { name: /^start blank$/i })).toBeInTheDocument()
        expect(screen.getByTestId('creation-destination')).toHaveTextContent('Will be saved in Novel A / Library')
        expect(mocks.origin.clear).toHaveBeenCalled()
    })
})

describe('CharacterCreator in an archived workspace', () => {
    beforeEach(() => {
        vi.clearAllMocks()
        mocks.isAuthenticated = true
        mocks.editingCharacter = null
        mocks.cardEdit = null
        mocks.loadData.mockResolvedValue(undefined)
        mocks.listAssistantConversations.mockResolvedValue({ conversations: [] })
        archiveOtherWorkspace()
    })

    it('opens an existing card read-only while keeping history and Back', async () => {
        mocks.editingCharacter = {
            id: 'char-1', name: 'Nyra', race: 'moon elf', description: '', triggers: [],
            organization: { workspace_id: OTHER_WORKSPACE_ID, collection_ids: [] },
        }
        mocks.getCardDraft.mockResolvedValue({
            id: 'char-1', name: 'Nyra', race: 'moon elf', description: '', triggers: [],
            is_draft: true, based_on_version_number: 1, latest_version_number: 1,
        })
        render(<CharacterCreator />)
        await waitFor(() => expect(mocks.getCardDraft).toHaveBeenCalled())

        expect(await screen.findByDisplayValue('Nyra')).toBeDisabled()
        expect(screen.getByDisplayValue('moon elf')).toBeDisabled()
        for (const save of screen.getAllByRole('button', { name: /^Save draft$/i })) expect(save).toBeDisabled()
        expect(screen.getByRole('button', { name: /^Publish$/i })).toBeDisabled()
        // The rows still open in an archived workspace; what they hold is read-only.
        openRow('Portrait and theme')
        expect(screen.getByRole('button', { name: /generate portrait/i })).toBeDisabled()
        expect(screen.getByRole('button', { name: /generate theme/i })).toBeDisabled()
        expect(screen.getAllByRole('button', { name: /^Back$/i })[0]).toBeEnabled()
        fireEvent.click(screen.getByRole('button', { name: 'More actions' }))
        expect(await screen.findByRole('menuitem', { name: /version history/i })).toBeEnabled()
        fireEvent.keyDown(screen.getByRole('menuitem', { name: /version history/i }), { key: 'Escape' })

        fireEvent.click(screen.getByRole('button', { name: /open the copilot/i }))
        fireEvent.change(screen.getByPlaceholderText(/ask me for a change/i), { target: { value: 'Rename her' } })
        expect(screen.getByRole('button', { name: /send message/i })).toBeDisabled()
        fireEvent.keyDown(screen.getByPlaceholderText(/ask me for a change/i), { key: 'Enter' })
        expect(mocks.streamAssistantMessage).not.toHaveBeenCalled()

        // Even a forced submit never writes to the archived workspace.
        fireEvent.submit(screen.getByDisplayValue('Nyra').closest('form')!)
        expect(await screen.findByText(/this workspace is archived/i)).toBeInTheDocument()
        expect(mocks.saveCardDraft).not.toHaveBeenCalled()
    })

    it('does not create a new card at an archived origin', async () => {
        mocks.origin.origin = { workspaceId: OTHER_WORKSPACE_ID, collectionId: null, returnTo: null }
        mocks.origin.isCaptured = true
        mocks.workspace.switchTo(OTHER_WORKSPACE_ID)
        render(<CharacterCreator />)

        expect(screen.getByRole('button', { name: /write the card/i })).toBeDisabled()
        fireEvent.click(screen.getByRole('button', { name: /^start blank$/i }))
        expect(screen.getByPlaceholderText(/lyra emberwind/i)).toBeDisabled()
        expect(screen.getByRole('button', { name: /^Create Character$/i })).toBeDisabled()
        expect(mocks.createCharacter).not.toHaveBeenCalled()
    })
})

describe('CharacterCreator voice (D38, D32)', () => {
    // Stored values as the BFF returns them; saves must re-send them untouched.
    const PRESET_VOICE = {
        schema_version: 2,
        provider: 'elevenlabs',
        voice_key: 'vk_1111aaaa2222bbbb3333cccc4444dddd',
        voice_name: 'Child girl',
        settings: { stability: 0.6, similarity_boost: 0.7, speed: 1.05 },
        emotion: 'happy',
        language_code: 'en',
        preset_id: 'p1',
        preset_name: 'Child girl',
    }
    const V2_VOICE = {
        schema_version: 2,
        provider: 'elevenlabs',
        voice_key: 'vk_3f0c2a9e5b7d4c1a8e6f0b2d4a6c8e1f',
        voice_name: 'Eldrin',
        settings: { stability: 0.5, similarity_boost: 0.75, speed: 1 },
        emotion: null,
        language_code: null,
        preset_id: null,
        preset_name: null,
    }

    beforeEach(() => {
        vi.clearAllMocks()
        setTestFeatureFlags({ voices: true })
        mocks.isAuthenticated = true
        mocks.editingCharacter = null
        mocks.cardEdit = null
        mocks.listAssistantConversations.mockResolvedValue({ conversations: [] })
        mocks.getCardDraft.mockResolvedValue({ id: 'p1', is_draft: false, latest_version_number: 1 })
        mocks.saveCardDraft.mockResolvedValue({ id: 'p1', is_draft: true, latest_version_number: 1 })
        mocks.setEditingCharacter.mockImplementation((card: Record<string, unknown> | null) => {
            mocks.editingCharacter = card
        })
    })

    afterEach(() => {
        vi.unstubAllEnvs()
    })

    async function saveDraft() {
        await waitFor(() => expect(mocks.getCardDraft).toHaveBeenCalled())
        fireEvent.click(screen.getAllByRole('button', { name: /^Save draft$/i })[0])
        await waitFor(() => expect(mocks.saveCardDraft).toHaveBeenCalledTimes(1))
        return mocks.saveCardDraft.mock.calls[0][2] as { voice: unknown }
    }

    it('hides the voice field and picker for persona cards and keeps the stored voice on save', async () => {
        const voice = { ...PRESET_VOICE }
        mocks.editingCharacter = { id: 'p1', name: 'Aria', race: 'Human', role: 'persona', description: '', triggers: [], voice }
        render(<CharacterCreator />)

        expect(screen.getByDisplayValue('Aria')).toBeInTheDocument()
        expect(screen.queryByText('Narration voice')).not.toBeInTheDocument()
        expect(screen.queryByRole('button', { name: /^(Choose voice|Change)$/ })).not.toBeInTheDocument()
        expect(screen.queryByText('Child girl')).not.toBeInTheDocument()

        const payload = await saveDraft()
        expect(payload.voice).toBe(voice)
        expect(JSON.stringify(payload.voice)).toBe(JSON.stringify(PRESET_VOICE))
    })

    it('hides the voice field once a card switches to the persona role', () => {
        mocks.editingCharacter = { id: 'c1', name: 'Lyra', race: 'Elf', role: 'character', description: '', triggers: [], voice: { ...PRESET_VOICE } }
        render(<CharacterCreator />)

        expect(screen.getByText('Narration voice')).toBeInTheDocument()
        fireEvent.click(screen.getByText('User persona').closest('button')!)
        expect(screen.queryByText('Narration voice')).not.toBeInTheDocument()
    })

    it('shows a character voice by name, never by id, and re-sends a V2 voice untouched', async () => {
        const voice = { ...V2_VOICE }
        mocks.editingCharacter = { id: 'c1', name: 'Lyra', race: 'Elf', role: 'character', description: '', triggers: [], voice }
        render(<CharacterCreator />)
        // Closed, the row counts what it holds; open, the field names the voice.
        expect(screen.getByRole('button', { name: 'Voice & Direction' })).toHaveAccessibleDescription('1 of 6')
        openRow('Voice & Direction')

        expect(screen.getByText('Narration voice')).toBeInTheDocument()
        expect(screen.getByText('Eldrin')).toBeInTheDocument()
        expect(screen.queryByText(/vk_3f0c2a9e/)).not.toBeInTheDocument()
        expect(screen.getByRole('button', { name: 'Change' })).toBeInTheDocument()

        fireEvent.change(screen.getByDisplayValue('Lyra'), { target: { value: 'Lyra the Bold' } })
        const payload = await saveDraft()
        expect(payload.voice).toBe(voice)
        expect(JSON.stringify(payload.voice)).toBe(JSON.stringify(V2_VOICE))
    })

    it('never shows a raw voice key for a voice without a name', () => {
        mocks.editingCharacter = { id: 'c1', name: 'Lyra', race: 'Elf', role: 'character', description: '', triggers: [], voice: { ...V2_VOICE, voice_name: '' } }
        render(<CharacterCreator />)
        openRow('Voice & Direction')

        expect(screen.getByText('Voice')).toBeInTheDocument()
        expect(screen.queryByText(/vk_3f0c2a9e/)).not.toBeInTheDocument()
    })

    it('a deep-linked persona keeps its stored voice on save (no `voice: null` overwrite)', async () => {
        mocks.cardEdit = { cardType: 'character', cardId: 'p1' }
        mocks.getCharacter.mockResolvedValue({ id: 'p1', name: 'Aria', race: 'Human', role: 'persona', description: '', triggers: [], voice: { ...PRESET_VOICE } })
        render(<CharacterCreator />)

        await waitFor(() => expect(screen.getByDisplayValue('Aria')).toBeInTheDocument())
        expect(screen.queryByText('Narration voice')).not.toBeInTheDocument()

        const payload = await saveDraft()
        expect(JSON.stringify(payload.voice)).toBe(JSON.stringify(PRESET_VOICE))
    })

    it('shows an unrecognised stored voice as the default but re-sends it untouched on save (09 §3.2)', async () => {
        const voice = { schema_version: 2, provider: 'elevenlabs', voice_name: 'Eldrin' }
        mocks.editingCharacter = { id: 'c1', name: 'Lyra', race: 'Elf', role: 'character', description: '', triggers: [], voice }
        render(<CharacterCreator />)

        expect(screen.getByText('Uses the default narration voice.')).toBeInTheDocument()
        const payload = await saveDraft()
        expect(payload.voice).toBe(voice)
    })

    it('a deep-linked card keeps an unrecognised stored voice instead of saving `voice: null`', async () => {
        const stored = { schema_version: 2, voice_key: '' }
        mocks.cardEdit = { cardType: 'character', cardId: 'c1' }
        mocks.getCharacter.mockResolvedValue({ id: 'c1', name: 'Lyra', race: 'Elf', role: 'character', description: '', triggers: [], voice: stored })
        render(<CharacterCreator />)

        await waitFor(() => expect(screen.getByDisplayValue('Lyra')).toBeInTheDocument())
        const payload = await saveDraft()
        expect(payload.voice).not.toBeNull()
        expect(JSON.stringify(payload.voice)).toBe(JSON.stringify(stored))
    })
})

describe('CharacterCreator effective voice (R1-FE-03, R1-FE-01)', () => {
    const V2_VOICE = {
        schema_version: 2,
        provider: 'elevenlabs',
        voice_key: 'vk_3f0c2a9e5b7d4c1a8e6f0b2d4a6c8e1f',
        voice_name: 'Eldrin',
        settings: null,
        emotion: null,
        language_code: null,
    }
    const EFFECTIVE = {
        voice_key: 'vk_0a1b2c3d4e5f60718293a4b5c6d7e8f9',
        display_name: 'Maren',
        provider_route: 'elevenlabs',
        substitution_reason: 'voice_removed',
        badges: ['replaced'],
    }
    const extraApi = apiService as unknown as Record<string, unknown>
    const EXTRA_KEYS = ['getVoiceCapabilities', 'listVoiceCatalog', 'getVoiceContext', 'getUserProfile', 'getEffectiveVoice', 'fetchProtectedMediaBlob']
    /** `GET /voices/context` describing `voices` (the catalog lookups of the voice field ride on it). */
    const voiceContext = (voices: unknown[] = []) => ({ version: 'ctx', capabilities: null, saved: [], voices, previewTexts: {}, allowance: null, preferredLanguage: null })
    /** A new account: the shared voice data starts empty, so each test sees only its own reads. */
    const freshAccount = () => authSession.authenticate(`usr-creator-voice-${++voiceAccount}`, 'creator-voice-token')

    beforeEach(() => {
        vi.clearAllMocks()
        freshAccount()
        setTestFeatureFlags({ voices: true })
        mocks.isAuthenticated = true
        mocks.editingCharacter = null
        mocks.cardEdit = null
        mocks.pickerProps = null
        mocks.listAssistantConversations.mockResolvedValue({ conversations: [] })
        mocks.getCardDraft.mockResolvedValue({ id: 'c1', is_draft: false, latest_version_number: 1 })
        mocks.saveCardDraft.mockResolvedValue({ id: 'c1', is_draft: true, latest_version_number: 1 })
    })

    afterEach(() => {
        for (const key of EXTRA_KEYS) delete extraApi[key]
        vi.unstubAllEnvs()
    })

    it('shows what a projection plays as, and never sends it back', async () => {
        const voice = { ...V2_VOICE }
        mocks.editingCharacter = { id: 'c1', name: 'Lyra', race: 'Elf', role: 'character', description: '', triggers: [], voice, effective_voice: EFFECTIVE }
        render(<CharacterCreator />)
        openRow('Voice & Direction')

        expect(screen.getByText('Eldrin')).toBeInTheDocument()
        expect(screen.getByText('Plays as Maren')).toBeInTheDocument()
        expect(screen.getByText('Voice replaced')).toBeInTheDocument()
        expect(mocks.pickerProps?.currentEffectiveVoice).toEqual(EFFECTIVE)

        await waitFor(() => expect(mocks.getCardDraft).toHaveBeenCalled())
        fireEvent.click(screen.getAllByRole('button', { name: /^Save draft$/i })[0])
        await waitFor(() => expect(mocks.saveCardDraft).toHaveBeenCalledTimes(1))
        const payload = mocks.saveCardDraft.mock.calls[0][2] as Record<string, unknown>
        expect(payload).not.toHaveProperty('effective_voice')
        expect(payload.voice).toBe(voice)
    })

    it('keeps the plain name without a projection', () => {
        mocks.editingCharacter = {
            id: 'c1', name: 'Lyra', race: 'Elf', role: 'character', description: '', triggers: [],
            voice: { ...V2_VOICE, voice_name: '', preset_name: 'Child girl' },
        }
        render(<CharacterCreator />)
        openRow('Voice & Direction')
        expect(screen.getByText('Child girl')).toBeInTheDocument()
        expect(screen.queryByText(/Plays as/)).not.toBeInTheDocument()
        expect(screen.queryByTestId('voice-badges')).not.toBeInTheDocument()
        // The field sample plays the projected voice: none without a projection.
        expect(screen.queryByTestId('voice-field-sample')).not.toBeInTheDocument()
    })

    it('a re-pick drops the projection; the payload carries only the new voice', async () => {
        mocks.editingCharacter = { id: 'c1', name: 'Lyra', race: 'Elf', role: 'character', description: '', triggers: [], voice: { ...V2_VOICE }, effective_voice: EFFECTIVE }
        render(<CharacterCreator />)
        openRow('Voice & Direction')
        const picked = { ...V2_VOICE, voice_key: 'vk_9f8e7d6c5b4a39281706f5e4d3c2b1a0', voice_name: 'Sela' }
        act(() => (mocks.pickerProps?.onSelect as (voice: unknown) => void)(picked))
        expect(screen.getByText('Sela')).toBeInTheDocument()
        expect(screen.queryByText(/Plays as/)).not.toBeInTheDocument()

        await waitFor(() => expect(mocks.getCardDraft).toHaveBeenCalled())
        fireEvent.click(screen.getAllByRole('button', { name: /^Save draft$/i })[0])
        await waitFor(() => expect(mocks.saveCardDraft).toHaveBeenCalledTimes(1))
        expect((mocks.saveCardDraft.mock.calls[0][2] as Record<string, unknown>).voice).toEqual(picked)
    })

    it('recommends catalog voices only for a saved, non-persona card in its workspace', () => {
        mocks.editingCharacter = {
            id: 'c1', name: 'Lyra', race: 'Elf', role: 'character', description: '', triggers: [], voice: null,
            organization: { workspace_id: OTHER_WORKSPACE_ID, collection_ids: [] },
        }
        const { unmount } = render(<CharacterCreator />)
        expect(mocks.pickerProps?.recommendedFor).toEqual({ cardId: 'c1', workspaceId: OTHER_WORKSPACE_ID })
        unmount()

        mocks.editingCharacter = null
        mocks.pickerProps = null as Record<string, unknown> | null
        render(<CharacterCreator />)
        fireEvent.click(screen.getByRole('button', { name: /^start from a template$/i }))
        fireEvent.click(screen.getByRole('menuitem', { name: /the adversary/i }))
        expect((mocks.pickerProps as Record<string, unknown> | null)?.recommendedFor).toBeNull()
    })

    it('gives the picker the language the stored voice names, never the interface one (05 §7.1, D17)', () => {
        mocks.editingCharacter = { id: 'c1', name: 'Lyra', race: 'Elf', role: 'character', description: '', triggers: [], voice: { ...V2_VOICE, language_code: 'es-MX' } }
        const { unmount } = render(<CharacterCreator />)
        expect(mocks.pickerProps?.language).toBe('es')
        unmount()

        // A stored voice without a language says nothing.
        mocks.editingCharacter = { id: 'c1', name: 'Lyra', race: 'Elf', role: 'character', description: '', triggers: [], voice: { ...V2_VOICE } }
        render(<CharacterCreator />)
        expect(mocks.pickerProps?.language).toBeNull()
    })

    it('says which voice option a refused create needs (422 voice_group_locked)', async () => {
        mocks.createCharacter.mockRejectedValue(Object.assign(new Error('Unprocessable'), { status: 422, code: 'voice_group_locked' }))
        render(<CharacterCreator />)
        fireEvent.click(screen.getByRole('button', { name: /^start from a template$/i }))
        fireEvent.click(screen.getByRole('menuitem', { name: /the adversary/i }))
        fillEssentials('Mara')
        fireEvent.click(screen.getByRole('button', { name: /^Create Character$/i }))
        expect((await screen.findAllByText('Your account does not have access to this voice.')).length).toBeGreaterThan(0)
        // 05 §7.4: the refused voice is named on the voice field too.
        expect(screen.getByTestId('voice-field-error')).toHaveTextContent('Your account does not have access to this voice.')
    })

    it.each([
        ['CARD_DESCRIPTION_REQUIRED', 'A new card needs a description. Add one, then save again.', /^description/i],
        ['CARD_NAME_REQUIRED', 'A new card needs a name. Add one, then save again.', /^name/i],
    ])('says what a new character lacks when the server refuses it (%s) and goes to that field', async (code, message, field) => {
        mocks.createCharacter.mockRejectedValue(Object.assign(new ApiError(422, 'Refused', { code }), { status: 422, code, isTransient: false }))
        render(<CharacterCreator />)
        fireEvent.click(screen.getByRole('button', { name: /^start blank$/i }))
        fillEssentials('Mara')
        fireEvent.click(screen.getByRole('button', { name: /^Create Character$/i }))

        expect(await screen.findByText(message)).toBeInTheDocument()
        await waitFor(() => expect(screen.getByRole('textbox', { name: field })).toHaveFocus())
        // Nothing was created: the form is still the new card's.
        expect(screen.getByRole('button', { name: /^Create Character$/i })).toBeInTheDocument()
        expect(mocks.setEditingCharacter).not.toHaveBeenCalledWith(expect.objectContaining({ id: expect.any(String) }))
    })

    it('a leaving voice offers "Switch to {replacement}", which keeps the recipe and drops the projection (05 §7.8, AC-K6)', async () => {
        extraApi.getVoiceContext = vi.fn().mockResolvedValue(voiceContext([CATALOG_SELA_LEAVING]))
        const sela = { ...V2_VOICE, voice_key: VOICE_KEY_SELA, voice_name: 'Sela', settings: { stability: 0.4, similarity_boost: 0.8, speed: 0.95 }, emotion: 'calm' }
        mocks.editingCharacter = {
            id: 'c1', name: 'Lyra', race: 'Elf', role: 'character', description: '', triggers: [], voice: sela,
            effective_voice: { ...EFFECTIVE, voice_key: VOICE_KEY_SELA, display_name: 'Sela', substitution_reason: null, badges: ['leaving'] },
        }
        render(<CharacterCreator />)
        openRow('Voice & Direction')
        expect(screen.getByText(/^Leaving/)).toBeInTheDocument()
        // The same catalog read dates the badge (05 §9.3 "Leaving on {date}") and names the replacement.
        expect(await screen.findByText(/^Leaving on /)).toBeInTheDocument()
        const switchTo = await screen.findByRole('button', { name: 'Switch to Maren' })
        switchTo.focus()
        fireEvent.click(switchTo)
        expect(extraApi.getVoiceContext).toHaveBeenCalledTimes(1)
        expect((extraApi.getVoiceContext as ReturnType<typeof vi.fn>).mock.calls[0][1]).toMatchObject({ keys: [VOICE_KEY_SELA] })
        expect(screen.getByText('Maren')).toBeInTheDocument()
        expect(screen.queryByText(/^Leaving/)).not.toBeInTheDocument()
        expect(screen.queryByTestId('voice-owner-prompts')).not.toBeInTheDocument()
        // The prompt unmounted under the focus: it returns to the field's "Change" button (05 §10).
        await waitFor(() => expect(screen.getByRole('button', { name: 'Change' })).toHaveFocus())

        await waitFor(() => expect(mocks.getCardDraft).toHaveBeenCalled())
        fireEvent.click(screen.getAllByRole('button', { name: /^Save draft$/i })[0])
        await waitFor(() => expect(mocks.saveCardDraft).toHaveBeenCalledTimes(1))
        const payload = mocks.saveCardDraft.mock.calls[0][2] as Record<string, unknown>
        expect(payload.voice).toEqual({ ...sela, voice_key: VOICE_KEY_MAREN, voice_name: 'Maren', preset_id: null, preset_name: null })
        expect(payload).not.toHaveProperty('effective_voice')
    })

    it('"Choose a voice" (needs_reselect) and "Pick another" (retired) open the picker; no projection, no prompt', async () => {
        // The opened picker reads the voice context (it is the real picker); nothing describes this voice.
        extraApi.getVoiceContext = vi.fn().mockResolvedValue(voiceContext())
        const withBadges = (badges: string[]) => ({
            id: 'c1', name: 'Lyra', race: 'Elf', role: 'character', description: '', triggers: [], voice: { ...V2_VOICE },
            effective_voice: { ...EFFECTIVE, voice_key: V2_VOICE.voice_key, display_name: 'Eldrin', substitution_reason: null, badges },
        })
        mocks.editingCharacter = withBadges(['needs_reselect'])
        const kept = render(<CharacterCreator />)
        openRow('Voice & Direction')
        const keep = screen.getByRole('button', { name: 'Keep for now' })
        keep.focus()
        fireEvent.click(keep)
        expect(screen.queryByTestId('voice-owner-prompts')).not.toBeInTheDocument()
        expect(screen.getByText('Voice needs re-selection')).toBeInTheDocument()
        await waitFor(() => expect(screen.getByRole('button', { name: 'Change' })).toHaveFocus())
        kept.unmount()

        const first = render(<CharacterCreator />)
        expect(mocks.pickerProps?.open).toBe(false)
        openRow('Voice & Direction')
        fireEvent.click(screen.getByRole('button', { name: 'Choose a voice' }))
        expect(mocks.pickerProps?.open).toBe(true)
        first.unmount()

        mocks.editingCharacter = withBadges(['retired'])
        const second = render(<CharacterCreator />)
        openRow('Voice & Direction')
        fireEvent.click(screen.getByRole('button', { name: 'Pick another' }))
        expect(mocks.pickerProps?.open).toBe(true)
        second.unmount()

        // Without a projection there is nothing to look up: on a new account (nothing held), no read names the voice
        // (the capabilities still come with the context). The reads the open picker started go out first.
        await act(async () => {})
        freshAccount()
        const read = extraApi.getVoiceContext as ReturnType<typeof vi.fn>
        read.mockClear()
        mocks.editingCharacter = { ...withBadges(['leaving', 'needs_reselect', 'retired']), effective_voice: undefined }
        render(<CharacterCreator />)
        expect(screen.queryByTestId('voice-owner-prompts')).not.toBeInTheDocument()
        await act(async () => {})
        expect(read.mock.calls.flatMap(call => (call[1] as { keys?: string[] } | undefined)?.keys ?? [])).not.toContain(V2_VOICE.voice_key)
    })

    /** A saved card heard as Maren, with Maren's catalog sample (05 §7.8). */
    function sampleApi() {
        extraApi.getVoiceCapabilities = vi.fn().mockResolvedValue(ELEVENLABS_CAPABILITIES)
        extraApi.getEffectiveVoice = vi.fn().mockResolvedValue({
            ref_type: 'card',
            ref_id: 'c1',
            voices: [{ json_path: 'voice', effective_voice: { ...EFFECTIVE, voice_key: VOICE_KEY_MAREN, substitution_reason: null, badges: [] } }],
        })
        extraApi.getVoiceContext = vi.fn().mockResolvedValue(voiceContext([CATALOG_MAREN_HOUSE]))
        extraApi.fetchProtectedMediaBlob = vi.fn().mockResolvedValue(new Blob(['mp3'], { type: 'audio/mpeg' }))
        extraApi.getUserProfile = vi.fn().mockResolvedValue({ membership: {} })
    }

    it('a known ElevenLabs voice gets a field sample that still plays in an archived workspace, without the effective read (AC-C7, 05 §7.9, §10)', async () => {
        archiveOtherWorkspace()
        sampleApi()
        const objectUrls = { createObjectURL: URL.createObjectURL, revokeObjectURL: URL.revokeObjectURL }
        Object.assign(URL, { createObjectURL: vi.fn(() => 'blob:sample'), revokeObjectURL: vi.fn() })
        try {
            mocks.editingCharacter = {
                id: 'c1', name: 'Lyra', race: 'Elf', role: 'character', description: '', triggers: [], voice: { ...V2_VOICE },
                effective_voice: { ...EFFECTIVE, voice_key: VOICE_KEY_MAREN, substitution_reason: null, badges: [] },
                organization: { workspace_id: OTHER_WORKSPACE_ID, collection_ids: [] },
            }
            render(<CharacterCreator />)
            openRow('Voice & Direction')

            // The field and its picker stay read-only; the sample sits outside the fieldset and plays.
            expect(screen.getByRole('button', { name: 'Change' })).toBeDisabled()
            const sample = screen.getByRole('button', { name: 'Play sample of Maren' })
            expect(sample).toBeEnabled()
            expect(sample).toHaveTextContent('Play sample')
            fireEvent.click(sample)
            await waitFor(() => expect(screen.getByRole('button', { name: 'Play sample of Maren, English' })).toHaveAttribute('aria-pressed', 'true'))
            expect((extraApi.getVoiceContext as ReturnType<typeof vi.fn>).mock.lastCall?.[1]).toMatchObject({ keys: [VOICE_KEY_MAREN] })
            expect(extraApi.fetchProtectedMediaBlob).toHaveBeenCalledWith(CATALOG_MAREN_HOUSE.languages[0].sample_url, 'audio/mpeg')
            // The projection came with the card: no effective-voice read.
            expect(extraApi.getEffectiveVoice).not.toHaveBeenCalled()
        } finally {
            Object.assign(URL, objectUrls)
        }
    })
})

describe('CharacterCreator voice save refusals (I-36)', () => {
    const PLAN_LOCKED_COPY = 'Your account does not have access to this voice.'
    const DRAFT_SAVE_COPY = 'Could not save your draft. Try again.'
    const VOICE_TOOLTIP_COPY = "The voice used when this character's chat turns are read aloud. Pick a voice from the voice catalog or one of your saved presets."
    const voiceOf = (voice_name: string, voice_key: string) => ({
        schema_version: 2,
        provider: 'elevenlabs',
        voice_key,
        voice_name,
        settings: null,
        emotion: null,
        language_code: null,
    })
    const STORED_VOICE = voiceOf('Eldrin', 'vk_3f0c2a9e5b7d4c1a8e6f0b2d4a6c8e1f')
    const PICKED_VOICE = voiceOf('Maren', 'vk_0a1b2c3d4e5f60718293a4b5c6d7e8f9')

    /** The mocked module's ApiError carrying a coded refusal, as the API client raises it. */
    function refusal(status: number, code?: string) {
        return Object.assign(new ApiError(status, 'Refused', { code }), { status, code, isTransient: false })
    }

    beforeEach(() => {
        vi.clearAllMocks()
        setTestFeatureFlags({ voices: true })
        mocks.isAuthenticated = true
        mocks.cardEdit = null
        mocks.listAssistantConversations.mockResolvedValue({ conversations: [] })
        mocks.editingCharacter = {
            id: 'c1', name: 'Lyra', race: 'Elf', role: 'character', description: '', triggers: [], voice: { ...STORED_VOICE },
            organization: { workspace_id: OTHER_WORKSPACE_ID, collection_ids: [] },
        }
        mocks.getCardDraft.mockResolvedValue({ id: 'c1', is_draft: false, latest_version_number: 1 })
    })

    afterEach(() => {
        vi.unstubAllEnvs()
    })

    async function clickSaveDraft() {
        await waitFor(() => expect(mocks.getCardDraft).toHaveBeenCalled())
        fireEvent.click(screen.getAllByRole('button', { name: /^Save draft$/i })[0])
    }

    it('a 422 voice_not_eligible save shows on the voice field too, until the voice changes (05 §7.4)', async () => {
        const ELIGIBILITY_COPY = 'This voice can’t be picked right now. Choose another.'
        mocks.saveCardDraft.mockRejectedValueOnce(refusal(422, 'voice_not_eligible'))
        render(<CharacterCreator />)
        expect(screen.queryByTestId('voice-field-error')).not.toBeInTheDocument()

        await clickSaveDraft()
        const fieldError = await screen.findByTestId('voice-field-error')
        expect(fieldError).toHaveTextContent(ELIGIBILITY_COPY)
        // Inside the voice field, describing its control; its row opened to show it. The form's save error says it too.
        expect(fieldError.closest('section')).toHaveAttribute('id', 'character-voice')
        expect(fieldError).toBeVisible()
        expect(screen.getByRole('button', { name: 'Change' })).toHaveAccessibleDescription(ELIGIBILITY_COPY)
        // The save error under the bar and the toast.
        for (const alert of screen.getAllByRole('alert')) expect(alert).toHaveTextContent(ELIGIBILITY_COPY)

        // A new pick is a new voice: the field error was about the refused one.
        act(() => (mocks.pickerProps?.onSelect as (voice: unknown) => void)({ ...PICKED_VOICE }))
        expect(screen.queryByTestId('voice-field-error')).not.toBeInTheDocument()
        expect(screen.getByRole('button', { name: 'Change' })).not.toHaveAttribute('aria-describedby')
    })

    it('a new save clears the field error first, so a later successful save of the same voice leaves none (05 §7.4)', async () => {
        mocks.saveCardDraft
            .mockRejectedValueOnce(refusal(422, 'voice_not_eligible'))
            .mockResolvedValueOnce({ id: 'c1', is_draft: true, latest_version_number: 1 })
        render(<CharacterCreator />)

        await clickSaveDraft()
        expect(await screen.findByTestId('voice-field-error')).toBeInTheDocument()
        // Shown in the Field's message slot, in place of the field's helper.
        expect(screen.queryByText(VOICE_TOOLTIP_COPY)).not.toBeInTheDocument()

        // E.g. an admin made the voice eligible again: the same voice now saves.
        fireEvent.click(screen.getAllByRole('button', { name: /^Save draft$/i })[0])
        await waitFor(() => expect(mocks.saveCardDraft).toHaveBeenCalledTimes(2))
        await waitFor(() => expect(screen.queryByTestId('voice-field-error')).not.toBeInTheDocument())
        expect(screen.getByRole('button', { name: 'Change' })).not.toHaveAttribute('aria-describedby')
        expect(screen.getByText(VOICE_TOOLTIP_COPY)).toBeInTheDocument()
    })

    it('a refused edit save (422 voice_group_locked) says which voice to change', async () => {
        mocks.saveCardDraft.mockRejectedValueOnce(refusal(422, 'voice_group_locked'))
        render(<CharacterCreator />)

        await clickSaveDraft()
        const alerts = await screen.findAllByRole('alert')
        for (const alert of alerts) expect(alert).toHaveTextContent(PLAN_LOCKED_COPY)
        // The save error, the voice field (05 §7.4) and the toast.
        expect(screen.getByTestId('voice-field-error')).toHaveTextContent(PLAN_LOCKED_COPY)
        expect(screen.getAllByText(PLAN_LOCKED_COPY).length).toBeGreaterThan(2)
        expect(screen.queryByText(DRAFT_SAVE_COPY)).not.toBeInTheDocument()
    })

    it('a generic edit save failure keeps the draftSave toast', async () => {
        mocks.saveCardDraft.mockRejectedValueOnce(refusal(500))
        render(<CharacterCreator />)

        await clickSaveDraft()
        expect(await screen.findByText(DRAFT_SAVE_COPY)).toBeInTheDocument()
        expect(screen.queryByText(PLAN_LOCKED_COPY)).not.toBeInTheDocument()
        expect(screen.queryByTestId('voice-field-error')).not.toBeInTheDocument()
    })
})

describe('CharacterCreator essentials and depth', () => {
    const ROWS = ['Drives & Fears', 'Voice & Direction', 'Ties', 'Traits & Stats', 'Portrait and theme', 'When it enters a scene', 'Chat settings']
    const describeAs = (text: string) =>
        fireEvent.change(screen.getByRole('textbox', { name: /^description/i }), { target: { value: text } })

    beforeEach(() => {
        vi.clearAllMocks()
        mocks.isAuthenticated = true
        mocks.editingCharacter = null
        mocks.cardEdit = null
        mocks.createCharacter.mockResolvedValue({ id: 'c9', name: 'Bren' })
        mocks.loadData.mockResolvedValue(undefined)
        mocks.listAssistantConversations.mockResolvedValue({ conversations: [] })
    })

    it('offers three ways in: a sentence for the AI, a blank card or a template', () => {
        render(<CharacterCreator />)

        expect(screen.getByRole('button', { name: /write the card/i })).toBeInTheDocument()
        expect(screen.getByRole('button', { name: /^start blank$/i })).toBeInTheDocument()
        // Templates stay folded until asked for.
        expect(screen.queryByRole('menuitem', { name: /the adversary/i })).toBeNull()

        fireEvent.click(screen.getByRole('button', { name: /^start from a template$/i }))
        fireEvent.click(screen.getByRole('menuitem', { name: /the adversary/i }))

        // A template opens the same essentials, with its fields waiting inside their rows.
        expect(screen.getByPlaceholderText(/lyra emberwind/i)).toBeInTheDocument()
        expect(screen.getByRole('button', { name: 'Drives & Fears' })).toHaveAttribute('aria-expanded', 'false')
    })

    it('creates a character from a name and a description alone', async () => {
        render(<CharacterCreator />)
        fireEvent.click(screen.getByRole('button', { name: /^start blank$/i }))

        // Every optional category starts closed.
        for (const row of ROWS) expect(screen.getByRole('button', { name: row })).toHaveAttribute('aria-expanded', 'false')

        fillEssentials('Bren')
        fireEvent.click(screen.getByRole('button', { name: /^Create Character$/i }))

        await waitFor(() => expect(mocks.createCharacter).toHaveBeenCalledTimes(1))
        expect(mocks.createCharacter.mock.calls[0][0]).toMatchObject({
            name: 'Bren',
            role: 'character',
            race: '',
            description: 'Bren keeps the forge lit and never leaves a job half done.',
        })
    })

    it('says on a closed category what it holds', () => {
        render(<CharacterCreator />)
        fireEvent.click(screen.getByRole('button', { name: /^start blank$/i }))

        const drives = screen.getByRole('button', { name: 'Drives & Fears' })
        expect(drives).toHaveAccessibleDescription('0 of 7')

        fireEvent.click(drives)
        fireEvent.change(screen.getByLabelText('Motivation'), { target: { value: 'Win the contest' } })
        fireEvent.change(screen.getByLabelText('Secret'), { target: { value: 'She rigged the last one' } })
        fireEvent.click(drives)

        expect(drives).toHaveAccessibleDescription('2 of 7')
        // Closing a row keeps what was typed in it.
        fireEvent.click(drives)
        expect(screen.getByLabelText('Motivation')).toHaveValue('Win the contest')
    })

    it('names the level and takes the author to the next step', () => {
        render(<CharacterCreator />)
        fireEvent.click(screen.getByRole('button', { name: /^start blank$/i }))

        expect(screen.getByRole('img', { name: 'Level 0 of 4' })).toBeInTheDocument()
        expect(screen.getByText('Empty shell')).toBeInTheDocument()
        expect(screen.getByText('Start with the name.')).toBeInTheDocument()

        fireEvent.change(screen.getByPlaceholderText(/lyra emberwind/i), { target: { value: 'Bren' } })
        describeAs('A dwarf smith.')
        expect(screen.getByText('Displayable')).toBeInTheDocument()
        expect(screen.getByText(/say a little more in the description/i)).toBeInTheDocument()

        describeAs('A dwarf smith who hums at the forge, trusts slowly and never leaves a broken thing unmended.')
        expect(screen.getByText('Promptable')).toBeInTheDocument()
        expect(screen.getByText('Give them a motivation.')).toBeInTheDocument()

        // The step opens the row that holds the field and moves the focus to it.
        fireEvent.click(screen.getByRole('button', { name: 'Motivation' }))
        expect(screen.getByRole('button', { name: 'Drives & Fears' })).toHaveAttribute('aria-expanded', 'true')
        expect(screen.getByLabelText('Motivation')).toHaveFocus()
        fireEvent.change(screen.getByLabelText('Motivation'), { target: { value: 'To buy back the family forge.' } })

        fireEvent.click(screen.getByRole('button', { name: 'Go to first message' }))
        expect(screen.getByRole('textbox', { name: /^first message/i })).toHaveFocus()
        fireEvent.change(screen.getByRole('textbox', { name: /^first message/i }), { target: { value: 'Mind the coals.' } })
        expect(screen.getByText('Playable')).toBeInTheDocument()

        fireEvent.click(screen.getByRole('button', { name: 'Fear' }))
        expect(screen.getByLabelText('Fear')).toHaveFocus()
        fireEvent.change(screen.getByLabelText('Fear'), { target: { value: 'Open water.' } })

        fireEvent.click(screen.getByRole('button', { name: 'Allies' }))
        expect(screen.getByRole('button', { name: 'Ties' })).toHaveAttribute('aria-expanded', 'true')
        expect(screen.getByLabelText('Allies')).toHaveFocus()
        fireEvent.change(screen.getByLabelText('Allies'), { target: { value: 'Bren the dockmaster.' } })

        expect(screen.getByRole('img', { name: 'Level 4 of 4' })).toBeInTheDocument()
        expect(screen.getByText('Scene-ready')).toBeInTheDocument()
        expect(screen.getByText('Ready for a scene. The rest is fine-tuning.')).toBeInTheDocument()
        // The level orients; it never took part in what gets saved.
        expect(mocks.createCharacter).not.toHaveBeenCalled()
    })

    it('reviews the card with local rules and settles each thing it finds', async () => {
        render(<CharacterCreator />)
        fireEvent.click(screen.getByRole('button', { name: /^start blank$/i }))
        fireEvent.change(screen.getByPlaceholderText(/lyra emberwind/i), { target: { value: 'Bren' } })
        fireEvent.click(screen.getByRole('button', { name: /open the copilot/i }))
        const chat = within(screen.getByRole('dialog', { name: 'Copilot' }))
        await waitFor(() => expect(chat.getByRole('button', { name: 'Review' })).toBeEnabled())
        fireEvent.click(chat.getByRole('button', { name: 'Review' }))
        expect(chat.getByText('Local rules, no AI.')).toBeInTheDocument()
        const finding = (text: RegExp) => chat.getByText(text).closest('li')!
        expect(within(finding(/^No description/)).getByRole('button')).toHaveAccessibleName(/^Suggest: /)
        expect(within(finding(/^No motivation/)).getByRole('button')).toHaveAccessibleName(/^Suggest: /)

        // It reads the form as it changes, so a finding goes away on its own.
        describeAs('A dwarf smith who hums at the forge, trusts slowly and never leaves a broken thing unmended.')
        expect(chat.getByText('The description has enough to work with.')).toBeInTheDocument()

        // A trigger that would fire everywhere is named, and removed from where it is found.
        fireEvent.click(screen.getByRole('button', { name: 'When it enters a scene', hidden: true }))
        const triggerInput = screen.getByPlaceholderText(/lyra, firesmith/i)
        for (const trigger of ['the', 'Bren Ironhand']) {
            fireEvent.change(triggerInput, { target: { value: trigger } })
            fireEvent.keyDown(triggerInput, { key: 'Enter' })
        }
        fireEvent.click(within(finding(/^The trigger “the”/)).getByRole('button'))
        expect(chat.queryByText(/^The trigger/)).toBeNull()
        expect(screen.getByRole('button', { name: 'When it enters a scene', hidden: true })).toHaveAccessibleDescription('1 trigger')

        // The review asked no model and saved nothing.
        expect(mocks.streamAssistantMessage).not.toHaveBeenCalled()
        expect(mocks.createCharacter).not.toHaveBeenCalled()
    })

    it('saves a card that already exists without a description, with a nudge to add one', async () => {
        mocks.editingCharacter = { id: 'char-1', name: 'Nyra', race: 'moon elf', description: '', triggers: [] }
        mocks.getCardDraft.mockResolvedValue({ id: 'char-1', is_draft: false, latest_version_number: 1 })
        mocks.saveCardDraft.mockResolvedValue({ id: 'char-1', is_draft: true, latest_version_number: 1 })
        render(<CharacterCreator />)

        expect(screen.getByText(/this card has no description/i)).toBeInTheDocument()
        await waitFor(() => expect(mocks.getCardDraft).toHaveBeenCalled())
        fireEvent.click(screen.getAllByRole('button', { name: /^Save draft$/i })[0])

        await waitFor(() => expect(mocks.saveCardDraft).toHaveBeenCalledTimes(1))
        expect(screen.queryByText(/a description is required/i)).toBeNull()
    })
})

describe('CharacterCreator unsaved copy of a new card', () => {
    const DESCRIPTION = 'Bren keeps the forge lit and never leaves a job half done.'
    /** A reload tears the page down without running anything, so the tab's storage is what survives it. */
    const reload = (view: { unmount: () => void }) => {
        const kept = Object.entries(sessionStorage) as [string, string][]
        view.unmount()
        for (const [key, value] of kept) sessionStorage.setItem(key, value)
        return render(<CharacterCreator />)
    }

    beforeEach(() => {
        vi.clearAllMocks()
        sessionStorage.clear()
        mocks.isAuthenticated = true
        mocks.editingCharacter = null
        mocks.cardEdit = null
        mocks.createCharacter.mockResolvedValue({ id: 'c9', name: 'Bren' })
        mocks.loadData.mockResolvedValue(undefined)
        mocks.listAssistantConversations.mockResolvedValue({ conversations: [] })
    })

    it('brings back what was written when the page reloads, and says it is not saved', () => {
        const view = render(<CharacterCreator />)
        fireEvent.click(screen.getByRole('button', { name: /^start blank$/i }))
        fillEssentials('Bren')
        openRow('Drives & Fears')
        fireEvent.change(screen.getByLabelText('Motivation'), { target: { value: 'To buy back the family forge.' } })

        reload(view)

        // The creator opens on the form, not on its three ways in.
        expect(screen.getByPlaceholderText(/lyra emberwind/i)).toHaveValue('Bren')
        expect(screen.getByRole('textbox', { name: /^description/i })).toHaveValue(DESCRIPTION)
        expect(screen.getByRole('button', { name: 'Drives & Fears' })).toHaveAccessibleDescription('1 of 7')
        expect(screen.getByText(/what you had written before the page reloaded/i)).toBeInTheDocument()
        expect(mocks.createCharacter).not.toHaveBeenCalled()
    })

    it('drops the copy when the author leaves the creator', () => {
        const view = render(<CharacterCreator />)
        fireEvent.click(screen.getByRole('button', { name: /^start blank$/i }))
        fillEssentials('Bren')
        expect(sessionStorage.length).toBe(1)

        view.unmount()
        expect(sessionStorage.length).toBe(0)
    })

    it('drops the copy once the card is created', async () => {
        render(<CharacterCreator />)
        fireEvent.click(screen.getByRole('button', { name: /^start blank$/i }))
        fillEssentials('Bren')
        expect(sessionStorage.length).toBe(1)

        fireEvent.click(screen.getByRole('button', { name: /^Create Character$/i }))
        await waitFor(() => expect(mocks.createCharacter).toHaveBeenCalledTimes(1))
        await waitFor(() => expect(sessionStorage.length).toBe(0))
    })

    it('starts over from a copy that was put back, after asking', () => {
        const view = render(<CharacterCreator />)
        fireEvent.click(screen.getByRole('button', { name: /^start blank$/i }))
        fillEssentials('Bren')
        reload(view)

        // It is unsaved work, so the creator asks before dropping it, and cancelling keeps it.
        const answer = (name: string) => {
            fireEvent.click(screen.getByRole('button', { name: 'Start over' }))
            fireEvent.click(within(screen.getByRole('dialog', { name: 'Start over?' })).getByRole('button', { name }))
        }
        answer('Cancel')
        expect(screen.queryByRole('dialog', { name: 'Start over?' })).not.toBeInTheDocument()
        expect(screen.getByPlaceholderText(/lyra emberwind/i)).toHaveValue('Bren')
        answer('Start over')

        expect(screen.getByRole('button', { name: /^start blank$/i })).toBeInTheDocument()
        expect(sessionStorage.length).toBe(0)
        fireEvent.click(screen.getByRole('button', { name: /^start blank$/i }))
        expect(screen.getByPlaceholderText(/lyra emberwind/i)).toHaveValue('')
    })

    it('keeps no copy without an account', () => {
        mocks.userHash = null
        try {
            render(<CharacterCreator />)
            fireEvent.click(screen.getByRole('button', { name: /^start blank$/i }))
            fillEssentials('Bren')
            expect(sessionStorage.length).toBe(0)
        } finally {
            mocks.userHash = 'author-1'
        }
    })
})

describe('CharacterCreator categories', () => {
    const HIDE = 'I do not need this: hide it'
    const startBlank = () => {
        const view = render(<CharacterCreator />)
        fireEvent.click(screen.getByRole('button', { name: /^start blank$/i }))
        return view
    }
    const addCategory = (name: string) => {
        openRow('Add category')
        fireEvent.change(screen.getByLabelText('Name of a new category'), { target: { value: name } })
        fireEvent.click(screen.getByRole('button', { name: 'Create category' }))
    }

    beforeEach(() => {
        vi.clearAllMocks()
        localStorage.clear()
        mocks.isAuthenticated = true
        mocks.userHash = 'author-1'
        mocks.editingCharacter = null
        mocks.cardEdit = null
        mocks.createCharacter.mockResolvedValue({ id: 'c9', name: 'Bren' })
        mocks.loadData.mockResolvedValue(undefined)
        mocks.listAssistantConversations.mockResolvedValue({ conversations: [] })
        mocks.getCardDraft.mockResolvedValue({ id: 'char-1', is_draft: false, latest_version_number: 1 })
    })

    afterEach(() => {
        localStorage.clear()
        mocks.userHash = 'author-1'
    })

    it('hides a recommended category and remembers it for that account', () => {
        const first = startBlank()
        openRow('When it enters a scene')
        fireEvent.click(screen.getByRole('button', { name: HIDE }))

        expect(screen.queryByRole('button', { name: 'When it enters a scene' })).toBeNull()
        expect(screen.getByText('“When it enters a scene” is hidden. Bring it back from “Add category”.')).toBeInTheDocument()
        // The row left under the focus, which moves to where it can be brought back.
        expect(screen.getByRole('button', { name: 'Add category' })).toHaveFocus()
        expect(screen.getByRole('button', { name: 'Add category' })).toHaveAccessibleDescription('1 hidden')

        // The next card of the same account opens without it.
        first.unmount()
        const second = startBlank()
        expect(screen.queryByRole('button', { name: 'When it enters a scene' })).toBeNull()
        expect(screen.getByRole('button', { name: 'Drives & Fears' })).toBeInTheDocument()

        // Another account on this browser keeps its own list.
        second.unmount()
        mocks.userHash = 'author-2'
        startBlank()
        expect(screen.getByRole('button', { name: 'When it enters a scene' })).toBeInTheDocument()
    })

    it('brings a hidden category back from "Add category"', () => {
        const first = startBlank()
        openRow('When it enters a scene')
        fireEvent.click(screen.getByRole('button', { name: HIDE }))

        openRow('Add category')
        fireEvent.click(screen.getByRole('button', { name: 'Show When it enters a scene again' }))

        const row = screen.getByRole('button', { name: 'When it enters a scene' })
        expect(row).toHaveAttribute('aria-expanded', 'true')
        expect(row).toHaveFocus()
        expect(screen.queryByRole('button', { name: 'Show When it enters a scene again' })).toBeNull()

        first.unmount()
        startBlank()
        expect(screen.getByRole('button', { name: 'When it enters a scene' })).toBeInTheDocument()
    })

    it('never hides a category that holds something', async () => {
        const first = startBlank()
        openRow('Drives & Fears')
        expect(screen.getByRole('button', { name: HIDE })).toBeInTheDocument()
        // Once the category holds something there is nothing to hide.
        fireEvent.change(screen.getByLabelText('Motivation'), { target: { value: 'Win the contest' } })
        expect(screen.queryByRole('button', { name: HIDE })).toBeNull()

        openRow('When it enters a scene')
        fireEvent.click(screen.getByRole('button', { name: HIDE }))
        expect(screen.queryByRole('button', { name: 'When it enters a scene' })).toBeNull()

        // A card whose hidden category has content still shows it.
        first.unmount()
        mocks.editingCharacter = { id: 'char-1', name: 'Nyra', race: '', description: 'A moon elf scout.', triggers: ['moonwell'] }
        render(<CharacterCreator />)
        await waitFor(() => expect(mocks.getCardDraft).toHaveBeenCalled())

        expect(screen.getByRole('button', { name: 'When it enters a scene' })).toHaveAccessibleDescription('1 trigger')
    })

    it('opens a hidden category when the next step needs it', () => {
        startBlank()
        openRow('Drives & Fears')
        fireEvent.click(screen.getByRole('button', { name: HIDE }))
        expect(screen.queryByRole('button', { name: 'Drives & Fears' })).toBeNull()

        fillEssentials('Maren')
        fireEvent.change(screen.getByRole('textbox', { name: /^description/i }), {
            target: { value: 'A lighthouse keeper who talks to the sea as if it owed her money and counts every ship.' },
        })
        fireEvent.click(screen.getByRole('button', { name: 'Motivation' }))

        expect(screen.getByRole('button', { name: 'Drives & Fears' })).toHaveAttribute('aria-expanded', 'true')
        expect(screen.getByLabelText('Motivation')).toHaveFocus()

        // It was opened for the step; closed again without anything in it, it goes back to hidden.
        fireEvent.click(screen.getByRole('button', { name: 'Drives & Fears' }))
        expect(screen.queryByRole('button', { name: 'Drives & Fears' })).toBeNull()
        expect(screen.getByRole('button', { name: 'Add category' })).toHaveFocus()
    })

    it('keeps a category of the author\'s own as a row and saves it with the card', async () => {
        startBlank()
        fillEssentials('Bren')

        openRow('Add category')
        const newName = screen.getByLabelText('Name of a new category')
        fireEvent.change(newName, { target: { value: 'Occupation' } })
        // Enter creates the category. It does not save the card.
        fireEvent.keyDown(newName, { key: 'Enter' })
        expect(mocks.createCharacter).not.toHaveBeenCalled()

        const row = screen.getByRole('button', { name: 'Occupation yours' })
        expect(row).toHaveAttribute('aria-expanded', 'true')
        // It opens with one field, ready to type in.
        expect(screen.getByLabelText('Field name 1')).toHaveFocus()
        fireEvent.change(screen.getByLabelText('Field name 1'), { target: { value: 'Trade' } })
        fireEvent.change(screen.getByLabelText('What it says 1'), { target: { value: 'Firesmith, third of her line.' } })
        fireEvent.click(screen.getByRole('button', { name: 'Add field' }))
        expect(screen.getByLabelText('Field name 2')).toHaveFocus()

        fireEvent.click(row)
        // One of its two fields holds something.
        expect(row).toHaveAccessibleDescription('1 of 2')

        fireEvent.click(screen.getByRole('button', { name: /^Create Character$/i }))
        await waitFor(() => expect(mocks.createCharacter).toHaveBeenCalledTimes(1))
        expect(mocks.createCharacter.mock.calls[0][0].category).toEqual([
            { name: 'Occupation', description: '', attributes: [{ Trade: 'Firesmith, third of her line.' }] },
        ])
    })

    it('shows the categories a saved card has as rows of their own', async () => {
        mocks.editingCharacter = {
            id: 'char-1',
            name: 'Nyra',
            race: 'moon elf',
            description: 'A moon elf scout who maps the old roads.',
            triggers: [],
            category: [
                { name: 'Stats', description: '', attributes: [{ Agility: '14' }] },
                { name: 'Occupation', description: '', attributes: [{ Trade: 'Cartographer' }, { Guild: 'The Lantern Road' }] },
            ],
        }
        render(<CharacterCreator />)
        await waitFor(() => expect(mocks.getCardDraft).toHaveBeenCalled())

        // The default category stays inside "Traits & Stats"; the author's own is a row.
        expect(screen.getByRole('button', { name: 'Traits & Stats' })).toHaveAccessibleDescription('1 trait')
        const row = screen.getByRole('button', { name: 'Occupation yours' })
        expect(row).toHaveAccessibleDescription('2 of 2')

        fireEvent.click(row)
        expect(screen.getByLabelText('Category name')).toHaveValue('Occupation')
        expect(screen.getByLabelText('Field name 2')).toHaveValue('Guild')
        expect(screen.getByLabelText('What it says 2')).toHaveValue('The Lantern Road')
    })

    it('refuses a category name the card already saves under', () => {
        startBlank()
        openRow('Add category')
        const newName = screen.getByLabelText('Name of a new category')

        // The default category and the guided ones are saved by name too.
        fireEvent.change(newName, { target: { value: 'stats' } })
        expect(screen.getByText('“stats” is the name the card saves Traits & Stats under. Use another name.')).toBeInTheDocument()
        expect(screen.getByRole('button', { name: 'Create category' })).toBeDisabled()
        fireEvent.keyDown(newName, { key: 'Enter' })
        expect(screen.queryByRole('button', { name: 'stats yours' })).toBeNull()

        fireEvent.change(newName, { target: { value: 'Personality' } })
        expect(screen.getByText('“Personality” is the name the card saves Drives & Fears under. Use another name.')).toBeInTheDocument()

        fireEvent.change(newName, { target: { value: 'Occupation' } })
        fireEvent.click(screen.getByRole('button', { name: 'Create category' }))
        openRow('Add category')
        fireEvent.change(screen.getByLabelText('Name of a new category'), { target: { value: 'occupation' } })
        expect(screen.getByText('There is already a category called “occupation”. Use another name.')).toBeInTheDocument()

        // Renaming follows the same rule: the category keeps its name until the new one is free.
        const name = screen.getByLabelText('Category name')
        fireEvent.change(name, { target: { value: 'Stats' } })
        expect(screen.getByText('“Stats” is the name the card saves Traits & Stats under. It stays “Occupation” until you pick another.')).toBeInTheDocument()
        expect(screen.getByRole('button', { name: 'Occupation yours' })).toBeInTheDocument()

        fireEvent.change(name, { target: { value: '' } })
        expect(screen.getByText('A category needs a name. It stays “Occupation” until you pick another.')).toBeInTheDocument()

        fireEvent.change(name, { target: { value: 'Craft' } })
        expect(screen.getByRole('button', { name: 'Craft yours' })).toBeInTheDocument()
        expect(screen.queryByRole('button', { name: 'Occupation yours' })).toBeNull()
    })

    it('removes a category of the author\'s own, asking first when it holds something', () => {
        startBlank()
        openRow('Add category')
        // A suggested name is one click.
        fireEvent.click(screen.getByRole('button', { name: 'Backstory' }))
        fireEvent.change(screen.getByLabelText('Field name 1'), { target: { value: 'Born' } })

        fireEvent.click(screen.getByRole('button', { name: 'Remove category' }))
        const dialog = screen.getByRole('dialog')
        expect(within(dialog).getByText('Remove “Backstory”?')).toBeInTheDocument()
        expect(screen.getByRole('button', { name: 'Backstory yours' })).toBeInTheDocument()
        fireEvent.click(within(dialog).getByRole('button', { name: 'Remove category' }))

        expect(screen.queryByRole('button', { name: 'Backstory yours' })).toBeNull()

        // An empty one goes without a question.
        addCategory('Inventory')
        fireEvent.click(screen.getByRole('button', { name: 'Remove category' }))
        expect(screen.queryByRole('dialog')).toBeNull()
        expect(screen.queryByRole('button', { name: 'Inventory yours' })).toBeNull()
        expect(screen.getByRole('button', { name: 'Add category' })).toHaveFocus()
    })
})

describe('CharacterCreator lists in Spanish', () => {
    const DESCRIPTION = 'Mantiene viva la fragua y nunca deja un trabajo a medias, aunque le cueste la noche.'
    const field = (name: RegExp) => screen.getByRole('combobox', { name })
    const pick = (name: RegExp, option: RegExp) => {
        fireEvent.focus(field(name))
        fireEvent.click(screen.getByRole('option', { name: option }))
    }
    /** The option of a field's list that says what the card already has. */
    const chosenIn = (name: RegExp) => {
        fireEvent.focus(field(name))
        const chosen = screen.queryByRole('option', { selected: true })?.textContent ?? ''
        fireEvent.mouseDown(document.body)
        return chosen
    }
    /** The rows that hold the three lists. */
    const openRows = () => ['Retrato y tema', 'Motivaciones y miedos', 'Voz y dirección'].forEach(openRow)

    beforeEach(async () => {
        vi.clearAllMocks()
        sessionStorage.clear()
        mocks.isAuthenticated = true
        mocks.editingCharacter = null
        mocks.cardEdit = null
        mocks.createCharacter.mockResolvedValue({ id: 'c9', name: 'Bren' })
        mocks.getCardDraft.mockResolvedValue({ id: 'c9', is_draft: false, latest_version_number: 1 })
        mocks.saveCardDraft.mockResolvedValue({ id: 'c9', is_draft: true, latest_version_number: 1 })
        mocks.loadData.mockResolvedValue(undefined)
        mocks.listAssistantConversations.mockResolvedValue({ conversations: [] })
        await i18n.changeLanguage('es')
    })

    afterEach(async () => {
        await act(async () => { await i18n.changeLanguage('en') })
    })

    it('saves the names the author picks from the lists, and opens with them again', async () => {
        const first = render(<CharacterCreator />)
        fireEvent.click(screen.getByRole('button', { name: 'Empezar en blanco' }))
        fireEvent.change(screen.getByRole('textbox', { name: /^Nombre/ }), { target: { value: 'Bren' } })
        fireEvent.change(screen.getByRole('textbox', { name: /^Descripción/ }), { target: { value: DESCRIPTION } })
        openRows()
        pick(/^Raza/, /^Enano/)
        pick(/^Arquetipo/, /^Embaucador/)
        pick(/^Estilo de habla/, /^Áspera pero cálida/)
        fireEvent.click(screen.getByRole('button', { name: 'Crear personaje' }))

        await waitFor(() => expect(mocks.createCharacter).toHaveBeenCalledOnce())
        const saved = mocks.createCharacter.mock.calls[0][0]
        expect(saved.race).toBe('Enano')
        // What a guided field is filed under never follows the language; what it says does.
        expect(saved.category).toEqual([
            expect.objectContaining({ name: 'Personality', attributes: [{ Archetype: 'Embaucador' }] }),
            expect.objectContaining({ name: 'Voice', attributes: [{ 'Speech Style': 'Áspera pero cálida' }] }),
        ])

        first.unmount()
        mocks.editingCharacter = { ...saved, id: 'c9' }
        render(<CharacterCreator />)
        await waitFor(() => expect(mocks.getCardDraft).toHaveBeenCalled())
        openRows()
        expect(field(/^Raza/)).toHaveValue('Enano')
        expect(field(/^Arquetipo/)).toHaveValue('Embaucador')
        expect(field(/^Estilo de habla/)).toHaveValue('Áspera pero cálida')
        expect(chosenIn(/^Raza/)).toMatch(/^Enano/)
    })

    it.each([
        // The lists know the English names of their options, so they say which one the card has.
        ['the English names of the options', { race: 'Human', archetype: 'Villain', speech: 'Menacingly polite' }, { race: /^Humano/, archetype: /^Villano/, speech: /^Cortés hasta dar miedo/ }],
        ['words of its author', { race: 'Humana', archetype: 'La artesana', speech: 'Frases cortas y refranes de taller' }, { race: /^$/, archetype: /^$/, speech: /^$/ }],
    ])('opens a saved character with %s as it is, and saves it back the same', async (_what, saved, chosen) => {
        const category = [
            { name: 'Personality', attributes: [{ Archetype: saved.archetype }] },
            { name: 'Voice', attributes: [{ 'Speech Style': saved.speech }] },
        ]
        mocks.editingCharacter = { id: 'c9', name: 'Isolde', race: saved.race, description: DESCRIPTION, triggers: [], category }
        render(<CharacterCreator />)
        await waitFor(() => expect(mocks.getCardDraft).toHaveBeenCalled())
        openRows()

        expect(chosenIn(/^Raza/)).toMatch(chosen.race)
        expect(chosenIn(/^Arquetipo/)).toMatch(chosen.archetype)
        expect(chosenIn(/^Estilo de habla/)).toMatch(chosen.speech)
        expect(field(/^Raza/)).toHaveValue(saved.race)
        expect(field(/^Arquetipo/)).toHaveValue(saved.archetype)
        expect(field(/^Estilo de habla/)).toHaveValue(saved.speech)

        fireEvent.click(screen.getAllByRole('button', { name: 'Guardar borrador' })[0])
        await waitFor(() => expect(mocks.saveCardDraft).toHaveBeenCalledOnce())
        expect(mocks.saveCardDraft.mock.calls[0][2]).toMatchObject({ race: saved.race, category })
    })
})
