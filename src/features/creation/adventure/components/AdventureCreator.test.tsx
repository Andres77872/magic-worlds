import { act, fireEvent, render, screen, waitFor, within } from '@testing-library/react'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import type { MediaQuoteRequest } from '@/shared/types/credits.types'
import { generateImage, renderWithCredits } from '@/test-utils/generateImage'
import { resetTestSession, signInTestUser } from '@/test-utils/authSession'
import { proposalEvent } from '@/test/assistantFixtures'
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
    setEditingTemplate: vi.fn(),
    writeOpenCard: vi.fn(),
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
    getImageProfiles: vi.fn(async () => (await import('@/features/imageProfiles/imageProfileFixtures')).appList),
    isAuthenticated: true,
    // An account is what a copy of an unsaved card is filed under; most tests need none.
    userHash: null as string | null,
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
        quoteMedia: vi.fn(async (request: MediaQuoteRequest) => (await import('@/test/fixtures/mediaQuote')).mediaQuote(request)),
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
import { i18n } from '@/app/i18n'
import { transformTemplates } from '@/utils/cardTransforms'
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

/** The optional categories are closed rows under the essentials: open one to reach its fields. */
function openRow(name: string) {
    const header = screen.getByRole('button', { name })
    if (header.getAttribute('aria-expanded') !== 'true') fireEvent.click(header)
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

    it('writes the adventure from the entry, saves nothing and leaves the cast to the author', async () => {
        const write = openCardRequest(mocks.writeOpenCard, {
            name: 'Gate', description: 'A heist into the volcano fortress.', triggers: ['heist', 'volcano'],
            category: [{ name: 'Stakes', description: '', attributes: [{ "What's at Stake": 'The city below.' }] }],
            characters: [{ name: 'Ember' }], world: [{ name: 'Pyre', type: 'volcanic' }],
        })
        render(<AdventureCreator />)
        fireEvent.change(screen.getByRole('textbox'), { target: { value: 'Generate a volcano heist' } })
        fireEvent.click(screen.getByRole('button', { name: /write the card/i }))
        await waitFor(() => expect(mocks.writeOpenCard).toHaveBeenCalledOnce())
        expect(mocks.writeOpenCard.mock.calls[0].slice(0, 2)).toEqual(['adventure_template', 'Generate a volcano heist'])
        await act(async () => write.finish())

        expect(screen.getByDisplayValue('A heist into the volcano fortress.')).toBeInTheDocument()
        expect(screen.getByDisplayValue('Gate')).toBeInTheDocument()
        // Nobody from outside the author's library joins on its own, and the copilot says so.
        expect(screen.queryByText(/Pyre/)).toBeNull()
        expect(screen.queryByText(/Ember/)).toBeNull()
        fireEvent.click(screen.getByRole('button', { name: /open the copilot/i }))
        expect(await within(screen.getByRole('dialog', { name: 'Copilot' })).findByText(/you choose the cast, the persona and the world/i)).toBeInTheDocument()

        expect(apiService.createAdventureTemplate).not.toHaveBeenCalled()
        expect(mocks.setEditingTemplate).not.toHaveBeenCalledWith(expect.anything())
        expect(mocks.loadData).not.toHaveBeenCalled()
    })

    it('keeps the saved scene in a turn, and puts who the copilot adds to it in the form', async () => {
        // The selectors cannot pick invented cards; without the saved scene the turn's
        // current card would have no cast or world, and a proposal would read as removing them.
        mocks.editingTemplate = transformTemplates([{
            id: 'tmpl-1', name: 'Gate', description: 'A heist into the volcano fortress.', triggers: [],
            characters: [{ id: 'c1', name: 'Ember' }], world: [{ id: 'w1', name: 'Pyre', type: 'volcanic' }], ...NEW_TEMPLATE_REVISION,
        }])[0] as unknown as Record<string, unknown>
        mocks.getCardDraft.mockResolvedValue({ id: 'tmpl-1', is_draft: false, latest_version_number: 1, draft_stamp: 'stamp-published' })
        const conversation = { conversation_id: 3, kind: 'card', card_type: 'adventure_template', card_id: 'tmpl-1', title: 'Gate' }
        mocks.createAssistantConversation.mockResolvedValue({ conversation, messages: [], target: null, target_cas: null })
        mocks.getAssistantConversation.mockResolvedValue({
            conversation, messages: [], target: { id: 'tmpl-1', ...NEW_TEMPLATE_REVISION }, target_cas: { revision: 'r1', content_hash: 'a'.repeat(64) },
        })
        mocks.streamAssistantMessage.mockImplementation(async (_id: number, body: { current: { characters: { name: string }[] } }, onEvent: (event: unknown) => void, options: { requestId: string }) => {
            const { characters } = body.current
            onEvent(proposalEvent(options.requestId, [{ field: 'characters', before: characters, after: [...characters, { name: 'Ash', description: 'The rival.' }] }]))
        })
        try {
            render(<AdventureCreator />)
            await waitFor(() => expect(mocks.getCardDraft).toHaveBeenCalled())
            fireEvent.click(screen.getByRole('button', { name: /open the copilot/i }))
            const chat = within(screen.getByRole('dialog', { name: 'Copilot' }))
            fireEvent.change(chat.getByRole('textbox'), { target: { value: 'Give her a rival' } })
            fireEvent.click(chat.getByRole('button', { name: /send message/i }))
            await waitFor(() => expect(mocks.streamAssistantMessage).toHaveBeenCalledOnce())
            const body = mocks.streamAssistantMessage.mock.calls[0][1] as { current: Record<string, unknown> }
            expect(body).toMatchObject({
                apply: 'propose', expected_revision: 'r1',
                current: { persona: null, characters: [{ name: 'Ember', description: '' }], world: [{ name: 'Pyre', type: 'volcanic', description: '' }] },
            })
            // The form's own card: the ids and saved versions of the embedded ones never travel back.
            expect(body.current).not.toHaveProperty('id')
            expect((body.current.characters as Record<string, unknown>[])[0]).not.toHaveProperty('id')

            // The receipt names the part of the form, and the comparison the people, not their cards.
            expect(await chat.findByText('I changed: Cast.')).toBeInTheDocument()
            fireEvent.click(chat.getByRole('button', { name: 'See changes' }))
            const changes = within(screen.getByRole('dialog', { name: 'Changes in this turn' }))
            expect(changes.getByText('Ember')).toBeInTheDocument()
            expect(changes.getByText('Ember · Ash')).toBeInTheDocument()
            expect(mocks.saveCardDraft).not.toHaveBeenCalled()
        } finally {
            mocks.editingTemplate = null
        }
    })

    it('opens login modal instead of opening the assistant when unauthenticated', async () => {
        mocks.isAuthenticated = false
        render(<AdventureCreator />)

        fireEvent.click(screen.getByRole('button', { name: /open the copilot/i }))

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
        renderWithCredits(<AdventureCreator />)
        // Edit the premise first: the cover must not carry this unsaved edit anywhere.
        fireEvent.change(screen.getByRole('textbox', { name: /premise/i }), { target: { value: 'An unsaved premise.' } })

        openRow('Cover and theme')
        await generateImage(/generate cover image/i)

        await waitFor(() =>
            expect(mocks.setCardMedia).toHaveBeenCalledWith('adventure_template', 'tmpl-1', { image_url: '/generated-images/a.png' }),
        )
        expect(mocks.saveCardDraft).not.toHaveBeenCalled()
        expect(apiService.createAdventureTemplate).not.toHaveBeenCalled()
    })

    it('removes the saved cover as null', async () => {
        mocks.editingTemplate = { ...mocks.editingTemplate, image_url: '/generated-images/old.png' }
        render(<AdventureCreator />)

        openRow('Cover and theme')
        fireEvent.click(screen.getByRole('button', { name: /remove image/i }))

        await waitFor(() => expect(mocks.setCardMedia).toHaveBeenCalledWith('adventure_template', 'tmpl-1', { image_url: null }))
    })

    it('says so when the cover could not be set', async () => {
        mocks.setCardMedia.mockRejectedValueOnce(new Error('write failed'))
        mocks.editingTemplate = { ...mocks.editingTemplate, image_url: '/generated-images/old.png' }
        render(<AdventureCreator />)

        openRow('Cover and theme')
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

        fireEvent.click(screen.getByRole('button', { name: /^start blank$/i }))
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

        // Create mode opens on the three ways in — pick a starting shape.
        fireEvent.click(screen.getByRole('button', { name: /^start from a template$/i }))
        fireEvent.click(screen.getByRole('menuitem', { name: /heroic quest/i }))

        fireEvent.change(screen.getByRole('textbox', { name: /premise/i }), { target: { value: 'The beacons are lit.' } })

        // Copy the template's ghost into the guided Opening scene field.
        openRow('Opening')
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

    const create = async () => {
        const createAdventureTemplate = vi.fn().mockResolvedValue({ id: 'tmpl-2', name: 'Quest' })
        const { apiService } = await import('@/infrastructure/api')
        ;(apiService.createAdventureTemplate as ReturnType<typeof vi.fn>).mockImplementation(createAdventureTemplate)
        return createAdventureTemplate
    }
    const premiseField = () => screen.getByRole('textbox', { name: /premise/i })
    const nameField = () => screen.getByRole('textbox', { name: /^name/i })

    it('proposes the name from the premise: its first sentence, cut between words when it runs long', async () => {
        const createAdventureTemplate = await create()
        const premise = "A storm-battered lighthouse on the rocky coast of Gull's Reach has gone dark in the middle of the night."

        render(<AdventureCreator />)
        fireEvent.click(screen.getByRole('button', { name: /^start blank$/i }))
        fireEvent.change(premiseField(), { target: { value: 'The beacons are lit. Nobody lit them.' } })
        expect(nameField()).toHaveValue('The beacons are lit')

        // The proposal follows the premise while the author has not written a name.
        fireEvent.change(premiseField(), { target: { value: premise } })
        expect(nameField()).toHaveValue('A storm-battered lighthouse on the rocky coast…')
        fireEvent.click(screen.getByRole('button', { name: /^Create Adventure$/i }))

        await waitFor(() => expect(createAdventureTemplate).toHaveBeenCalledTimes(1))
        const payload = createAdventureTemplate.mock.calls[0][0]
        // A name with a space at either end cannot be played: the chat refuses the card.
        expect(payload.name).toBe('A storm-battered lighthouse on the rocky coast…')
        expect(payload.description).toBe(premise)
    })

    it('says what a new adventure lacks when the server refuses it and goes to the premise', async () => {
        const createAdventureTemplate = await create()
        const code = 'CARD_DESCRIPTION_REQUIRED'
        createAdventureTemplate.mockRejectedValue(Object.assign(new ApiError(422, 'Refused', { code }), { status: 422, code, isTransient: false }))

        render(<AdventureCreator />)
        fireEvent.click(screen.getByRole('button', { name: /^start blank$/i }))
        fireEvent.change(premiseField(), { target: { value: 'The beacons are lit. Nobody lit them.' } })
        fireEvent.click(screen.getByRole('button', { name: /^Create Adventure$/i }))

        expect(await screen.findByText('A new card needs a description. Add one, then save again.')).toBeInTheDocument()
        await waitFor(() => expect(premiseField()).toHaveFocus())
        expect(mocks.goBack).not.toHaveBeenCalled()
    })

    it('stops proposing once the author writes a name, and proposes again when they clear it', async () => {
        const createAdventureTemplate = await create()

        render(<AdventureCreator />)
        fireEvent.click(screen.getByRole('button', { name: /^start blank$/i }))
        fireEvent.change(premiseField(), { target: { value: 'The beacons are lit.' } })
        expect(nameField()).toHaveAccessibleDescription('Proposed from the premise. Change it whenever you like.')

        fireEvent.change(nameField(), { target: { value: 'The Long Watch' } })
        fireEvent.change(premiseField(), { target: { value: 'Something answers the beacons.' } })
        expect(nameField()).toHaveValue('The Long Watch')

        // Emptied and left, the field goes back to the proposal.
        fireEvent.change(nameField(), { target: { value: '' } })
        fireEvent.blur(nameField())
        expect(nameField()).toHaveValue('Something answers the beacons')

        fireEvent.change(nameField(), { target: { value: '  The Long Watch ' } })
        fireEvent.click(screen.getByRole('button', { name: /^Create Adventure$/i }))
        await waitFor(() => expect(createAdventureTemplate).toHaveBeenCalledTimes(1))
        expect(createAdventureTemplate.mock.calls[0][0].name).toBe('The Long Watch')
    })

    it('keeps the name a saved adventure has when its premise changes', async () => {
        mocks.editingTemplate = { id: 'tmpl-1', name: 'The Volcano Job', scenario: 'A heist into the volcano fortress.', characters: [], triggers: [] }
        mocks.getCardDraft.mockResolvedValue({
            id: 'tmpl-1', name: 'The Volcano Job', description: 'A heist into the volcano fortress.', triggers: [], characters: [], world: [],
            is_draft: false, latest_version_number: 1, draft_stamp: 'stamp-published',
        })
        render(<AdventureCreator />)
        await waitFor(() => expect(mocks.getCardDraft).toHaveBeenCalled())
        expect(nameField()).toHaveValue('The Volcano Job')

        fireEvent.change(premiseField(), { target: { value: 'The fortress is already burning.' } })
        expect(nameField()).toHaveValue('The Volcano Job')
        fireEvent.click(screen.getAllByRole('button', { name: /^Save draft$/i })[0])

        await waitFor(() => expect(mocks.saveCardDraft).toHaveBeenCalledOnce())
        expect(mocks.saveCardDraft.mock.calls[0][2]).toMatchObject({ name: 'The Volcano Job', description: 'The fortress is already burning.' })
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

        fireEvent.click(screen.getByRole('button', { name: /^start blank$/i }))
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
        // This draft carries no name, so the name follows the premise.
        expect(body).toMatchObject({ name: 'The draft premise, sharper', description: 'The draft premise, sharper.' })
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

        // Version history is one of the bar's less frequent actions, in its «More actions» menu.
        fireEvent.click(screen.getByRole('button', { name: 'More actions' }))
        fireEvent.click(await screen.findByRole('menuitem', { name: /^Version history$/i }))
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

    it('saves what the copilot proposed only when the author saves, over the draft it was read from', async () => {
        const revision = { latest_version_id: 'v-1', latest_version_number: 1, has_draft: false, draft_updated_at: null, draft_based_on_version_number: null }
        const conversation = { conversation_id: 7, kind: 'card', card_type: 'adventure_template', card_id: 'tmpl-1', title: 'The published premise.' }
        mocks.createAssistantConversation.mockResolvedValue({ conversation, messages: [], target: null, target_cas: null })
        mocks.getAssistantConversation.mockResolvedValue({
            conversation, messages: [], target: { id: 'tmpl-1', description: 'The published premise.', ...revision },
            target_cas: { revision: 'r1', content_hash: 'a'.repeat(64) },
        })
        mocks.streamAssistantMessage.mockImplementation(async (_id: number, _body: unknown, onEvent: (event: unknown) => void, options: { requestId: string }) => {
            onEvent(proposalEvent(options.requestId, [{ field: 'description', before: 'The published premise.', after: 'The published premise, with a traitor.' }], 'Added a traitor.'))
        })
        render(<AdventureCreator />)
        await waitFor(() => expect(mocks.getCardDraft).toHaveBeenCalledTimes(1))

        fireEvent.click(screen.getByRole('button', { name: /open the copilot/i }))
        const chat = within(screen.getByRole('dialog', { name: 'Copilot' }))
        fireEvent.change(chat.getByRole('textbox'), { target: { value: 'Add a traitor' } })
        fireEvent.click(chat.getByRole('button', { name: /send message/i }))

        await waitFor(() => expect(premise()).toHaveValue('The published premise, with a traitor.'))
        expect(mocks.saveCardDraft).not.toHaveBeenCalled()
        // Nothing was written behind the editor's back, so its draft needs no second read.
        expect(mocks.getCardDraft).toHaveBeenCalledTimes(1)

        fireEvent.click(screen.getAllByRole('button', { name: /^Save draft$/i, hidden: true })[0])
        await waitFor(() => expect(mocks.saveCardDraft).toHaveBeenCalledOnce())
        expect(mocks.saveCardDraft.mock.calls[0][2]).toMatchObject({ description: 'The published premise, with a traitor.' })
        expect(mocks.saveCardDraft.mock.calls[0][3]).toBe('stamp-published')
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
        // Without a draft there is nothing to publish, so the bar offers no Publish.
        expect(screen.queryByRole('button', { name: /^Publish$/i })).toBeNull()
        // The categories still open, with everything in them read-only.
        openRow('Cover and theme')
        expect(screen.getByRole('button', { name: /generate cover image/i })).toBeDisabled()
        expect(screen.getAllByRole('button', { name: /^Back$/i })[0]).toBeEnabled()
        // Version history stays viewable.
        fireEvent.click(screen.getByRole('button', { name: 'More actions' }))
        expect(await screen.findByRole('menuitem', { name: /^Version history$/i })).toBeEnabled()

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
            // The row says who takes part while closed.
            expect(screen.getByRole('button', { name: 'Who takes part' })).toHaveAccessibleDescription('2 characters · Bay')
            openRow('Who takes part')
            const cast = within(screen.getByRole('group', { name: 'Cast' }))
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
        openRow('Who takes part')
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

        // A saved adventure says why its save failed under the bar, where the save is, and in the toast.
        const alerts = await screen.findAllByRole('alert')
        expect(alerts).toHaveLength(2)
        for (const alert of alerts) expect(alert).toHaveTextContent(copy)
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

describe('AdventureCreator essentials and depth', () => {
    const CLOSED = ['Opening', 'Stakes', 'Opposition', 'Objectives', 'Direction', 'Cover and theme', 'When it enters a scene']
    const LONG = 'The tavern door bursts open and a hooded courier presses a sealed letter into your hand.'
    const premise = () => screen.getByRole('textbox', { name: /premise/i })

    beforeEach(() => {
        vi.clearAllMocks()
        mocks.isAuthenticated = true
        mocks.editingTemplate = null
        mocks.characters = []
        mocks.listAssistantConversations.mockResolvedValue({ conversations: [] })
        mocks.loadData.mockResolvedValue(undefined)
        ;(apiService.createAdventureTemplate as ReturnType<typeof vi.fn>).mockResolvedValue({ id: 'tmpl-2', name: 'Quest' })
    })

    afterEach(() => {
        mocks.characters = []
    })

    it('offers three ways in: a sentence for the AI, a blank card or a template', () => {
        render(<AdventureCreator />)

        expect(screen.getByRole('button', { name: /write the card/i })).toBeInTheDocument()
        expect(screen.getByRole('button', { name: /^start blank$/i })).toBeInTheDocument()
        // Templates stay folded until asked for.
        expect(screen.queryByRole('menuitem', { name: /the investigation/i })).toBeNull()

        fireEvent.click(screen.getByRole('button', { name: /^start from a template$/i }))
        fireEvent.click(screen.getByRole('menuitem', { name: /the investigation/i }))

        // A template opens the same essentials, with its fields waiting inside their rows.
        expect(premise()).toBeInTheDocument()
        expect(screen.getByRole('button', { name: 'Stakes' })).toHaveAttribute('aria-expanded', 'false')
    })

    it('creates an adventure from its premise alone, starting at who takes part', async () => {
        render(<AdventureCreator />)
        fireEvent.click(screen.getByRole('button', { name: /^start blank$/i }))

        // The premise comes first, then the name. A new adventure opens on who takes part; the rest stays closed.
        const fields = screen.getAllByRole('textbox').map((field) => field.id)
        expect(fields.indexOf('adventure-scenario')).toBeLessThan(fields.indexOf('adventure-name'))
        expect(screen.getByRole('button', { name: 'Who takes part' })).toHaveAttribute('aria-expanded', 'true')
        for (const row of CLOSED) expect(screen.getByRole('button', { name: row })).toHaveAttribute('aria-expanded', 'false')

        fireEvent.change(premise(), { target: { value: 'The beacons are lit.' } })
        fireEvent.click(screen.getByRole('button', { name: /^Create Adventure$/i }))

        await waitFor(() => expect(apiService.createAdventureTemplate).toHaveBeenCalledTimes(1))
        expect((apiService.createAdventureTemplate as ReturnType<typeof vi.fn>).mock.calls[0][0]).toMatchObject({
            name: 'The beacons are lit',
            description: 'The beacons are lit.',
            persona: null,
            characters: [],
            category: [],
        })
    })

    it('asks a new adventure for its premise before creating it', () => {
        render(<AdventureCreator />)
        fireEvent.click(screen.getByRole('button', { name: /^start blank$/i }))
        fireEvent.click(screen.getByRole('button', { name: /^Create Adventure$/i }))

        expect(screen.getByText('A premise is required.')).toBeInTheDocument()
        expect(premise()).toHaveFocus()
        expect(apiService.createAdventureTemplate).not.toHaveBeenCalled()
    })

    it('names the level and takes the author to the next step', () => {
        mocks.characters = [{ id: 'c1', role: 'character', name: 'Lyra', description: 'A firesmith' }]
        const { container } = render(<AdventureCreator />)
        fireEvent.click(screen.getByRole('button', { name: /^start blank$/i }))
        const guidedField = (id: string) => container.querySelector(`[data-guided-field="${id}"] :is(input, textarea)`) as HTMLElement

        expect(screen.getByRole('img', { name: 'Level 0 of 4' })).toBeInTheDocument()
        expect(screen.getByText('Start with the premise: the pitch in a sentence or two.')).toBeInTheDocument()

        fireEvent.change(premise(), { target: { value: 'A heist at dawn.' } })
        expect(screen.getByText('Displayable')).toBeInTheDocument()
        fireEvent.change(premise(), { target: { value: LONG } })
        expect(screen.getByText('Promptable')).toBeInTheDocument()

        // The step opens the row that holds the field and moves the focus to it.
        fireEvent.click(screen.getByRole('button', { name: "What's at stake" }))
        expect(screen.getByRole('button', { name: 'Stakes' })).toHaveAttribute('aria-expanded', 'true')
        expect(guidedField('stakes.what')).toHaveFocus()
        fireEvent.change(guidedField('stakes.what'), { target: { value: 'The city' } })

        // Something at stake and a cast make it playable.
        expect(screen.getByText('Choose who takes part, or write the opening scene.')).toBeInTheDocument()
        fireEvent.click(screen.getByRole('button', { name: 'Choose the cast' }))
        const cast = within(screen.getByRole('group', { name: 'Cast' }))
        expect(cast.getByRole('button', { name: /Lyra/ })).toHaveFocus()
        fireEvent.click(cast.getByRole('button', { name: /Lyra/ }))
        expect(screen.getByText('Playable')).toBeInTheDocument()

        fireEvent.click(screen.getByRole('button', { name: 'Opening scene' }))
        expect(guidedField('opening.scene')).toHaveFocus()
        fireEvent.change(guidedField('opening.scene'), { target: { value: 'Rain on the docks.' } })
        fireEvent.click(screen.getByRole('button', { name: 'Antagonist' }))
        fireEvent.change(guidedField('opposition.antagonist'), { target: { value: 'The Serpent Court.' } })

        expect(screen.getByRole('img', { name: 'Level 4 of 4' })).toBeInTheDocument()
        expect(screen.getByText('Ready for a scene. The rest is fine-tuning.')).toBeInTheDocument()
        // A closed row says what it holds.
        fireEvent.click(screen.getByRole('button', { name: 'Who takes part' }))
        expect(screen.getByRole('button', { name: 'Who takes part' })).toHaveAccessibleDescription('1 character')
        // The level orients; it never took part in what gets saved.
        expect(apiService.createAdventureTemplate).not.toHaveBeenCalled()
    })

    it('hides a recommended category and brings it back from "Add category"', () => {
        render(<AdventureCreator />)
        fireEvent.click(screen.getByRole('button', { name: /^start blank$/i }))

        openRow('Direction')
        fireEvent.click(within(screen.getByRole('button', { name: 'Direction' }).closest('section')!).getByRole('button', { name: 'I do not need this: hide it' }))
        expect(screen.queryByRole('button', { name: 'Direction' })).toBeNull()
        expect(screen.getByRole('button', { name: 'Add category' })).toHaveFocus()

        openRow('Add category')
        fireEvent.click(screen.getByRole('button', { name: 'Show Direction again' }))
        expect(screen.getByRole('button', { name: 'Direction' })).toHaveAttribute('aria-expanded', 'true')
    })

    it("keeps the objectives inside their row and the author's own categories as rows", async () => {
        mocks.editingTemplate = {
            id: 'tmpl-1', name: 'The Volcano Job', scenario: LONG, characters: [], triggers: [],
            category: [
                { name: 'Objectives', description: '', attributes: [{ 'Primary objective': 'Open the vault' }] },
                { name: 'Clues', description: '', attributes: [{ Ledger: 'Two pages are missing' }] },
            ],
        }
        render(<AdventureCreator />)
        await waitFor(() => expect(mocks.getCardDraft).toHaveBeenCalled())

        expect(screen.getByRole('button', { name: 'Objectives' })).toHaveAccessibleDescription('1 of 3')
        expect(screen.getByRole('button', { name: 'Clues yours' })).toHaveAccessibleDescription('1 of 1')
        // A saved adventure opens with every category closed.
        expect(screen.getByRole('button', { name: 'Who takes part' })).toHaveAttribute('aria-expanded', 'false')

        openRow('Objectives')
        expect(screen.getByDisplayValue('Open the vault')).toBeVisible()
        fireEvent.click(screen.getAllByRole('button', { name: /^Save draft$/i })[0])
        await waitFor(() => expect(mocks.saveCardDraft).toHaveBeenCalledOnce())
        expect(mocks.saveCardDraft.mock.calls[0][2].category).toEqual([
            { name: 'Objectives', description: 'Goals the players are working toward — primary, hidden, or personal.', attributes: [{ 'Primary objective': 'Open the vault' }] },
            { name: 'Clues', description: '', attributes: [{ Ledger: 'Two pages are missing' }] },
        ])
    })
})

describe('AdventureCreator review and unsaved copy', () => {
    const LONG = 'The tavern door bursts open and a hooded courier presses a sealed letter into your hand.'
    const premise = () => screen.getByRole('textbox', { name: /premise/i })
    const nameField = () => screen.getByRole('textbox', { name: /^name/i })
    /** A reload tears the page down without running anything, so the tab's storage is what survives it. */
    const reload = (view: { unmount: () => void }) => {
        const kept = Object.entries(sessionStorage) as [string, string][]
        view.unmount()
        for (const [key, value] of kept) sessionStorage.setItem(key, value)
        return render(<AdventureCreator />)
    }

    beforeEach(() => {
        vi.clearAllMocks()
        sessionStorage.clear()
        mocks.isAuthenticated = true
        mocks.userHash = 'author-1'
        mocks.editingTemplate = null
        mocks.characters = [{ id: 'c1', role: 'character', name: 'Lyra', description: 'A firesmith' }]
        mocks.listAssistantConversations.mockResolvedValue({ conversations: [] })
        mocks.loadData.mockResolvedValue(undefined)
        ;(apiService.createAdventureTemplate as ReturnType<typeof vi.fn>).mockResolvedValue({ id: 'tmpl-2', name: 'Quest' })
    })

    afterEach(() => {
        mocks.userHash = null
        mocks.characters = []
        sessionStorage.clear()
    })

    it('reviews the adventure with local rules and settles each thing it finds', async () => {
        const { container } = render(<AdventureCreator />)
        fireEvent.click(screen.getByRole('button', { name: /^start blank$/i }))
        fireEvent.change(premise(), { target: { value: 'A heist.' } })
        fireEvent.click(screen.getByRole('button', { name: /open the copilot/i }))
        const chat = () => within(screen.getByRole('dialog', { name: 'Copilot' }))
        await waitFor(() => expect(chat().getByRole('button', { name: 'Review' })).toBeEnabled())
        fireEvent.click(chat().getByRole('button', { name: 'Review' }))
        const fix = (finding: RegExp) => within(chat().getByText(finding).closest('li')!).getByRole('button')

        // An adventure is read by its premise, and that is the word the review uses.
        fireEvent.change(premise(), { target: { value: LONG } })
        expect(chat().getByText('The premise has enough to work with.')).toBeInTheDocument()
        // The name proposed from the premise is a name.
        expect(chat().queryByText(/^No name yet/)).toBeNull()

        // What the copilot can write, it offers to write; who takes part is the author's to choose.
        expect(fix(/^It does not say what is at stake/)).toHaveAccessibleName(/^Suggest: /)
        expect(fix(/^No opening scene/)).toHaveAccessibleName(/^Suggest: /)
        // On a phone the copilot covers the form, so it leaves for the author to choose.
        fireEvent.click(fix(/^No cast/))
        expect(screen.queryByRole('dialog', { name: 'Copilot' })).toBeNull()
        const lyra = within(screen.getByRole('group', { name: 'Cast' })).getByRole('button', { name: /Lyra/ })
        expect(lyra).toHaveFocus()
        fireEvent.click(lyra)
        fireEvent.click(screen.getByRole('button', { name: /open the copilot/i }))
        expect(chat().queryByText(/^No cast/)).toBeNull()

        const stakes = container.querySelector('[data-guided-field="stakes.what"] :is(input, textarea)') as HTMLElement
        fireEvent.change(stakes, { target: { value: 'The city' } })
        expect(chat().queryByText(/^It does not say what is at stake/)).toBeNull()
        expect(mocks.streamAssistantMessage).not.toHaveBeenCalled()
        expect(apiService.createAdventureTemplate).not.toHaveBeenCalled()
    })

    it('brings back an unsaved adventure when the page reloads, its name still following the premise', () => {
        const view = render(<AdventureCreator />)
        fireEvent.click(screen.getByRole('button', { name: /^start blank$/i }))
        fireEvent.change(premise(), { target: { value: 'The beacons are lit. Nobody lit them.' } })
        fireEvent.click(within(screen.getByRole('group', { name: 'Cast' })).getByRole('button', { name: /Lyra/ }))
        expect(nameField()).toHaveValue('The beacons are lit')

        reload(view)

        expect(premise()).toHaveValue('The beacons are lit. Nobody lit them.')
        expect(screen.getByText(/what you had written before the page reloaded/i)).toBeInTheDocument()
        fireEvent.click(screen.getByRole('button', { name: 'Who takes part' }))
        expect(screen.getByRole('button', { name: 'Who takes part' })).toHaveAccessibleDescription('1 character')
        // The name was a proposal, not the author's: it keeps following the premise.
        fireEvent.change(premise(), { target: { value: 'The lighthouse went dark. Nobody knows why.' } })
        expect(nameField()).toHaveValue('The lighthouse went dark')
    })

    it("keeps the author's own name across a reload", () => {
        const view = render(<AdventureCreator />)
        fireEvent.click(screen.getByRole('button', { name: /^start blank$/i }))
        fireEvent.change(premise(), { target: { value: 'The beacons are lit. Nobody lit them.' } })
        fireEvent.change(nameField(), { target: { value: 'Fire on the ridge' } })

        reload(view)

        expect(nameField()).toHaveValue('Fire on the ridge')
        fireEvent.change(premise(), { target: { value: 'The lighthouse went dark. Nobody knows why.' } })
        expect(nameField()).toHaveValue('Fire on the ridge')
    })
})

describe('AdventureCreator lists in Spanish', () => {
    const PREMISE = 'Alguien apagó la primera fragua del valle y hay hasta el alba para saber quién.'
    const create = apiService.createAdventureTemplate as ReturnType<typeof vi.fn>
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

    beforeEach(async () => {
        vi.clearAllMocks()
        sessionStorage.clear()
        mocks.isAuthenticated = true
        mocks.editingTemplate = null
        mocks.characters = []
        mocks.listAssistantConversations.mockResolvedValue({ conversations: [] })
        mocks.loadData.mockResolvedValue(undefined)
        create.mockResolvedValue({ id: 'tmpl-2', name: 'La fragua' })
        await i18n.changeLanguage('es')
    })

    afterEach(async () => {
        mocks.editingTemplate = null
        await act(async () => { await i18n.changeLanguage('en') })
    })

    it('saves the names the author picks from the lists, and opens with them again', async () => {
        const first = render(<AdventureCreator />)
        fireEvent.click(screen.getByRole('button', { name: 'Empezar en blanco' }))
        fireEvent.change(screen.getByRole('textbox', { name: /^Premisa/ }), { target: { value: PREMISE } })
        openRow('Dirección')
        pick(/^Tono/, /^Novela negra/)
        fireEvent.click(screen.getByRole('button', { name: 'Agregar Ritmo' }))
        pick(/^Ritmo/, /^Trepidante/)
        fireEvent.click(screen.getByRole('button', { name: 'Crear aventura' }))

        await waitFor(() => expect(create).toHaveBeenCalledOnce())
        const saved = create.mock.calls[0][0]
        // What a guided field is filed under never follows the language; what it says does.
        expect(saved.category).toEqual([
            expect.objectContaining({ name: 'Direction', attributes: [{ Tone: 'Novela negra' }, { Pacing: 'Trepidante' }] }),
        ])

        first.unmount()
        mocks.editingTemplate = transformTemplates([{ ...saved, id: 'tmpl-2' }])[0] as unknown as Record<string, unknown>
        render(<AdventureCreator />)
        await waitFor(() => expect(mocks.getCardDraft).toHaveBeenCalled())
        openRow('Dirección')
        expect(field(/^Tono/)).toHaveValue('Novela negra')
        expect(field(/^Ritmo/)).toHaveValue('Trepidante')
        expect(chosenIn(/^Ritmo/)).toMatch(/^Trepidante/)
    })

    it.each([
        // The lists know the English names of their options, so they say which one the card has.
        ['the English names of the options', { Tone: 'Eerie', Pacing: 'Slow burn' }, { tone: /^Inquietante/, pacing: /^A fuego lento/ }],
        ['words of its author', { Tone: 'Intriga con hollín', Pacing: 'La marea aprieta; las pistas llegan de a poco.' }, { tone: /^$/, pacing: /^$/ }],
    ])('opens a saved adventure with %s as it is, and saves it back the same', async (_what, saved, chosen) => {
        const category = [{ name: 'Direction', attributes: [{ Tone: saved.Tone }, { Pacing: saved.Pacing }] }]
        mocks.editingTemplate = { id: 'tmpl-1', name: 'La fragua', scenario: PREMISE, characters: [], triggers: [], category }
        render(<AdventureCreator />)
        await waitFor(() => expect(mocks.getCardDraft).toHaveBeenCalled())
        openRow('Dirección')

        expect(chosenIn(/^Tono/)).toMatch(chosen.tone)
        expect(chosenIn(/^Ritmo/)).toMatch(chosen.pacing)
        expect(field(/^Tono/)).toHaveValue(saved.Tone)
        expect(field(/^Ritmo/)).toHaveValue(saved.Pacing)

        fireEvent.click(screen.getAllByRole('button', { name: 'Guardar borrador' })[0])
        await waitFor(() => expect(mocks.saveCardDraft).toHaveBeenCalledOnce())
        expect(mocks.saveCardDraft.mock.calls[0][2]).toMatchObject({ category })
    })

    it("shows the pacing a template's example writes, and finds it in the list", () => {
        const { container } = render(<AdventureCreator />)
        fireEvent.click(screen.getByRole('button', { name: 'Partir de una plantilla' }))
        fireEvent.click(screen.getByRole('menuitem', { name: /^La noche larga/ }))
        openRow('Dirección')

        const pacing = container.querySelector('[data-guided-field="direction.pacing"]') as HTMLElement
        fireEvent.click(within(pacing).getByRole('button', { name: /Usar ejemplo/ }))
        expect(field(/^Ritmo/)).toHaveValue('A fuego lento')
        expect(chosenIn(/^Ritmo/)).toMatch(/^A fuego lento/)
    })
})
