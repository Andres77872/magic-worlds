import { act, fireEvent, render, screen, waitFor, within } from '@testing-library/react'
import type { ComponentProps } from 'react'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { NavigationContext } from '@/app/providers/NavigationProvider'
import { authSession } from '@/infrastructure/api/authSession'
import type { CatalogVoice, VoiceCapabilities, VoiceContext, VoicePreset } from '@/shared'
import { setAllTestFeatureFlags } from '@/shared/hooks/testing/featureFlagTestUtils'
import { audioClips } from '@/shared/voice/audioClipCache'
import { paidPreviewResponse } from '@/test-utils/previewBilling'
import { CAPABILITIES_FISH, CATALOG_FISH, PRESET_FISH } from '../fishFixtures'
import {
    CAPABILITIES_EL_PLUS,
    CATALOG_ELDRIN,
    CATALOG_MAREN_HOUSE,
    CATALOG_ORRIN_UNTESTED,
    CATALOG_PAGE,
    CATALOG_SELA_LEAVING,
    PRESET_V2_GLOBAL,
    PRESET_V2_USER,
    VOICE_KEY_ELDRIN,
    VOICE_KEY_IDRIS,
    VOICE_KEY_MAREN,
    VOICE_KEY_ORRIN,
    VOICE_KEY_SELA,
    catalogVoice,
    voiceContext,
} from '../fixtures'
import { resetPreviewCreditConfirmation } from '../usePreviewCreditConfirm'
import { clearVoiceListMemory } from '../voiceListMemory'
import { PresetCard } from './PresetCard'
import { VoiceStudioPage } from './VoiceStudioPage'

const mockUseAuth = vi.fn()
const api = {
    getVoiceContext: vi.fn(),
    listVoiceCatalog: vi.fn(),
    deleteVoicePreset: vi.fn(),
    createVoicePreset: vi.fn(),
    updateVoicePreset: vi.fn(),
    previewVoice: vi.fn(),
    getUserProfile: vi.fn(),
    fetchProtectedMediaBlob: vi.fn(),
}

vi.mock('@/app/hooks', () => ({ useAuth: () => mockUseAuth() }))
vi.mock('@/app/hooks/usePlaylist', () => ({ usePlaylist: () => ({}) }))
vi.mock('@/features/workspaces/originNavigation', () => ({
    useOriginNavigation: () => ({ navigateToOrigin: vi.fn(), registerOriginNavigator: () => () => undefined }),
}))
vi.mock('@/infrastructure/api', () => ({
    apiService: new Proxy({}, {
        get: (_target, key: string) => (key in api ? (...args: unknown[]) => (api as Record<string, (...a: unknown[]) => unknown>)[key](...args) : undefined),
    }),
    isProtectedMediaUrl: () => false,
}))

const token = `header.${btoa(JSON.stringify({ project_hash: 'project-one' }))}.signature`

/** What `GET /voices/context` answers: the saved voices, the catalog they come from, the account's language. */
const data = {
    saved: [] as VoicePreset[],
    catalog: [] as CatalogVoice[],
    preferred: 'en' as string | null,
    capabilities: CAPABILITIES_EL_PLUS as VoiceCapabilities | null,
}

function contextNow(keys: readonly string[] = []): VoiceContext {
    return voiceContext({
        saved: data.saved, catalog: data.catalog, capabilities: data.capabilities, preferredLanguage: data.preferred, previewTexts: {},
        voices: data.catalog.filter((item) => keys.includes(item.voice_key)),
    })
}

function deferred<T>() {
    let resolve!: (value: T) => void
    let reject!: (reason: unknown) => void
    const promise = new Promise<T>((res, rej) => { resolve = res; reject = rej })
    return { promise, resolve, reject }
}

/**
 * The saved voices tab. Looked up by id: it is hidden while the catalog shows. (The catalog's VoiceList keeps a hidden
 * saved side of its own in the DOM, so a bare text query would find each saved voice twice.)
 */
const savedPanel = () => document.getElementById('voice-studio-sections-panel-saved') as HTMLElement
const findSaved = (name: string) => within(savedPanel()).findByText(name)

function cardOf(name: string): HTMLElement {
    return screen.getAllByTestId('preset-card-v2').find((card) => within(card).queryByText(name)) as HTMLElement
}

const rowOf = async (voiceKey: string) => {
    const rows = await screen.findAllByTestId('voice-row')
    return rows.find((row) => row.getAttribute('data-row-key') === voiceKey) as HTMLElement
}

/** 05 §10 audio controls: a card's Preview names the saved voice, its voice and the language heard; the visible text stays short. */
const HARBOUR_PREVIEW = 'Preview Harbour master, Eldrin, English'
// WCAG 2.5.3: a paid preview's name starts with its visible text.
const HARBOUR_PAID = 'Preview · 1 credit: Harbour master, Eldrin, English'
const FIRESIDE_PREVIEW = 'Preview Fireside narrator, Maren, English'
const FIRESIDE_PAID = 'Preview · 1 credit: Fireside narrator, Maren, English'
const NIGHT_FERRY_PREVIEW = 'Preview Night ferry, Sela, English'
const silentMaren = { ...CATALOG_MAREN_HOUSE, languages: CATALOG_MAREN_HOUSE.languages.map((entry) => ({ ...entry, sample_url: null as unknown as string })) }

beforeEach(() => {
        localStorage.clear()

    // A fresh account each time: the shared voice data, the clips and the confirmation are its own.
    authSession.continueSignedOut()
    authSession.authenticate('user-a', token)
    setAllTestFeatureFlags(true)
    audioClips.forget()
    resetPreviewCreditConfirmation()
    clearVoiceListMemory()
    window.history.replaceState(null, '', '/#/voices?view=saved')
    vi.stubGlobal('URL', { ...URL, createObjectURL: vi.fn(() => 'blob:clip'), revokeObjectURL: vi.fn() })
    mockUseAuth.mockReturnValue({ isAuthenticated: true, openLoginModal: vi.fn(), userHash: 'user-a' })
    data.saved = [PRESET_V2_USER, PRESET_V2_GLOBAL]
    data.catalog = [...CATALOG_PAGE]
    data.preferred = 'en'
    data.capabilities = CAPABILITIES_EL_PLUS
    api.getVoiceContext.mockReset().mockImplementation(async (_held: unknown, query: { keys?: string[] } = {}) => contextNow(query.keys))
    api.listVoiceCatalog.mockReset().mockResolvedValue({ items: [CATALOG_ELDRIN], next_cursor: null })
    api.deleteVoicePreset.mockReset().mockResolvedValue(undefined)
    api.createVoicePreset.mockReset().mockResolvedValue(PRESET_V2_USER)
    api.updateVoicePreset.mockReset().mockResolvedValue(PRESET_V2_USER)
    api.previewVoice.mockReset().mockResolvedValue({ cache_key: 'k', previews_left: 4, source: 'render' })
    api.getUserProfile.mockReset().mockResolvedValue({ membership: { plan_code: 'pro' } })
    api.fetchProtectedMediaBlob.mockReset().mockResolvedValue(new Blob(['mp3'], { type: 'audio/mpeg' }))
})

afterEach(() => {
    window.history.replaceState(null, '', '/')
    vi.unstubAllGlobals()
    authSession.continueSignedOut()
})

describe('VoiceStudioPage: no gate (4.5, VO-03)', () => {
    it('shows Voice Studio before the capabilities arrive: placeholders first, then the saved voices', async () => {
        const answer = deferred<VoiceContext>()
        api.getVoiceContext.mockReturnValue(answer.promise)
        render(<VoiceStudioPage />)
        // At once: the studio, its tabs and a placeholder for the list; no page spinner.
        expect(screen.getByTestId('voice-studio-v2')).toBeInTheDocument()
        expect(screen.getByRole('tab', { name: 'Saved voices' })).toHaveAttribute('aria-selected', 'true')
        expect(screen.getByTestId('saved-voices-skeleton')).toBeInTheDocument()
        expect(screen.queryByText(/^Loading/)).not.toBeInTheDocument()

        // The editor opens meanwhile, its settings a placeholder until the capabilities are in.
        fireEvent.click(screen.getByRole('button', { name: 'New saved voice' }))
        const editor = await screen.findByRole('dialog', { name: 'Save a voice' })
        expect(within(editor).getByTestId('recipe-controls-loading')).toBeInTheDocument()
        fireEvent.change(within(editor).getByLabelText('Name for this voice'), { target: { value: 'My draft' } })

        await act(async () => answer.resolve(contextNow()))
        expect(within(editor).queryByTestId('recipe-controls-loading')).not.toBeInTheDocument()
        expect(within(editor).getByLabelText('Name for this voice')).toHaveValue('My draft')
        fireEvent.click(within(editor).getByRole('button', { name: 'Cancel' }))
        fireEvent.click(within(await screen.findByRole('dialog', { name: 'Discard unsaved changes?' })).getByRole('button', { name: 'Discard changes' }))
        expect(await findSaved('Harbour master')).toBeInTheDocument()
        expect(screen.queryByTestId('saved-voices-skeleton')).not.toBeInTheDocument()
    })

    it('says when the voice data could not be read, and reads it again on retry', async () => {
        api.getVoiceContext.mockRejectedValueOnce(Object.assign(new Error('Unavailable'), { status: 503 }))
        render(<VoiceStudioPage />)
        const alert = await screen.findByRole('alert')
        expect(alert).toHaveTextContent('Could not load your saved voices.')
        fireEvent.click(within(alert).getByRole('button', { name: 'Try again' }))
        expect(await findSaved('Harbour master')).toBeInTheDocument()
        expect(screen.queryByRole('alert')).not.toBeInTheDocument()
    })

    it('keeps the open draft while the editor asks for capabilities that failed to arrive', async () => {
        api.getVoiceContext.mockRejectedValue(Object.assign(new Error('Unavailable'), { status: 503 }))
        render(<VoiceStudioPage />)
        await screen.findByRole('alert')
        fireEvent.click(screen.getByRole('button', { name: 'New saved voice' }))
        const editor = await screen.findByRole('dialog', { name: 'Save a voice' })
        fireEvent.change(within(editor).getByLabelText('Name for this voice'), { target: { value: 'My draft' } })
        // The failed read (the editor asked again as it opened, and failed again) leaves the settings read-only, with their retry.
        expect(await within(editor).findByTestId('recipe-controls-readonly')).toBeInTheDocument()
        api.getVoiceContext.mockImplementation(async (_held: unknown, query: { keys?: string[] } = {}) => contextNow(query.keys))
        fireEvent.click(within(within(editor).getByTestId('recipe-controls-readonly')).getByRole('button', { name: 'Try again' }))
        await waitFor(() => expect(within(editor).queryByTestId('recipe-controls-readonly')).not.toBeInTheDocument())
        expect(within(editor).getByLabelText('Name for this voice')).toHaveValue('My draft')
        expect(screen.getByTestId('voice-studio-v2')).toBeInTheDocument()
    })

    it('reads the voice data once for the page: the saved list, the cards and the editor share it', async () => {
        render(<VoiceStudioPage />)
        await findSaved('Harbour master')
        fireEvent.click(within(cardOf('Harbour master')).getByRole('button', { name: 'Edit Harbour master' }))
        await screen.findByRole('heading', { name: 'Edit “Harbour master”' })
        expect(api.getVoiceContext).toHaveBeenCalledTimes(1)
    })
})

describe('VoiceStudio (R1-FE-02)', () => {
    it('opens on the voices in every language and saves a chosen Fish voice', async () => {
        window.history.replaceState(null, '', '/#/voices')
        const gabriel: CatalogVoice = { ...CATALOG_FISH, display_name: 'Gabriel', primary_language: 'es',
            languages: [{ ...CATALOG_FISH.languages[0], language: 'es', sample_url: '/voices/catalog/gabriel/sample.mp3', model_ids: ['drama-3'] }] }
        data.capabilities = {
            ...CAPABILITIES_FISH,
            providers: CAPABILITIES_FISH.providers?.map((provider) => ({ ...provider, models: [{ model_id: 'drama-3' as const, label: 'Drama 3', settings: [],
                surfaces: ['preview', 'narration'], supports_emotion: true, supports_direction: false, supports_pronunciation: false, supports_scoped_delivery: false }] })),
        }
        data.catalog = [...CATALOG_PAGE, gabriel]
        api.listVoiceCatalog.mockResolvedValue({ items: [CATALOG_ELDRIN, gabriel], next_cursor: null })
        const saved = { ...PRESET_FISH, name: 'Gabriel', voice_name: 'Gabriel' }
        api.createVoicePreset.mockImplementation(async () => {
            data.saved = [saved, ...data.saved]
            return saved
        })
        render(<VoiceStudioPage />)

        expect(screen.getByRole('tab', { name: 'Explore voices' })).toHaveAttribute('aria-selected', 'true')
        const catalogue = screen.getByRole('tabpanel', { name: 'Explore voices' })
        await within(catalogue).findByText('Gabriel')
        // Voice Studio browses the whole catalog.
        expect(api.listVoiceCatalog.mock.calls[0][0]).not.toHaveProperty('language')
        expect(screen.queryByRole('button', { name: 'New saved voice' })).not.toBeInTheDocument()

        const row = await rowOf(gabriel.voice_key)
        expect(within(row).getByRole('button', { name: 'Play sample of Gabriel, Spanish' })).toBeInTheDocument()
        expect(within(row).getByRole('button', { name: 'Use Gabriel' })).toHaveTextContent('Use this voice')
        fireEvent.click(within(row).getByRole('button', { name: 'Use Gabriel' }))
        expect(await screen.findByLabelText('Name for this voice')).toHaveValue('Gabriel')
        expect(screen.queryByRole('slider', { name: /Stability/ })).not.toBeInTheDocument()
        fireEvent.click(screen.getByRole('button', { name: 'Save voice' }))
        await waitFor(() => expect(api.createVoicePreset).toHaveBeenCalledWith(expect.objectContaining({
            name: 'Gabriel', voice_key: gabriel.voice_key, provider: 'fish_audio', schema_version: 3,
        })))
        expect(screen.getByRole('tab', { name: 'Saved voices' })).toHaveAttribute('aria-selected', 'true')
        // The write marked the shared data stale: the saved list reads it again and shows the new one.
        expect(await within(screen.getByRole('tabpanel', { name: 'Saved voices' })).findByRole('button', { name: 'Edit Gabriel' })).toBeVisible()
    })

    it('keeps the catalog’s pages and place after the editor closes', async () => {
        window.history.replaceState(null, '', '/#/voices')
        api.listVoiceCatalog.mockImplementation(async (_filters: unknown, cursor?: string | null) => (cursor
            ? { items: [CATALOG_SELA_LEAVING, CATALOG_ORRIN_UNTESTED], next_cursor: null }
            : { items: [CATALOG_ELDRIN, CATALOG_MAREN_HOUSE], next_cursor: 'page-2' }))
        render(<VoiceStudioPage />)
        fireEvent.click(await screen.findByRole('button', { name: 'Load more' }))
        await waitFor(() => expect(screen.getAllByTestId('voice-row')).toHaveLength(4))
        const orrin = await rowOf(VOICE_KEY_ORRIN)
        const reads = api.listVoiceCatalog.mock.calls.length

        // Configure a voice from the second page, then close the editor without saving.
        fireEvent.click(within(orrin).getByRole('button', { name: 'Use Orrin' }))
        const editor = await screen.findByRole('dialog', { name: 'Save a voice' })
        fireEvent.click(within(editor).getByRole('button', { name: 'Cancel' }))
        await waitFor(() => expect(screen.queryByRole('dialog', { name: 'Save a voice' })).not.toBeInTheDocument())

        // The same list: its rows were never unmounted, the second page is still there, nothing was read again.
        expect(orrin.isConnected).toBe(true)
        expect(screen.getAllByTestId('voice-row')).toHaveLength(4)
        expect(screen.getByRole('tab', { name: 'Explore voices' })).toHaveAttribute('aria-selected', 'true')
        expect(api.listVoiceCatalog).toHaveBeenCalledTimes(reads)
    })

    describe('navigation and root tools', () => {
        type Nav = NonNullable<ComponentProps<typeof NavigationContext.Provider>['value']>
        const navigation = () => ({ setPage: vi.fn(), replaceHash: vi.fn() })
        const renderWith = (nav: ReturnType<typeof navigation>) => render(
            <NavigationContext.Provider value={nav as unknown as Nav}><VoiceStudioPage /></NavigationContext.Provider>,
        )

        it('keeps the open tab in the URL and the header free of tab actions', async () => {
            const nav = navigation()
            renderWith(nav)
            await findSaved('Harbour master')
            // The saved list's own toolbar refreshes it; the header carries no consumer actions.
            expect(screen.getByRole('button', { name: 'Refresh saved voices' })).toBeVisible()
            expect(screen.queryByRole('button', { name: 'Manage catalog' })).not.toBeInTheDocument()
            expect(screen.queryByRole('button', { name: 'Create a voice' })).not.toBeInTheDocument()
            fireEvent.click(screen.getByRole('tab', { name: 'Explore voices' }))
            expect(nav.replaceHash).toHaveBeenLastCalledWith('#/voices')
            fireEvent.click(screen.getByRole('tab', { name: 'Saved voices' }))
            expect(nav.replaceHash).toHaveBeenLastCalledWith('#/voices?view=saved')
            // The tab shows how many saved voices there are, without changing its name.
            expect(within(screen.getByRole('tab', { name: 'Saved voices' })).getByText('2')).toBeInTheDocument()
        })

        it('refreshes the saved voices from the shared voice data', async () => {
            renderWith(navigation())
            await findSaved('Harbour master')
            data.saved = [...data.saved, { ...PRESET_V2_USER, preset_id: 'other', name: 'Ferryman' }]
            fireEvent.click(screen.getByRole('button', { name: 'Refresh saved voices' }))
            expect(await findSaved('Ferryman')).toBeInTheDocument()
            expect(api.getVoiceContext).toHaveBeenCalledTimes(2)
        })

        it('offers root the console: the catalog, voice creation and one voice', async () => {
            window.history.replaceState(null, '', '/#/voices')
            mockUseAuth.mockReturnValue({ isAuthenticated: true, openLoginModal: vi.fn(), userHash: 'root-a', user: { user_type: 'root' } })
            const nav = navigation()
            renderWith(nav)
            fireEvent.click(await screen.findByRole('button', { name: 'Manage Eldrin in the voice console' }))
            expect(nav.setPage).toHaveBeenLastCalledWith('admin-voices', { hash: `#/admin/voices?module=catalog&voice=${VOICE_KEY_ELDRIN}` })
            fireEvent.click(screen.getByRole('button', { name: 'Manage catalog' }))
            expect(nav.setPage).toHaveBeenLastCalledWith('admin-voices', { hash: '#/admin/voices?module=catalog' })
            fireEvent.click(screen.getByRole('button', { name: 'Create a voice' }))
            expect(nav.setPage).toHaveBeenLastCalledWith('admin-voices', { hash: '#/admin/voices?module=create&provider=fish_audio' })
        })

        it('shows a consumer no console shortcut on catalog voices', async () => {
            window.history.replaceState(null, '', '/#/voices')
            renderWith(navigation())
            await screen.findByRole('button', { name: /^Play sample of Eldrin/ })
            expect(screen.queryByRole('button', { name: /in the voice console/ })).not.toBeInTheDocument()
        })

        it('sends an account with no saved voices to the catalog', async () => {
            data.saved = []
            renderWith(navigation())
            fireEvent.click(await screen.findByRole('button', { name: 'Explore voices' }))
            expect(screen.getByRole('tab', { name: 'Explore voices' })).toHaveAttribute('aria-selected', 'true')
        })
    })

    it('lists the account’s saved voices, then the recommended ones', async () => {
        render(<VoiceStudioPage />)
        expect(await screen.findByRole('heading', { name: 'My saved voices' })).toBeInTheDocument()
        expect(screen.getByRole('heading', { name: 'Recommended' })).toBeInTheDocument()
        expect(screen.getByText('Recommended voices are read-only. Make a copy to change one.')).toBeInTheDocument()
        // No narration level to choose any more (D-7).
        expect(screen.queryByTestId('narration-tier-setting')).not.toBeInTheDocument()
    })

    it('offers the actions of each kind of saved voice', async () => {
        render(<VoiceStudioPage />)
        await findSaved('Harbour master')

        const own = cardOf('Harbour master')
        expect(within(own).getByRole('button', { name: HARBOUR_PREVIEW })).toBeInTheDocument()
        expect(within(own).getByRole('button', { name: 'Edit Harbour master' })).toBeInTheDocument()
        expect(within(own).getByRole('button', { name: 'Delete Harbour master' })).toBeInTheDocument()
        expect(within(own).getByText('Stability 0.4')).toBeInTheDocument()
        expect(within(own).getByText('Calm')).toBeInTheDocument()

        const recommended = cardOf('Fireside narrator')
        expect(within(recommended).getByText('Recommended')).toBeInTheDocument()
        expect(within(recommended).getByText('Voice defaults')).toBeInTheDocument()
        expect(within(recommended).getByRole('button', { name: 'Duplicate Fireside narrator' })).toBeEnabled()
        expect(within(recommended).queryByRole('button', { name: /Edit|Delete/ })).not.toBeInTheDocument()
    })

    it('opens the editor in the mode each action needs', async () => {
        render(<VoiceStudioPage />)
        await findSaved('Harbour master')
        fireEvent.click(within(cardOf('Harbour master')).getByRole('button', { name: 'Edit Harbour master' }))
        expect(await screen.findByRole('heading', { name: 'Edit “Harbour master”' })).toBeInTheDocument()
        fireEvent.click(screen.getByRole('button', { name: 'Save voice' }))
        await waitFor(() => expect(api.updateVoicePreset).toHaveBeenCalledWith('user-v2', expect.objectContaining({ voice_key: VOICE_KEY_ELDRIN })))
        await waitFor(() => expect(screen.queryByRole('heading', { name: 'Edit “Harbour master”' })).not.toBeInTheDocument())
        // The save marked the shared data stale: read again.
        await waitFor(() => expect(api.getVoiceContext).toHaveBeenCalledTimes(2))
        fireEvent.click(within(cardOf('Fireside narrator')).getByRole('button', { name: 'Duplicate Fireside narrator' }))
        expect(await screen.findByRole('heading', { name: 'Duplicate “Fireside narrator”' })).toBeInTheDocument()
    })

    it('previews a saved voice with its own settings, and no narration level', async () => {
        render(<VoiceStudioPage />)
        await findSaved('Harbour master')
        fireEvent.click(within(cardOf('Harbour master')).getByRole('button', { name: HARBOUR_PREVIEW }))
        await waitFor(() => expect(api.previewVoice).toHaveBeenCalledTimes(1))
        const body = api.previewVoice.mock.calls[0][0] as Record<string, unknown>
        expect(body).toMatchObject({ voice_key: VOICE_KEY_ELDRIN, text_id: 'narration', emotion: 'calm' })
        expect(body).not.toHaveProperty('tier')
        expect(await within(cardOf('Harbour master')).findByText('Transcript')).toBeInTheDocument()
    })

    it('captions a sample answer as a free sample, never under the fixed line', async () => {
        api.previewVoice.mockResolvedValue({ cache_key: 'sha', url: '/voices/catalog/vk/sample.mp3', previews_left: 4, text: null, source: 'sample' })
        render(<VoiceStudioPage />)
        await findSaved('Harbour master')
        fireEvent.click(within(cardOf('Harbour master')).getByRole('button', { name: HARBOUR_PREVIEW }))
        expect(await within(cardOf('Harbour master')).findByText('Free: voice sample')).toBeInTheDocument()
        expect(within(cardOf('Harbour master')).queryByText('Transcript')).not.toBeInTheDocument()
    })

    it('plays one clip at a time: a card that plays takes the clip from the one before', async () => {
        render(<VoiceStudioPage />)
        await findSaved('Harbour master')
        fireEvent.click(within(cardOf('Harbour master')).getByRole('button', { name: HARBOUR_PREVIEW }))
        expect(await within(cardOf('Harbour master')).findByTestId('voice-clip-player')).toBeInTheDocument()
        fireEvent.click(within(cardOf('Fireside narrator')).getByRole('button', { name: FIRESIDE_PREVIEW }))
        expect(await within(cardOf('Fireside narrator')).findByTestId('voice-clip-player')).toBeInTheDocument()
        expect(within(cardOf('Harbour master')).queryByTestId('voice-clip-player')).not.toBeInTheDocument()
        expect(screen.getAllByTestId('voice-clip-player')).toHaveLength(1)
    })

    it('deletes a saved voice through the confirm dialog', async () => {
        render(<VoiceStudioPage />)
        await findSaved('Harbour master')
        fireEvent.click(within(cardOf('Harbour master')).getByRole('button', { name: 'Delete Harbour master' }))
        api.deleteVoicePreset.mockImplementation(async () => { data.saved = data.saved.filter((row) => row.preset_id !== 'user-v2') })
        fireEvent.click(within(screen.getByRole('dialog', { name: 'Delete saved voice' })).getByRole('button', { name: 'Delete' }))
        await waitFor(() => expect(api.deleteVoicePreset).toHaveBeenCalledWith('user-v2'))
        await waitFor(() => expect(screen.getAllByTestId('preset-card-v2').some((card) => card.getAttribute('data-preset-id') === 'user-v2')).toBe(false))
        await waitFor(() => expect(api.getVoiceContext).toHaveBeenCalledTimes(2))
    })

    describe('owner prompts and language badges (05 §5.5, §7.8)', () => {
        const SELA_PRESET = { ...PRESET_V2_USER, preset_id: 'sela-v2', name: 'Night ferry', voice_key: VOICE_KEY_SELA, voice_name: 'Sela' }

        it('"Switch to {replacement}" rewrites a leaving saved voice with its own settings', async () => {
            data.saved = [SELA_PRESET, PRESET_V2_GLOBAL]
            render(<VoiceStudioPage />)
            await findSaved('Night ferry')
            const card = cardOf('Night ferry')
            expect(await within(card).findByText(/^Leaving on /)).toBeInTheDocument()
            fireEvent.click(within(card).getByRole('button', { name: 'Switch to Maren' }))
            await waitFor(() => expect(api.updateVoicePreset).toHaveBeenCalledTimes(1))
            expect(api.updateVoicePreset).toHaveBeenCalledWith('sela-v2', expect.objectContaining({
                name: 'Night ferry',
                voice_key: VOICE_KEY_MAREN,
                emotion: 'calm',
                settings: expect.objectContaining({ stability: 0.4, similarity_boost: 0.8 }),
            }))
            await waitFor(() => expect(api.getVoiceContext).toHaveBeenCalledTimes(2))
            // A recommended voice is read-only: no owner prompt.
            expect(within(cardOf('Fireside narrator')).queryByTestId('voice-owner-prompts')).not.toBeInTheDocument()
        })

        it('"Choose a voice" opens the editor on the voice list', async () => {
            data.catalog = [catalogVoice({ status: 'blocked' }), CATALOG_MAREN_HOUSE]
            render(<VoiceStudioPage />)
            await findSaved('Harbour master')
            fireEvent.click(await within(cardOf('Harbour master')).findByRole('button', { name: 'Choose a voice' }))
            expect(await screen.findByRole('heading', { name: 'Edit “Harbour master”' })).toBeInTheDocument()
            expect(await within(screen.getByRole('dialog', { name: 'Edit “Harbour master”' })).findAllByTestId('voice-row')).not.toHaveLength(0)
        })

        it('badges a voice not tested in the saved voice’s language, else the preferred one', async () => {
            data.preferred = 'es'
            data.saved = [
                { ...PRESET_V2_USER, preset_id: 'orrin-pref', name: 'Quiet scribe', voice_key: VOICE_KEY_ORRIN, voice_name: 'Orrin' },
                { ...PRESET_V2_USER, preset_id: 'orrin-en', name: 'Old scribe', voice_key: VOICE_KEY_ORRIN, voice_name: 'Orrin', language_code: 'en' },
                PRESET_V2_USER,
            ]
            render(<VoiceStudioPage />)
            await findSaved('Quiet scribe')
            expect(await within(cardOf('Quiet scribe')).findByText(/^Not tested in Spanish/)).toBeInTheDocument()
            expect(within(cardOf('Old scribe')).queryByText(/^Not tested in/)).not.toBeInTheDocument()
            expect(within(cardOf('Harbour master')).queryByText(/^Not tested in/)).not.toBeInTheDocument()
        })
    })

    describe('usage strip and credit previews (AC-S3, AC-P5)', () => {
        const usage = { narration_chars_used: 2_000, narration_chars_limit: 12_000, call_seconds_used: 330, call_seconds_limit: 1_800 }

        it('shows previews, narration characters and call minutes left today from the usage DTO', async () => {
            api.getUserProfile.mockResolvedValue({ membership: { plan_code: 'pro', previews_left: 12, limits: { voice_preview: { daily_limit: 20 } }, ...usage } })
            api.previewVoice.mockImplementation(paidPreviewResponse({ cache_key: 'k', previews_left: 11, free_previews_left: 0, source: 'render' }, 12))
            render(<VoiceStudioPage />)
            const strip = await screen.findByRole('list', { name: 'Voice allowance today' })
            await waitFor(() => expect(strip).toHaveTextContent('Previews left today: 12'))
            expect(strip).toHaveTextContent('Narration left today: 10,000 characters')
            // 1,470 s left: whole minutes, rounded down.
            expect(strip).toHaveTextContent('Call time left today: 24 min')

            // A paid card preview: "1 credit", one confirmation, then the strip follows the answer.
            fireEvent.click(await within(cardOf('Harbour master')).findByRole('button', { name: HARBOUR_PAID }))
            const dialog = await screen.findByRole('dialog', { name: 'Preview with credits?' })
            expect(api.previewVoice.mock.calls.map(([body]) => body.max_credit_cost)).toEqual([0])
            fireEvent.click(within(dialog).getByRole('button', { name: 'Continue' }))
            await waitFor(() => expect(api.previewVoice).toHaveBeenCalledTimes(2))
            await waitFor(() => expect(strip).toHaveTextContent('Previews left today: 11'))
            // An untuned recommended voice plays the free voice sample: no credit label.
            expect(within(cardOf('Fireside narrator')).getByRole('button', { name: FIRESIDE_PREVIEW })).toBeEnabled()
        })

        it('an untuned card whose voice has no sample renders: "1 credit" and the confirmation (AC-P5)', async () => {
            api.getUserProfile.mockResolvedValue({ membership: { plan_code: 'pro', previews_left: 12, limits: { voice_preview: { daily_limit: 20 } } } })
            api.previewVoice.mockImplementation(paidPreviewResponse({ cache_key: 'k', previews_left: 11 }, 12))
            // The BFF sends `sample_url: null` for a language without a sample, so it renders (metered).
            data.catalog = [CATALOG_ELDRIN, silentMaren, CATALOG_SELA_LEAVING]
            render(<VoiceStudioPage />)
            await findSaved('Fireside narrator')
            const button = await within(cardOf('Fireside narrator')).findByRole('button', { name: FIRESIDE_PAID })
            // WCAG 2.5.3: the visible text is the start of the name.
            expect(button).toHaveTextContent(/^Preview · 1 credit$/)
            fireEvent.click(button)
            const dialog = await screen.findByRole('dialog', { name: 'Preview with credits?' })
            expect(api.previewVoice.mock.calls.map(([body]) => body.max_credit_cost)).toEqual([0])
            fireEvent.click(within(dialog).getByRole('button', { name: 'Continue' }))
            await waitFor(() => expect(api.previewVoice).toHaveBeenCalledTimes(2))
            expect(api.previewVoice.mock.calls[0][0]).toMatchObject({ voice_key: VOICE_KEY_MAREN, settings: null, emotion: null })
        })

        it('asks again when another account signs in to the same tab', async () => {
            api.getUserProfile.mockResolvedValue({ membership: { plan_code: 'pro', previews_left: 12, limits: { voice_preview: { daily_limit: 20 } } } })
            api.previewVoice.mockImplementation(paidPreviewResponse({ cache_key: 'k', previews_left: 11 }, 12))
            const { unmount } = render(<VoiceStudioPage />)
            await findSaved('Harbour master')
            fireEvent.click(await within(cardOf('Harbour master')).findByRole('button', { name: HARBOUR_PAID }))
            fireEvent.click(within(await screen.findByRole('dialog', { name: 'Preview with credits?' })).getByRole('button', { name: 'Continue' }))
            await waitFor(() => expect(api.previewVoice).toHaveBeenCalledTimes(2))
            unmount()

            // User A signs out and user B signs in, without a page reload.
            authSession.continueSignedOut()
            authSession.authenticate('user-b', token)
            setAllTestFeatureFlags(true)
            mockUseAuth.mockReturnValue({ isAuthenticated: true, openLoginModal: vi.fn(), userHash: 'user-b' })
            render(<VoiceStudioPage />)
            await findSaved('Harbour master')
            fireEvent.click(await within(cardOf('Harbour master')).findByRole('button', { name: HARBOUR_PAID }))
            expect(await screen.findByRole('dialog', { name: 'Preview with credits?' })).toBeInTheDocument()
            expect(api.previewVoice).toHaveBeenCalledTimes(3)
        })

        it('shows the previews left that the voice data carried before the account’s own read answers', async () => {
            api.getUserProfile.mockReturnValue(new Promise(() => undefined))
            api.getVoiceContext.mockImplementation(async () => ({ ...contextNow(), allowance: { previewsLeft: 6, freePreviewsLeft: 0 } }))
            render(<VoiceStudioPage />)
            expect(await within(await screen.findByRole('list', { name: 'Voice allowance today' })).findByText('Previews left today: 6')).toBeInTheDocument()
            expect(await within(cardOf('Harbour master')).findByRole('button', { name: HARBOUR_PAID })).toBeInTheDocument()
        })

        it('hides the strip when the server reports no usage', async () => {
            render(<VoiceStudioPage />)
            await findSaved('Harbour master')
            expect(screen.queryByTestId('voice-usage-strip')).not.toBeInTheDocument()
            expect(within(cardOf('Harbour master')).getByRole('button', { name: HARBOUR_PREVIEW })).toBeInTheDocument()
        })

        it('keeps card cache probes available at the hard limit', async () => {
            api.getUserProfile.mockResolvedValue({ membership: { plan_code: 'pro', previews_left: 0, limits: { voice_preview: { daily_limit: 20 } } } })
            render(<VoiceStudioPage />)
            await findSaved('Harbour master')
            await waitFor(() => expect(within(cardOf('Harbour master')).getByRole('button', { name: HARBOUR_PREVIEW })).toBeEnabled())
            expect(screen.getByText('Daily preview limit reached. Previews reset tomorrow.')).toBeInTheDocument()
        })

        it('marks a played card transcript with its language', async () => {
            render(<VoiceStudioPage />)
            await findSaved('Harbour master')
            fireEvent.click(within(cardOf('Harbour master')).getByRole('button', { name: HARBOUR_PREVIEW }))
            const transcript = await within(cardOf('Harbour master')).findByText('Transcript')
            expect(transcript.closest('figure')?.querySelector('blockquote')).toHaveAttribute('lang', 'en')
        })
    })

    describe('free samples and preview notices (AC-S1, AC-P2, 05 §6.4, §7.7)', () => {
        it('an untuned card plays the voice’s free sample from the clip cache, says so before it plays, and sends no request (AC-P2)', async () => {
            render(<VoiceStudioPage />)
            await findSaved('Fireside narrator')
            const hint = await within(cardOf('Fireside narrator')).findByTestId('preset-card-free-sample')
            expect(hint).toHaveTextContent('Free: voice sample')
            const button = within(cardOf('Fireside narrator')).getByRole('button', { name: FIRESIDE_PREVIEW })
            expect(button).toHaveAccessibleDescription('Free: voice sample')
            // A tuned saved voice renders: no free helper.
            expect(within(cardOf('Harbour master')).queryByTestId('preset-card-free-sample')).not.toBeInTheDocument()

            fireEvent.click(button)
            await waitFor(() => expect(api.fetchProtectedMediaBlob).toHaveBeenCalledWith(CATALOG_MAREN_HOUSE.languages[0].sample_url, 'audio/mpeg'))
            expect(api.previewVoice).not.toHaveBeenCalled()
            // Once played, the sample's player says it instead (once per card).
            await waitFor(() => expect(within(cardOf('Fireside narrator')).queryByTestId('preset-card-free-sample')).not.toBeInTheDocument())
            expect(within(cardOf('Fireside narrator')).getAllByText('Free: voice sample')).toHaveLength(1)
        })

        it('no helper when the voice has no sample', async () => {
            data.catalog = [CATALOG_ELDRIN, silentMaren, CATALOG_SELA_LEAVING]
            render(<VoiceStudioPage />)
            await findSaved('Fireside narrator')
            expect(within(cardOf('Fireside narrator')).queryByTestId('preset-card-free-sample')).not.toBeInTheDocument()
        })

        it('"Not enough credits" links to the membership page (05 §6.4)', async () => {
            api.previewVoice.mockRejectedValue(Object.assign(new Error('Payment Required'), { status: 402, code: 'membership_quota_exceeded' }))
            render(<VoiceStudioPage />)
            await findSaved('Harbour master')
            fireEvent.click(within(cardOf('Harbour master')).getByRole('button', { name: HARBOUR_PREVIEW }))
            const card = cardOf('Harbour master')
            expect(await within(card).findByRole('alert')).toHaveTextContent('Not enough credits for another preview.')
            const link = within(card).getByRole('link', { name: 'View membership' })
            expect(link).toHaveAttribute('href', '#/profile')
            // Nothing unsaved on the page: the same tab.
            expect(link).not.toHaveAttribute('target')
        })

        it('a 409 voice_unavailable offers "Pick another voice", which opens the editor on the voice list (05 §6.4)', async () => {
            api.previewVoice.mockRejectedValue(Object.assign(new Error('Conflict'), { status: 409, code: 'voice_unavailable' }))
            render(<VoiceStudioPage />)
            await findSaved('Harbour master')
            fireEvent.click(within(cardOf('Harbour master')).getByRole('button', { name: HARBOUR_PREVIEW }))
            const card = cardOf('Harbour master')
            expect(await within(card).findByRole('alert')).toHaveTextContent('This voice is not available right now.')
            fireEvent.click(within(card).getByRole('button', { name: 'Pick another voice' }))
            const editor = await screen.findByRole('dialog', { name: 'Edit “Harbour master”' })
            expect(await within(editor).findAllByTestId('voice-row')).not.toHaveLength(0)
        })

        it('a token-bucket 429 retries once after its Retry-After (05 §6.4)', async () => {
            api.previewVoice
                .mockRejectedValueOnce(Object.assign(new Error('Too Many Requests'), { status: 429, code: 'rate_limited', retryable: true, retryAfterSeconds: 0 }))
                .mockResolvedValueOnce({ cache_key: 'k', previews_left: 4, source: 'render' })
            render(<VoiceStudioPage />)
            await findSaved('Harbour master')
            fireEvent.click(within(cardOf('Harbour master')).getByRole('button', { name: HARBOUR_PREVIEW }))
            await waitFor(() => expect(api.previewVoice).toHaveBeenCalledTimes(2))
            expect(await within(cardOf('Harbour master')).findByText('Transcript')).toBeInTheDocument()
            expect(within(cardOf('Harbour master')).queryByRole('alert')).not.toBeInTheDocument()
        })

        it('the usage strip shows the danger daily_limit badge when no narration is left (05 §7.7)', async () => {
            api.getUserProfile.mockResolvedValue({ membership: { plan_code: 'pro', previews_left: 3, narration_chars_used: 12_000, narration_chars_limit: 12_000, call_seconds_used: 0, call_seconds_limit: 1_800 } })
            render(<VoiceStudioPage />)
            const strip = await screen.findByRole('list', { name: 'Voice allowance today' })
            await waitFor(() => expect(strip).toHaveTextContent('Narration left today: 0 characters'))
            const badge = within(strip).getByText('Daily voice limit reached. Narration resumes tomorrow.').closest('[data-badge]')
            expect(badge).toHaveAttribute('data-badge', 'daily_limit')
            expect(strip).toHaveTextContent('Call time left today: 30 min')
        })

        it('no daily_limit badge while narration is left', async () => {
            api.getUserProfile.mockResolvedValue({ membership: { plan_code: 'pro', previews_left: 3, narration_chars_used: 11_999, narration_chars_limit: 12_000 } })
            render(<VoiceStudioPage />)
            const strip = await screen.findByRole('list', { name: 'Voice allowance today' })
            await waitFor(() => expect(strip).toHaveTextContent('Narration left today: 1 character'))
            expect(within(strip).queryByText(/Daily voice limit reached/)).not.toBeInTheDocument()
        })

        it('at the hard limit the free-sample card stays playable with its helper, and plays without a request', async () => {
            api.getUserProfile.mockResolvedValue({ membership: { plan_code: 'pro', previews_left: 0, limits: { voice_preview: { daily_limit: 20 } } } })
            render(<VoiceStudioPage />)
            await findSaved('Fireside narrator')
            const sample = within(cardOf('Fireside narrator')).getByRole('button', { name: FIRESIDE_PREVIEW })
            await waitFor(() => expect(sample).toBeEnabled())
            expect(within(cardOf('Fireside narrator')).getByTestId('preset-card-free-sample')).toHaveTextContent('Free: voice sample')
            expect(screen.getByText('Daily preview limit reached. Previews reset tomorrow.')).toBeInTheDocument()
            fireEvent.click(sample)
            await waitFor(() => expect(within(cardOf('Fireside narrator')).queryByTestId('preset-card-free-sample')).not.toBeInTheDocument())
            expect(api.previewVoice).not.toHaveBeenCalled()
        })

        it('saving the saved voice with another voice clears the 409 notice it offered', async () => {
            api.previewVoice.mockRejectedValue(Object.assign(new Error('Conflict'), { status: 409, code: 'voice_unavailable' }))
            const updated = { ...PRESET_V2_USER, voice_key: VOICE_KEY_MAREN, voice_name: 'Maren' }
            api.updateVoicePreset.mockImplementation(async () => {
                data.saved = [updated, PRESET_V2_GLOBAL]
                return updated
            })
            api.listVoiceCatalog.mockResolvedValue({ items: [CATALOG_ELDRIN, CATALOG_MAREN_HOUSE], next_cursor: null })
            render(<VoiceStudioPage />)
            await findSaved('Harbour master')
            fireEvent.click(within(cardOf('Harbour master')).getByRole('button', { name: HARBOUR_PREVIEW }))
            expect(await within(cardOf('Harbour master')).findByRole('alert')).toHaveTextContent('This voice is not available right now.')
            fireEvent.click(within(cardOf('Harbour master')).getByRole('button', { name: 'Pick another voice' }))
            await screen.findByRole('heading', { name: 'Edit “Harbour master”' })
            fireEvent.click(within(await rowOf(VOICE_KEY_MAREN)).getByRole('button', { name: 'Use Maren' }))
            fireEvent.click(screen.getByRole('button', { name: 'Save voice' }))
            await waitFor(() => expect(screen.queryByRole('heading', { name: 'Edit “Harbour master”' })).not.toBeInTheDocument())
            const card = cardOf('Harbour master')
            expect(within(card).queryByRole('alert')).not.toBeInTheDocument()
            expect(within(card).queryByRole('button', { name: 'Pick another voice' })).not.toBeInTheDocument()
        })

        it('"Switch to {replacement}" clears the 409 notice too; a save of another saved voice leaves it alone', async () => {
            const sela = { ...PRESET_V2_USER, preset_id: 'sela-v2', name: 'Night ferry', voice_key: VOICE_KEY_SELA, voice_name: 'Sela' }
            data.saved = [sela, PRESET_V2_USER, PRESET_V2_GLOBAL]
            api.previewVoice.mockRejectedValue(Object.assign(new Error('Conflict'), { status: 409, code: 'voice_unavailable' }))
            api.updateVoicePreset.mockResolvedValue({ ...sela, voice_key: VOICE_KEY_MAREN, voice_name: 'Maren' })
            render(<VoiceStudioPage />)
            await findSaved('Night ferry')
            fireEvent.click(within(cardOf('Night ferry')).getByRole('button', { name: NIGHT_FERRY_PREVIEW }))
            expect(await within(cardOf('Night ferry')).findByRole('alert')).toHaveTextContent('This voice is not available right now.')
            fireEvent.click(await within(cardOf('Night ferry')).findByRole('button', { name: 'Switch to Maren' }))
            await waitFor(() => expect(api.updateVoicePreset).toHaveBeenCalledTimes(1))
            await waitFor(() => expect(within(cardOf('Night ferry')).queryByRole('alert')).not.toBeInTheDocument())

            fireEvent.click(within(cardOf('Night ferry')).getByRole('button', { name: NIGHT_FERRY_PREVIEW }))
            expect(await within(cardOf('Night ferry')).findByRole('alert')).toHaveTextContent('This voice is not available right now.')
            fireEvent.click(within(cardOf('Harbour master')).getByRole('button', { name: 'Edit Harbour master' }))
            await screen.findByRole('heading', { name: 'Edit “Harbour master”' })
            fireEvent.click(screen.getByRole('button', { name: 'Save voice' }))
            await waitFor(() => expect(screen.queryByRole('heading', { name: 'Edit “Harbour master”' })).not.toBeInTheDocument())
            expect(within(cardOf('Night ferry')).getByRole('alert')).toHaveTextContent('This voice is not available right now.')
        })
    })
})

describe('Studio card Preview button (R1-FE-02, 05 §10 audio controls)', () => {
    it('names the saved voice, its voice and language, keeps the visible text short and turns into a named Stop action while its preview runs', async () => {
        api.previewVoice.mockReturnValue(new Promise(() => undefined))
        render(<VoiceStudioPage />)
        await findSaved('Harbour master')
        const harbour = within(cardOf('Harbour master')).getByRole('button', { name: HARBOUR_PREVIEW })
        const fireside = within(cardOf('Fireside narrator')).getByRole('button', { name: FIRESIDE_PREVIEW })
        expect(harbour).toHaveTextContent(/^Preview$/)
        // Not a toggle: its name changes with its state ("Stop", 05 §6.3), so aria-pressed would contradict it (APG).
        expect(harbour).not.toHaveAttribute('aria-pressed')
        expect(fireside).not.toHaveAttribute('aria-pressed')

        fireEvent.click(harbour)
        const stop = await within(cardOf('Harbour master')).findByRole('button', { name: 'Stop the preview of Harbour master' })
        expect(stop).toBe(harbour)
        expect(stop).toHaveTextContent(/^Stop$/)

        fireEvent.click(stop)
        await waitFor(() => expect(harbour).toHaveAccessibleName(HARBOUR_PREVIEW))
        expect(harbour).not.toHaveAttribute('aria-pressed')
    })

    it('names the language the preview request sends (a saved voice language the voice speaks)', async () => {
        data.saved = [{ ...PRESET_V2_USER, preset_id: 'eldrin-es', name: 'Harbour master', language_code: 'es' }]
        render(<VoiceStudioPage />)
        fireEvent.click(await within(await screen.findByTestId('preset-card-v2')).findByRole('button', { name: 'Preview Harbour master, Eldrin, Spanish' }))
        await waitFor(() => expect(api.previewVoice).toHaveBeenCalledTimes(1))
        expect(api.previewVoice.mock.calls[0][0]).toMatchObject({ voice_key: VOICE_KEY_ELDRIN, language: 'es' })
    })

    it('an untuned saved voice names the language of the sample it plays', async () => {
        // Spanish asked, but the voice has no Spanish sample: the English (primary) one plays.
        const idris = catalogVoice({ voice_key: VOICE_KEY_IDRIS, display_name: 'Idris', languages: CATALOG_ELDRIN.languages.map((entry) => (entry.language === 'es' ? { ...entry, sample_url: null as unknown as string } : entry)) })
        data.catalog = [...CATALOG_PAGE, idris]
        data.saved = [{ ...PRESET_V2_GLOBAL, is_global: false, preset_id: 'idris', name: 'Lighthouse keeper', voice_key: VOICE_KEY_IDRIS, voice_name: 'Idris', language_code: 'es' }]
        render(<VoiceStudioPage />)
        expect(await within(await screen.findByTestId('preset-card-v2')).findByRole('button', { name: 'Preview Lighthouse keeper, Idris, English' })).toBeInTheDocument()
    })

    it('names it in the UI language', async () => {
        const { i18n } = await import('@/app/i18n')
        await i18n.changeLanguage('es')
        try {
            render(<VoiceStudioPage />)
            await findSaved('Harbour master')
            expect(await within(cardOf('Harbour master')).findByRole('button', { name: 'Escuchar Harbour master, Eldrin, inglés' })).toHaveTextContent(/^Escuchar$/)
        } finally {
            await i18n.changeLanguage('en')
        }
    })
})

describe('PresetCard preview name (05 §10)', () => {
    const button = () => within(screen.getByTestId('preset-card-v2')).getByRole('button', { name: /^Preview/ })

    it('names the language it is told the preview is heard in, and none when it is not told', () => {
        const { unmount } = render(<PresetCard row={PRESET_V2_USER} catalogItem={CATALOG_ELDRIN} language="en" previewLanguage="es" onPreview={vi.fn()} />)
        expect(button()).toHaveAccessibleName('Preview Harbour master, Eldrin, Spanish')
        unmount()
        render(<PresetCard row={PRESET_V2_USER} catalogItem={CATALOG_ELDRIN} language="en" onPreview={vi.fn()} />)
        expect(button()).toHaveAccessibleName('Preview Harbour master, Eldrin')
    })

    it('keeps "· 1 credit" in the name when the button shows it, the visible text first (WCAG 2.5.3)', () => {
        const { unmount } = render(<PresetCard row={PRESET_V2_USER} catalogItem={CATALOG_ELDRIN} language="en" previewLanguage="en" previewCostsCredit onPreview={vi.fn()} />)
        const paid = within(screen.getByTestId('preset-card-v2')).getByRole('button', { name: HARBOUR_PAID })
        expect(paid).toHaveTextContent(/^Preview · 1 credit$/)
        unmount()
        render(<PresetCard row={PRESET_V2_USER} catalogItem={CATALOG_ELDRIN} language="en" previewCostsCredit onPreview={vi.fn()} />)
        expect(button()).toHaveAccessibleName('Preview · 1 credit: Harbour master, Eldrin')
    })

    it('marks a recommended saved voice as such', () => {
        render(<PresetCard row={PRESET_V2_GLOBAL} catalogItem={CATALOG_MAREN_HOUSE} language="en" onPreview={vi.fn()} />)
        expect(within(screen.getByTestId('preset-card-v2')).getByText('Recommended')).toBeInTheDocument()
    })

    it('starts the paid name with its visible text in Spanish', async () => {
        const { i18n } = await import('@/app/i18n')
        await i18n.changeLanguage('es')
        try {
            render(<PresetCard row={PRESET_V2_USER} catalogItem={CATALOG_ELDRIN} language="en" previewLanguage="en" previewCostsCredit onPreview={vi.fn()} />)
            const paid = within(screen.getByTestId('preset-card-v2')).getByRole('button', { name: 'Escuchar · 1 crédito: Harbour master, Eldrin, inglés' })
            expect(paid).toHaveTextContent(/^Escuchar · 1 crédito$/)
        } finally {
            await i18n.changeLanguage('en')
        }
    })
})
