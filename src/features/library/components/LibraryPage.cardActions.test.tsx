/**
 * Owned-card actions (`useGalleryCardActions`) as a user reaches them today: on
 * the cards of the Library's mixed feed. Persona resolution and the persona
 * picker read `useData().characters`, so every test sets that list and the
 * feed from the same fixtures.
 */
import { setAllTestFeatureFlags } from '@/shared/hooks/testing/featureFlagTestUtils'
import { act, fireEvent, render, screen, waitFor, within } from '@testing-library/react'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import {
    createWorkspaceTestState,
    TEST_WORKSPACE_ID,
    WorkspaceTestProvider,
    type WorkspaceTestState,
} from '@/shared/hooks/testing/workspaceTestUtils'

const nav = vi.hoisted(() => ({
    hash: '',
    setPage: vi.fn(),
    replaceHash: vi.fn(),
    goBack: vi.fn(),
    navigate: vi.fn(async () => 'navigated'),
}))

const data = vi.hoisted(() => ({
    characters: [] as Array<Record<string, unknown>>,
    worlds: [] as unknown[],
    items: [] as unknown[],
    templateAdventures: [] as unknown[],
    setCharacters: vi.fn(),
    setWorlds: vi.fn(),
    setItems: vi.fn(),
    setTemplateAdventures: vi.fn(),
    setEditingCharacter: vi.fn(),
    setEditingWorld: vi.fn(),
    setEditingItem: vi.fn(),
    setEditingTemplate: vi.fn(),
    editCharacter: vi.fn(),
    deleteCharacter: vi.fn(),
    setDefaultPersona: vi.fn(),
    startCharacterChat: vi.fn(),
    startCharacterGroupChat: vi.fn(),
    resumeCharacterChat: vi.fn(),
    editWorld: vi.fn(),
    deleteWorld: vi.fn(),
    editItem: vi.fn(),
    deleteItem: vi.fn(),
    editTemplate: vi.fn(),
    startTemplate: vi.fn(),
    deleteTemplateById: vi.fn(),
    createStory: vi.fn(),
    loadData: vi.fn(),
    ensurePlayCatalog: vi.fn(),
}))

const openLoginModal = vi.hoisted(() => vi.fn())

// GalleryCard deep-imports the playlist hook (not the barrel), so it gets its own mock.
vi.mock('@/app/hooks/usePlaylist', () => ({
    usePlaylist: () => ({ currentTrack: null, isPlaying: false, playNow: vi.fn(), enqueue: vi.fn(), isQueued: () => false }),
}))
vi.mock('@/app/hooks', () => ({
    useAuth: () => ({ isAuthenticated: true, openLoginModal, userHash: 'u_test' }),
    useNavigation: () => ({
        currentPage: 'library',
        currentHash: nav.hash,
        previousPage: undefined,
        setPage: nav.setPage,
        replaceHash: nav.replaceHash,
        goBack: nav.goBack,
    }),
    useData: () => data,
}))
vi.mock('@/features/workspaces/useNavigationCoordinator', () => ({
    useNavigationCoordinator: () => ({
        navigate: nav.navigate,
        switchingTo: null,
        switchFailure: null,
        dismissSwitchFailure: () => {},
        routeStatus: 'ready',
    }),
}))
vi.mock('@/infrastructure/api', async (importOriginal) => {
    const actual = await importOriginal<typeof import('@/infrastructure/api')>()
    const apiService = {
        listLibraryCards: vi.fn(),
        listCollections: vi.fn(),
        createCollection: vi.fn(),
        updateCollection: vi.fn(),
        deleteCollection: vi.fn(),
        setCollectionMembers: vi.fn(),
        getCharacter: vi.fn(),
        getWorld: vi.fn(),
        getItem: vi.fn(),
        getAdventureTemplate: vi.fn(),
        listCardVersions: vi.fn(),
        getCardUsage: vi.fn(),
        exportCardImage: vi.fn(),
        createCardShareLink: vi.fn(),
        publishCard: vi.fn(),
        unpublishCard: vi.fn(),
        duplicateCard: vi.fn(),
        cloneCard: vi.fn(),
        // useStartCall's shared capabilities read; an undefined result reads as available.
        getVoiceCapabilities: vi.fn(),
        withWorkspace: vi.fn(),
    }
    apiService.withWorkspace.mockImplementation(() => apiService)
    return { ...actual, apiService, resolveMediaUrl: (url?: string | null) => url ?? undefined, isProtectedMediaUrl: () => false }
})

import { apiService, type ApiService, WorkspaceApiError } from '@/infrastructure/api'
import { CreationOriginProvider } from '../creationOrigin'
import { forgetLibraryCards } from '../hooks/useLibraryCards'
import { forgetLibraryCollections } from '../hooks/useLibraryCollections'
import { takeLibraryReturn } from '../libraryReturn'
import { LibraryPage } from './LibraryPage'

const api = vi.mocked(apiService)
const ROOT = `#/library?workspace=${TEST_WORKSPACE_ID}`
const CALLS_UNAVAILABLE = 'Voice calls are unavailable right now. Try again later.'

const originalCreateObjectURL = URL.createObjectURL
const originalRevokeObjectURL = URL.revokeObjectURL
const originalClipboard = navigator.clipboard
const originalScrollIntoView = Element.prototype.scrollIntoView

const LYRA = { id: 'c1', name: 'Lyra', race: 'Half-elf', role: 'character', triggers: ['bard', 'song'] }
const DORN = { id: 'c2', name: 'Dorn', race: 'Dwarf', role: 'character', triggers: [] }
const ARIA = {
    id: 'p1',
    name: 'Aria',
    race: 'Human',
    description: 'A steady traveler.',
    role: 'persona',
    is_default_persona: true,
    triggers: ['traveler'],
}
const WORLD = {
    id: 'w1',
    name: 'Eldoria',
    category: [{ name: 'Setting', attributes: [{ 'Place type': 'kingdom' }] }],
    type: 'high fantasy',
    triggers: ['castle'],
}
const ITEM = { id: 'i1', name: 'Moonlit Compass', type: 'relic', rarity: 'rare', description: 'Finds safe roads.', triggers: ['compass'] }
const ADVENTURE = { id: 't1', name: 'Ring Quest', description: 'Destroy the ring', triggers: ['ring'] }

const OTHER_CARDS = [
    { card_type: 'world', card: WORLD },
    { card_type: 'item', card: ITEM },
    { card_type: 'adventure_template', card: ADVENTURE },
]

/** A `GET /workspaces/{id}/cards` page (loose fixtures: only the fields the cards render). */
function page(items: unknown[], total = items.length, offset = 0) {
    return { items, total, limit: 24, offset } as unknown as Awaited<ReturnType<typeof apiService.listLibraryCards>>
}

/**
 * The workspace's characters and personas, both in the Library feed (in this
 * order, before `others`) and in `useData().characters`.
 */
function library(characters: Array<Record<string, unknown>>, others: unknown[] = []) {
    data.characters = characters
    api.listLibraryCards.mockResolvedValue(page([...characters.map((card) => ({ card_type: 'character', card })), ...others]))
}

function mockDownload(expectedFilename: string) {
    const createObjectURL = vi.fn(() => 'blob:card-export')
    const revokeObjectURL = vi.fn()
    Object.defineProperty(URL, 'createObjectURL', {
        configurable: true,
        writable: true,
        value: createObjectURL,
    })
    Object.defineProperty(URL, 'revokeObjectURL', {
        configurable: true,
        writable: true,
        value: revokeObjectURL,
    })
    const click = vi.spyOn(HTMLAnchorElement.prototype, 'click').mockImplementation(function (
        this: HTMLAnchorElement,
    ) {
        expect(this.getAttribute('download')).toBe(expectedFilename)
        expect(this.getAttribute('href')).toBe('blob:card-export')
    })

    return { click, revokeObjectURL }
}

let workspace: WorkspaceTestState

function renderLibrary() {
    nav.hash = ROOT
    return render(
        <WorkspaceTestProvider state={workspace}>
            <CreationOriginProvider>
                <LibraryPage />
            </CreationOriginProvider>
        </WorkspaceTestProvider>,
    )
}

// ticket separates the card's primary button from its menu and footer controls.
function cardNamed(title: string): HTMLElement {
    return screen.getByRole('article', { name: title })
}

function editButton(title: string): HTMLElement {
    return within(cardNamed(title)).getByRole('button', { name: `Edit ${title}` })
}

/** Clicks a menu trigger and returns the menu it controls. */
function openMenu(trigger: HTMLElement): HTMLElement {
    fireEvent.click(trigger)
    const menuId = trigger.getAttribute('aria-controls')
    const menu = menuId ? document.getElementById(menuId) : null
    if (!menu) throw new Error('The menu did not open')
    return menu
}

describe('LibraryPage card actions', () => {
    beforeEach(() => {
        vi.clearAllMocks()
        setAllTestFeatureFlags(true)
        if (!globalThis.IntersectionObserver) {
            vi.stubGlobal('IntersectionObserver', class IntersectionObserver {
                observe() {}
                unobserve() {}
                disconnect() {}
            })
        }
        api.withWorkspace.mockImplementation(() => apiService)
        forgetLibraryCards(TEST_WORKSPACE_ID)
        forgetLibraryCollections(TEST_WORKSPACE_ID)
        takeLibraryReturn(TEST_WORKSPACE_ID)
        api.listCollections.mockResolvedValue({ items: [] })
        api.getVoiceCapabilities.mockReset()
        api.exportCardImage.mockResolvedValue(new Blob(['png'], { type: 'image/png' }))
        api.createCardShareLink.mockResolvedValue({
            share_token: 'share-token-1',
            share_url: 'http://localhost/cards/shared/share-token-1',
            resource: {
                card_type: 'character',
                card: LYRA,
                visibility: { share_link: true },
                original_card_id: 'c1',
            },
        })
        api.publishCard.mockResolvedValue({
            card_type: 'character',
            card: LYRA,
            visibility: { public: true },
            original_card_id: 'c1',
        })
        api.unpublishCard.mockResolvedValue({
            card_type: 'character',
            card: LYRA,
            visibility: { public: false },
            original_card_id: 'c1',
        })
        api.cloneCard.mockResolvedValue({
            card_type: 'character',
            card: LYRA,
            source_access: 'public',
            original_card_id: 'c1',
        })
        api.duplicateCard.mockResolvedValue({
            card_type: 'character',
            card: { ...LYRA, id: 'c-copy', name: 'Lyra Copy' },
            cloned_from: LYRA,
            source_access: 'owner',
            original_card_id: 'c1',
        })
        data.deleteCharacter.mockResolvedValue(undefined)
        data.setDefaultPersona.mockResolvedValue(undefined)
        data.deleteItem.mockResolvedValue(undefined)
        data.startCharacterChat.mockResolvedValue(undefined)
        data.startCharacterGroupChat.mockResolvedValue(undefined)
        data.startTemplate.mockResolvedValue(undefined)
        data.deleteTemplateById.mockResolvedValue(undefined)
        data.loadData.mockResolvedValue(undefined)
        data.ensurePlayCatalog.mockResolvedValue(undefined)
        library([LYRA, DORN, ARIA], OTHER_CARDS)
        workspace = createWorkspaceTestState({ api: apiService as unknown as ApiService })
        Element.prototype.scrollIntoView = vi.fn()
    })

    afterEach(() => {
        vi.restoreAllMocks()
        Object.defineProperty(URL, 'createObjectURL', {
            configurable: true,
            writable: true,
            value: originalCreateObjectURL,
        })
        Object.defineProperty(URL, 'revokeObjectURL', {
            configurable: true,
            writable: true,
            value: originalRevokeObjectURL,
        })
        Object.defineProperty(navigator, 'clipboard', {
            configurable: true,
            value: originalClipboard,
        })
        Element.prototype.scrollIntoView = originalScrollIntoView
        vi.unstubAllEnvs()
    })

    it('disables the Call actions with the Calls page copy while calls are switched off', async () => {
        api.getVoiceCapabilities.mockResolvedValue({
            providers: [],
            consent_version_required: 'voice-v2',
            status: { narration_available: true, calls_available: false, auto_narration_paused: false },
        })
        renderLibrary()

        await screen.findByText('Lyra')
        await waitFor(() => expect(screen.getAllByRole('button', { name: 'Call' })[0]).toBeDisabled())
        const calls = screen.getAllByRole('button', { name: 'Call' })
        // Lyra and Dorn: one footer Call per character card.
        expect(calls).toHaveLength(2)
        for (const call of calls) {
            expect(call).toBeDisabled()
            expect(call).toHaveAttribute('title', CALLS_UNAVAILABLE)
            expect(call).toHaveAccessibleDescription(CALLS_UNAVAILABLE)
        }
        // Chat stays available.
        expect(screen.getAllByRole('button', { name: 'New chat' })[0]).toBeEnabled()

        fireEvent.contextMenu(editButton('Lyra'), { clientX: 120, clientY: 140 })
        const menu = await screen.findByTestId('card-context-menu')
        // The menu cannot carry the reason, so it leaves Call out; the footer Call keeps the copy.
        expect(within(menu).queryByRole('menuitem', { name: 'Call' })).not.toBeInTheDocument()
        expect(within(menu).getByRole('menuitem', { name: 'New chat' })).toBeEnabled()
    })

    it('keeps the Call actions enabled when capabilities carry no status (fail open)', async () => {
        api.getVoiceCapabilities.mockResolvedValue({} as never)
        renderLibrary()

        await screen.findByText('Lyra')
        await waitFor(() => expect(api.getVoiceCapabilities).toHaveBeenCalled())
        const calls = screen.getAllByRole('button', { name: 'Call' })
        expect(calls.length).toBeGreaterThan(0)
        for (const call of calls) {
            expect(call).toBeEnabled()
            expect(call).not.toHaveAttribute('title')
            expect(call).not.toHaveAttribute('aria-describedby')
        }
        fireEvent.contextMenu(editButton('Lyra'), { clientX: 120, clientY: 140 })
        const menu = await screen.findByTestId('card-context-menu')
        expect(within(menu).getByRole('menuitem', { name: 'Call' })).toBeEnabled()
    })

    it('sets a non-default persona as the default from its options menu', async () => {
        library([
            { id: 'p1', name: 'Aria', race: 'Human', role: 'persona', is_default_persona: true },
            { id: 'p2', name: 'Bryn', race: 'Gnome', role: 'persona', is_default_persona: false },
        ])
        renderLibrary()
        await screen.findByText('Bryn')

        // The default persona (Aria) offers no "set default" action.
        const ariaMenu = openMenu(within(cardNamed('Aria')).getByTestId('card-options-button'))
        expect(within(ariaMenu).getByRole('menuitem', { name: 'Edit' })).toBeInTheDocument()
        expect(screen.queryByRole('menuitem', { name: 'Set as default persona' })).not.toBeInTheDocument()

        // A non-default persona (Bryn) is promoted in one click (no draft, no confirm).
        const brynMenu = openMenu(within(cardNamed('Bryn')).getByTestId('card-options-button'))
        fireEvent.click(within(brynMenu).getByRole('menuitem', { name: 'Set as default persona' }))

        await waitFor(() => expect(data.setDefaultPersona).toHaveBeenCalledWith(expect.objectContaining({ id: 'p2' })))
    })

    it('confirms before setting a persona with a pending draft as default', async () => {
        library([
            { id: 'p1', name: 'Aria', race: 'Human', role: 'persona', is_default_persona: true },
            { id: 'p2', name: 'Bryn', race: 'Gnome', role: 'persona', is_default_persona: false, has_draft: true },
        ])
        renderLibrary()
        await screen.findByText('Bryn')

        const brynMenu = openMenu(within(cardNamed('Bryn')).getByTestId('card-options-button'))
        fireEvent.click(within(brynMenu).getByRole('menuitem', { name: 'Set as default persona' }))

        // A pending draft would be discarded on publish, so we confirm first.
        const dialog = await screen.findByRole('dialog')
        expect(data.setDefaultPersona).not.toHaveBeenCalled()
        fireEvent.click(within(dialog).getByRole('button', { name: 'Publish and set default' }))

        await waitFor(() => expect(data.setDefaultPersona).toHaveBeenCalledWith(expect.objectContaining({ id: 'p2' })))
    })

    it('navigates to the editor when a character card is activated', async () => {
        renderLibrary()
        await screen.findByText('Lyra')

        fireEvent.click(editButton('Lyra'))

        expect(data.editCharacter).toHaveBeenCalledWith(expect.objectContaining({ id: 'c1' }))
        // The card id is stamped into the URL so a refresh restores the editor.
        expect(nav.setPage).toHaveBeenCalledWith('character', { hash: '#/character?card=c1' })
    })

    it('deletes via the options menu through the confirm dialog and removes the card', async () => {
        renderLibrary()
        await screen.findByText('Lyra')

        const menu = openMenu(within(cardNamed('Lyra')).getByTestId('card-options-button'))
        fireEvent.click(within(menu).getByRole('menuitem', { name: 'Delete' }))

        const dialog = await screen.findByRole('dialog')
        expect(data.deleteCharacter).not.toHaveBeenCalled()
        fireEvent.click(within(dialog).getByRole('button', { name: 'Delete' }))

        await waitFor(() => expect(data.deleteCharacter).toHaveBeenCalledWith('c1'))
        await waitFor(() => expect(screen.queryByText('Lyra')).not.toBeInTheDocument())
        expect(screen.getByText('Dorn')).toBeInTheDocument()
    })

    it('exports a character card image from the share menu', async () => {
        const { click, revokeObjectURL } = mockDownload('Lyra.png')
        renderLibrary()
        await screen.findByText('Lyra')

        const menu = openMenu(within(cardNamed('Lyra')).getByTestId('card-share-button'))
        fireEvent.click(within(menu).getByRole('menuitem', { name: 'Download PNG' }))

        await waitFor(() => expect(api.exportCardImage).toHaveBeenCalledWith('character', 'c1'))
        await waitFor(() => expect(click).toHaveBeenCalledTimes(1))
        // The filename/href checks inside the click stub held (a throw there would be swallowed by the export's catch).
        expect(click).toHaveReturned()
        expect(revokeObjectURL).toHaveBeenCalledWith('blob:card-export')
    })

    it('exports a world card image from the share menu', async () => {
        const { click } = mockDownload('Eldoria.png')
        renderLibrary()
        await screen.findByText('Eldoria')

        const menu = openMenu(within(cardNamed('Eldoria')).getByTestId('card-share-button'))
        fireEvent.click(within(menu).getByRole('menuitem', { name: 'Download PNG' }))

        await waitFor(() => expect(api.exportCardImage).toHaveBeenCalledWith('world', 'w1'))
        await waitFor(() => expect(click).toHaveBeenCalledTimes(1))
        expect(click).toHaveReturned()
    })

    it('exports an item card image from the share menu', async () => {
        // safeFilename collapses whitespace to hyphens.
        const { click } = mockDownload('Moonlit-Compass.png')
        renderLibrary()
        await screen.findByText('Moonlit Compass')

        const menu = openMenu(within(cardNamed('Moonlit Compass')).getByTestId('card-share-button'))
        fireEvent.click(within(menu).getByRole('menuitem', { name: 'Download PNG' }))

        await waitFor(() => expect(api.exportCardImage).toHaveBeenCalledWith('item', 'i1'))
        await waitFor(() => expect(click).toHaveBeenCalledTimes(1))
        expect(click).toHaveReturned()
    })

    it('exports an adventure card image from the share menu', async () => {
        const { click } = mockDownload('Ring-Quest.png')
        renderLibrary()
        await screen.findByText('Ring Quest')

        const menu = openMenu(within(cardNamed('Ring Quest')).getByTestId('card-share-button'))
        fireEvent.click(within(menu).getByRole('menuitem', { name: 'Download PNG' }))

        await waitFor(() => expect(api.exportCardImage).toHaveBeenCalledWith('adventure_template', 't1'))
        await waitFor(() => expect(click).toHaveBeenCalledTimes(1))
        expect(click).toHaveReturned()
    })

    it('copies an unlisted share link from the share menu', async () => {
        const writeText = vi.fn().mockResolvedValue(undefined)
        Object.defineProperty(navigator, 'clipboard', {
            configurable: true,
            value: { writeText },
        })
        renderLibrary()
        await screen.findByText('Lyra')

        const menu = openMenu(within(cardNamed('Lyra')).getByTestId('card-share-button'))
        fireEvent.click(within(menu).getByRole('menuitem', { name: 'Copy unlisted link' }))

        await waitFor(() => expect(api.createCardShareLink).toHaveBeenCalledWith('character', 'c1'))
        await waitFor(() => expect(writeText).toHaveBeenCalledWith(expect.stringContaining('#/shared/share-token-1')))
        const toast = await screen.findByRole('status', { name: 'Unlisted link copied' })
        expect(within(toast).getByText('"Lyra" is accessible only through this link.')).toBeInTheDocument()
        expect(screen.queryByRole('button', { name: 'Dismiss' })).not.toBeInTheDocument()
    })

    it('opens the custom context menu without firing the primary card action', async () => {
        renderLibrary()
        await screen.findByText('Lyra')

        fireEvent.contextMenu(editButton('Lyra'), { clientX: 120, clientY: 140 })

        const menu = await screen.findByTestId('card-context-menu')
        expect(within(menu).getByRole('menuitem', { name: 'Copy unlisted link' })).toBeInTheDocument()
        expect(within(menu).getByRole('menuitem', { name: 'Share as public' })).toBeInTheDocument()
        expect(within(menu).getByRole('menuitem', { name: 'Download PNG' })).toBeInTheDocument()
        expect(within(menu).getByRole('menuitem', { name: 'Write' })).toBeInTheDocument()
        expect(within(menu).getByRole('menuitem', { name: 'New chat' })).toBeInTheDocument()
        expect(within(menu).getByRole('menuitem', { name: 'Edit' })).toBeInTheDocument()
        expect(within(menu).getByRole('menuitem', { name: 'Duplicate' })).toBeInTheDocument()
        expect(within(menu).getByRole('menuitem', { name: 'Delete' })).toBeInTheDocument()
        expect(data.editCharacter).not.toHaveBeenCalled()
    })

    it('duplicates an owned card and prepends the clone without version metadata', async () => {
        library([{ ...LYRA, latest_version_number: 3 }, DORN, ARIA], OTHER_CARDS)
        api.duplicateCard.mockResolvedValue({
            card_type: 'character',
            card: {
                ...LYRA,
                id: 'c-copy',
                image_url: '/images/assets/copied-image',
                theme_song_url: '/theme-songs/assets/copied-theme.mp3',
                latest_version_id: null,
                latest_version_number: 0,
            },
            cloned_from: LYRA,
            source_access: 'owner',
            original_card_id: 'c1',
        })
        renderLibrary()
        await screen.findByText('Lyra')
        // The source shows its version marker; the copy must not inherit it.
        expect(within(cardNamed('Lyra')).getByText('v3')).toBeInTheDocument()

        fireEvent.contextMenu(editButton('Lyra'), { clientX: 120, clientY: 140 })
        fireEvent.click(within(await screen.findByTestId('card-context-menu')).getByRole('menuitem', { name: 'Duplicate' }))

        await waitFor(() => expect(api.duplicateCard).toHaveBeenCalledWith('character', 'c1'))
        expect(await screen.findByRole('status', { name: 'Card duplicated' })).toBeInTheDocument()
        // The API keeps the source title. Only the original has a published version.
        const cards = screen.getAllByRole('article')
        expect(cards[0]).toHaveAccessibleName('Lyra')
        expect(within(cards[0]).queryByText('v3')).not.toBeInTheDocument()
        expect(cards[1]).toHaveAccessibleName('Lyra')
        expect(within(cards[1]).getByText('v3')).toBeInTheDocument()
        expect(data.setCharacters).toHaveBeenCalledWith([
            expect.objectContaining({
                id: 'c-copy',
                image_url: '/images/assets/copied-image',
                theme_song_url: '/theme-songs/assets/copied-theme.mp3',
                latest_version_number: 0,
            }),
            ...data.characters,
        ])
    })

    it('reports the failed duplicate and keeps the list when another tab archives the workspace', async () => {
        api.duplicateCard.mockRejectedValueOnce(new WorkspaceApiError(409, 'WORKSPACE_ARCHIVED', { code: 'WORKSPACE_ARCHIVED' }))
        renderLibrary()
        await screen.findByText('Lyra')
        const cardCount = screen.getAllByRole('article').length

        fireEvent.contextMenu(editButton('Lyra'), { clientX: 120, clientY: 140 })
        fireEvent.click(within(await screen.findByTestId('card-context-menu')).getByRole('menuitem', { name: 'Duplicate' }))

        await waitFor(() => expect(api.duplicateCard).toHaveBeenCalledWith('character', 'c1'))
        const alert = await screen.findByRole('alert', { name: 'Could not duplicate card' })
        expect(alert).toHaveTextContent('WORKSPACE_ARCHIVED')
        expect(screen.getAllByRole('article', { name: 'Lyra' })).toHaveLength(1)
        expect(screen.getAllByRole('article')).toHaveLength(cardCount)
        expect(data.setCharacters).not.toHaveBeenCalled()
    })

    it('opens the context menu from the keyboard and restores focus on Escape', async () => {
        renderLibrary()
        await screen.findByText('Lyra')
        const primary = editButton('Lyra')
        primary.focus()

        fireEvent.keyDown(primary, { key: 'ContextMenu' })
        expect(await screen.findByTestId('card-context-menu')).toBeInTheDocument()

        fireEvent.keyDown(document, { key: 'Escape' })

        await waitFor(() => expect(screen.queryByTestId('card-context-menu')).not.toBeInTheDocument())
        expect(primary).toHaveFocus()
    })

    it('opens the item editor when an item card is activated', async () => {
        renderLibrary()
        await screen.findByText('Moonlit Compass')

        fireEvent.click(editButton('Moonlit Compass'))

        expect(data.editItem).toHaveBeenCalledWith(expect.objectContaining({ id: 'i1' }))
        expect(nav.setPage).toHaveBeenCalledWith('item', { hash: '#/item?card=i1' })
    })

    it('opens the adventure editor on its template from the options menu', async () => {
        renderLibrary()
        await screen.findByText('Ring Quest')

        const menu = openMenu(within(cardNamed('Ring Quest')).getByTestId('card-options-button'))
        fireEvent.click(within(menu).getByRole('menuitem', { name: 'Edit' }))

        expect(data.editTemplate).toHaveBeenCalledWith(expect.objectContaining({ id: 't1' }))
        // The template id is in the URL, so a refresh or a version link reopens this template.
        expect(nav.setPage).toHaveBeenCalledWith('adventure', { hash: '#/adventure?card=t1' })
    })

    it('shows an adventure’s version history and hands its pending draft to the editor', async () => {
        library([LYRA, DORN, ARIA], [
            { card_type: 'adventure_template', card: { ...ADVENTURE, latest_version_id: 'v-2', latest_version_number: 2, has_draft: true } },
        ])
        api.listCardVersions.mockResolvedValue({
            card_id: 't1', latest_version_id: 'v-2', latest_version_number: 2,
            versions: [
                { version_id: 'v-2', version_number: 2, label: 'Darker ending', created_at: '2026-12-01T10:00:00Z' },
                { version_id: 'v-1', version_number: 1, label: null, created_at: '2026-11-01T10:00:00Z' },
            ],
        })
        api.getCardUsage.mockResolvedValue({ sessions: 3, stories: 0 })
        renderLibrary()
        await screen.findByText('Ring Quest')

        const menu = openMenu(within(cardNamed('Ring Quest')).getByTestId('card-options-button'))
        fireEvent.click(within(menu).getByRole('menuitem', { name: 'Version history' }))

        const drawer = await screen.findByRole('dialog')
        expect(await within(drawer).findByText('Darker ending')).toBeInTheDocument()
        expect(api.listCardVersions).toHaveBeenCalledWith('adventure_template', 't1')
        expect(within(drawer).getByText('Unpublished changes')).toBeInTheDocument()
        fireEvent.click(within(drawer).getByRole('button', { name: 'Edit to publish changes' }))

        expect(data.editTemplate).toHaveBeenCalledWith(expect.objectContaining({ id: 't1' }))
        expect(nav.setPage).toHaveBeenCalledWith('adventure', { hash: '#/adventure?card=t1' })
    })

    it('marks worlds, items and adventures with unpublished edits as drafts beside their version', async () => {
        const revision = { latest_version_id: 'v-4', latest_version_number: 4, has_draft: true }
        library([LYRA], [
            { card_type: 'world', card: { ...WORLD, ...revision } },
            { card_type: 'item', card: { ...ITEM, ...revision } },
            { card_type: 'adventure_template', card: { ...ADVENTURE, ...revision } },
        ])
        renderLibrary()
        await screen.findByText('Ring Quest')

        for (const title of ['Eldoria', 'Moonlit Compass', 'Ring Quest']) {
            const card = within(cardNamed(title))
            expect(card.getByText('Draft')).toBeInTheDocument()
            expect(card.getByText('v4')).toBeInTheDocument()
        }
        expect(within(cardNamed('Lyra')).queryByText('Draft')).not.toBeInTheDocument()
    })

    it('begins an adventure when an adventure card is activated', async () => {
        renderLibrary()
        await screen.findByText('Ring Quest')

        fireEvent.click(screen.getByRole('button', { name: 'Begin adventure: Ring Quest' }))
        const dialog = await screen.findByRole('dialog')
        fireEvent.click(within(dialog).getByRole('button', { name: 'Begin adventure' }))

        expect(data.startTemplate).toHaveBeenCalledWith(
            expect.objectContaining({ id: 't1' }),
            expect.objectContaining({ id: 'p1' }),
        )
        await waitFor(() => expect(nav.setPage).toHaveBeenCalledWith('interaction'))
    })

    it('keeps the persona picker open and reports an adventure start failure', async () => {
        data.startTemplate.mockRejectedValueOnce(new Error('Session service down'))
        renderLibrary()
        await screen.findByText('Ring Quest')

        fireEvent.click(screen.getByRole('button', { name: 'Begin adventure: Ring Quest' }))
        const dialog = await screen.findByRole('dialog')
        fireEvent.click(within(dialog).getByRole('button', { name: 'Begin adventure' }))

        expect(await within(dialog).findByRole('alert')).toHaveTextContent('Session service down')
        expect(screen.getByRole('dialog')).toBeInTheDocument()
        expect(nav.setPage).not.toHaveBeenCalledWith('interaction')
    })

    it('starts a new character chat with the default persona', async () => {
        renderLibrary()
        await screen.findByText('Lyra')

        fireEvent.click(within(cardNamed('Lyra')).getByRole('button', { name: 'New chat' }))

        await waitFor(() => expect(data.startCharacterChat).toHaveBeenCalledWith(
            expect.objectContaining({ id: 'c1' }),
            expect.objectContaining({ id: 'p1' }),
        ))
        expect(screen.queryByRole('dialog')).not.toBeInTheDocument()
        await waitFor(() => expect(nav.setPage).toHaveBeenCalledWith('character-chat'))
    })

    it('opens the persona creator instead of starting an invalid chat when there is no persona', async () => {
        library([{ id: 'c1', name: 'Lyra', race: 'Half-elf', role: 'character' }])
        renderLibrary()
        await screen.findByText('Lyra')

        fireEvent.click(within(cardNamed('Lyra')).getByRole('button', { name: 'New chat' }))
        expect(data.startCharacterChat).not.toHaveBeenCalled()
        fireEvent.click(await screen.findByRole('button', { name: 'Create persona' }))

        expect(data.setEditingCharacter).toHaveBeenCalledWith(null)
        expect(nav.setPage).toHaveBeenCalledWith('character', { hash: '#/character?role=persona' })
    })

    it('reads the personas again when the picker opens, so one saved from another client starts the chat', async () => {
        library([{ id: 'c1', name: 'Lyra', race: 'Half-elf', role: 'character' }])
        // This tab read its list before a connected app saved the persona.
        let arrive = () => {}
        data.ensurePlayCatalog.mockImplementation(() => new Promise<void>((resolve) => {
            arrive = () => {
                data.characters = [...data.characters, { id: 'p9', name: 'Teo', race: 'Human', role: 'persona' }]
                resolve()
            }
        }))
        renderLibrary()
        await screen.findByText('Lyra')

        fireEvent.click(within(cardNamed('Lyra')).getByRole('button', { name: 'New chat' }))
        const dialog = await screen.findByRole('dialog', { name: 'Choose your persona' })
        expect(data.ensurePlayCatalog).toHaveBeenCalledWith('characters', { fresh: true })
        // Until that read settles the picker neither reports none nor offers to create another.
        expect(within(dialog).getByRole('status')).toHaveTextContent('Loading personas…')
        expect(within(dialog).queryByRole('button', { name: 'Create persona' })).not.toBeInTheDocument()

        await act(async () => { arrive() })
        fireEvent.click(within(dialog).getByRole('button', { name: 'Start chat' }))
        expect(data.startCharacterChat).toHaveBeenCalledWith(
            expect.objectContaining({ id: 'c1' }),
            expect.objectContaining({ id: 'p9' }),
        )
    })

    it('starts a new character chat with the card-specific default persona before the global default', async () => {
        library([
            { id: 'c1', name: 'Lyra', race: 'Half-elf', role: 'character', default_persona_id: 'p2' },
            { id: 'p1', name: 'Aria', race: 'Human', description: 'A steady traveler.', role: 'persona', is_default_persona: true },
            { id: 'p2', name: 'Sera', race: 'Elf', role: 'persona', is_default_persona: false },
        ])
        renderLibrary()
        await screen.findByText('Lyra')

        fireEvent.click(within(cardNamed('Lyra')).getByRole('button', { name: 'New chat' }))

        await waitFor(() => expect(data.startCharacterChat).toHaveBeenCalledWith(
            expect.objectContaining({ id: 'c1' }),
            expect.objectContaining({ id: 'p2' }),
        ))
        expect(screen.queryByRole('dialog')).not.toBeInTheDocument()
    })

    it('falls back to the global persona when a card-specific default is invalid', async () => {
        library([
            { id: 'c1', name: 'Lyra', race: 'Half-elf', role: 'character', default_persona_id: 'missing' },
            { id: 'p1', name: 'Aria', race: 'Human', description: 'A steady traveler.', role: 'persona', is_default_persona: true },
        ])
        renderLibrary()
        await screen.findByText('Lyra')

        fireEvent.click(within(cardNamed('Lyra')).getByRole('button', { name: 'New chat' }))

        await waitFor(() => expect(data.startCharacterChat).toHaveBeenCalledWith(
            expect.objectContaining({ id: 'c1' }),
            expect.objectContaining({ id: 'p1' }),
        ))
        expect(screen.queryByRole('dialog')).not.toBeInTheDocument()
    })

    it('falls back to the persona picker when no default persona is set', async () => {
        library([
            { id: 'c1', name: 'Lyra', race: 'Half-elf', role: 'character' },
            { id: 'p1', name: 'Aria', race: 'Human', description: 'A steady traveler.', role: 'persona', is_default_persona: false },
        ])
        renderLibrary()
        await screen.findByText('Lyra')

        fireEvent.click(within(cardNamed('Lyra')).getByRole('button', { name: 'New chat' }))
        const dialog = await screen.findByRole('dialog', { name: 'Choose your persona' })
        expect(data.startCharacterChat).not.toHaveBeenCalled()
        fireEvent.click(within(dialog).getByRole('button', { name: 'Start chat' }))

        expect(data.startCharacterChat).toHaveBeenCalledWith(
            expect.objectContaining({ id: 'c1' }),
            expect.objectContaining({ id: 'p1' }),
        )
        await waitFor(() => expect(nav.setPage).toHaveBeenCalledWith('character-chat'))
    })

    it('reports a new character chat start failure without navigating', async () => {
        data.startCharacterChat.mockRejectedValueOnce(new Error('Chat service down'))
        renderLibrary()
        await screen.findByText('Lyra')

        fireEvent.click(within(cardNamed('Lyra')).getByRole('button', { name: 'New chat' }))

        expect(await screen.findByText('Could not start this chat')).toBeInTheDocument()
        expect(screen.getByText('Chat service down')).toBeInTheDocument()
        expect(nav.setPage).not.toHaveBeenCalledWith('character-chat')
    })
})
