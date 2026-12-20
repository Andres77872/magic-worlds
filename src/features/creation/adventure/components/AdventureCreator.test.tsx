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
    setEditingTemplate: vi.fn(),
    createAssistantConversation: vi.fn(),
    listAssistantConversations: vi.fn(),
    getAssistantConversation: vi.fn(),
    streamAssistantMessage: vi.fn(),
    replaceHash: vi.fn(),
    getAdventureTemplate: vi.fn(),
    getCardDraft: vi.fn(),
    saveCardDraft: vi.fn(),
    discardCardDraft: vi.fn(),
    publishCardDraft: vi.fn(),
    restoreVersionIntoDraft: vi.fn(),
    getCardVersion: vi.fn(),
    getPublishedBody: vi.fn(),
    setCardMedia: vi.fn(),
    listCardVersions: vi.fn(),
    getCardUsage: vi.fn(),
    generateCardPortrait: vi.fn(),
    getImageProfiles: vi.fn(async () => ({ items: [], system_default_profile_id: null, user_default_profile_id: null, effective_default_profile_id: null })),
    isAuthenticated: true,
    editingTemplate: null as Record<string, unknown> | null,
    cardEdit: null as Record<string, unknown> | null,
    characters: [] as Record<string, unknown>[],
}))

vi.mock('@/app/hooks', () => ({
    useNavigation: () => ({ setPage: mocks.setPage, goBack: mocks.goBack, cardEdit: mocks.cardEdit, currentHash: '', replaceHash: mocks.replaceHash, registerNavigationInterceptor: () => () => {} }),
    useData: () => ({
        characters: mocks.characters,
        worlds: [],
        isLoading: false,
        editingTemplate: mocks.editingTemplate,
        setEditingTemplate: mocks.setEditingTemplate,
        loadData: mocks.loadData,
    }),
    useAuth: () => ({ isAuthenticated: mocks.isAuthenticated, openLoginModal: mocks.openLoginModal }),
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
        createAdventureTemplate: vi.fn(),
        getAdventureTemplate: mocks.getAdventureTemplate,
        getCardDraft: mocks.getCardDraft,
        saveCardDraft: mocks.saveCardDraft,
        discardCardDraft: mocks.discardCardDraft,
        publishCardDraft: mocks.publishCardDraft,
        restoreVersionIntoDraft: mocks.restoreVersionIntoDraft,
        getCardVersion: mocks.getCardVersion,
        getPublishedBody: mocks.getPublishedBody,
        setCardMedia: mocks.setCardMedia,
        listCardVersions: mocks.listCardVersions,
        getCardUsage: mocks.getCardUsage,
        generateCardPortrait: mocks.generateCardPortrait,
        getImageProfiles: mocks.getImageProfiles,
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
    testWorkspace,
    type WorkspaceTestState,
} from '@/shared/hooks/testing/workspaceTestUtils'
import { AdventureCreator } from './AdventureCreator'

beforeEach(() => {
    mocks.withWorkspace.mockImplementation((workspaceId: string, options: { initialCollectionIds?: readonly string[] } = {}) =>
        Object.assign(Object.create(apiService), { workspaceScope: { workspaceId, initialCollectionIds: [...(options.initialCollectionIds ?? [])] } }))
    mocks.workspace = createWorkspaceTestState({ api: mocks.withWorkspace(TEST_WORKSPACE_ID) })
    mocks.withWorkspace.mockClear()
    mocks.origin.origin = { workspaceId: TEST_WORKSPACE_ID, collectionId: null, returnTo: null }
    mocks.origin.isCaptured = false
    mocks.origin.returnToLibrary.mockImplementation(() => false)
    mocks.getCollection.mockResolvedValue({ id: TEST_COLLECTION_ID, name: 'Heroes' })
    mocks.cardEdit = null
    // A saved template opens on its published body until a test gives it a pending draft.
    mocks.getCardDraft.mockImplementation(async (_type: string, id: string) => ({ id, is_draft: false, latest_version_number: 1, draft_stamp: 'stamp-published' }))
    mocks.saveCardDraft.mockImplementation(async (_type: string, id: string) => ({ id, is_draft: true, based_on_version_number: 1, latest_version_number: 1, draft_stamp: 'stamp-saved' }))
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

/** A template the assistant just created: no version published yet and no draft. */
const NEW_TEMPLATE_REVISION = {
    latest_version_id: null, latest_version_number: 0, has_draft: false, draft_updated_at: null, draft_based_on_version_number: null,
}

describe('AdventureCreator AI generation', () => {
    beforeEach(() => {
        vi.clearAllMocks()
        mocks.isAuthenticated = true
        mocks.editingTemplate = null
        mocks.listAssistantConversations.mockResolvedValue({ conversations: [] })
        mocks.createAssistantConversation.mockResolvedValue({
            conversation: { conversation_id: 3, kind: 'card', card_type: 'adventure_template', card_id: null, title: 'Untitled Adventure' },
            messages: [],
            target: null,
            target_cas: null,
        })
        const assistantResponse = {
            conversation: { conversation_id: 3, kind: 'card', card_type: 'adventure_template', card_id: 'tmpl-1', title: 'Untitled Adventure' },
            messages: [
                { message_id: 30, conversation_id: 3, sequence_no: 1, role: 'user', status: 'completed', content: 'Generate a volcano heist' },
                { message_id: 31, conversation_id: 3, sequence_no: 2, role: 'assistant', status: 'completed', content: 'Created the heist.' },
            ],
            target: {
                id: 'tmpl-1',
                name: 'Gate',
                description: 'A heist into the volcano fortress.',
                triggers: ['heist', 'volcano'],
                characters: [{ id: 'c1', name: 'Ember' }],
                world: [{ id: 'w1', name: 'Pyre', type: 'volcanic' }],
            },
        }
        mocks.streamAssistantMessage.mockImplementation(async (_conversationId: number, _body: unknown, onEvent: (event: Record<string, unknown>) => void) => {
            onEvent({ type: 'final', ...assistantResponse })
        })
        mocks.loadData.mockResolvedValue(undefined)
    })

    it('sends a creator conversation turn, populates the creator, and renders the generated scene (no navigation)', async () => {
        render(<AdventureCreator />)

        fireEvent.click(screen.getByRole('button', { name: /open card assistant/i }))
        fireEvent.change(screen.getByPlaceholderText(/write a message/i), { target: { value: 'Generate a volcano heist' } })
        fireEvent.click(screen.getByRole('button', { name: /send message/i }))

        await waitFor(() => expect(mocks.createAssistantConversation).toHaveBeenCalledTimes(1))
        expect(mocks.createAssistantConversation).toHaveBeenCalledWith(
            {
                kind: 'card',
                card_type: 'adventure_template',
                title: 'Untitled Adventure',
            },
            expect.any(Object),
        )
        await waitFor(() => expect(mocks.streamAssistantMessage).toHaveBeenCalledTimes(1))
        expect(mocks.streamAssistantMessage).toHaveBeenCalledWith(
            3,
            {
                kind: 'card',
                message: 'Generate a volcano heist',
                card_type: 'adventure_template',
                current: null,
            },
            expect.any(Function),
            expect.objectContaining({ requestId: expect.stringMatching(/^mw-card-assistant-/) }),
        )

        // The generated scenario populates the premise field…
        await waitFor(() => expect(screen.getByDisplayValue('A heist into the volcano fortress.')).toBeInTheDocument())
        // …the invented world renders read-only in the preview…
        expect(screen.getByText(/volcanic: Pyre/i)).toBeInTheDocument()
        // …the creator switches to edit mode for the persisted template (not null)…
        expect(mocks.setEditingTemplate).toHaveBeenCalledWith(expect.objectContaining({ id: 'tmpl-1' }))
        // …the library refreshes in the background, and no navigation occurs.
        await waitFor(() => expect(mocks.loadData).toHaveBeenCalledTimes(1))
        expect(mocks.setPage).not.toHaveBeenCalledWith('landing')
    })

    it('keeps the invented scene on the template in the next assistant turn', async () => {
        // The selectors cannot pick invented cards; without the saved scene the next turn's
        // current card would have no cast or world, and the patch would delete them.
        mocks.setEditingTemplate.mockImplementation((value: Record<string, unknown> | null) => { mocks.editingTemplate = value })
        const send = async (text: string) => {
            fireEvent.change(screen.getByPlaceholderText(/write a message/i), { target: { value: text } })
            fireEvent.click(screen.getByRole('button', { name: /send message/i }))
        }
        try {
            const view = render(<AdventureCreator />)
            fireEvent.click(screen.getByRole('button', { name: /open card assistant/i }))
            await send('Generate a volcano heist')
            await waitFor(() => expect(screen.getByDisplayValue('A heist into the volcano fortress.')).toBeInTheDocument())
            view.rerender(<AdventureCreator />)

            mocks.getAssistantConversation.mockResolvedValue({
                conversation: { conversation_id: 3, kind: 'card', card_type: 'adventure_template', card_id: 'tmpl-1', title: 'Untitled Adventure' },
                messages: [], target: { id: 'tmpl-1', ...NEW_TEMPLATE_REVISION }, target_cas: { revision: 'r1', content_hash: 'a'.repeat(64) },
            })
            await send('Make the title punchier')
            await waitFor(() => expect(mocks.streamAssistantMessage).toHaveBeenCalledTimes(2))
            const body = mocks.streamAssistantMessage.mock.calls[1][1] as { current: Record<string, unknown> }
            expect(body.current).toMatchObject({
                id: 'tmpl-1',
                persona: null,
                characters: [{ name: 'Ember', description: '' }],
                world: [{ name: 'Pyre', type: 'volcanic', description: '' }],
                // The saved template's revision rides along, as for every versioned card.
                ...NEW_TEMPLATE_REVISION,
            })
            // Server-owned fields of the embedded cards never travel back.
            expect((body.current.characters as Record<string, unknown>[])[0]).not.toHaveProperty('id')
        } finally {
            mocks.setEditingTemplate.mockReset()
            mocks.editingTemplate = null
        }
    })

    it('opens login modal instead of opening the assistant when unauthenticated', async () => {
        mocks.isAuthenticated = false
        render(<AdventureCreator />)

        fireEvent.click(screen.getByRole('button', { name: /open card assistant/i }))

        await waitFor(() => expect(mocks.openLoginModal).toHaveBeenCalledTimes(1))
        expect(mocks.createAssistantConversation).not.toHaveBeenCalled()
        expect(mocks.streamAssistantMessage).not.toHaveBeenCalled()
        expect(mocks.loadData).not.toHaveBeenCalled()
    })
})

describe('AdventureCreator cover persistence', () => {
    afterEach(resetTestSession)

    beforeEach(() => {
        vi.clearAllMocks()
        mocks.isAuthenticated = true
        signInTestUser()
        mocks.editingTemplate = { id: 'tmpl-1', scenario: 'A heist into the volcano fortress.', characters: [], triggers: [] }
        mocks.setCardMedia.mockResolvedValue({})
        mocks.generateCardPortrait.mockResolvedValue({
            job_id: 'job-1',
            status: 'completed',
            assets: [{ url: '/generated-images/a.png' }],
        })
    })

    it('sets a generated cover on the saved template at once, without writing its body (no Save click)', async () => {
        render(<AdventureCreator />)
        // Edit the premise first: the cover must not carry this unsaved edit anywhere.
        fireEvent.change(screen.getByRole('textbox', { name: /premise/i }), { target: { value: 'An unsaved premise.' } })

        fireEvent.click(screen.getByRole('button', { name: /generate cover image/i }))

        await waitFor(() =>
            expect(mocks.setCardMedia).toHaveBeenCalledWith('adventure_template', 'tmpl-1', { image_url: '/generated-images/a.png' }),
        )
        expect(mocks.saveCardDraft).not.toHaveBeenCalled()
        expect(apiService.createAdventureTemplate).not.toHaveBeenCalled()
    })

    it('removes the saved cover as null', async () => {
        mocks.editingTemplate = { ...mocks.editingTemplate, image_url: '/generated-images/old.png' }
        render(<AdventureCreator />)

        fireEvent.click(screen.getByRole('button', { name: /remove image/i }))

        await waitFor(() => expect(mocks.setCardMedia).toHaveBeenCalledWith('adventure_template', 'tmpl-1', { image_url: null }))
    })

    it('says so when the cover could not be set', async () => {
        mocks.setCardMedia.mockRejectedValueOnce(new Error('write failed'))
        mocks.editingTemplate = { ...mocks.editingTemplate, image_url: '/generated-images/old.png' }
        render(<AdventureCreator />)

        fireEvent.click(screen.getByRole('button', { name: /remove image/i }))

        expect(await screen.findByText('The image could not be removed from this card. Please try again.')).toBeInTheDocument()
    })
})

describe('AdventureCreator navigation', () => {
    beforeEach(() => {
        vi.clearAllMocks()
        mocks.isAuthenticated = true
        mocks.editingTemplate = null
        mocks.listAssistantConversations.mockResolvedValue({ conversations: [] })
        mocks.loadData.mockResolvedValue(undefined)
    })

    it('returns to the origin after saving a new adventure', async () => {
        const { apiService } = await import('@/infrastructure/api')
        ;(apiService.createAdventureTemplate as ReturnType<typeof vi.fn>).mockResolvedValue({ id: 'tmpl-2', name: 'Quest' })

        render(<AdventureCreator />)

        fireEvent.click(screen.getByRole('button', { name: /skip — start with the standard fields/i }))
        fireEvent.change(screen.getByRole('textbox', { name: /premise/i }), { target: { value: 'The beacons are lit.' } })
        fireEvent.click(screen.getByRole('button', { name: /^Create Adventure$/i }))

        await waitFor(() => expect(apiService.createAdventureTemplate).toHaveBeenCalledTimes(1))
        await waitFor(() => expect(mocks.goBack).toHaveBeenCalledWith('landing'))
        expect(mocks.setPage).not.toHaveBeenCalledWith('landing')
    })

    it('returns to the origin from edit back', () => {
        mocks.editingTemplate = { id: 'tmpl-1', scenario: 'A heist into the volcano fortress.', characters: [], triggers: [] }
        render(<AdventureCreator />)

        fireEvent.click(screen.getByRole('button', { name: /^Back$/i }))

        expect(mocks.setEditingTemplate).toHaveBeenCalledWith(null)
        expect(mocks.goBack).toHaveBeenCalledWith('landing')
    })
})

describe('AdventureCreator guided payload', () => {
    beforeEach(() => {
        vi.clearAllMocks()
        mocks.isAuthenticated = true
        mocks.editingTemplate = null
        mocks.listAssistantConversations.mockResolvedValue({ conversations: [] })
        mocks.loadData.mockResolvedValue(undefined)
    })

    it('serializes guided Opening/Stakes fields from a template pick into category', async () => {
        const createAdventureTemplate = vi.fn().mockResolvedValue({ id: 'tmpl-2', name: 'Quest' })
        const { apiService } = await import('@/infrastructure/api')
        ;(apiService.createAdventureTemplate as ReturnType<typeof vi.fn>).mockImplementation(createAdventureTemplate)

        const { container } = render(<AdventureCreator />)

        // Create mode opens on the template gallery — pick a starting shape.
        fireEvent.click(screen.getByRole('button', { name: /heroic quest/i }))

        fireEvent.change(screen.getByRole('textbox', { name: /premise/i }), { target: { value: 'The beacons are lit.' } })

        // Copy the template's ghost into the guided Opening scene field.
        const openingRow = container.querySelector('[data-guided-field="opening.scene"]') as HTMLElement
        fireEvent.click(within(openingRow).getByRole('button', { name: /use example/i }))

        fireEvent.click(screen.getByRole('button', { name: /^Create Adventure$/i }))

        await waitFor(() => expect(createAdventureTemplate).toHaveBeenCalledTimes(1))
        const payload = createAdventureTemplate.mock.calls[0][0]
        expect(payload.description).toBe('The beacons are lit.')
        const opening = payload.category.find((c: { name: string }) => c.name === 'Opening')
        expect(opening?.description).toBe('How the adventure begins.')
        expect(opening?.attributes).toContainEqual({
            'Opening Scene':
                'Rain on the shrine steps at dusk. The dying protector presses the empty reliquary into your hands and says a name no one has spoken aloud in years.',
        })
    })
})

describe('AdventureCreator name', () => {
    beforeEach(() => {
        vi.clearAllMocks()
        mocks.isAuthenticated = true
        mocks.editingTemplate = null
        mocks.listAssistantConversations.mockResolvedValue({ conversations: [] })
        mocks.loadData.mockResolvedValue(undefined)
    })

    it('never saves a name that ends in a space when the premise is cut after one', async () => {
        const createAdventureTemplate = vi.fn().mockResolvedValue({ id: 'tmpl-2', name: 'Quest' })
        const { apiService } = await import('@/infrastructure/api')
        ;(apiService.createAdventureTemplate as ReturnType<typeof vi.fn>).mockImplementation(createAdventureTemplate)
        // The 80th character of this premise is the space after "in".
        const premise = "A storm-battered lighthouse on the rocky coast of Gull's Reach has gone dark in the middle of the night."
        expect(premise[79]).toBe(' ')

        render(<AdventureCreator />)
        fireEvent.click(screen.getByRole('button', { name: /skip — start with the standard fields/i }))
        fireEvent.change(screen.getByRole('textbox', { name: /premise/i }), { target: { value: premise } })
        fireEvent.click(screen.getByRole('button', { name: /^Create Adventure$/i }))

        await waitFor(() => expect(createAdventureTemplate).toHaveBeenCalledTimes(1))
        const payload = createAdventureTemplate.mock.calls[0][0]
        expect(payload.name).toBe("A storm-battered lighthouse on the rocky coast of Gull's Reach has gone dark in")
        expect(payload.description).toBe(premise)
    })
})

describe('AdventureCreator workspace origin', () => {
    beforeEach(() => {
        vi.clearAllMocks()
        mocks.isAuthenticated = true
        mocks.editingTemplate = null
        mocks.listAssistantConversations.mockResolvedValue({ conversations: [] })
        mocks.loadData.mockResolvedValue(undefined)
    })

    it('creates at the captured folder and returns to the Library highlighting the adventure', async () => {
        captureFolderOrigin()
        const create = apiService.createAdventureTemplate as ReturnType<typeof vi.fn>
        create.mockResolvedValue({ id: 'tmpl-2', name: 'Quest' })
        render(<AdventureCreator />)
        await waitFor(() => expect(screen.getByTestId('creation-destination')).toHaveTextContent('Will be saved in Main library / Heroes'))

        fireEvent.click(screen.getByRole('button', { name: /skip — start with the standard fields/i }))
        fireEvent.change(screen.getByRole('textbox', { name: /premise/i }), { target: { value: 'The beacons are lit.' } })
        fireEvent.click(screen.getByRole('button', { name: /^Create Adventure$/i }))

        await waitFor(() => expect(mocks.origin.returnToLibrary).toHaveBeenCalledWith({ cardType: 'adventure_template', cardId: 'tmpl-2' }))
        expect(scopeOf(create)).toEqual({ workspaceId: TEST_WORKSPACE_ID, initialCollectionIds: [TEST_COLLECTION_ID] })
        expect(mocks.goBack).not.toHaveBeenCalled()
    })

    it("saves an existing adventure's draft in its own workspace, never with initial collections", async () => {
        captureFolderOrigin()
        mocks.origin.returnToLibrary.mockImplementation(() => false)
        mocks.editingTemplate = {
            id: 'tmpl-1', scenario: 'A heist into the volcano fortress.', characters: [], triggers: [],
            organization: { workspace_id: OTHER_WORKSPACE_ID, collection_ids: [] },
        }
        render(<AdventureCreator />)

        expect(screen.queryByTestId('creation-destination')).toBeNull()
        await waitFor(() => expect(mocks.getCardDraft).toHaveBeenCalledWith('adventure_template', 'tmpl-1'))
        fireEvent.click(screen.getAllByRole('button', { name: /^Save draft$/i })[0])

        await waitFor(() => expect(mocks.saveCardDraft).toHaveBeenCalledTimes(1))
        expect(scopeOf(mocks.saveCardDraft)).toEqual({ workspaceId: OTHER_WORKSPACE_ID, initialCollectionIds: [] })
        expect(scopeOf(mocks.getCardDraft)).toEqual({ workspaceId: OTHER_WORKSPACE_ID, initialCollectionIds: [] })
        // The template stays open: Publish is what makes the draft live.
        expect(await screen.findByText('Draft saved')).toBeInTheDocument()
        expect(mocks.goBack).not.toHaveBeenCalled()
        expect(mocks.setEditingTemplate).not.toHaveBeenCalledWith(null)
    })
})

describe('AdventureCreator draft and versions', () => {
    const SAVED = { id: 'tmpl-1', scenario: 'The published premise.', characters: [], triggers: [] }
    const premise = () => screen.getByRole('textbox', { name: /premise/i })

    beforeEach(() => {
        vi.clearAllMocks()
        mocks.isAuthenticated = true
        mocks.listAssistantConversations.mockResolvedValue({ conversations: [] })
        mocks.loadData.mockResolvedValue(undefined)
        mocks.editingTemplate = SAVED
        mocks.setEditingTemplate.mockImplementation((value: Record<string, unknown> | null) => { mocks.editingTemplate = value })
        mocks.listCardVersions.mockResolvedValue({ card_id: 'tmpl-1', latest_version_id: 'v-1', latest_version_number: 1, versions: [] })
        mocks.getCardUsage.mockResolvedValue({ sessions: 0, stories: 0 })
    })

    afterEach(() => {
        mocks.setEditingTemplate.mockReset()
        mocks.editingTemplate = null
    })

    it('opens the pending draft and saves edits back into it with the stamp it loaded, staying in the editor', async () => {
        mocks.getCardDraft.mockResolvedValue({
            id: 'tmpl-1', description: 'The draft premise.', triggers: [], characters: [], world: [],
            is_draft: true, based_on_version_number: 1, latest_version_number: 1, draft_stamp: 'stamp-draft',
        })
        render(<AdventureCreator />)

        await waitFor(() => expect(premise()).toHaveValue('The draft premise.'))
        expect(mocks.getCardDraft).toHaveBeenCalledWith('adventure_template', 'tmpl-1')
        expect(screen.getByText('Unpublished changes since v1')).toBeInTheDocument()

        fireEvent.change(premise(), { target: { value: 'The draft premise, sharper.' } })
        fireEvent.click(screen.getAllByRole('button', { name: /^Save draft$/i })[0])

        await waitFor(() => expect(mocks.saveCardDraft).toHaveBeenCalledOnce())
        const [cardType, id, body, stamp] = mocks.saveCardDraft.mock.calls[0]
        expect([cardType, id, stamp]).toEqual(['adventure_template', 'tmpl-1', 'stamp-draft'])
        expect(body).toMatchObject({ name: 'The draft premise, sharper.', description: 'The draft premise, sharper.' })
        expect(await screen.findByText('Draft saved')).toBeInTheDocument()
        expect(mocks.goBack).not.toHaveBeenCalled()
        expect(mocks.publishCardDraft).not.toHaveBeenCalled()
    })

    it('publishes the draft as a new version and refreshes the library', async () => {
        mocks.getCardDraft.mockResolvedValue({
            id: 'tmpl-1', description: 'The draft premise.', is_draft: true, based_on_version_number: 1, latest_version_number: 1, draft_stamp: 'stamp-draft',
        })
        mocks.publishCardDraft.mockResolvedValue({ version_id: 'v-2', version_number: 2, label: 'Darker', name: 'The draft premise.', card: { id: 'tmpl-1' }, draft_stamp: 'stamp-2' })
        render(<AdventureCreator />)
        await screen.findByText('Unpublished changes since v1')

        fireEvent.click(screen.getByRole('button', { name: /^Publish$/i }))
        const dialog = await screen.findByRole('dialog', { name: 'Publish this version?' })
        expect(within(dialog).getByText(/creates v2/)).toBeInTheDocument()
        fireEvent.change(within(dialog).getByRole('textbox', { name: /version label/i }), { target: { value: 'Darker' } })
        fireEvent.click(within(dialog).getByRole('button', { name: /^Publish$/i }))

        await waitFor(() => expect(mocks.publishCardDraft).toHaveBeenCalledWith('adventure_template', 'tmpl-1', 'Darker', 'stamp-draft'))
        expect(await screen.findByText('Published v2')).toBeInTheDocument()
        expect(mocks.loadData).toHaveBeenCalledWith({ silent: true })
        expect(screen.queryByText('Unpublished changes since v1')).toBeNull()
    })

    it('discards the draft back to the published template', async () => {
        mocks.getCardDraft
            .mockResolvedValueOnce({ id: 'tmpl-1', description: 'The draft premise.', is_draft: true, based_on_version_number: 1, latest_version_number: 1, draft_stamp: 'stamp-draft' })
            .mockResolvedValue({ id: 'tmpl-1', description: 'The published premise.', is_draft: false, latest_version_number: 1, draft_stamp: 'stamp-published' })
        mocks.discardCardDraft.mockResolvedValue({ card_id: 'tmpl-1', discarded: true, has_draft: false })
        render(<AdventureCreator />)
        await waitFor(() => expect(premise()).toHaveValue('The draft premise.'))

        fireEvent.click(screen.getByRole('button', { name: /^Version history$/i }))
        fireEvent.click(await screen.findByRole('button', { name: /^Discard draft$/i }))
        const confirm = await screen.findByRole('dialog', { name: 'Discard draft changes?' })
        fireEvent.click(within(confirm).getByRole('button', { name: /^Discard draft$/i }))

        await waitFor(() => expect(mocks.discardCardDraft).toHaveBeenCalledWith('adventure_template', 'tmpl-1', 'stamp-draft'))
        await waitFor(() => expect(premise()).toHaveValue('The published premise.'))
        expect(mocks.saveCardDraft).not.toHaveBeenCalled()
    })

    it('shows a past version read-only for `?version=<n>` and restores it into the draft to edit', async () => {
        mocks.cardEdit = { cardType: 'adventure', cardId: 'tmpl-1', version: 2 }
        mocks.getCardVersion.mockResolvedValue({ id: 'tmpl-1', description: 'The older premise.', is_historical: true, viewing_version_number: 2, latest_version_number: 3 })
        mocks.restoreVersionIntoDraft.mockResolvedValue({
            id: 'tmpl-1', description: 'The older premise.', is_draft: true, based_on_version_number: 3, latest_version_number: 3, draft_stamp: 'stamp-restored',
        })
        render(<AdventureCreator />)

        await waitFor(() => expect(premise()).toHaveValue('The older premise.'))
        expect(mocks.getCardVersion).toHaveBeenCalledWith('adventure_template', 'tmpl-1', 2)
        for (const save of screen.getAllByRole('button', { name: /^Save draft$/i })) expect(save).toBeDisabled()

        fireEvent.click(screen.getByRole('button', { name: /restore this version to edit/i }))

        await waitFor(() => expect(mocks.restoreVersionIntoDraft).toHaveBeenCalledWith('adventure_template', 'tmpl-1', 2, 'stamp-published'))
        expect(mocks.replaceHash).toHaveBeenCalledWith('#/adventure?card=tmpl-1')
        expect(await screen.findByText('Loaded v2 into your draft')).toBeInTheDocument()
        await waitFor(() => expect(screen.getAllByRole('button', { name: /^Save draft$/i })[0]).toBeEnabled())
        expect(mocks.saveCardDraft).not.toHaveBeenCalled()
    })

    it('keeps the stamp of the draft a bound assistant edit wrote, so the next save is not refused', async () => {
        const revision = { latest_version_id: 'v-1', latest_version_number: 1, has_draft: false, draft_updated_at: null, draft_based_on_version_number: null }
        const conversation = { conversation_id: 7, kind: 'card', card_type: 'adventure_template', card_id: 'tmpl-1', title: 'The published premise.' }
        mocks.getCardDraft
            .mockResolvedValueOnce({ id: 'tmpl-1', is_draft: false, latest_version_number: 1, draft_stamp: 'stamp-published' })
            .mockResolvedValue({ id: 'tmpl-1', description: 'The published premise, with a traitor.', is_draft: true, based_on_version_number: 1, latest_version_number: 1, draft_stamp: 'stamp-assistant' })
        mocks.createAssistantConversation.mockResolvedValue({ conversation, messages: [], target: null, target_cas: null })
        mocks.getAssistantConversation.mockResolvedValue({
            conversation, messages: [], target: { id: 'tmpl-1', description: 'The published premise.', ...revision },
            target_cas: { revision: 'r1', content_hash: 'a'.repeat(64) },
        })
        mocks.streamAssistantMessage.mockImplementation(async (_id: number, _body: unknown, onEvent: (event: Record<string, unknown>) => void) => {
            onEvent({
                type: 'final', conversation,
                assistant_message: { message_id: 72, conversation_id: 7, sequence_no: 2, role: 'assistant', status: 'completed', content: 'Added a traitor.' },
                messages: [
                    { message_id: 71, conversation_id: 7, sequence_no: 1, role: 'user', status: 'completed', content: 'Add a traitor' },
                    { message_id: 72, conversation_id: 7, sequence_no: 2, role: 'assistant', status: 'completed', content: 'Added a traitor.' },
                ],
                applied_actions: [{ type: 'patch_card', target_id: 'tmpl-1', fields: ['description'] }],
                // The edit landed in the template's draft, never its published body.
                target: {
                    id: 'tmpl-1', name: 'The published premise, with a traitor.', description: 'The published premise, with a traitor.',
                    ...revision, has_draft: true, is_draft: true, draft_updated_at: '2026-12-18T10:00:00Z', draft_based_on_version_number: 1, based_on_version_number: 1,
                },
            })
        })
        render(<AdventureCreator />)
        await waitFor(() => expect(mocks.getCardDraft).toHaveBeenCalledTimes(1))

        fireEvent.click(screen.getByRole('button', { name: /open card assistant/i }))
        fireEvent.change(screen.getByPlaceholderText(/write a message/i), { target: { value: 'Add a traitor' } })
        fireEvent.click(screen.getByRole('button', { name: /send message/i }))

        await waitFor(() => expect(premise()).toHaveValue('The published premise, with a traitor.'))
        const turn = mocks.streamAssistantMessage.mock.calls[0][1] as { current: Record<string, unknown> }
        expect(turn.current).toMatchObject({ id: 'tmpl-1', ...revision })
        await waitFor(() => expect(mocks.getCardDraft).toHaveBeenCalledTimes(2))

        fireEvent.click(screen.getAllByRole('button', { name: /^Save draft$/i })[0])
        await waitFor(() => expect(mocks.saveCardDraft).toHaveBeenCalledOnce())
        expect(mocks.saveCardDraft.mock.calls[0][3]).toBe('stamp-assistant')
    })
})

describe('AdventureCreator in an archived workspace', () => {
    beforeEach(() => {
        vi.clearAllMocks()
        mocks.isAuthenticated = true
        mocks.listAssistantConversations.mockResolvedValue({ conversations: [] })
        mocks.loadData.mockResolvedValue(undefined)
        archiveOtherWorkspace()
    })

    it('opens an existing adventure read-only and never updates it', async () => {
        mocks.editingTemplate = {
            id: 'tmpl-1', scenario: 'A heist into the volcano fortress.', characters: [], triggers: [],
            organization: { workspace_id: OTHER_WORKSPACE_ID, collection_ids: [] },
        }
        render(<AdventureCreator />)

        expect(screen.getByRole('textbox', { name: /premise/i })).toBeDisabled()
        for (const save of screen.getAllByRole('button', { name: /^Save draft/i })) expect(save).toBeDisabled()
        expect(screen.getByRole('button', { name: /^Publish$/i })).toBeDisabled()
        expect(screen.getByRole('button', { name: /generate cover/i })).toBeDisabled()
        expect(screen.getAllByRole('button', { name: /^Back$/i })[0]).toBeEnabled()
        // Version history stays viewable.
        expect(screen.getByRole('button', { name: /^Version history$/i })).toBeEnabled()

        fireEvent.submit(screen.getByRole('textbox', { name: /premise/i }).closest('form')!)
        expect(await screen.findByText(/this workspace is archived/i)).toBeInTheDocument()
        expect(mocks.saveCardDraft).not.toHaveBeenCalled()
    })
})

describe('AdventureCreator voice write refusals (I-36)', () => {
    it('does not make a voice pick from the live library', async () => {
        const voice = { schema_version: 2, provider: 'elevenlabs', voice_key: `vk_${'c'.repeat(32)}`, voice_name: 'Calm', preset_name: 'Calm' }
        mocks.characters = [
            { id: 'c1', name: 'Lyra', role: 'character', voice, stats: {} },
            { id: 'p1', name: 'Me', role: 'persona', voice, stats: {} },
        ]
        mocks.editingTemplate = {
            ...mocks.editingTemplate,
            characters: [{ id: 'c1', name: 'Lyra', voice }],
            persona: { id: 'p1', name: 'Me', voice },
        }
        try {
            render(<AdventureCreator />)

            await saveDraft()

            await waitFor(() => expect(mocks.saveCardDraft).toHaveBeenCalled())
            const payload = draftBody() as { persona?: Record<string, unknown> | null; characters?: Record<string, unknown>[] }
            expect(payload.persona).toMatchObject({ source_card_id: 'p1' })
            expect(payload.characters).toEqual([expect.objectContaining({ source_card_id: 'c1' })])
            for (const entry of [payload.persona, ...(payload.characters ?? [])]) expect(entry).not.toHaveProperty('voice')
            expect(JSON.stringify(payload)).not.toContain('"voice"')
        } finally {
            mocks.characters = []
        }
    })

    it('keeps the saved scene on a library rename, a namesake, and an unrelated new cast selection', async () => {
        const voice = { schema_version: 2, provider: 'elevenlabs', voice_key: 'vk_' + 'a'.repeat(32), voice_name: 'Amber' }
        const twin = { source_card_id: 'c1', name: 'Alma', description: 'The original', voice,
            image_url: '/images/assets/cover', effective_voice: { status: 'projected' } }
        const local = { name: 'Orla', description: 'Invented here' }
        const worlds = [{ source_card_id: 'w1', name: 'Bay', description: 'East' },
            { source_card_id: 'w2', name: 'Cove', description: 'West' }]
        mocks.editingTemplate = { ...mocks.editingTemplate, characters: [twin, local], worlds, world: worlds[0] }
        mocks.characters = [
            { id: 'c2', role: 'character', name: 'Alma', description: 'A different card' },
            { id: 'c1', role: 'character', name: 'Renamed in library' },
            { id: 'c3', role: 'character', name: 'New arrival' },
        ]
        try {
            render(<AdventureCreator />)
            const cast = within(screen.getByRole('button', { name: /Invented here/ }).closest('section')!)
            expect(cast.getByRole('button', { name: /A different card/ })).toHaveAttribute('aria-pressed', 'false')
            expect(cast.getByRole('button', { name: /Alma.*The original/ })).toHaveAttribute('aria-pressed', 'true')
            expect(cast.queryByRole('button', { name: /Renamed in library/ })).toBeNull()
            expect(screen.getByRole('button', { name: /Bay.*East/ })).toHaveAttribute('aria-pressed', 'true')
            fireEvent.click(cast.getByRole('button', { name: /New arrival/ }))
            await saveDraft()
            await waitFor(() => expect(mocks.saveCardDraft).toHaveBeenCalledOnce())
            const body = draftBody()
            expect(body.characters).toEqual([
                { source_card_id: 'c1', name: 'Alma', description: 'The original', voice, image_url: '/images/assets/cover' },
                local, expect.objectContaining({ source_card_id: 'c3', name: 'New arrival' }),
            ])
            expect(body.world).toEqual(worlds)
        } finally {
            mocks.characters = []
        }
    })

    it('removes just the selected copy when the same source appears twice', async () => {
        const first = { source_card_id: 'c1', name: 'Alma', description: 'The original' }
        const second = { ...first, description: 'The mirror' }
        mocks.editingTemplate = { ...mocks.editingTemplate, characters: [first, second] }
        render(<AdventureCreator />)
        fireEvent.click(screen.getByRole('button', { name: /The mirror/ }))
        expect(screen.getByRole('button', { name: /The original/ })).toHaveAttribute('aria-pressed', 'true')
        await saveDraft()
        await waitFor(() => expect(mocks.saveCardDraft).toHaveBeenCalledOnce())
        expect(draftBody().characters).toEqual([first])
    })

    /** The mocked ApiError takes no metadata: set the refusal fields the client would. */
    function refusal(status: number, code: string) {
        return Object.assign(new ApiError(status, 'refused', { code }), { status, code, isTransient: false })
    }

    /** Save draft once the editor has read the template's draft (and holds its stamp). */
    const saveDraft = async () => {
        await waitFor(() => expect(mocks.getCardDraft).toHaveBeenCalled())
        fireEvent.click(screen.getAllByRole('button', { name: /^Save draft$/i })[0])
    }
    /** The body the last draft save sent (`saveCardDraft(cardType, id, body, stamp)`). */
    const draftBody = () => mocks.saveCardDraft.mock.lastCall![2] as Record<string, unknown>

    beforeEach(() => {
        vi.clearAllMocks()
        mocks.isAuthenticated = true
        mocks.listAssistantConversations.mockResolvedValue({ conversations: [] })
        mocks.loadData.mockResolvedValue(undefined)
        mocks.editingTemplate = { id: 'tmpl-1', scenario: 'A heist into the volcano fortress.', characters: [], triggers: [] }
    })

    it.each([
        ['voice_not_eligible', 'This voice can’t be picked right now. Choose another.'],
        ['voice_group_locked', 'Your account does not have access to this voice.'],
        ['voice_invalid', 'This voice choice isn’t valid. Choose the voice again.'],
    ])('shows the voice copy for a 422 %s and stays in the editor', async (code, copy) => {
        mocks.saveCardDraft.mockRejectedValue(refusal(422, code))
        render(<AdventureCreator />)

        await saveDraft()

        const form = screen.getByRole('textbox', { name: /premise/i }).closest('form')!
        expect(await within(form).findByRole('alert')).toHaveTextContent(copy)
        expect(screen.queryByText('Could not save your draft. Try again.')).toBeNull()
        expect(mocks.goBack).not.toHaveBeenCalled()
    })

    it('keeps the generic copy for other failures (a 409 voice code is not a write refusal)', async () => {
        mocks.saveCardDraft.mockRejectedValueOnce(refusal(409, 'voice_refresh_busy'))
        render(<AdventureCreator />)

        await saveDraft()

        expect(await screen.findByText('Could not save your draft. Try again.')).toBeInTheDocument()
        expect(screen.queryByText('This card’s draft changed elsewhere')).toBeNull()
    })
})

describe('AdventureCreator protagonist compatibility', () => {
    it.each(['character', null] as const)('preserves template authoring with protagonist role %s', async (role) => {
        vi.clearAllMocks()
        const previousTemplate = mocks.editingTemplate
        const previousCharacters = mocks.characters
        const ai = { id: 'ai-protagonist', name: 'Lyra', race: 'Elf', role: 'character', stats: {} }
        mocks.characters = [ai]
        mocks.editingTemplate = { id: 'tmpl-1', scenario: 'Open the gate', characters: [],
            persona: role ? ai : undefined, organization: { workspace_id: TEST_WORKSPACE_ID, collection_ids: [] } }
        try {
            render(<AdventureCreator />)
            await waitFor(() => expect(mocks.getCardDraft).toHaveBeenCalled())
            fireEvent.click(screen.getAllByRole('button', { name: /^Save draft$/i })[0])
            await waitFor(() => expect(mocks.saveCardDraft).toHaveBeenCalledOnce())
            expect(mocks.saveCardDraft.mock.calls[0][2]).toMatchObject({
                persona: role ? { source_card_id: 'ai-protagonist', role: 'character' } : null,
            })
        } finally {
            mocks.editingTemplate = previousTemplate
            mocks.characters = previousCharacters
        }
    })
})
