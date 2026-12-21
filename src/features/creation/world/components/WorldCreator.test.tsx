import { fireEvent, render, screen, waitFor, within } from '@testing-library/react'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { resetTestSession, signInTestUser } from '@/test-utils/authSession'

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
    createAssistantConversation: vi.fn(),
    listAssistantConversations: vi.fn(),
    getAssistantConversation: vi.fn(),
    streamAssistantMessage: vi.fn(),
    setEditingWorld: vi.fn(),
    replaceHash: vi.fn(),
    createWorld: vi.fn(),
    createWorldAI: vi.fn(),
    updateWorld: vi.fn(),
    deleteWorld: vi.fn(),
    generateCardPortrait: vi.fn(),
    getImageProfiles: vi.fn(async () => ({ items: [], system_default_profile_id: null, user_default_profile_id: null, effective_default_profile_id: null })),
    getWorld: vi.fn(),
    getCardDraft: vi.fn(),
    saveCardDraft: vi.fn(),
    discardCardDraft: vi.fn(),
    publishCardDraft: vi.fn(),
    restoreVersionIntoDraft: vi.fn(),
    getCardVersion: vi.fn(),
    getPublishedBody: vi.fn(),
    setCardMedia: vi.fn(),
    listCardVersions: vi.fn(),
    isAuthenticated: true,
    // An account is what a copy of an unsaved card is filed under; most tests need none.
    userHash: null as string | null,
    editingWorld: null as Record<string, unknown> | null,
    cardEdit: null as Record<string, unknown> | null,
}))

vi.mock('@/app/hooks', () => ({
    useNavigation: () => ({ setPage: mocks.setPage, goBack: mocks.goBack, cardEdit: mocks.cardEdit, currentHash: '', replaceHash: mocks.replaceHash, registerNavigationInterceptor: () => () => {} }),
    useData: () => ({ editingWorld: mocks.editingWorld, setEditingWorld: mocks.setEditingWorld, loadData: mocks.loadData }),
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
    resolveMediaUrl: (url?: string | null) => url ?? undefined,
    isProtectedMediaUrl: () => false,
    isWorkspaceApiError: (error: unknown, code: string) => (error as { code?: string } | null)?.code === code,
    apiService: {
        withWorkspace: mocks.withWorkspace,
        getCollection: mocks.getCollection,
        createAssistantConversation: mocks.createAssistantConversation,
        listAssistantConversations: mocks.listAssistantConversations,
        getAssistantConversation: mocks.getAssistantConversation,
        streamAssistantMessage: mocks.streamAssistantMessage,
        createWorld: mocks.createWorld,
        createWorldAI: mocks.createWorldAI,
        updateWorld: mocks.updateWorld,
        deleteWorld: mocks.deleteWorld,
        generateCardPortrait: mocks.generateCardPortrait,
        getImageProfiles: mocks.getImageProfiles,
        getWorld: mocks.getWorld,
        getCardDraft: mocks.getCardDraft,
        saveCardDraft: mocks.saveCardDraft,
        discardCardDraft: mocks.discardCardDraft,
        publishCardDraft: mocks.publishCardDraft,
        restoreVersionIntoDraft: mocks.restoreVersionIntoDraft,
        getCardVersion: mocks.getCardVersion,
        getPublishedBody: mocks.getPublishedBody,
        setCardMedia: mocks.setCardMedia,
        listCardVersions: mocks.listCardVersions,
        waitForImageJob: vi.fn(),
        listThemeSongs: vi.fn().mockResolvedValue({ items: [] }),
        getThemeSongModels: vi.fn(async () => (await import('@/features/musicModels/musicModelFixtures')).musicModelList),
    },
}))

import { ApiError, apiService } from '@/infrastructure/api'
import {
    createWorkspaceTestState,
    OTHER_WORKSPACE_ID,
    TEST_COLLECTION_ID,
    TEST_WORKSPACE_ID,
    type WorkspaceTestState,
} from '@/shared/hooks/testing/workspaceTestUtils'
import { WorldCreator } from './WorldCreator'

beforeEach(() => {
    mocks.withWorkspace.mockImplementation((workspaceId: string, options: { initialCollectionIds?: readonly string[] } = {}) =>
        Object.assign(Object.create(apiService), { workspaceScope: { workspaceId, initialCollectionIds: [...(options.initialCollectionIds ?? [])] } }))
    mocks.workspace = createWorkspaceTestState({ api: mocks.withWorkspace(TEST_WORKSPACE_ID) })
    mocks.withWorkspace.mockClear()
    mocks.origin.origin = { workspaceId: TEST_WORKSPACE_ID, collectionId: null, returnTo: null }
    mocks.origin.isCaptured = false
    mocks.origin.returnToLibrary.mockImplementation(() => false)
    mocks.getCollection.mockResolvedValue({ id: TEST_COLLECTION_ID, name: 'Heroes' })
})

/** The workspace scope (id + initial collections) a mocked API call was made through. */
function scopeOf(fn: { mock: { contexts: unknown[] } }, index = 0) {
    return (fn.mock.contexts[index] as { workspaceScope?: unknown } | undefined)?.workspaceScope
}

/** Opened from a Library folder: saves there and returns to the Library afterwards. */
function captureFolderOrigin() {
    mocks.origin.origin = { workspaceId: TEST_WORKSPACE_ID, collectionId: TEST_COLLECTION_ID, returnTo: null }
    mocks.origin.isCaptured = true
    mocks.origin.returnToLibrary.mockImplementation(() => true)
}

/** The optional categories are closed rows under the essentials: open one to reach its fields. */
function openRow(name: string) {
    const header = screen.getByRole('button', { name })
    if (header.getAttribute('aria-expanded') !== 'true') fireEvent.click(header)
}

const DESCRIPTION = 'A salt-crusted province where every road ends at a customs gate and nobody admits who owns it.'

/** A new world needs a name and a description; everything else is optional. */
function fillEssentials(name: string, description = DESCRIPTION) {
    fireEvent.change(screen.getByRole('textbox', { name: /^name/i }), { target: { value: name } })
    fireEvent.change(screen.getByRole('textbox', { name: /^description/i }), { target: { value: description } })
}

describe('WorldCreator AI generation', () => {
    it('opens a one-shot saved result from the gallery and refreshes the library', async () => {
        mocks.createWorldAI.mockResolvedValue({ id: 'generated-world', name: 'Moon Archive', type: 'library', description: 'A candlelit archive.' })
        render(<WorldCreator />)
        fireEvent.change(screen.getByRole('textbox'), { target: { value: 'Create a candlelit archive' } })
        fireEvent.click(screen.getByRole('button', { name: /write the card/i }))
        await waitFor(() => expect(mocks.setEditingWorld).toHaveBeenCalledWith(expect.objectContaining({ id: 'generated-world', name: 'Moon Archive' })))
        expect(mocks.createWorldAI).toHaveBeenCalledWith('Create a candlelit archive', expect.objectContaining({ onEvent: expect.any(Function), signal: expect.any(AbortSignal) }))
        expect(mocks.replaceHash).toHaveBeenCalledWith(expect.stringContaining('generated-world'))
        expect(mocks.loadData).toHaveBeenCalledWith({ silent: true })
    })

    beforeEach(() => {
        vi.clearAllMocks()
        mocks.isAuthenticated = true
        mocks.editingWorld = null
        mocks.listAssistantConversations.mockResolvedValue({ conversations: [] })
        mocks.createAssistantConversation.mockResolvedValue({
            conversation: { conversation_id: 2, kind: 'card', card_type: 'world', card_id: null, title: 'Untitled World' },
            messages: [],
            target: null,
            target_cas: null,
        })
        const assistantResponse = {
            conversation: { conversation_id: 2, kind: 'card', card_type: 'world', card_id: 'world-1', title: 'Untitled World' },
            messages: [
                { message_id: 20, conversation_id: 2, sequence_no: 1, role: 'user', status: 'completed', content: 'Generate a glass desert' },
                { message_id: 21, conversation_id: 2, sequence_no: 2, role: 'assistant', status: 'completed', content: 'Created Glass.' },
            ],
            target: {
                id: 'world-1',
                name: 'Glass',
                type: 'desert',
                description: 'An endless sea of fused sand.',
                category: [{ name: 'Setting', description: 'Place scale.', attributes: [{ 'Place type': 'country' }] }],
                triggers: ['glass', 'desert'],
            },
        }
        mocks.streamAssistantMessage.mockImplementation(async (_conversationId: number, _body: unknown, onEvent: (event: Record<string, unknown>) => void) => {
            onEvent({ type: 'final', ...assistantResponse })
        })
        mocks.loadData.mockResolvedValue(undefined)
    })

    it('sends a creator conversation turn and populates the creator in edit mode (no navigation)', async () => {
        render(<WorldCreator />)

        fireEvent.click(screen.getByRole('button', { name: /open card assistant/i }))
        fireEvent.change(screen.getByPlaceholderText(/write a message/i), { target: { value: 'Generate a glass desert' } })
        fireEvent.click(screen.getByRole('button', { name: /send message/i }))

        await waitFor(() => expect(mocks.createAssistantConversation).toHaveBeenCalledTimes(1))
        expect(mocks.createAssistantConversation).toHaveBeenCalledWith(
            {
                kind: 'card',
                card_type: 'world',
                title: 'Untitled World',
            },
            expect.any(Object),
        )
        await waitFor(() => expect(mocks.streamAssistantMessage).toHaveBeenCalledTimes(1))
        expect(mocks.streamAssistantMessage).toHaveBeenCalledWith(
            2,
            {
                kind: 'card',
                message: 'Generate a glass desert',
                card_type: 'world',
                current: null,
            },
            expect.any(Function),
            expect.objectContaining({ requestId: expect.stringMatching(/^mw-card-assistant-/) }),
        )

        // The generated card populates the live form…
        await waitFor(() => expect(screen.getByDisplayValue('Glass')).toBeInTheDocument())
        expect(screen.getByRole('combobox', { name: /place type/i })).toHaveTextContent('Country')
        expect(screen.getByDisplayValue('desert')).toBeInTheDocument()

        // …switches into edit mode for the already-persisted card…
        expect(mocks.setEditingWorld).toHaveBeenCalledWith(
            expect.objectContaining({ id: 'world-1', name: 'Glass', type: 'desert' }),
        )
        expect(mocks.setEditingWorld.mock.calls[0][0]).not.toHaveProperty('place_type')
        // …refreshes the library in the background, and does NOT navigate away.
        await waitFor(() => expect(mocks.loadData).toHaveBeenCalledTimes(1))
        expect(mocks.setPage).not.toHaveBeenCalledWith('landing')
    })

    it('opens login modal instead of opening the assistant when unauthenticated', async () => {
        mocks.isAuthenticated = false
        render(<WorldCreator />)

        fireEvent.click(screen.getByRole('button', { name: /open card assistant/i }))

        await waitFor(() => expect(mocks.openLoginModal).toHaveBeenCalledTimes(1))
        expect(mocks.createAssistantConversation).not.toHaveBeenCalled()
        expect(mocks.streamAssistantMessage).not.toHaveBeenCalled()
        expect(mocks.loadData).not.toHaveBeenCalled()
    })
})

describe('WorldCreator portrait persistence', () => {
    afterEach(resetTestSession)

    beforeEach(() => {
        vi.clearAllMocks()
        mocks.isAuthenticated = true
        signInTestUser()
        mocks.editingWorld = { id: 'world-1', name: 'Glass', type: 'desert', description: '', triggers: [] }
        mocks.getCardDraft.mockResolvedValue({ id: 'world-1', is_draft: false, latest_version_number: 0 })
        mocks.setCardMedia.mockResolvedValue({})
        mocks.generateCardPortrait.mockResolvedValue({
            job_id: 'job-1',
            status: 'completed',
            assets: [{ url: '/generated-images/w.png' }],
        })
    })

    it('persists a generated image to the published body immediately (no Save click)', async () => {
        render(<WorldCreator />)

        openRow('Portrait and theme')
        fireEvent.click(screen.getByRole('button', { name: /generate portrait/i }))

        await waitFor(() =>
            expect(mocks.generateCardPortrait).toHaveBeenCalledWith(
                expect.objectContaining({
                    card_type: 'world',
                    name: 'Glass',
                    subtype: 'desert',
                    category: expect.arrayContaining([
                        expect.objectContaining({ name: 'Setting' }),
                    ]),
                }),
                expect.any(Object),
            ),
        )

        // Media is a published-body property — persisted via setCardMedia, not staged in the draft.
        await waitFor(() =>
            expect(mocks.setCardMedia).toHaveBeenCalledWith(
                'world',
                'world-1',
                expect.objectContaining({ image_url: '/generated-images/w.png' }),
            ),
        )
    })

    it('surfaces a card-link failure instead of swallowing it', async () => {
        mocks.setCardMedia.mockRejectedValueOnce(new Error('write failed'))
        render(<WorldCreator />)

        openRow('Portrait and theme')
        fireEvent.click(screen.getByRole('button', { name: /generate portrait/i }))

        expect(await screen.findByText(/image was created, but linking it to this card failed/i)).toBeInTheDocument()
    })

    it('persists removal of the saved card image as null', async () => {
        mocks.editingWorld = { ...mocks.editingWorld, image_url: '/generated-images/old.png' }
        render(<WorldCreator />)

        openRow('Portrait and theme')
        fireEvent.click(screen.getByRole('button', { name: /remove image/i }))

        await waitFor(() => expect(mocks.setCardMedia).toHaveBeenCalledWith('world', 'world-1', { image_url: null }))
    })
})

describe('WorldCreator navigation', () => {
    beforeEach(() => {
        vi.clearAllMocks()
        mocks.isAuthenticated = true
        mocks.editingWorld = null
        mocks.createWorld.mockResolvedValue({ id: 'world-2', name: 'Glass Province' })
        mocks.loadData.mockResolvedValue(undefined)
        mocks.listAssistantConversations.mockResolvedValue({ conversations: [] })
    })

    it('stays in the editor after creating a new world (draft/publish from here)', async () => {
        render(<WorldCreator />)

        fireEvent.click(screen.getByRole('button', { name: /^start blank$/i }))
        fillEssentials('Glass Province')
        fireEvent.change(screen.getByLabelText(/genre \/ vibe/i), { target: { value: 'Mystery' } })
        fireEvent.click(screen.getByRole('button', { name: /^Create World$/i }))

        await waitFor(() => expect(mocks.createWorld).toHaveBeenCalledTimes(1))
        // New model: creating transitions into edit mode instead of navigating away.
        await waitFor(() => expect(mocks.setEditingWorld).toHaveBeenCalledWith(expect.objectContaining({ id: 'world-2' })))
        expect(mocks.goBack).not.toHaveBeenCalledWith('landing')
        expect(mocks.setPage).not.toHaveBeenCalledWith('landing')
    })

    it.each([
        ['CARD_DESCRIPTION_REQUIRED', 'A new card needs a description. Add one, then save again.', /^description/i],
        ['CARD_NAME_REQUIRED', 'A new card needs a name. Add one, then save again.', /^name/i],
    ])('says what a new world lacks when the server refuses it (%s) and goes to that field', async (code, message, field) => {
        mocks.createWorld.mockRejectedValue(Object.assign(new ApiError(422, 'Refused', { code }), { status: 422, code, isTransient: false }))
        render(<WorldCreator />)
        fireEvent.click(screen.getByRole('button', { name: /^start blank$/i }))
        fillEssentials('Glass Province')
        fireEvent.click(screen.getByRole('button', { name: /^Create World$/i }))

        expect(await screen.findByText(message)).toBeInTheDocument()
        await waitFor(() => expect(screen.getByRole('textbox', { name: field })).toHaveFocus())
        expect(mocks.setEditingWorld).not.toHaveBeenCalledWith(expect.objectContaining({ id: expect.any(String) }))
    })

    it('returns to the origin from edit back', () => {
        mocks.editingWorld = { id: 'world-1', name: 'Glass', type: 'desert', description: '', triggers: [] }
        render(<WorldCreator />)

        fireEvent.click(screen.getByRole('button', { name: /^Back$/i }))

        expect(mocks.setEditingWorld).toHaveBeenCalledWith(null)
        expect(mocks.goBack).toHaveBeenCalledWith('landing')
    })
})

describe('WorldCreator place type payloads', () => {
    beforeEach(() => {
        vi.clearAllMocks()
        mocks.isAuthenticated = true
        mocks.editingWorld = null
        mocks.createWorld.mockResolvedValue({ id: 'world-2', name: 'Glass Province' })
        mocks.loadData.mockResolvedValue(undefined)
        mocks.listAssistantConversations.mockResolvedValue({ conversations: [] })
        mocks.createAssistantConversation.mockResolvedValue({
            conversation: { conversation_id: 2, kind: 'card', card_type: 'world', card_id: null, title: 'Untitled World' },
            messages: [],
            target: null,
            target_cas: null,
        })
    })

    it('saves a custom place type separately from the existing genre field', async () => {
        render(<WorldCreator />)

        // Create mode opens on the three ways in — continue with a blank card.
        fireEvent.click(screen.getByRole('button', { name: /^start blank$/i }))

        fillEssentials('Glass Province')
        fireEvent.click(screen.getByRole('combobox', { name: /place type/i }))
        fireEvent.click(screen.getByRole('option', { name: /^Custom/ }))
        fireEvent.change(screen.getByLabelText(/custom place type/i), { target: { value: 'province' } })
        fireEvent.change(screen.getByLabelText(/genre \/ vibe/i), { target: { value: 'Mystery' } })
        fireEvent.click(screen.getByRole('button', { name: /create world/i }))

        await waitFor(() => expect(mocks.createWorld).toHaveBeenCalledTimes(1))
        expect(mocks.createWorld).toHaveBeenCalledWith(
            expect.objectContaining({
                name: 'Glass Province',
                type: 'Mystery',
            }),
        )
        expect(mocks.createWorld.mock.calls[0][0]).not.toHaveProperty('place_type')
        // The stored Setting category is the sole persistence location.
        const payload = mocks.createWorld.mock.calls[0][0]
        const setting = payload.category.find((c: { name: string }) => c.name === 'Setting')
        expect(setting?.attributes).toContainEqual({ 'Place type': 'province' })
    })

    it('restores the place type from the Setting mirror when the API dropped the field', () => {
        mocks.editingWorld = {
            id: 'world-3',
            name: 'Vellore',
            type: 'Political Intrigue',
            description: '',
            triggers: [],
            category: [{ name: 'Setting', description: '', attributes: [{ 'Place type': 'city' }] }],
        }
        render(<WorldCreator />)

        expect(screen.getByRole('combobox', { name: /place type/i })).toHaveTextContent('City')
    })
})

describe('WorldCreator workspace origin', () => {
    afterEach(resetTestSession)

    beforeEach(() => {
        vi.clearAllMocks()
        mocks.isAuthenticated = true
        mocks.editingWorld = null
        mocks.createWorld.mockResolvedValue({ id: 'world-2', name: 'Glass Province' })
        mocks.loadData.mockResolvedValue(undefined)
        mocks.listAssistantConversations.mockResolvedValue({ conversations: [] })
    })

    it('creates at the captured folder and returns to the Library highlighting the world', async () => {
        captureFolderOrigin()
        render(<WorldCreator />)
        await waitFor(() => expect(screen.getByTestId('creation-destination')).toHaveTextContent('Will be saved in Main library / Heroes'))

        fireEvent.click(screen.getByRole('button', { name: /^start blank$/i }))
        fillEssentials('Glass Province')
        fireEvent.change(screen.getByLabelText(/genre \/ vibe/i), { target: { value: 'Mystery' } })
        fireEvent.click(screen.getByRole('button', { name: /^Create World$/i }))

        await waitFor(() => expect(mocks.origin.returnToLibrary).toHaveBeenCalledWith({ cardType: 'world', cardId: 'world-2' }))
        expect(scopeOf(mocks.createWorld)).toEqual({ workspaceId: TEST_WORKSPACE_ID, initialCollectionIds: [TEST_COLLECTION_ID] })
        expect(mocks.replaceHash).not.toHaveBeenCalled()
    })

    it('generates a saved world at the origin and notes a deleted collection', async () => {
        captureFolderOrigin()
        mocks.createWorldAI.mockResolvedValue({
            id: 'generated-world', name: 'Moon Archive', type: 'library', description: 'A candlelit archive.',
            organization: { workspace_id: TEST_WORKSPACE_ID, collection_ids: [] },
            organization_warnings: [{ code: 'COLLECTION_REMOVED', collection_id: TEST_COLLECTION_ID }],
        })
        render(<WorldCreator />)
        fireEvent.change(screen.getByRole('textbox'), { target: { value: 'Create a candlelit archive' } })
        fireEvent.click(screen.getByRole('button', { name: /write the card/i }))

        expect(await screen.findByTestId('organization-warning')).toHaveTextContent(/collection it was going into was deleted/i)
        expect(scopeOf(mocks.createWorldAI)).toEqual({ workspaceId: TEST_WORKSPACE_ID, initialCollectionIds: [TEST_COLLECTION_ID] })
    })

    it("persists media of an existing world in the world's own workspace", async () => {
        signInTestUser()
        captureFolderOrigin()
        mocks.editingWorld = {
            id: 'world-1', name: 'Glass', type: 'desert', description: '', triggers: [],
            organization: { workspace_id: OTHER_WORKSPACE_ID, collection_ids: [TEST_COLLECTION_ID] },
        }
        mocks.getCardDraft.mockResolvedValue({ id: 'world-1', is_draft: false, latest_version_number: 0 })
        mocks.setCardMedia.mockResolvedValue({})
        mocks.generateCardPortrait.mockResolvedValue({ job_id: 'job-1', status: 'completed', assets: [{ url: '/generated-images/w.png' }] })
        render(<WorldCreator />)

        openRow('Portrait and theme')
        fireEvent.click(screen.getByRole('button', { name: /generate portrait/i }))

        await waitFor(() => expect(mocks.setCardMedia).toHaveBeenCalledTimes(1))
        expect(scopeOf(mocks.setCardMedia)).toEqual({ workspaceId: OTHER_WORKSPACE_ID, initialCollectionIds: [] })
        expect(scopeOf(mocks.generateCardPortrait)).toEqual({ workspaceId: OTHER_WORKSPACE_ID, initialCollectionIds: [] })
    })
})

describe('WorldCreator essentials and depth', () => {
    const ROWS = ['Atmosphere', 'Powers', 'Pressure', 'Secrets', 'On the ground', 'Portrait and theme', 'When it enters a scene']

    beforeEach(() => {
        vi.clearAllMocks()
        mocks.isAuthenticated = true
        mocks.editingWorld = null
        mocks.cardEdit = null
        mocks.createWorld.mockResolvedValue({ id: 'world-2', name: 'Glass Province' })
        mocks.loadData.mockResolvedValue(undefined)
        mocks.listAssistantConversations.mockResolvedValue({ conversations: [] })
    })

    it('offers three ways in: a sentence for the AI, a blank card or a template', () => {
        render(<WorldCreator />)

        expect(screen.getByRole('button', { name: /write the card/i })).toBeInTheDocument()
        expect(screen.getByRole('button', { name: /^start blank$/i })).toBeInTheDocument()
        // Templates stay folded until asked for.
        expect(screen.queryByRole('menuitem', { name: /city of intrigue/i })).toBeNull()

        fireEvent.click(screen.getByRole('button', { name: /^start from a template$/i }))
        fireEvent.click(screen.getByRole('menuitem', { name: /city of intrigue/i }))

        // A template opens the same essentials at its own scale, with its fields waiting inside their rows.
        expect(screen.getByRole('textbox', { name: /^name/i })).toBeInTheDocument()
        expect(screen.getByRole('combobox', { name: /place type/i })).toHaveTextContent('City')
        expect(screen.getByRole('button', { name: 'Powers' })).toHaveAttribute('aria-expanded', 'false')
    })

    it('creates a world from a name and a description alone', async () => {
        render(<WorldCreator />)
        fireEvent.click(screen.getByRole('button', { name: /^start blank$/i }))

        // Every optional category starts closed.
        for (const row of ROWS) expect(screen.getByRole('button', { name: row })).toHaveAttribute('aria-expanded', 'false')

        fillEssentials('Glass Province')
        fireEvent.click(screen.getByRole('button', { name: /^Create World$/i }))

        await waitFor(() => expect(mocks.createWorld).toHaveBeenCalledTimes(1))
        // No genre was chosen, and the place type stays at its starting scale.
        expect(mocks.createWorld.mock.calls[0][0]).toMatchObject({
            name: 'Glass Province',
            type: '',
            description: DESCRIPTION,
            category: [expect.objectContaining({ name: 'Setting', attributes: [{ 'Place type': 'world' }] })],
        })
    })

    it('asks a new world for its description before creating it', () => {
        render(<WorldCreator />)
        fireEvent.click(screen.getByRole('button', { name: /^start blank$/i }))

        fireEvent.change(screen.getByRole('textbox', { name: /^name/i }), { target: { value: 'Glass Province' } })
        fireEvent.click(screen.getByRole('button', { name: /^Create World$/i }))

        expect(screen.getByText('A description is required to create the card.')).toBeInTheDocument()
        expect(screen.getByRole('textbox', { name: /^description/i })).toHaveFocus()
        expect(mocks.createWorld).not.toHaveBeenCalled()
    })

    it('names the level and takes the author to the next step', () => {
        render(<WorldCreator />)
        fireEvent.click(screen.getByRole('button', { name: /^start blank$/i }))

        expect(screen.getByRole('img', { name: 'Level 0 of 4' })).toBeInTheDocument()
        expect(screen.getByText('Start with the name.')).toBeInTheDocument()

        fillEssentials('Glass Province', 'A salt province.')
        expect(screen.getByText('Displayable')).toBeInTheDocument()

        fillEssentials('Glass Province')
        expect(screen.getByText('Promptable')).toBeInTheDocument()

        // The step opens the row that holds the field and moves the focus to it.
        fireEvent.click(screen.getByRole('button', { name: 'Add a conflict' }))
        expect(screen.getByRole('button', { name: 'Pressure' })).toHaveAttribute('aria-expanded', 'true')
        expect(screen.getByLabelText('Active conflict')).toHaveFocus()
        fireEvent.change(screen.getByLabelText('Active conflict'), { target: { value: 'Three towns stopped paying the salt tax.' } })

        fireEvent.click(screen.getByRole('button', { name: 'Add things to do' }))
        expect(screen.getByLabelText('Things to do')).toHaveFocus()
        fireEvent.change(screen.getByLabelText('Things to do'), { target: { value: 'Smuggle salt past the gates.' } })
        expect(screen.getByText('Playable')).toBeInTheDocument()

        fireEvent.click(screen.getByRole('button', { name: 'Add a power' }))
        fireEvent.change(screen.getByLabelText('Ruling power'), { target: { value: 'The Customs Board.' } })
        fireEvent.click(screen.getByRole('button', { name: 'Add a secret' }))
        expect(screen.getByRole('button', { name: 'Secrets' })).toHaveAttribute('aria-expanded', 'true')
        fireEvent.change(screen.getByLabelText('Hidden truth'), { target: { value: 'The salt is running out.' } })

        expect(screen.getByRole('img', { name: 'Level 4 of 4' })).toBeInTheDocument()
        expect(screen.getByText('Ready for a scene. The rest is fine-tuning.')).toBeInTheDocument()
        // A closed row says what it holds.
        fireEvent.click(screen.getByRole('button', { name: 'Pressure' }))
        expect(screen.getByRole('button', { name: 'Pressure' })).toHaveAccessibleDescription('1 of 3')
        // The level orients; it never took part in what gets saved.
        expect(mocks.createWorld).not.toHaveBeenCalled()
    })

    it('saves a world that already exists without a description, with a nudge to add one', async () => {
        mocks.editingWorld = { id: 'world-1', name: 'Glass', type: '', description: '', triggers: [] }
        mocks.getCardDraft.mockResolvedValue({ id: 'world-1', is_draft: false, latest_version_number: 1 })
        mocks.saveCardDraft.mockResolvedValue({ id: 'world-1', is_draft: true, latest_version_number: 1 })
        render(<WorldCreator />)

        expect(screen.getByText(/this card has no description/i)).toBeInTheDocument()
        await waitFor(() => expect(mocks.getCardDraft).toHaveBeenCalled())
        fireEvent.click(screen.getAllByRole('button', { name: /^Save draft$/i })[0])

        // Neither the description nor the genre holds an existing world back.
        await waitFor(() => expect(mocks.saveCardDraft).toHaveBeenCalledTimes(1))
        expect(screen.queryByText(/a description is required/i)).toBeNull()
    })
})

describe('WorldCreator categories', () => {
    const HIDE = 'I do not need this: hide it'

    beforeEach(() => {
        vi.clearAllMocks()
        mocks.isAuthenticated = true
        mocks.editingWorld = null
        mocks.cardEdit = null
        mocks.createWorld.mockResolvedValue({ id: 'world-2', name: 'Glass Province' })
        mocks.loadData.mockResolvedValue(undefined)
        mocks.listAssistantConversations.mockResolvedValue({ conversations: [] })
        mocks.getCardDraft.mockResolvedValue({ id: 'world-1', is_draft: false, latest_version_number: 1 })
    })

    it('hides a recommended category and brings it back from "Add category"', () => {
        render(<WorldCreator />)
        fireEvent.click(screen.getByRole('button', { name: /^start blank$/i }))

        openRow('Atmosphere')
        fireEvent.click(screen.getByRole('button', { name: HIDE }))
        expect(screen.queryByRole('button', { name: 'Atmosphere' })).toBeNull()
        expect(screen.getByText('“Atmosphere” is hidden. Bring it back from “Add category”.')).toBeInTheDocument()
        expect(screen.getByRole('button', { name: 'Add category' })).toHaveFocus()

        openRow('Add category')
        fireEvent.click(screen.getByRole('button', { name: 'Show Atmosphere again' }))
        expect(screen.getByRole('button', { name: 'Atmosphere' })).toHaveAttribute('aria-expanded', 'true')

        // A category that holds something offers nothing to hide.
        fireEvent.change(screen.getByLabelText('Sights'), { target: { value: 'White flats to the horizon.' } })
        expect(screen.queryByRole('button', { name: HIDE })).toBeNull()
    })

    it("keeps a category of the author's own as a row and saves it with the world", async () => {
        render(<WorldCreator />)
        fireEvent.click(screen.getByRole('button', { name: /^start blank$/i }))
        fillEssentials('Glass Province')

        openRow('Add category')
        // The place type is saved in a category too, so its name is taken.
        fireEvent.change(screen.getByLabelText('Name of a new category'), { target: { value: 'setting' } })
        expect(screen.getByText('“setting” is the name the card saves Place type under. Use another name.')).toBeInTheDocument()
        expect(screen.getByRole('button', { name: 'Create category' })).toBeDisabled()

        fireEvent.click(screen.getByRole('button', { name: 'Customs' }))
        expect(screen.getByRole('button', { name: 'Customs yours' })).toHaveAttribute('aria-expanded', 'true')
        fireEvent.change(screen.getByLabelText('Field name 1'), { target: { value: 'Greeting' } })
        fireEvent.change(screen.getByLabelText('What it says 1'), { target: { value: 'A pinch of salt on the tongue.' } })

        fireEvent.click(screen.getByRole('button', { name: /^Create World$/i }))
        await waitFor(() => expect(mocks.createWorld).toHaveBeenCalledTimes(1))
        expect(mocks.createWorld.mock.calls[0][0].category).toContainEqual(
            { name: 'Customs', description: '', attributes: [{ Greeting: 'A pinch of salt on the tongue.' }] },
        )
    })

    it("opens a saved world's free details as a category of the author's own and saves them back", async () => {
        mocks.editingWorld = {
            id: 'world-1',
            name: 'Glass',
            type: 'desert',
            description: DESCRIPTION,
            triggers: ['glass'],
            category: [
                { name: 'Setting', description: '', attributes: [{ 'Place type': 'country' }] },
                { name: 'Details', description: 'Extra world details.', attributes: [{ Climate: 'Dry and bright' }, { Currency: 'Salt bricks' }] },
            ],
        }
        mocks.saveCardDraft.mockResolvedValue({ id: 'world-1', is_draft: true, latest_version_number: 1 })
        render(<WorldCreator />)
        await waitFor(() => expect(mocks.getCardDraft).toHaveBeenCalled())

        const row = screen.getByRole('button', { name: 'Details yours' })
        expect(row).toHaveAccessibleDescription('2 of 2')
        // A category that holds something is shown closed, with what it holds.
        expect(screen.getByRole('button', { name: 'When it enters a scene' })).toHaveAccessibleDescription('1 trigger')

        fireEvent.click(row)
        fireEvent.change(screen.getByLabelText('What it says 1'), { target: { value: 'Dry, bright and windless' } })
        fireEvent.click(screen.getAllByRole('button', { name: /^Save draft$/i })[0])

        await waitFor(() => expect(mocks.saveCardDraft).toHaveBeenCalledTimes(1))
        expect(mocks.saveCardDraft.mock.calls[0][2].category).toEqual([
            { name: 'Setting', description: 'The kind of place this setting describes.', attributes: [{ 'Place type': 'country' }] },
            { name: 'Details', description: 'Extra world details.', attributes: [{ Climate: 'Dry, bright and windless' }, { Currency: 'Salt bricks' }] },
        ])
    })
})

describe('WorldCreator review, unsaved copy and AI card', () => {
    /** A reload tears the page down without running anything, so the tab's storage is what survives it. */
    const reload = (view: { unmount: () => void }) => {
        const kept = Object.entries(sessionStorage) as [string, string][]
        view.unmount()
        for (const [key, value] of kept) sessionStorage.setItem(key, value)
        return render(<WorldCreator />)
    }

    beforeEach(() => {
        vi.clearAllMocks()
        sessionStorage.clear()
        mocks.isAuthenticated = true
        mocks.userHash = 'author-1'
        mocks.editingWorld = null
        mocks.cardEdit = null
        mocks.createWorld.mockResolvedValue({ id: 'world-2', name: 'Glass Province' })
        mocks.loadData.mockResolvedValue(undefined)
        mocks.listAssistantConversations.mockResolvedValue({ conversations: [] })
    })

    afterEach(() => {
        mocks.userHash = null
        sessionStorage.clear()
    })

    it('reviews the world with local rules and takes the author to each thing it finds', () => {
        render(<WorldCreator />)
        fireEvent.click(screen.getByRole('button', { name: /^start blank$/i }))
        fillEssentials('Glass Province')

        fireEvent.click(screen.getByRole('button', { name: 'Review' }))
        const review = within(screen.getByRole('region', { name: 'Review' }))
        expect(review.getByText('2 things to look at')).toBeInTheDocument()
        expect(review.getByText('The description has enough to work with.')).toBeInTheDocument()
        const fix = (finding: RegExp) => within(review.getByText(finding).closest('li')!).getByRole('button')

        fireEvent.click(fix(/^No active conflict/))
        expect(screen.getByRole('button', { name: 'Pressure' })).toHaveAttribute('aria-expanded', 'true')
        expect(screen.getByLabelText('Active conflict')).toHaveFocus()
        fireEvent.change(screen.getByLabelText('Active conflict'), { target: { value: 'Three towns stopped paying the salt tax.' } })

        fireEvent.click(fix(/^It does not say what there is to do/))
        expect(screen.getByLabelText('Things to do')).toHaveFocus()
        fireEvent.change(screen.getByLabelText('Things to do'), { target: { value: 'Smuggle salt past the gates.' } })

        expect(review.getByText('Nothing stands out.')).toBeInTheDocument()
        expect(review.getByText('There is a conflict and something to do.')).toBeInTheDocument()
        // The review never took part in what gets saved.
        expect(mocks.createWorld).not.toHaveBeenCalled()
    })

    it('brings back an unsaved world when the page reloads, and drops the copy once it is created', async () => {
        const view = render(<WorldCreator />)
        fireEvent.click(screen.getByRole('button', { name: /^start from a template$/i }))
        fireEvent.click(screen.getByRole('menuitem', { name: /city of intrigue/i }))
        fillEssentials('Glass Province')
        openRow('Pressure')
        fireEvent.change(screen.getByLabelText('Active conflict'), { target: { value: 'Three towns stopped paying the salt tax.' } })

        reload(view)

        // The creator opens on the form, with the template's scale and what was written.
        expect(screen.getByRole('textbox', { name: /^name/i })).toHaveValue('Glass Province')
        expect(screen.getByRole('textbox', { name: /^description/i })).toHaveValue(DESCRIPTION)
        expect(screen.getByRole('combobox', { name: /place type/i })).toHaveTextContent('City')
        expect(screen.getByRole('button', { name: 'Pressure' })).toHaveAccessibleDescription('1 of 3')
        expect(screen.getByText(/what you had written before the page reloaded/i)).toBeInTheDocument()
        expect(mocks.createWorld).not.toHaveBeenCalled()

        fireEvent.click(screen.getByRole('button', { name: /^Create World$/i }))
        await waitFor(() => expect(mocks.createWorld).toHaveBeenCalledTimes(1))
        await waitFor(() => expect(sessionStorage.length).toBe(0))
    })

    it('offers to discard a world the AI wrote, and deletes it only after asking', async () => {
        // The data provider keeps the card the creator hands it, as the app's does.
        mocks.setEditingWorld.mockImplementation((next: Record<string, unknown> | null) => { mocks.editingWorld = next })
        mocks.createWorldAI.mockResolvedValue({ id: 'generated-world', name: 'Moon Archive', type: 'library', description: 'A candlelit archive.' })
        mocks.getCardDraft.mockResolvedValue({ id: 'generated-world', is_draft: false, latest_version_number: 1 })
        mocks.deleteWorld.mockResolvedValue({})
        try {
            const view = render(<WorldCreator />)
            fireEvent.change(screen.getByRole('textbox'), { target: { value: 'Create a candlelit archive' } })
            fireEvent.click(screen.getByRole('button', { name: /write the card/i }))
            await waitFor(() => expect(mocks.editingWorld).toMatchObject({ id: 'generated-world' }))
            view.rerender(<WorldCreator />)

            expect(await screen.findByText('The AI wrote this card and it is already saved in your library.')).toBeInTheDocument()
            fireEvent.click(screen.getByRole('button', { name: 'Discard it' }))
            const dialog = within(screen.getByRole('dialog', { name: 'Discard “Moon Archive”?' }))
            expect(mocks.deleteWorld).not.toHaveBeenCalled()

            fireEvent.click(dialog.getByRole('button', { name: 'Discard card' }))
            await waitFor(() => expect(mocks.deleteWorld).toHaveBeenCalledWith('generated-world'))
            // The card is gone: the creator opens again on its three ways in.
            expect(await screen.findByRole('button', { name: /^start blank$/i })).toBeInTheDocument()
            expect(mocks.editingWorld).toBeNull()
            expect(mocks.replaceHash).toHaveBeenLastCalledWith('#/world')
        } finally {
            mocks.setEditingWorld.mockReset()
            mocks.editingWorld = null
        }
    })
})

describe('WorldCreator assistant beside the form', () => {
    /** A viewport with room for the assistant's column, and nothing wider. */
    const wideScreen = () => vi.stubGlobal('matchMedia', (query: string) => ({
        matches: query === '(min-width: 1280px)',
        addEventListener: vi.fn(),
        removeEventListener: vi.fn(),
    }))

    beforeEach(() => {
        vi.clearAllMocks()
        mocks.isAuthenticated = true
        mocks.editingWorld = null
        mocks.cardEdit = null
        mocks.loadData.mockResolvedValue(undefined)
        mocks.listAssistantConversations.mockResolvedValue({ conversations: [] })
    })

    afterEach(() => vi.unstubAllGlobals())

    it('opens in the place of the preview on a wide screen, with the preview one tab away', async () => {
        wideScreen()
        render(<WorldCreator />)
        fireEvent.click(screen.getByRole('button', { name: /^start blank$/i }))
        fillEssentials('Glass Province')
        // Closed, the column is the live preview.
        expect(screen.queryByRole('tablist', { name: 'Side panel' })).toBeNull()
        expect(screen.getByRole('complementary')).toHaveTextContent('Glass Province')

        fireEvent.click(screen.getByRole('button', { name: /open card assistant/i }))

        // It is a part of the page, not a layer over it: the form stays in reach.
        const column = within(screen.getByRole('complementary'))
        const assistant = await column.findByRole('region', { name: 'Card assistant' })
        expect(screen.queryByRole('dialog')).toBeNull()
        expect(column.getByRole('tab', { name: 'Copilot' })).toHaveAttribute('aria-selected', 'true')
        expect(within(assistant).getByPlaceholderText(/write a message/i)).toHaveFocus()
        fireEvent.change(within(assistant).getByPlaceholderText(/write a message/i), { target: { value: 'Give it a rival city' } })

        // The preview is one tab away, and what was being written to the assistant stays.
        fireEvent.click(column.getByRole('tab', { name: 'Preview' }))
        expect(column.getByRole('tabpanel', { name: 'Preview' })).toHaveTextContent('Glass Province')
        expect(assistant).not.toBeVisible()
        fireEvent.click(column.getByRole('tab', { name: 'Copilot' }))
        expect(within(assistant).getByPlaceholderText(/write a message/i)).toHaveValue('Give it a rival city')

        // One row tops the column: the tabs, then the copilot's own buttons. Hiding it gives the column back to the preview.
        expect(within(assistant).queryByRole('heading', { name: 'Card assistant' })).toBeNull()
        expect(column.getByRole('button', { name: /new chat/i })).toBeInTheDocument()
        fireEvent.click(column.getByRole('button', { name: /close card assistant/i }))
        expect(screen.queryByRole('tablist', { name: 'Side panel' })).toBeNull()
        expect(screen.getByRole('complementary')).toHaveTextContent('Glass Province')
    })

    it('moves beside the form, with its conversation, when it writes the card from the entry screen', async () => {
        wideScreen()
        mocks.createAssistantConversation.mockResolvedValue({
            conversation: { conversation_id: 2, kind: 'card', card_type: 'world', card_id: null, title: 'Untitled World' },
            messages: [],
            target: null,
            target_cas: null,
        })
        mocks.streamAssistantMessage.mockImplementation(async (_conversationId: number, _body: unknown, onEvent: (event: Record<string, unknown>) => void) => {
            onEvent({
                type: 'final',
                conversation: { conversation_id: 2, kind: 'card', card_type: 'world', card_id: 'world-1', title: 'Untitled World' },
                messages: [
                    { message_id: 20, conversation_id: 2, sequence_no: 1, role: 'user', status: 'completed', content: 'Generate a glass desert' },
                    { message_id: 21, conversation_id: 2, sequence_no: 2, role: 'assistant', status: 'completed', content: 'Created Glass.' },
                ],
                target: { id: 'world-1', name: 'Glass', type: 'desert', description: 'An endless sea of fused sand.', triggers: ['glass'] },
            })
        })
        render(<WorldCreator />)
        fireEvent.click(screen.getByRole('button', { name: /open card assistant/i }))
        const overPage = await screen.findByRole('dialog', { name: 'Card assistant' })
        fireEvent.change(within(overPage).getByPlaceholderText(/write a message/i), { target: { value: 'Generate a glass desert' } })
        fireEvent.click(within(overPage).getByRole('button', { name: /send message/i }))

        // The card opens in the form and the assistant takes the column beside it.
        await waitFor(() => expect(screen.getByDisplayValue('Glass')).toBeInTheDocument())
        const assistant = await within(screen.getByRole('complementary')).findByRole('region', { name: 'Card assistant' })
        expect(screen.queryByRole('dialog')).toBeNull()
        expect(within(assistant).getByText('Created Glass.')).toBeInTheDocument()
    })

    it('opens over the page on the entry screen and on a narrower screen', async () => {
        wideScreen()
        const view = render(<WorldCreator />)
        // The three ways in have no column to hold it.
        fireEvent.click(screen.getByRole('button', { name: /open card assistant/i }))
        expect(await screen.findByRole('dialog', { name: 'Card assistant' })).toBeInTheDocument()
        view.unmount()

        vi.unstubAllGlobals()
        render(<WorldCreator />)
        fireEvent.click(screen.getByRole('button', { name: /^start blank$/i }))
        fireEvent.click(screen.getByRole('button', { name: /open card assistant/i }))
        expect(await screen.findByRole('dialog', { name: 'Card assistant' })).toBeInTheDocument()
        expect(screen.queryByRole('tablist', { name: 'Side panel' })).toBeNull()
    })
})
