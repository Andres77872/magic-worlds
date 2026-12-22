import { act, fireEvent, render, screen, waitFor, within } from '@testing-library/react'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'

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
    setEditingItem: vi.fn(),
    replaceHash: vi.fn(),
    createItem: vi.fn(),
    updateItem: vi.fn(),
    generateCardPortrait: vi.fn(),
    getImageProfiles: vi.fn(async () => ({ items: [], system_default_profile_id: null, user_default_profile_id: null, effective_default_profile_id: null })),
    getItem: vi.fn(),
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
    editingItem: null as Record<string, unknown> | null,
    cardEdit: null as Record<string, unknown> | null,
}))

vi.mock('@/app/hooks', () => ({
    useNavigation: () => ({ setPage: mocks.setPage, goBack: mocks.goBack, cardEdit: mocks.cardEdit, currentHash: '', replaceHash: mocks.replaceHash, registerNavigationInterceptor: () => () => {} }),
    useData: () => ({ editingItem: mocks.editingItem, setEditingItem: mocks.setEditingItem, loadData: mocks.loadData }),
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
    NOTIFICATIONS_CHANGED_EVENT: 'notifications:changed',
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
        createItem: mocks.createItem,
        updateItem: mocks.updateItem,
        generateCardPortrait: mocks.generateCardPortrait,
        getImageProfiles: mocks.getImageProfiles,
        getItem: mocks.getItem,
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
    },
}))

import { i18n } from '@/app/i18n'
import { ApiError, apiService } from '@/infrastructure/api'
import {
    createWorkspaceTestState,
    TEST_COLLECTION_ID,
    TEST_WORKSPACE_ID,
    type WorkspaceTestState,
} from '@/shared/hooks/testing/workspaceTestUtils'
import { ItemCreator } from './ItemCreator'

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

const DESCRIPTION = 'A brass compass whose needle ignores north and points to whatever its bearer has lost.'

/** A new item needs a name and a description; everything else is optional. */
function fillEssentials(name: string, description = DESCRIPTION) {
    fireEvent.change(screen.getByRole('textbox', { name: /^name/i }), { target: { value: name } })
    fireEvent.change(screen.getByRole('textbox', { name: /^description/i }), { target: { value: description } })
}

describe('ItemCreator guided payload', () => {
    beforeEach(() => {
        vi.clearAllMocks()
        mocks.isAuthenticated = true
        mocks.editingItem = null
        mocks.listAssistantConversations.mockResolvedValue({ conversations: [] })
        mocks.createItem.mockResolvedValue({ id: 'item-1', name: 'Moonlit Compass' })
        mocks.loadData.mockResolvedValue(undefined)
    })

    it('creates an item with guided Use/Whereabouts fields serialized into category', async () => {
        const { container } = render(<ItemCreator />)

        // Create mode opens on the three ways in — pick a starting shape.
        fireEvent.click(screen.getByRole('button', { name: /^start from a template$/i }))
        fireEvent.click(screen.getByRole('menuitem', { name: /the key/i }))

        fireEvent.change(screen.getByPlaceholderText(/moonlit compass/i), { target: { value: 'Silver Gate Key' } })
        fireEvent.change(screen.getByRole('textbox', { name: /^description/i }), { target: { value: 'A narrow silver key.' } })

        // Copy the template's ghost example into the guided Cost field.
        openRow('Use & limits')
        const costRow = container.querySelector('[data-guided-field="use.cost"]') as HTMLElement
        expect(within(costRow).getByRole('textbox')).toHaveAttribute('placeholder', 'Works once per moonrise.')
        fireEvent.click(within(costRow).getByRole('button', { name: /use example/i }))

        // Type into the guided Location field directly.
        openRow('Whereabouts')
        const locationRow = container.querySelector('[data-guided-field="whereabouts.location"]') as HTMLElement
        fireEvent.change(within(locationRow).getByRole('textbox'), { target: { value: 'Sewn into a coat lining.' } })

        fireEvent.click(screen.getByRole('button', { name: /^Create Item$/i }))

        await waitFor(() => expect(mocks.createItem).toHaveBeenCalledTimes(1))
        const payload = mocks.createItem.mock.calls[0][0]
        expect(payload).toEqual(
            expect.objectContaining({ name: 'Silver Gate Key', description: 'A narrow silver key.' }),
        )
        const use = payload.category.find((c: { name: string }) => c.name === 'Use')
        expect(use?.description).toBe('How the item is used and what it costs.')
        expect(use?.attributes).toContainEqual({ Cost: 'Works once per moonrise.' })
        const whereabouts = payload.category.find((c: { name: string }) => c.name === 'Whereabouts')
        expect(whereabouts?.attributes).toContainEqual({ Location: 'Sewn into a coat lining.' })
    })

    it('rebinds guided fields when editing a card saved with guided groups', () => {
        mocks.editingItem = {
            id: 'item-2',
            name: 'Saint Orven’s Bell',
            type: 'Relic',
            rarity: 'Cursed',
            description: 'A blackened silver bell.',
            effects: [],
            requirements: [],
            limitations: [],
            triggers: [],
            category: [
                {
                    name: 'Use',
                    description: 'How the item is used and what it costs.',
                    attributes: [{ Cost: 'The ringer must confess one true guilt aloud.' }],
                },
                { name: 'Traits', description: '', attributes: [{ Material: 'Blackened silver' }] },
            ],
        }
        const { container } = render(<ItemCreator />)

        // A closed row says what it holds.
        expect(screen.getByRole('button', { name: 'Use & limits' })).toHaveAccessibleDescription('1 of 5')
        openRow('Use & limits')
        const costRow = container.querySelector('[data-guided-field="use.cost"]') as HTMLElement
        expect(within(costRow).getByRole('textbox')).toHaveValue('The ringer must confess one true guilt aloud.')
        // Free traits are a category of the author's own, not a duplicate of a guided group.
        fireEvent.click(screen.getByRole('button', { name: 'Traits yours' }))
        expect(screen.getByLabelText('Field name 1')).toHaveValue('Material')
        expect(screen.getByLabelText('What it says 1')).toHaveValue('Blackened silver')
    })
})

describe('ItemCreator navigation', () => {
    beforeEach(() => {
        vi.clearAllMocks()
        mocks.isAuthenticated = true
        mocks.editingItem = null
        mocks.createItem.mockResolvedValue({ id: 'item-1', name: 'Moonlit Compass' })
        mocks.loadData.mockResolvedValue(undefined)
        mocks.listAssistantConversations.mockResolvedValue({ conversations: [] })
    })

    it('stays in the editor after creating a new item (draft/publish from here)', async () => {
        render(<ItemCreator />)

        fireEvent.click(screen.getByRole('button', { name: /^start blank$/i }))
        fireEvent.change(screen.getByPlaceholderText(/moonlit compass/i), { target: { value: 'Moonlit Compass' } })
        fireEvent.change(screen.getByRole('textbox', { name: /^description/i }), { target: { value: 'A brass compass.' } })
        fireEvent.click(screen.getByRole('button', { name: /^Create Item$/i }))

        await waitFor(() => expect(mocks.createItem).toHaveBeenCalledTimes(1))
        // New model: creating transitions into edit mode instead of navigating away.
        await waitFor(() => expect(mocks.setEditingItem).toHaveBeenCalledWith(expect.objectContaining({ id: 'item-1' })))
        expect(mocks.goBack).not.toHaveBeenCalledWith('landing')
        expect(mocks.setPage).not.toHaveBeenCalledWith('landing')
    })

    it('returns to the origin from edit back', () => {
        mocks.editingItem = {
            id: 'item-2',
            name: 'Saint Orven Bell',
            type: 'Relic',
            rarity: 'Cursed',
            description: 'A blackened silver bell.',
            effects: [],
            requirements: [],
            limitations: [],
            triggers: [],
        }
        render(<ItemCreator />)

        fireEvent.click(screen.getByRole('button', { name: /^Back$/i }))

        expect(mocks.setEditingItem).toHaveBeenCalledWith(null)
        expect(mocks.goBack).toHaveBeenCalledWith('landing')
    })
})

describe('ItemCreator workspace origin', () => {
    beforeEach(() => {
        vi.clearAllMocks()
        mocks.isAuthenticated = true
        mocks.editingItem = null
        mocks.createItem.mockResolvedValue({ id: 'item-1', name: 'Moonlit Compass' })
        mocks.loadData.mockResolvedValue(undefined)
        mocks.listAssistantConversations.mockResolvedValue({ conversations: [] })
    })

    it('creates at the captured folder and returns to the Library highlighting the item', async () => {
        captureFolderOrigin()
        render(<ItemCreator />)
        await waitFor(() => expect(screen.getByTestId('creation-destination')).toHaveTextContent('Will be saved in Main library / Heroes'))

        fireEvent.click(screen.getByRole('button', { name: /^start blank$/i }))
        fireEvent.change(screen.getByPlaceholderText(/moonlit compass/i), { target: { value: 'Moonlit Compass' } })
        fireEvent.change(screen.getByRole('textbox', { name: /^description/i }), { target: { value: 'A brass compass.' } })
        fireEvent.click(screen.getByRole('button', { name: /^Create Item$/i }))

        await waitFor(() => expect(mocks.origin.returnToLibrary).toHaveBeenCalledWith({ cardType: 'item', cardId: 'item-1' }))
        expect(scopeOf(mocks.createItem)).toEqual({ workspaceId: TEST_WORKSPACE_ID, initialCollectionIds: [TEST_COLLECTION_ID] })
        expect(mocks.setEditingItem).not.toHaveBeenCalledWith(expect.objectContaining({ id: 'item-1' }))
    })

    it.each([
        ['CARD_DESCRIPTION_REQUIRED', 'A new card needs a description. Add one, then save again.', /^description/i],
        ['CARD_NAME_REQUIRED', 'A new card needs a name. Add one, then save again.', /^name/i],
    ])('says what a new item lacks when the server refuses it (%s) and goes to that field', async (code, message, field) => {
        mocks.createItem.mockRejectedValue(Object.assign(new ApiError(422, 'Refused', { code }), { status: 422, code, isTransient: false }))
        render(<ItemCreator />)

        fireEvent.click(screen.getByRole('button', { name: /^start blank$/i }))
        fillEssentials('Moonlit Compass')
        fireEvent.click(screen.getByRole('button', { name: /^Create Item$/i }))

        expect(await screen.findByText(message)).toBeInTheDocument()
        await waitFor(() => expect(screen.getByRole('textbox', { name: field })).toHaveFocus())
        expect(mocks.setEditingItem).not.toHaveBeenCalledWith(expect.objectContaining({ id: expect.any(String) }))
    })

    it('reports a deleted origin collection instead of a generic failure', async () => {
        captureFolderOrigin()
        mocks.createItem.mockRejectedValue(Object.assign(new Error('gone'), { code: 'COLLECTION_NOT_FOUND' }))
        render(<ItemCreator />)

        fireEvent.click(screen.getByRole('button', { name: /^start blank$/i }))
        fireEvent.change(screen.getByPlaceholderText(/moonlit compass/i), { target: { value: 'Moonlit Compass' } })
        fireEvent.change(screen.getByRole('textbox', { name: /^description/i }), { target: { value: 'A brass compass.' } })
        fireEvent.click(screen.getByRole('button', { name: /^Create Item$/i }))

        expect(await screen.findByText(/collection this card was going into no longer exists/i)).toBeInTheDocument()
        expect(mocks.origin.returnToLibrary).not.toHaveBeenCalled()
    })
})

describe('ItemCreator essentials and depth', () => {
    const ROWS = ['Effects', 'Use & limits', 'Whereabouts', 'Story', 'Portrait and theme', 'When it enters a scene']

    beforeEach(() => {
        vi.clearAllMocks()
        mocks.isAuthenticated = true
        mocks.editingItem = null
        mocks.createItem.mockResolvedValue({ id: 'item-1', name: 'Moonlit Compass' })
        mocks.loadData.mockResolvedValue(undefined)
        mocks.listAssistantConversations.mockResolvedValue({ conversations: [] })
    })

    it('offers three ways in: a sentence for the AI, a blank card or a template', () => {
        render(<ItemCreator />)

        expect(screen.getByRole('button', { name: /write the card/i })).toBeInTheDocument()
        expect(screen.getByRole('button', { name: /^start blank$/i })).toBeInTheDocument()
        // Templates stay folded until asked for.
        expect(screen.queryByRole('menuitem', { name: /the artifact/i })).toBeNull()

        fireEvent.click(screen.getByRole('button', { name: /^start from a template$/i }))
        fireEvent.click(screen.getByRole('menuitem', { name: /the artifact/i }))

        // A template opens the same essentials, with its fields waiting inside their rows.
        expect(screen.getByRole('textbox', { name: /^name/i })).toBeInTheDocument()
        expect(screen.getByRole('button', { name: 'Use & limits' })).toHaveAttribute('aria-expanded', 'false')
    })

    it('creates an item from a name and a description alone', async () => {
        render(<ItemCreator />)
        fireEvent.click(screen.getByRole('button', { name: /^start blank$/i }))

        // Every optional category starts closed, and the alias waits behind its chip.
        for (const row of ROWS) expect(screen.getByRole('button', { name: row })).toHaveAttribute('aria-expanded', 'false')
        expect(screen.queryByRole('textbox', { name: /^alias/i })).toBeNull()

        fillEssentials('Moonlit Compass')
        fireEvent.click(screen.getByRole('button', { name: /^Create Item$/i }))

        await waitFor(() => expect(mocks.createItem).toHaveBeenCalledTimes(1))
        expect(mocks.createItem.mock.calls[0][0]).toMatchObject({
            name: 'Moonlit Compass',
            alias: null,
            type: null,
            rarity: null,
            description: DESCRIPTION,
            effects: [],
            category: [],
        })
    })

    it('asks a new item for its description before creating it', () => {
        render(<ItemCreator />)
        fireEvent.click(screen.getByRole('button', { name: /^start blank$/i }))

        fireEvent.change(screen.getByRole('textbox', { name: /^name/i }), { target: { value: 'Moonlit Compass' } })
        fireEvent.click(screen.getByRole('button', { name: /^Create Item$/i }))

        expect(screen.getByText('A description is required to create the card.')).toBeInTheDocument()
        expect(screen.getByRole('textbox', { name: /^description/i })).toHaveFocus()
        expect(mocks.createItem).not.toHaveBeenCalled()
    })

    it('adds an alias only when asked, and shows the one a saved item has', async () => {
        const first = render(<ItemCreator />)
        fireEvent.click(screen.getByRole('button', { name: /^start blank$/i }))
        fillEssentials('Moonlit Compass')

        fireEvent.click(screen.getByRole('button', { name: 'Alias' }))
        expect(screen.getByRole('textbox', { name: /^alias/i })).toHaveFocus()
        fireEvent.change(screen.getByRole('textbox', { name: /^alias/i }), { target: { value: 'The Wayfinder' } })
        fireEvent.click(screen.getByRole('button', { name: /^Create Item$/i }))
        await waitFor(() => expect(mocks.createItem).toHaveBeenCalledWith(expect.objectContaining({ alias: 'The Wayfinder' })))

        first.unmount()
        mocks.editingItem = {
            id: 'item-2', name: 'Saint Orven Bell', alias: 'The Liar’s Bell', description: DESCRIPTION,
            effects: [], requirements: [], limitations: [], triggers: [],
        }
        render(<ItemCreator />)
        expect(screen.getByRole('textbox', { name: /^alias/i })).toHaveValue('The Liar’s Bell')
    })

    it('names the level and takes the author to the next step', () => {
        render(<ItemCreator />)
        fireEvent.click(screen.getByRole('button', { name: /^start blank$/i }))

        expect(screen.getByRole('img', { name: 'Level 0 of 4' })).toBeInTheDocument()
        expect(screen.getByText('Start with the name.')).toBeInTheDocument()

        fillEssentials('Moonlit Compass', 'A brass compass.')
        expect(screen.getByText('Displayable')).toBeInTheDocument()
        fillEssentials('Moonlit Compass')
        expect(screen.getByText('Promptable')).toBeInTheDocument()

        // The step opens the row that holds the field and moves the focus to it.
        fireEvent.click(screen.getAllByRole('button', { name: 'Effects' })[0])
        expect(screen.getAllByRole('button', { name: 'Effects' })[1]).toHaveAttribute('aria-expanded', 'true')
        const effect = screen.getByPlaceholderText(/what it does when it works/i)
        expect(effect).toHaveFocus()
        fireEvent.change(effect, { target: { value: 'Points to what was lost' } })
        fireEvent.keyDown(effect, { key: 'Enter' })

        fireEvent.click(screen.getByRole('button', { name: "How it's used" }))
        expect(screen.getByLabelText("How it's used")).toHaveFocus()
        fireEvent.change(screen.getByLabelText("How it's used"), { target: { value: 'Held flat in an open palm.' } })
        expect(screen.getByText('Playable')).toBeInTheDocument()

        fireEvent.click(screen.getByRole('button', { name: 'Cost' }))
        fireEvent.change(screen.getByLabelText('Cost'), { target: { value: 'A small true memory.' } })
        fireEvent.click(screen.getByRole('button', { name: 'Owner' }))
        expect(screen.getByRole('button', { name: 'Whereabouts' })).toHaveAttribute('aria-expanded', 'true')
        fireEvent.change(screen.getByLabelText('Owner'), { target: { value: 'Mara.' } })

        expect(screen.getByRole('img', { name: 'Level 4 of 4' })).toBeInTheDocument()
        expect(screen.getByText('Ready for a scene. The rest is fine-tuning.')).toBeInTheDocument()
        // A closed row says what it holds.
        fireEvent.click(screen.getByRole('button', { name: 'Effects' }))
        expect(screen.getByRole('button', { name: 'Effects' })).toHaveAccessibleDescription('1 effect')
        // The level orients; it never took part in what gets saved.
        expect(mocks.createItem).not.toHaveBeenCalled()
    })

    it('reviews the item with local rules, a custom category included', async () => {
        render(<ItemCreator />)
        fireEvent.click(screen.getByRole('button', { name: /^start blank$/i }))
        fillEssentials('Moonlit Compass')
        openRow('Add category')
        fireEvent.change(screen.getByLabelText('Name of a new category'), { target: { value: 'Legends' } })
        fireEvent.click(screen.getByRole('button', { name: 'Create category' }))

        fireEvent.click(screen.getByRole('button', { name: /open the copilot/i }))
        const chat = within(screen.getByRole('dialog', { name: 'Copilot' }))
        await waitFor(() => expect(chat.getByRole('button', { name: 'Review' })).toBeEnabled())
        fireEvent.click(chat.getByRole('button', { name: 'Review' }))
        const fix = (finding: RegExp) => within(chat.getByText(finding).closest('li')!).getByRole('button')
        expect(fix(/^No effects/)).toHaveAccessibleName(/^Suggest: /)
        expect(fix(/^No cost or limits/)).toHaveAccessibleName(/^Suggest: /)

        // The author can settle a finding by hand just as well: the review reads the form.
        fireEvent.click(screen.getAllByRole('button', { name: 'Effects', hidden: true }).find((button) => button.hasAttribute('aria-expanded'))!)
        const effect = screen.getByPlaceholderText(/what it does when it works/i)
        fireEvent.change(effect, { target: { value: 'Points to what was lost' } })
        fireEvent.keyDown(effect, { key: 'Enter' })
        fireEvent.change(screen.getByLabelText('Cost'), { target: { value: 'A small true memory.' } })
        expect(chat.getByText('It has an effect and a limit.')).toBeInTheDocument()

        // A new category opens with a field waiting. Left blank it is not saved: the review says so and opens it.
        fireEvent.click(screen.getByRole('button', { name: 'Legends yours', hidden: true }))
        expect(screen.getByRole('button', { name: 'Legends yours', hidden: true })).toHaveAttribute('aria-expanded', 'false')
        fireEvent.click(fix(/^The category “Legends” has fields left empty/))
        expect(screen.getByRole('button', { name: 'Legends yours', hidden: true })).toHaveAttribute('aria-expanded', 'true')
        expect(mocks.streamAssistantMessage).not.toHaveBeenCalled()
        expect(mocks.createItem).not.toHaveBeenCalled()
    })

    it('saves an item that already exists without a description, with a nudge to add one', async () => {
        mocks.editingItem = { id: 'item-2', name: 'Saint Orven Bell', description: '', effects: [], requirements: [], limitations: [], triggers: [] }
        mocks.getCardDraft.mockResolvedValue({ id: 'item-2', is_draft: false, latest_version_number: 1 })
        mocks.saveCardDraft.mockResolvedValue({ id: 'item-2', is_draft: true, latest_version_number: 1 })
        render(<ItemCreator />)

        expect(screen.getByText(/this card has no description/i)).toBeInTheDocument()
        await waitFor(() => expect(mocks.getCardDraft).toHaveBeenCalled())
        fireEvent.click(screen.getAllByRole('button', { name: /^Save draft$/i })[0])

        await waitFor(() => expect(mocks.saveCardDraft).toHaveBeenCalledTimes(1))
        expect(screen.queryByText(/a description is required/i)).toBeNull()
    })
})

describe('ItemCreator categories', () => {
    const HIDE = 'I do not need this: hide it'

    beforeEach(() => {
        vi.clearAllMocks()
        mocks.isAuthenticated = true
        mocks.editingItem = null
        mocks.createItem.mockResolvedValue({ id: 'item-1', name: 'Moonlit Compass' })
        mocks.loadData.mockResolvedValue(undefined)
        mocks.listAssistantConversations.mockResolvedValue({ conversations: [] })
        mocks.getCardDraft.mockResolvedValue({ id: 'item-2', is_draft: false, latest_version_number: 1 })
    })

    it('hides a recommended category and brings it back from "Add category"', () => {
        render(<ItemCreator />)
        fireEvent.click(screen.getByRole('button', { name: /^start blank$/i }))

        openRow('Story')
        fireEvent.click(screen.getByRole('button', { name: HIDE }))
        expect(screen.queryByRole('button', { name: 'Story' })).toBeNull()
        expect(screen.getByRole('button', { name: 'Add category' })).toHaveFocus()

        openRow('Add category')
        fireEvent.click(screen.getByRole('button', { name: 'Show Story again' }))
        expect(screen.getByRole('button', { name: 'Story' })).toHaveAttribute('aria-expanded', 'true')

        // A category that holds something offers nothing to hide: here, a field of its own.
        fireEvent.change(screen.getByRole('textbox', { name: /^origin/i }), { target: { value: 'Forged from a fallen star' } })
        expect(screen.queryByRole('button', { name: HIDE })).toBeNull()
        fireEvent.click(screen.getByRole('button', { name: 'Story' }))
        expect(screen.getByRole('button', { name: 'Story' })).toHaveAccessibleDescription('1 of 6')
    })

    it("keeps the free traits of a saved item as a category of the author's own and saves them back", async () => {
        mocks.editingItem = {
            id: 'item-2',
            name: 'Saint Orven Bell',
            description: DESCRIPTION,
            effects: ['Silences a room'],
            requirements: [],
            limitations: [],
            triggers: [],
            category: [{ name: 'Traits', description: 'Free-form item traits.', attributes: [{ Material: 'Blackened silver' }] }],
        }
        mocks.saveCardDraft.mockResolvedValue({ id: 'item-2', is_draft: true, latest_version_number: 1 })
        render(<ItemCreator />)
        await waitFor(() => expect(mocks.getCardDraft).toHaveBeenCalled())

        const row = screen.getByRole('button', { name: 'Traits yours' })
        expect(row).toHaveAccessibleDescription('1 of 1')
        fireEvent.click(row)
        fireEvent.click(screen.getByRole('button', { name: 'Add field' }))
        fireEvent.change(screen.getByLabelText('Field name 2'), { target: { value: 'Weight' } })
        fireEvent.change(screen.getByLabelText('What it says 2'), { target: { value: 'Heavier than it looks' } })
        fireEvent.click(screen.getAllByRole('button', { name: /^Save draft$/i })[0])

        await waitFor(() => expect(mocks.saveCardDraft).toHaveBeenCalledTimes(1))
        expect(mocks.saveCardDraft.mock.calls[0][2].category).toEqual([
            { name: 'Traits', description: 'Free-form item traits.', attributes: [{ Material: 'Blackened silver' }, { Weight: 'Heavier than it looks' }] },
        ])
    })
})

describe('ItemCreator lists in Spanish', () => {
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
        mocks.isAuthenticated = true
        mocks.editingItem = null
        mocks.createItem.mockResolvedValue({ id: 'item-1', name: 'Campana de San Orven' })
        mocks.getCardDraft.mockResolvedValue({ id: 'item-1', is_draft: false, latest_version_number: 1 })
        mocks.saveCardDraft.mockResolvedValue({ id: 'item-1', is_draft: true, latest_version_number: 1 })
        mocks.loadData.mockResolvedValue(undefined)
        mocks.listAssistantConversations.mockResolvedValue({ conversations: [] })
        await i18n.changeLanguage('es')
    })

    afterEach(async () => {
        await act(async () => { await i18n.changeLanguage('en') })
    })

    it('saves the names the author picks from the lists, and opens with them again', async () => {
        const first = render(<ItemCreator />)
        fireEvent.click(screen.getByRole('button', { name: 'Empezar en blanco' }))
        fireEvent.change(screen.getByRole('textbox', { name: /^Nombre/ }), { target: { value: 'Campana de San Orven' } })
        fireEvent.change(screen.getByRole('textbox', { name: /^Descripción/ }), { target: { value: DESCRIPTION } })
        pick(/^Tipo/, /^Reliquia/)
        // "Poco común" is another option: a name is never read as part of a longer one.
        pick(/^Rareza/, /^Común/)
        openRow('Paradero')
        fireEvent.click(screen.getByRole('button', { name: 'Agregar Estado' }))
        pick(/^Estado/, /^Bajo llave/)
        fireEvent.click(screen.getByRole('button', { name: 'Crear objeto' }))

        await waitFor(() => expect(mocks.createItem).toHaveBeenCalledOnce())
        const saved = mocks.createItem.mock.calls[0][0]
        expect(saved).toMatchObject({ type: 'Reliquia', rarity: 'Común' })
        // What a guided field is filed under never follows the language; what it says does.
        expect(saved.category).toEqual([expect.objectContaining({ name: 'Whereabouts', attributes: [{ Condition: 'Bajo llave' }] })])

        first.unmount()
        mocks.editingItem = { ...saved, id: 'item-1' }
        render(<ItemCreator />)
        await waitFor(() => expect(mocks.getCardDraft).toHaveBeenCalled())
        openRow('Paradero')
        expect(field(/^Tipo/)).toHaveValue('Reliquia')
        expect(field(/^Rareza/)).toHaveValue('Común')
        expect(field(/^Estado/)).toHaveValue('Bajo llave')
        expect(chosenIn(/^Rareza/)).toMatch(/^Común/)
    })

    it.each([
        // The lists know the English names of their options, so they say which one the card has.
        ['the English names of the options', { type: 'Armor / Worn', rarity: 'Cursed', condition: 'Hidden' }, { type: /^Armadura o prenda/, rarity: /^Maldito/, condition: /^Escondido/ }],
        ['words of its author', { type: 'Campana votiva', rarity: 'solo hay tres', condition: 'Rajada' }, { type: /^$/, rarity: /^$/, condition: /^$/ }],
    ])('opens a saved item with %s as it is, and saves it back the same', async (_what, saved, chosen) => {
        const whereabouts = { name: 'Whereabouts', attributes: [{ Condition: saved.condition }] }
        mocks.editingItem = {
            id: 'item-1', name: 'Saint Orven Bell', type: saved.type, rarity: saved.rarity, description: DESCRIPTION,
            effects: [], requirements: [], limitations: [], triggers: [], category: [whereabouts],
        }
        render(<ItemCreator />)
        await waitFor(() => expect(mocks.getCardDraft).toHaveBeenCalled())
        openRow('Paradero')

        expect(chosenIn(/^Tipo/)).toMatch(chosen.type)
        expect(chosenIn(/^Rareza/)).toMatch(chosen.rarity)
        expect(chosenIn(/^Estado/)).toMatch(chosen.condition)
        expect(field(/^Tipo/)).toHaveValue(saved.type)
        expect(field(/^Rareza/)).toHaveValue(saved.rarity)
        expect(field(/^Estado/)).toHaveValue(saved.condition)

        fireEvent.click(screen.getAllByRole('button', { name: 'Guardar borrador' })[0])
        await waitFor(() => expect(mocks.saveCardDraft).toHaveBeenCalledOnce())
        expect(mocks.saveCardDraft.mock.calls[0][2]).toMatchObject({ type: saved.type, rarity: saved.rarity, category: [whereabouts] })
    })
})
