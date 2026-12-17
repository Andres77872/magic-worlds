import { beforeEach as beforeEachGrantedFeatures } from 'vitest'
import { setAllTestFeatureFlags as grantFixtureFeatures, setTestFeatureFlags } from '@/shared/hooks/testing/featureFlagTestUtils'
beforeEachGrantedFeatures(() => grantFixtureFeatures(true))
import { fireEvent, render, screen, waitFor, within } from '@testing-library/react'
import { beforeEach, describe, expect, it, vi } from 'vitest'
import type { ApiService } from '@/infrastructure/api'
import type { SharedCardResource } from '@/shared'
import { createWorkspaceTestState, WorkspaceTestProvider } from '@/shared/hooks/testing/workspaceTestUtils'
import { CommunityGalleryPage } from './CommunityGalleryPage'

const nav = vi.hoisted(() => ({ hash: '#/community', setPage: vi.fn(), replaceHash: vi.fn() }))
const session = vi.hoisted(() => ({ authed: false }))
const openLoginModal = vi.fn()
const loadData = vi.fn().mockResolvedValue(undefined)

vi.mock('@/app/hooks', () => ({
    useAuth: () => ({ isAuthenticated: session.authed, openLoginModal }),
    useData: () => ({ loadData }),
    useNavigation: () => ({ currentHash: nav.hash, setPage: nav.setPage, replaceHash: nav.replaceHash }),
}))

vi.mock('@/app/hooks/usePlaylist', () => ({
    usePlaylist: () => ({
        currentTrack: null,
        isPlaying: false,
        playNow: vi.fn(),
        enqueue: vi.fn(),
        isQueued: () => false,
    }),
}))

vi.mock('@/infrastructure/api', async (importOriginal) => ({
    ...(await importOriginal<typeof import('@/infrastructure/api')>()),
    apiService: {
        listPublicCards: vi.fn(),
        getPublicCard: vi.fn(),
        cloneCard: vi.fn(),
    },
    resolveMediaUrl: (url?: string | null) => url ?? undefined,
    isProtectedMediaUrl: () => false,
}))

import { apiService } from '@/infrastructure/api'

const PUBLIC_CHARACTER: SharedCardResource = {
    card_type: 'character',
    card: { id: 'c1', name: 'Lyra', race: 'Half-elf', role: 'character', triggers: ['bard'] },
    visibility: { public: true },
    original_card_id: 'c1',
    original_creator: { user_id: 7, username: 'creator' },
}

const PUBLIC_PERSONA: SharedCardResource = {
    card_type: 'character',
    card: { id: 'p1', name: 'Wren', race: 'Human', role: 'persona', triggers: [] },
    visibility: { public: true },
    original_card_id: 'p1',
    original_creator: { user_id: 7, username: 'creator' },
}

function publicWorld(index: number, name = `World ${index}`): SharedCardResource {
    return {
        card_type: 'world',
        card: { id: `w${index}`, name, category: [], type: 'high fantasy', triggers: ['castle'] },
        visibility: { public: true },
        original_card_id: `w${index}`,
        original_creator: { user_id: 7, username: 'creator' },
    } as SharedCardResource
}

function renderCommunity(hash = '#/community') {
    nav.hash = hash
    return render(<CommunityGalleryPage />)
}

describe('CommunityGalleryPage', () => {
    beforeEach(() => {
        vi.clearAllMocks()
        session.authed = false
        vi.mocked(apiService.listPublicCards).mockImplementation(async (_skip, _limit, _q, cardType, role) => ({
            items: cardType === 'character' && role === 'character' ? [PUBLIC_CHARACTER] : [],
            skip: 0,
            limit: 10,
        }))
        if (!globalThis.IntersectionObserver) {
            vi.stubGlobal('IntersectionObserver', class IntersectionObserver {
                observe() {}
                unobserve() {}
                disconnect() {}
            })
        }
    })

    it('lets signed-out users browse public cards and prompts only on import', async () => {
        renderCommunity()

        expect(await screen.findByText('Lyra')).toBeInTheDocument()
        expect(openLoginModal).not.toHaveBeenCalled()

        fireEvent.click(screen.getByRole('button', { name: 'Import' }))

        expect(openLoginModal).toHaveBeenCalledTimes(1)
        expect(apiService.cloneCard).not.toHaveBeenCalled()
        await waitFor(() => expect(apiService.listPublicCards).toHaveBeenCalled())
    })

    it('shows one shelf per card type and leaves adventures out when the account lacks access', async () => {
        setTestFeatureFlags({ adventures: false })
        renderCommunity()

        await screen.findByText('Lyra')
        for (const shelf of ['Characters', 'Personas', 'Worlds', 'Items']) {
            expect(screen.getByRole('region', { name: shelf })).toBeInTheDocument()
        }
        expect(screen.queryByRole('region', { name: 'Adventures' })).not.toBeInTheDocument()
        expect(screen.queryByRole('button', { name: 'Adventures' })).not.toBeInTheDocument()
        expect(apiService.listPublicCards).not.toHaveBeenCalledWith(expect.anything(), expect.anything(), undefined, 'adventure_template', undefined)
    })

    it('opens the full list of a type from its shelf or its chip, and returns to every type', async () => {
        renderCommunity()
        await screen.findByText('Lyra')

        fireEvent.click(screen.getByRole('button', { name: 'View all: Worlds' }))
        expect(nav.setPage).toHaveBeenLastCalledWith('community', { hash: '#/community?card_type=world' })

        fireEvent.click(screen.getByRole('button', { name: 'Personas' }))
        expect(nav.setPage).toHaveBeenLastCalledWith('community', { hash: '#/community?card_type=character&character_role=persona' })

        fireEvent.click(screen.getByRole('button', { name: 'All types' }))
        expect(nav.setPage).toHaveBeenLastCalledWith('community', { hash: '#/community' })
    })

    it('browses every public card of one type with paging', async () => {
        const first = Array.from({ length: 24 }, (_, index) => publicWorld(index + 1))
        vi.mocked(apiService.listPublicCards).mockImplementation(async (skip) => ({
            items: skip === 0 ? first : [publicWorld(25)],
            skip: skip ?? 0,
            limit: 24,
        }))
        renderCommunity('#/community?card_type=world')

        expect(await screen.findByText('World 1')).toBeInTheDocument()
        expect(screen.getByRole('heading', { level: 1, name: 'Worlds' })).toBeInTheDocument()
        expect(screen.getByRole('button', { name: 'Worlds' })).toHaveAttribute('aria-pressed', 'true')
        // Only this type is read: the index shelves are not mounted.
        expect(apiService.listPublicCards).toHaveBeenCalledTimes(1)
        expect(apiService.listPublicCards).toHaveBeenCalledWith(0, 24, undefined, 'world', undefined)
        expect(screen.queryByTestId('community-gallery-character')).not.toBeInTheDocument()

        fireEvent.click(screen.getByRole('button', { name: 'Load more cards' }))
        expect(await screen.findByText('World 25')).toBeInTheDocument()
        expect(apiService.listPublicCards).toHaveBeenLastCalledWith(24, 24, undefined, 'world', undefined)
        expect(screen.queryByRole('button', { name: 'Load more cards' })).not.toBeInTheDocument()
    })

    it('searches one type on the server and offers to clear a search that matches nothing', async () => {
        vi.mocked(apiService.listPublicCards).mockImplementation(async (skip, _limit, q) => ({
            items: q ? [] : [publicWorld(1, 'Eldoria')],
            skip: skip ?? 0,
            limit: 24,
        }))
        renderCommunity('#/community?card_type=world')
        await screen.findByText('Eldoria')

        fireEvent.change(screen.getByTestId('community-search-input'), { target: { value: 'nowhere' } })
        await waitFor(() => expect(apiService.listPublicCards).toHaveBeenLastCalledWith(0, 24, 'nowhere', 'world', undefined))
        expect(await screen.findByText('No public worlds match')).toBeInTheDocument()

        // getByText targets the empty state's button; the search field's own clear button shares the name.
        fireEvent.click(screen.getByText('Clear search'))
        expect(await screen.findByText('Eldoria')).toBeInTheDocument()
    })

    it('searches a trigger when its pill is clicked', async () => {
        vi.mocked(apiService.listPublicCards).mockResolvedValue({ items: [publicWorld(1, 'Eldoria')], skip: 0, limit: 24 })
        renderCommunity('#/community?card_type=world')
        await screen.findByText('Eldoria')

        fireEvent.click(screen.getByRole('button', { name: 'Search for castle' }))

        expect(screen.getByTestId('community-search-input')).toHaveValue('castle')
        await waitFor(() => expect(apiService.listPublicCards).toHaveBeenLastCalledWith(0, 24, 'castle', 'world', undefined))
    })

    it('opens the preview of a linked public card and drops the link when it is closed', async () => {
        vi.mocked(apiService.getPublicCard).mockResolvedValue(PUBLIC_PERSONA)
        renderCommunity('#/community?card_type=character&character_role=persona&card=character%3Ap1')

        const dialog = await screen.findByRole('dialog')
        expect(apiService.getPublicCard).toHaveBeenCalledWith('character', 'p1')
        expect(within(dialog).getByText('Wren')).toBeInTheDocument()
        expect(within(dialog).getByRole('button', { name: 'Import' })).toBeInTheDocument()

        fireEvent.click(within(dialog).getByRole('button', { name: 'Close' }))
        await waitFor(() => expect(screen.queryByRole('dialog')).not.toBeInTheDocument())
        // The browse the link sat on stays; only the card is removed from the URL.
        expect(nav.replaceHash).toHaveBeenCalledWith('#/community?card_type=character&character_role=persona')
    })

    it('says so when a linked public card cannot be opened', async () => {
        vi.mocked(apiService.getPublicCard).mockRejectedValue(new Error('Not found'))
        renderCommunity('#/community?card=world%3Agone')

        expect(await screen.findByText('Could not open shared card')).toBeInTheDocument()
        expect(screen.getByText('It may have been deleted or you may not have access.')).toBeInTheDocument()
        expect(screen.queryByRole('dialog')).not.toBeInTheDocument()
        expect(nav.replaceHash).toHaveBeenCalledWith('#/community')
        // The index is still there to browse.
        expect(await screen.findByText('Lyra')).toBeInTheDocument()
    })

    it('imports a public card into the selected workspace', async () => {
        session.authed = true
        vi.mocked(apiService.listPublicCards).mockResolvedValue({ items: [publicWorld(1, 'Eldoria')], skip: 0, limit: 24 })
        vi.mocked(apiService.cloneCard).mockResolvedValue({
            card_type: 'world',
            card: publicWorld(1, 'Eldoria').card,
            source_access: 'public',
            original_card_id: 'w1',
        } as Awaited<ReturnType<typeof apiService.cloneCard>>)
        nav.hash = '#/community?card_type=world'
        const workspace = createWorkspaceTestState({ api: apiService as unknown as ApiService })
        render(<WorkspaceTestProvider state={workspace}><CommunityGalleryPage /></WorkspaceTestProvider>)
        await screen.findByText('Eldoria')

        fireEvent.click(screen.getByRole('button', { name: 'Import' }))

        await waitFor(() => expect(apiService.cloneCard).toHaveBeenCalledWith('world', 'w1', { force: false }))
        expect(await screen.findByRole('status', { name: 'Card imported' })).toBeInTheDocument()
        expect(openLoginModal).not.toHaveBeenCalled()
    })

    it('browses without a workspace and refuses an import that has no destination', async () => {
        session.authed = true
        vi.mocked(apiService.listPublicCards).mockResolvedValue({ items: [publicWorld(1, 'Eldoria')], skip: 0, limit: 24 })
        // No workspace context at all: the handshake has not selected one.
        renderCommunity('#/community?card_type=world')
        await screen.findByText('Eldoria')

        fireEvent.click(screen.getByRole('button', { name: 'Import' }))

        expect(await screen.findByText('Could not import card')).toBeInTheDocument()
        expect(apiService.cloneCard).not.toHaveBeenCalled()
    })
})
