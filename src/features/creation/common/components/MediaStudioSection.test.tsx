import { i18n } from '@/app/i18n'
import wire from '@/test/fixtures/builtinMedia.json'
import { imageModels } from '@/shared/ai/imageModels'
import { referenceQuote } from '@/test/fixtures/characterVisual'
import { musicModels } from '@/shared/ai/musicModels'
import { CreditsContext } from '@/features/credits/context'
import { creditFixture, fixtureContext } from '@/features/credits/credit.fixtures'
import { act, fireEvent, render, screen, waitFor, within } from '@testing-library/react'
import { afterEach, beforeEach, describe, expect, it, vi, type Mock } from 'vitest'
import { MediaStudioSection, type MediaStudioSectionProps } from './MediaStudioSection'
import { apiService } from '@/infrastructure/api'
import { AuthContext } from '@/app/providers/AuthProvider'
import { authSession } from '@/infrastructure/api/authSession'
import { imageKeyEndpoint, providerKeyVault } from '@/infrastructure/api/providerKeyVault'
import { emptyList, gptProfile, kreaProfile, passedOverList, personalProfile, userList } from '@/features/imageProfiles/imageProfileFixtures'
import { choirModel, musicModelList, sketchModel, songModel, withMusicChoice } from '@/features/musicModels/musicModelFixtures'
import { taskFromThemeSongJob, type BackgroundTaskPublic, type ThemeSongJobPublic } from '@/shared'
import type { ReactNode } from 'react'
import {
    createWorkspaceTestState,
    OTHER_WORKSPACE_ID,
    WorkspaceTestProvider,
} from '@/shared/hooks/testing/workspaceTestUtils'

// Personal provider keys only travel over HTTPS.
vi.mock('@/infrastructure/api/baseUrl', () => ({ API_BASE_URL: 'https://api.test.invalid' }))

// Treat relative URLs as-is so the thumbnail/lightbox render in tests.
vi.mock('@/infrastructure/api', () => {
    const apiService: Record<string, unknown> = {
        quoteMedia: vi.fn(async () => null),
        uploadCardImage: vi.fn(),
        listImageJobs: vi.fn(),
        generateCardPortrait: vi.fn(),
        getCreditReceipt: vi.fn(),
        getImageJob: vi.fn(),
        setImagePreference: vi.fn(),
        getImageProfiles: vi.fn(async () => ({ version: 'img-none', items: [], system_default_profile_id: null, user_default_profile_id: null,
            effective_default_profile_id: null, default_problem: null })),
        waitForImageJob: vi.fn(),
        generateThemeSong: vi.fn(),
        listThemeSongs: vi.fn(),
        getThemeSongModels: vi.fn(),
        setThemeSongPreference: vi.fn(),
    }
    // Workspace R1: a captured card workspace gets its own scoped client (here: a tagged view of the mock).
    apiService.withWorkspace = vi.fn((workspaceId: string) => Object.assign(Object.create(apiService), {
        workspaceScope: { workspaceId, initialCollectionIds: [] },
    }))
    return {
        apiService,
        // The model context tells a refusal from a failure by this class.
        ApiError: class ApiError extends Error {},
        resolveMediaUrl: (u?: string | null) => (u == null || u === '' ? undefined : u),
    }
})

// The app's task list, as BackgroundTasksProvider keeps it: a registered job is listed, and its later status
// arrives through `background.set` (the provider's poll).
const background = vi.hoisted(() => {
    let tasks: unknown[] = []
    const listeners = new Set<() => void>()
    return {
        get: () => tasks,
        set(next: unknown[]) { tasks = next; for (const listener of listeners) listener() },
        subscribe(listener: () => void) { listeners.add(listener); return () => { listeners.delete(listener) } },
        register: vi.fn(),
    }
})

vi.mock('@/app/hooks', async () => {
    const { useSyncExternalStore } = await import('react')
    return {
        useBackgroundTasks: () => ({
            tasks: useSyncExternalStore(background.subscribe, background.get) as BackgroundTaskPublic[],
            registerThemeSongJob: background.register,
        }),
    }
})

// The player reads the app's playlist; here it only shows what it would play.
vi.mock('@/ui/components/audio', () => ({
    AudioWavePlayer: ({ src }: { src: string }) => <p data-testid="theme-player">{src}</p>,
}))

const uploadMock = apiService.uploadCardImage as unknown as Mock
const musicReadMock = apiService.getThemeSongModels as unknown as Mock
const musicWriteMock = apiService.setThemeSongPreference as unknown as Mock

// The committed workspace's client is the mocked singleton itself.
function wrapper({ children }: { children: ReactNode }) {
    return <WorkspaceTestProvider state={createWorkspaceTestState({ api: apiService })}>{children}</WorkspaceTestProvider>
}

function renderPanel(overrides: Partial<MediaStudioSectionProps> = {}, credits?: typeof fixtureContext) {
    const props: MediaStudioSectionProps = {
        cardType: 'character',
        noun: 'character',
        template: { name: 'Elara' },
        onImageUrl: vi.fn(),
        onThemeSongUrl: vi.fn(),
        ensureSaved: vi.fn(),
        isAuthenticated: true,
        onAuthRequired: vi.fn(),
        layout: 'compact',
        ...overrides,
    }
    const panel = <MediaStudioSection {...props} />
    return { props, ...render(credits ? <CreditsContext.Provider value={credits}>{panel}</CreditsContext.Provider> : panel, { wrapper }) }
}

const token = `header.${btoa(JSON.stringify({ project_hash: 'project-one' }))}.signature`

// Signed in for every test; signing out afterwards drops the shared model lists, so each test reads its own.
beforeEach(() => {
    authSession.continueSignedOut()
    authSession.authenticate('alice', token)
    musicReadMock.mockResolvedValue(musicModelList)
    musicWriteMock.mockImplementation(async (alias: string | null) => withMusicChoice(alias ?? musicModelList.default_alias))
    background.set([])
    background.register.mockImplementation((job: ThemeSongJobPublic) => {
        background.set([taskFromThemeSongJob(job), ...(background.get() as BackgroundTaskPublic[]).filter(task => task.task_id !== job.job_id)])
    })
})
afterEach(() => {
    providerKeyVault.clear()
    authSession.continueSignedOut()
    vi.clearAllMocks()
})

/** The generation's own progress line. The model pickers keep quiet live regions of their own. */
const progress = () => screen.queryAllByRole('status').find(node => node.textContent)
const imageModel = (name: string) => screen.findByRole('button', { name: `Image model: ${name}` })

describe('MediaStudioSection image actions', () => {
    it('uses the asset id from image history for a chat reference and leaves the portrait alone', async () => {
        const onChoose = vi.fn()
        const list = apiService.listImageJobs as unknown as Mock
        list.mockResolvedValueOnce({ items: [{ created_at: '2026-12-01T12:00:00Z',
            assets: [{ asset_id: 'face', url: '/images/assets/face' }] }], next_offset: null })
        const { props } = renderPanel({ chatReference: { onChoose, disabled: false } })
        fireEvent.click(screen.getByRole('button', { name: 'Browse your gallery' }))
        fireEvent.click(await screen.findByRole('button', { name: 'Use in chats' }))
        expect(onChoose).toHaveBeenCalledExactlyOnceWith('face')
        expect(props.onImageUrl).not.toHaveBeenCalled()
        expect(props.ensureSaved).not.toHaveBeenCalled()
    })

    it.each([
        ['character', 'portrait'],
        ['world', 'setting image'],
        ['item', 'item image'],
        ['adventure_template', 'cover image'],
    ] as const)('names the image of a %s on the button that makes it', (cardType, image) => {
        const { unmount } = renderPanel({ cardType, layout: 'full' })
        expect(screen.getByRole('button', { name: `Generate ${image}` })).toBeInTheDocument()
        unmount()
        renderPanel({ cardType, layout: 'full', imageUrl: '/portrait.png' })
        expect(screen.getByRole('button', { name: `Regenerate ${image}` })).toBeInTheDocument()
    })

    it('Remove clears the image via onImageUrl(undefined)', () => {
        const onImageUrl = vi.fn()
        renderPanel({ imageUrl: '/portrait.png', onImageUrl })

        fireEvent.click(screen.getByRole('button', { name: /remove image/i }))
        expect(onImageUrl).toHaveBeenCalledWith(undefined)
    })

    it('View opens a lightbox (close affordance appears)', async () => {
        renderPanel({ imageUrl: '/portrait.png' })

        expect(screen.queryByRole('button', { name: /close/i })).toBeNull()
        fireEvent.click(screen.getByRole('button', { name: /view image/i }))
        expect(await screen.findByRole('button', { name: /close/i })).toBeInTheDocument()
    })

    it('Replace uploads the chosen file and sets the returned URL', async () => {
        uploadMock.mockResolvedValue({ asset_id: 'a', url: '/generated-images/uploads/up.png', content_type: 'image/png' })
        const onImageUrl = vi.fn()
        const { container } = renderPanel({ onImageUrl })

        const input = container.querySelector('input[type="file"]') as HTMLInputElement
        const file = new File([new Uint8Array([0x89, 0x50, 0x4e, 0x47])], 'p.png', { type: 'image/png' })
        fireEvent.change(input, { target: { files: [file] } })

        await waitFor(() => expect(onImageUrl).toHaveBeenCalledWith('/generated-images/uploads/up.png'))
        expect(uploadMock).toHaveBeenCalledTimes(1)
        expect(uploadMock.mock.calls[0][0]).toBe(file)
    })

    it('rejects a non-image file without calling the API', async () => {
        const onImageUrl = vi.fn()
        const { container } = renderPanel({ onImageUrl })

        const input = container.querySelector('input[type="file"]') as HTMLInputElement
        const file = new File(['hello'], 'notes.txt', { type: 'text/plain' })
        fireEvent.change(input, { target: { files: [file] } })

        expect(await screen.findByText(/jpeg, png, or webp/i)).toBeInTheDocument()
        expect(uploadMock).not.toHaveBeenCalled()
        expect(onImageUrl).not.toHaveBeenCalled()
    })
})

describe('MediaStudioSection image generation', () => {
    const genMock = apiService.generateCardPortrait as unknown as Mock
    const waitMock = apiService.waitForImageJob as unknown as Mock

    it('shows still-running copy (not a failure) when the wait deadline passes', async () => {
        genMock.mockResolvedValue({ job_id: 'j1', status: 'pending' })
        // pollUntilTerminal returns the job as-is when the deadline passes first.
        waitMock.mockResolvedValue({ job_id: 'j1', status: 'in_progress' })
        const onImageUrl = vi.fn()
        renderPanel({ onImageUrl })

        fireEvent.click(screen.getByRole('button', { name: /generate profile image/i }))

        expect(await screen.findByText(/taking a while/i)).toBeInTheDocument()
        expect(progress()).toHaveTextContent(/taking a while/i)
        expect(screen.queryByRole('alert')).not.toBeInTheDocument()
        expect(onImageUrl).not.toHaveBeenCalled()
    })

    it('surfaces the live job stage while waiting', async () => {
        genMock.mockResolvedValue({ job_id: 'j1', status: 'pending' })
        let resolveWait!: (job: unknown) => void
        waitMock.mockImplementation(
            (_id: string, opts: { onUpdate?: (job: unknown) => void }) => {
                opts.onUpdate?.({ job_id: 'j1', status: 'mirroring' })
                return new Promise((res) => {
                    resolveWait = res
                })
            },
        )
        const onImageUrl = vi.fn()
        renderPanel({ onImageUrl })

        fireEvent.click(screen.getByRole('button', { name: /generate profile image/i }))

        await waitFor(() => expect(progress()).toHaveTextContent('Saving image…'))

        resolveWait({ job_id: 'j1', status: 'completed', assets: [{ url: '/img.png' }] })
        await waitFor(() => expect(onImageUrl).toHaveBeenCalledWith('/img.png'))
        expect(progress()).toBeUndefined()
    })

    it.each(['compact', 'full'] as const)('shows immediate feedback and live stages in the %s layout', async (layout) => {
        let resolveStart!: (job: unknown) => void
        let resolveWait!: (job: unknown) => void
        let onUpdate!: (job: unknown) => void
        genMock.mockImplementation(() => new Promise((resolve) => { resolveStart = resolve }))
        waitMock.mockImplementation((_id: string, opts: { onUpdate: (job: unknown) => void }) => {
            onUpdate = opts.onUpdate
            return new Promise((resolve) => { resolveWait = resolve })
        })
        const { props } = renderPanel({ layout })

        // Clicked before the image model list arrived: busy at once, the job starts once it is in.
        fireEvent.click(screen.getByRole('button', { name: /generate (profile image|portrait)/i }))
        expect(progress()).toHaveTextContent('Starting image generation…')
        expect(screen.getByRole('button', { name: 'Generating…' })).toBeDisabled()
        await waitFor(() => expect(genMock).toHaveBeenCalledTimes(1))
        expect(progress()).toHaveTextContent('Starting image generation…')

        await act(async () => { resolveStart({ job_id: 'j1', status: 'pending' }) })
        expect(progress()).toHaveTextContent('Image queued…')
        act(() => { onUpdate({ job_id: 'j1', status: 'in_progress' }) })
        expect(progress()).toHaveTextContent('Generating image…')
        await act(async () => { resolveWait({ job_id: 'j1', status: 'completed', assets: [{ url: '/img.png' }] }) })
        expect(props.onImageUrl).toHaveBeenCalledWith('/img.png')
        expect(progress()).toBeUndefined()
    })

    it('explains that stopping the wait does not cancel the server job', async () => {
        genMock.mockResolvedValue({ job_id: 'j1', status: 'pending' })
        waitMock.mockImplementation((_id: string, { signal }: { signal: AbortSignal }) => new Promise((_resolve, reject) => {
            signal.addEventListener('abort', () => reject(new DOMException('Aborted', 'AbortError')), { once: true })
        }))
        renderPanel()
        fireEvent.click(screen.getByRole('button', { name: /generate profile image/i }))
        await waitFor(() => expect(progress()).toHaveTextContent('Image queued…'))
        fireEvent.click(screen.getByRole('button', { name: 'Stop waiting' }))
        await waitFor(() => expect(progress()).toHaveTextContent(/check your gallery/i))
        expect(screen.queryByRole('alert')).not.toBeInTheDocument()
    })
})

describe('MediaStudioSection image model', () => {
    const genMock = apiService.generateCardPortrait as unknown as Mock
    const profilesMock = apiService.getImageProfiles as unknown as Mock
    const waitMock = apiService.waitForImageJob as unknown as Mock
    const KEY = 'FAKE_FAL_KEY_CANARY'
    const appDefault = { ...userList, user_default_profile_id: null, effective_default_profile_id: kreaProfile.profile_id }
    const apiError = (status: number, message: string, category: string, code: string) => Object.assign(new Error(message), { status, category, code })

    it.each(['compact', 'full'] as const)('blocks exhausted media quotas before saving or submitting in %s', async layout => {
        profilesMock.mockResolvedValueOnce(appDefault)
        const balance = creditFixture()
        const images = balance.limits.card_image_generation
        images.used = images.daily_limit - 1
        images.pending = 1
        balance.limits.theme_song_generation.used = 1
        const { props } = renderPanel({ layout }, { ...fixtureContext, balance })
        const art = await screen.findByRole('button', { name: /generate (profile image|portrait)/i })
        const song = await screen.findByRole('button', { name: /generate theme/i })
        expect(art).toBeDisabled()
        expect(song).toBeDisabled()
        fireEvent.click(art)
        fireEvent.click(song)
        expect(props.ensureSaved).not.toHaveBeenCalled()
        expect(genMock).not.toHaveBeenCalled()
        expect(apiService.generateThemeSong).not.toHaveBeenCalled()
    })

    it('sends the default app model and no key', async () => {
        profilesMock.mockResolvedValueOnce(appDefault)
        genMock.mockResolvedValue({ job_id: 'j1', status: 'completed', assets: [{ url: '/img.png' }] })
        const { props } = renderPanel()

        expect(await imageModel('Krea 2 Turbo, recommended')).toBeInTheDocument()
        fireEvent.click(screen.getByRole('button', { name: /generate profile image/i }))

        await waitFor(() => expect(props.onImageUrl).toHaveBeenCalledWith('/img.png'))
        expect(genMock.mock.calls[0][0]).toMatchObject({ image_profile_id: kreaProfile.profile_id })
        expect(genMock.mock.calls[0][0]).not.toHaveProperty('credentials')
    })

    it('shows one image model picker, and no prompt writer to a user', async () => {
        profilesMock.mockResolvedValueOnce(appDefault)
        renderPanel()

        expect(await imageModel('Krea 2 Turbo, recommended')).toBeInTheDocument()
        expect(screen.getAllByRole('button', { name: /^Image model:/ })).toHaveLength(1)
        expect(await screen.findAllByRole('button', { name: /^Music model:/ })).toHaveLength(1)
        expect(screen.queryByText(/writes the image prompt/i)).not.toBeInTheDocument()
        expect(screen.queryByText(/writes the tags and lyrics/i)).not.toBeInTheDocument()
    })

    it('shows root the model that writes each prompt, under its picker', async () => {
        profilesMock.mockResolvedValueOnce(appDefault)
        render(<AuthContext.Provider value={{ user: { user_type: 'root' } } as never}>
            <MediaStudioSection cardType="character" noun="character" template={{ name: 'Elara' }} onImageUrl={vi.fn()} onThemeSongUrl={vi.fn()}
                ensureSaved={vi.fn()} isAuthenticated onAuthRequired={vi.fn()} layout="compact" />
        </AuthContext.Provider>, { wrapper })

        expect(await imageModel('Krea 2 Turbo, recommended')).toBeInTheDocument()
        expect(screen.getByText('Root: the model that writes the image prompt')).toBeInTheDocument()
        expect(screen.getByText('Root: the model that writes the tags and lyrics')).toBeInTheDocument()
    })

    it('lists the models with what each costs, and takes the key of an own model in the panel', async () => {
        profilesMock.mockResolvedValueOnce(appDefault)
        genMock.mockResolvedValue({ job_id: 'j1', status: 'completed', assets: [{ url: '/img.png' }] })
        const { props } = renderPanel({}, fixtureContext)

        fireEvent.click(await imageModel('Krea 2 Turbo, recommended'))
        const panel = screen.getByRole('dialog', { name: 'Image model' })
        expect(within(panel).getByRole('option', { name: /GPT Image 2.5 Flare/ })).toBeInTheDocument()
        fireEvent.click(within(panel).getByRole('option', { name: /My Sana.*your key/ }))

        // Picked at once; the panel stays open for the key.
        expect(await imageModel('My Sana, needs your key')).toBeInTheDocument()
        fireEvent.change(within(panel).getByLabelText('Your fal.ai key'), { target: { value: KEY } })
        fireEvent.click(within(panel).getByRole('button', { name: 'Use key' }))
        expect(await within(panel).findByText('Your fal.ai key is kept in this tab until you close or reload it.')).toBeInTheDocument()

        fireEvent.click(screen.getByRole('button', { name: /generate profile image/i }))
        await waitFor(() => expect(props.onImageUrl).toHaveBeenCalledWith('/img.png'))
        expect(genMock.mock.calls[0][0]).toMatchObject({ image_profile_id: personalProfile.profile_id, credentials: { api_key: KEY } })
        expect(screen.queryByRole('dialog', { name: 'Your fal.ai key' })).not.toBeInTheDocument()
        expect(JSON.stringify(localStorage)).not.toContain(KEY)
    })

    it('asks for the personal key first, then sends it with that one request', async () => {
        profilesMock.mockResolvedValueOnce(userList)
        genMock.mockResolvedValue({ job_id: 'j1', status: 'completed', assets: [{ url: '/img.png' }] })
        const { props } = renderPanel()

        expect(await imageModel('My Sana, needs your key')).toBeInTheDocument()
        fireEvent.click(screen.getByRole('button', { name: /generate profile image/i }))

        expect(await screen.findByRole('dialog', { name: 'Your fal.ai key' })).toBeInTheDocument()
        expect(genMock).not.toHaveBeenCalled()
        fireEvent.change(screen.getByLabelText('API key'), { target: { value: KEY } })
        fireEvent.click(screen.getByRole('button', { name: 'Use key' }))

        await waitFor(() => expect(props.onImageUrl).toHaveBeenCalledWith('/img.png'))
        expect(genMock.mock.calls[0][0]).toMatchObject({ image_profile_id: personalProfile.profile_id, credentials: { api_key: KEY } })
        expect(await imageModel('My Sana · your key, your default')).toBeInTheDocument()
        expect(JSON.stringify(localStorage)).not.toContain(KEY)
    })

    it('drops a rejected personal key so the next attempt asks again', async () => {
        providerKeyVault.remember(imageKeyEndpoint('fal'), KEY)
        profilesMock.mockResolvedValueOnce(userList)
        // A personal fal key runs directly: the job is accepted, then fails while waiting.
        genMock.mockResolvedValue({ job_id: 'j1', status: 'in_progress' })
        waitMock.mockResolvedValue({ job_id: 'j1', status: 'failed',
            error: { category: 'provider_completion', detail: 'The image provider rejected the API key.', code: 'provider_credentials_rejected' } })
        renderPanel()

        expect(await imageModel('My Sana · your key, your default')).toBeInTheDocument()
        fireEvent.click(screen.getByRole('button', { name: /generate profile image/i }))

        expect(await screen.findByRole('alert')).toHaveTextContent('The provider rejected your key.')
        expect(providerKeyVault.has(imageKeyEndpoint('fal'))).toBe(false)
        expect(await imageModel('My Sana, needs your key')).toBeInTheDocument()
    })

    it.each(['image_profile_unavailable', 'IMAGE_PROFILE_NOT_FOUND'])('explains a %s profile and reloads the picker', async (code) => {
        profilesMock.mockResolvedValueOnce(appDefault)
        // Archived elsewhere in the meantime: the reload no longer lists it.
        profilesMock.mockResolvedValueOnce({ ...appDefault, version: 'img-user-3', items: appDefault.items.filter(item => item.profile_id !== gptProfile.profile_id) })
        genMock.mockRejectedValue(apiError(404, 'Image resource not found.', 'not_found', code))
        renderPanel()

        fireEvent.click(await imageModel('Krea 2 Turbo, recommended'))
        fireEvent.click(screen.getByRole('option', { name: /GPT Image 2.5 Flare/ }))
        expect(await imageModel('GPT Image 2.5 Flare')).toBeInTheDocument()
        fireEvent.click(screen.getByRole('button', { name: /generate profile image/i }))

        const alert = await screen.findByRole('alert')
        expect(alert).toHaveTextContent(code.toUpperCase() === 'IMAGE_PROFILE_UNAVAILABLE'
            ? 'This image model is not available right now.' : 'This image model no longer exists.')
        expect(alert).not.toHaveTextContent(/save the card first/i)
        expect(genMock.mock.calls[0][0]).toMatchObject({ image_profile_id: gptProfile.profile_id })
        await waitFor(() => expect(profilesMock).toHaveBeenCalledTimes(2))
        // The reload revalidates the list it holds.
        expect(profilesMock.mock.calls[1][0]).toMatchObject({ version: appDefault.version })
        expect(await imageModel('Krea 2 Turbo, recommended')).toBeInTheDocument()
    })

    it('says when the user’s default was passed over, and what is used instead', async () => {
        profilesMock.mockResolvedValueOnce(passedOverList)
        renderPanel({}, fixtureContext)

        fireEvent.click(await imageModel('Krea 2 Turbo, recommended'))
        expect(within(screen.getByRole('dialog', { name: 'Image model' })).getByText(
            'Your default, "Gemini Flash Image", can\'t run now: the app has no key for its provider. "Krea 2 Turbo" is used instead.',
        )).toBeInTheDocument()
    })

    it('loads a failed list before generating, so a personal default asks for its key', async () => {
        profilesMock.mockRejectedValueOnce(new Error('offline'))
        profilesMock.mockResolvedValueOnce(userList)
        renderPanel()

        expect(await imageModel('Model, could not be loaded')).toBeInTheDocument()
        fireEvent.click(screen.getByRole('button', { name: /generate profile image/i }))

        expect(await screen.findByRole('dialog', { name: 'Your fal.ai key' })).toBeInTheDocument()
        expect(genMock).not.toHaveBeenCalled()
        expect(await imageModel('My Sana, needs your key')).toBeInTheDocument()
    })

    it('does not dispatch an unreviewed default after both reads fail', async () => {
        profilesMock.mockRejectedValueOnce(new Error('offline')).mockRejectedValueOnce(new Error('offline'))
        renderPanel()
        await imageModel('Model, could not be loaded')
        fireEvent.click(screen.getByRole('button', { name: /generate profile image/i }))
        await waitFor(() => expect(profilesMock).toHaveBeenCalledTimes(2))
        expect(genMock).not.toHaveBeenCalled()
    })

    it('asks for the key when a confirmed legacy list did not know the new personal default', async () => {
        profilesMock.mockResolvedValueOnce(emptyList)
        profilesMock.mockResolvedValueOnce(userList)
        genMock.mockRejectedValueOnce(apiError(422, 'This profile runs on your own provider key; add the key before generating.',
            'validation', 'provider_credentials_missing'))
        genMock.mockResolvedValueOnce({ job_id: 'j1', status: 'completed', assets: [{ url: '/img.png' }] })
        const { props } = renderPanel()

        await waitFor(() => expect(screen.queryByRole('status', { name: 'Loading image model' })).not.toBeInTheDocument())
        fireEvent.click(screen.getByRole('button', { name: /generate profile image/i }))

        expect(await screen.findByRole('dialog', { name: 'Your fal.ai key' })).toBeInTheDocument()
        // Still unknown when it was sent: the server resolved the default.
        expect(genMock.mock.calls[0][0]).not.toHaveProperty('image_profile_id')
        fireEvent.change(screen.getByLabelText('API key'), { target: { value: KEY } })
        fireEvent.click(screen.getByRole('button', { name: 'Use key' }))

        await waitFor(() => expect(props.onImageUrl).toHaveBeenCalledWith('/img.png'))
        expect(genMock.mock.calls[1][0]).toMatchObject({ image_profile_id: personalProfile.profile_id, credentials: { api_key: KEY } })
    })

    it('offers a retry when the list could not be loaded', async () => {
        profilesMock.mockRejectedValueOnce(new Error('offline'))
        profilesMock.mockResolvedValueOnce(appDefault)
        renderPanel()

        fireEvent.click(await imageModel('Model, could not be loaded'))
        expect(screen.getByRole('alert')).toHaveTextContent('Image models couldn\'t be loaded.')
        fireEvent.click(screen.getByRole('button', { name: 'Retry' }))
        expect(await imageModel('Krea 2 Turbo, recommended')).toBeInTheDocument()
        expect(screen.queryByText('Image models couldn\'t be loaded.')).not.toBeInTheDocument()
    })

    it('shows a failed job’s own detail', async () => {
        profilesMock.mockResolvedValueOnce(appDefault)
        genMock.mockResolvedValue({ job_id: 'j1', status: 'pending' })
        waitMock.mockResolvedValue({ job_id: 'j1', status: 'failed',
            error: { category: 'provider_completion', detail: 'The image provider rejected the request settings.', code: 'provider_request_rejected' } })
        renderPanel()

        expect(await imageModel('Krea 2 Turbo, recommended')).toBeInTheDocument()
        fireEvent.click(screen.getByRole('button', { name: /generate profile image/i }))
        expect(await screen.findByRole('alert')).toHaveTextContent('The image provider rejected the request settings.')
    })

    it('shows no image or music model picker to a visitor', () => {
        renderPanel({ isAuthenticated: false })
        expect(screen.queryByRole('button', { name: /^Image model:/ })).not.toBeInTheDocument()
        expect(screen.queryByRole('button', { name: /^Music model:/ })).not.toBeInTheDocument()
        expect(profilesMock).not.toHaveBeenCalled()
        expect(musicReadMock).not.toHaveBeenCalled()
    })
})

describe('Builtin portrait approval', () => {
    const picture = wire.images.items[0]
    const draw = apiService.generateCardPortrait as unknown as Mock
    const receipt = apiService.getCreditReceipt as unknown as Mock
    const resume = apiService.getImageJob as unknown as Mock
    const models = apiService.getImageProfiles as unknown as Mock
    const quotes = apiService.quoteMedia as unknown as Mock
    const generate = () => screen.findByRole('button', { name: /generate (profile|setting) image/i })
    const review = () => within(screen.getByRole('dialog', { name: 'Review image' }))
    const send = () => fireEvent.click(review().getByRole('button', { name: 'Generate' }))
    const recover = async () => fireEvent.click(await screen.findByRole('button', { name: 'Check image status' }))
    const completed = { job_id: 'original', status: 'completed', assets: [{ url: '/result.png' }] }

    function setup(props: Partial<MediaStudioSectionProps> = {}, list: unknown = wire.images) {
        const balance = creditFixture()
        balance.prices.images[picture.offer.price_key] = { scene: 6, portrait: 9, square: 9, landscape: 9 }
        const credits = { ...fixtureContext, balance }
        models.mockResolvedValueOnce(list)
        quotes.mockImplementation(async ({ activity }) => activity !== 'card_image_generation' ? null : {
            ...referenceQuote(9), operation: activity, as_of: balance.as_of, expires_at: Math.floor(Date.parse(balance.as_of) / 1000) + 300,
            basis: { effective_model: picture.model_id, offering_revision: picture.offer.offering_revision },
        })
        return { ...renderPanel(props, credits), credits }
    }

    afterEach(() => { quotes.mockResolvedValue(null) })

    it('keeps all the direction and card details on cancel and sends only after explicit approval', async () => {
        const template = { name: 'Glass Coast', subtype: 'Archipelago', description: 'An emerald sea',
            category: [{ name: 'Wind', description: 'On the islands', attributes: [{ gusts: 'East' }] }] }
        const { props } = setup({ cardType: 'world', template })
        const direction = screen.getByRole('textbox', { name: /add art direction/i })
        const idea = 'Glass, sea foam and feathers. '.repeat(129) + 'Keep the bronze ship.'
        fireEvent.change(direction, { target: { value: idea } })
        const button = await generate()
        await waitFor(() => expect(button).toBeEnabled())
        fireEvent.click(button)
        expect(review().getByText(idea)).toBeVisible()
        expect(review().getByText(/Glass Coast · Archipelago/)).toBeVisible()
        expect(review().getByText(/16:9/)).toBeVisible()
        expect(review().getByText('gusts · East')).toBeVisible()
        expect(JSON.stringify(quotes.mock.calls)).not.toContain('Glass Coast')
        fireEvent.click(review().getByRole('button', { name: 'Cancel' }))
        expect(draw).not.toHaveBeenCalled()
        expect(direction).toHaveValue(idea)
        draw.mockResolvedValueOnce(completed)
        fireEvent.click(button)
        send()
        await waitFor(() => expect(props.onImageUrl).toHaveBeenCalledWith('/result.png'))
        expect(draw.mock.calls[0][0]).toEqual({ ...template, extra_direction: idea, aspect_ratio: '16:9',
            card_type: 'world', image_profile_id: picture.profile_id })
        const options = draw.mock.calls[0][1]
        expect(options).toMatchObject({ requestId: expect.any(String), idempotencyKey: options.requestId,
            referenceCount: 0, maxCredits: 9, offeringRevision: picture.offer.offering_revision })
        expect(apiService.setImagePreference).not.toHaveBeenCalled()
    })

    it.each(['workspace', 'login', 'draft', 'offer'] as const)('retires open consent after a change of %s', async change => {
        const { rerender, props, credits } = setup()
        const button = await generate()
        await waitFor(() => expect(button).toBeEnabled())
        fireEvent.click(button)
        expect(review().getByRole('button', { name: 'Generate' })).toBeEnabled()
        if (change === 'login') {
            models.mockResolvedValueOnce(wire.images)
            await act(async () => { authSession.authenticate('bob', token) })
        } else if (change === 'offer') {
            models.mockResolvedValueOnce({ ...wire.images, items: [{ ...picture, offer: { ...picture.offer, offering_revision: 'b'.repeat(64) } }] })
            await act(async () => { await imageModels.refresh() })
        } else {
            const changed = change === 'workspace' ? { workspaceId: OTHER_WORKSPACE_ID } : { template: { name: 'Rin' } }
            rerender(<CreditsContext.Provider value={credits}><MediaStudioSection {...props} {...changed} /></CreditsContext.Provider>)
        }
        expect(await review().findByRole('alert')).toHaveTextContent(/request has changed/i)
        expect(review().queryByRole('button', { name: /generate/i })).toBeNull()
        expect(draw).not.toHaveBeenCalled()
        expect(apiService.setImagePreference).not.toHaveBeenCalled()
    })

    it('preserves an unavailable saved choice until a builtin replacement is picked for this editor only', async () => {
        const blocked = { ...picture, name: 'Unavailable', available: false, profile_id: 'withdrawn',
            offer: { ...picture.offer, uses: { ...picture.offer.uses, card_image_generation: {
                executable: false, selectable: false, reason: 'provider_unavailable',
            } } } }
        const fallback = { ...wire.images, items: [blocked, picture, personalProfile],
            default_problem: { code: 'IMAGE_PROVIDER_UNAVAILABLE', profile_id: blocked.profile_id, source: 'user_default' },
            user_default_profile_id: blocked.profile_id }
        setup({}, fallback)
        expect(await screen.findByText(/The provider is unavailable. Choose another model/)).toBeVisible()
        expect(screen.getByRole('button', { name: 'Generate profile image' })).toBeDisabled()
        fireEvent.click(screen.getByRole('button', { name: /Image model: Unavailable/ }))
        expect(screen.getByRole('option', { name: /My Sana/ })).toBeInTheDocument()
        fireEvent.click(screen.getByRole('option', { name: /^Demo image.*Demo Media/ }))
        const button = await generate()
        await waitFor(() => expect(button).toBeEnabled())
        fireEvent.click(button)
        expect(review().getByText(/Demo Media gets the prompt/)).toBeVisible()
        fireEvent.click(review().getByRole('button', { name: 'Cancel' }))
        expect(draw).not.toHaveBeenCalled()
        expect(apiService.setImagePreference).not.toHaveBeenCalled()
    })

    it('treats an explicit platform refusal as a refusal, preserves the editor and never asks for a key', async () => {
        draw.mockRejectedValueOnce({ status: 503, code: 'image_provider_unavailable', message: 'internal detail' })
        setup()
        const input = screen.getByRole('textbox', { name: /add art direction/i })
        fireEvent.change(input, { target: { value: 'Amber lantern' } })
        const button = await generate()
        await waitFor(() => expect(button).toBeEnabled())
        models.mockResolvedValueOnce(wire.images)
        fireEvent.click(button)
        send()
        expect(await screen.findByText(/connection to this provider is unavailable/i)).toBeVisible()
        expect(input).toHaveValue('Amber lantern')
        expect(screen.queryByText(/internal detail/)).toBeNull()
        expect(screen.queryByRole('dialog')).toBeNull()
        expect(screen.queryByRole('button', { name: 'Check image status' })).toBeNull()
        expect(receipt).not.toHaveBeenCalled()
        expect(draw).toHaveBeenCalledOnce()
    })

    it('checks the original receipt and refuses an unrelated job without a second admission', async () => {
        draw.mockRejectedValueOnce(new TypeError('response lost'))
        const { props } = setup({ workspaceId: OTHER_WORKSPACE_ID })
        const button = await generate()
        await waitFor(() => expect(button).toBeEnabled())
        fireEvent.click(button)
        send()
        const key = draw.mock.calls[0][1].requestId
        receipt.mockResolvedValueOnce({ request_id: key, operation: 'card_image_generation', job_id: 'original', erased: false })
        resume.mockResolvedValueOnce({ ...completed, organization: { workspace_id: 'wrong' } })
            .mockResolvedValueOnce({ ...completed, job_id: 'unrelated' }).mockResolvedValueOnce(completed)
        await recover()
        await waitFor(() => expect(resume).toHaveBeenCalledTimes(1))
        expect(receipt).toHaveBeenCalledWith(key, expect.any(AbortSignal))
        await recover()
        await waitFor(() => expect(resume).toHaveBeenCalledTimes(2))
        expect(props.onImageUrl).not.toHaveBeenCalled()
        await recover()
        await waitFor(() => expect(props.onImageUrl).toHaveBeenCalledWith('/result.png'))
        expect(receipt).toHaveBeenCalledOnce()
        expect(resume.mock.calls).toEqual([['original'], ['original'], ['original']])
        expect(draw).toHaveBeenCalledOnce()
    })

    it('permits a reviewed same-id retry only after the server confirms there is no receipt', async () => {
        draw.mockRejectedValueOnce(new TypeError('timeout')).mockResolvedValueOnce(completed)
        receipt.mockRejectedValueOnce({ status: 404 }).mockRejectedValueOnce({ status: 404, code: 'CREDIT_RECEIPT_NOT_FOUND' })
        const { props } = setup()
        const button = await generate()
        await waitFor(() => expect(button).toBeEnabled())
        fireEvent.click(button)
        send()
        await recover()
        await waitFor(() => expect(receipt).toHaveBeenCalledOnce())
        await recover()
        expect(await screen.findByText(/The request could not be confirmed/)).toBeVisible()
        fireEvent.click(await generate())
        expect(draw).toHaveBeenCalledOnce()
        send()
        await waitFor(() => expect(props.onImageUrl).toHaveBeenCalledWith('/result.png'))
        expect(draw.mock.calls[1][1].requestId).toBe(draw.mock.calls[0][1].requestId)
    })

    it.each(['account', 'workspace'] as const)('drops a late job and stops polling after switching %s', async scope => {
        const wait = apiService.waitForImageJob as unknown as Mock
        let release!: (job: unknown) => void
        draw.mockResolvedValueOnce({ ...completed, status: 'pending', assets: [] })
        wait.mockImplementationOnce(() => new Promise(resolve => { release = resolve }))
        const { props, credits, rerender } = setup()
        const button = await generate()
        await waitFor(() => expect(button).toBeEnabled())
        fireEvent.click(button)
        send()
        await waitFor(() => expect(wait).toHaveBeenCalledOnce())
        const signal = wait.mock.calls[0][1].signal
        if (scope === 'workspace') {
            rerender(<CreditsContext.Provider value={credits}><MediaStudioSection {...props} workspaceId={OTHER_WORKSPACE_ID} /></CreditsContext.Provider>)
        } else {
            models.mockResolvedValueOnce(wire.images)
            await act(async () => { authSession.authenticate('other-account', token) })
        }
        expect(signal.aborted).toBe(true)
        await act(async () => { release(completed) })
        expect(props.onImageUrl).not.toHaveBeenCalled()
        expect(screen.queryByRole('button', { name: 'Check image status' })).toBeNull()
        expect(screen.queryByText(/stopped waiting/i)).toBeNull()
        expect(draw).toHaveBeenCalledOnce()
    })

    it('stops the wait locally and resumes the accepted job without sending it again', async () => {
        const wait = apiService.waitForImageJob as unknown as Mock
        draw.mockResolvedValueOnce({ ...completed, status: 'pending', assets: [] })
        wait.mockImplementationOnce((_id, { signal }) => new Promise((_, reject) => {
            signal.addEventListener('abort', () => reject(new DOMException('Stopped', 'AbortError')))
        }))
        const { props } = setup()
        const button = await generate()
        await waitFor(() => expect(button).toBeEnabled())
        fireEvent.click(button)
        send()
        await waitFor(() => expect(wait).toHaveBeenCalledOnce())
        fireEvent.click(screen.getByRole('button', { name: /stop waiting/i }))
        resume.mockResolvedValueOnce(completed)
        await recover()
        await waitFor(() => expect(props.onImageUrl).toHaveBeenCalledWith('/result.png'))
        expect(receipt).not.toHaveBeenCalled()
        expect(draw).toHaveBeenCalledOnce()
    })
})

describe('MediaStudioSection theme generation', () => {
    const themeMock = apiService.generateThemeSong as unknown as Mock
    const listMock = apiService.listThemeSongs as unknown as Mock
    const music = (name: string) => screen.findByRole('button', { name: `Music model: ${name}` })
    const SONG_URL = '/theme-songs/assets/song-1.mp3'

    /** A theme-song job for card-1, as the server answers it. */
    function themeJob(jobId: string, status: ThemeSongJobPublic['status'], extra: Partial<ThemeSongJobPublic> = {}): ThemeSongJobPublic {
        return {
            job_id: jobId, target: { type: 'character', id: 'card-1', display_name: 'Elara' }, operation: 'theme_song', status,
            model_alias: songModel.alias, instrumental: false, status_url: `/theme-songs/jobs/${jobId}`,
            result_url: `/theme-songs/jobs/${jobId}/result`, assets: [], created_at: '2026-11-24T00:00:00', updated_at: '2026-11-24T00:00:00',
            ...extra,
        }
    }
    /** The task list's next poll: the job has moved on. */
    function poll(job: ThemeSongJobPublic) {
        act(() => { background.set([taskFromThemeSongJob(job)]) })
    }
    const savedCard = () => ({ ensureSaved: vi.fn().mockResolvedValue('card-1'), themeTargetId: 'card-1' })

    it.each(['compact', 'full'] as const)('binds both builtin offers, prices and receipts to their choices in %s', async layout => {
        const balance = creditFixture()
        const picture = wire.images.items[0]
        const demo = wire.music.models.find(item => item.alias === 'demo_song')!
        balance.prices.images[picture.offer.price_key] = { scene: 6, portrait: 9, square: 9, landscape: 9 }
        balance.prices.songs = { lyria_4: { credits: 14, seconds: 60 }, demo_song: { credits: 8, seconds: 60 } }
        const quotes = apiService.quoteMedia as unknown as Mock
        quotes.mockImplementation(async ({ activity, model_alias }) => {
            const image = activity === 'card_image_generation'
            const offer = image ? picture.offer : wire.music.models.find(row => row.alias === model_alias)!.offer
            const price = image ? 9 : model_alias === 'lyria_4' ? 14 : 8
            return {
                operation: activity, eligible: true, mode: 'active', payer: 'platform', max_credits: price,
                as_of: balance.as_of, expires_at: Math.floor(Date.parse(balance.as_of) / 1000) + 300,
                basis: { effective_model: offer.model_id, offering_revision: offer.offering_revision },
                policy_hash: balance.policy_hash, activation_revision: balance.activation_revision, account_sequence: balance.account_sequence,
                funding_options: [{ source: 'included', remaining_after: 83, max_credits: price, requires_confirmation: false }],
            }
        })
        const images = apiService.getImageProfiles as unknown as Mock
        const draw = apiService.generateCardPortrait as unknown as Mock
        images.mockResolvedValueOnce(wire.images)
        draw.mockResolvedValueOnce({ job_id: 'j1', status: 'completed', assets: [{ url: '/demo.png' }] })
        musicReadMock.mockResolvedValue(wire.music)
        let commit!: (value: unknown) => void
        musicWriteMock.mockImplementationOnce(() => new Promise(resolve => { commit = resolve }))
        listMock.mockResolvedValue({ items: [] })
        themeMock.mockResolvedValueOnce(themeJob('demo', 'pending', { model_alias: demo.alias }))
        renderPanel({ ...savedCard(), layout }, { ...fixtureContext, balance })

        const pictureButton = await screen.findByRole('button', { name: /generate (profile image|portrait)/i })
        await waitFor(() => expect(pictureButton).toBeEnabled())
        fireEvent.click(pictureButton)
        const review = within(await screen.findByRole('dialog', { name: 'Review image' }))
        expect(review.getByText('Elara')).toBeVisible()
        expect(review.getByText(picture.model_id)).toBeVisible()
        expect(review.getByText(/Demo Media gets the prompt/)).toBeVisible()
        expect(draw).not.toHaveBeenCalled()
        fireEvent.click(review.getByRole('button', { name: /Generate/ }))
        await waitFor(() => expect(draw).toHaveBeenCalledTimes(1))
        expect(draw.mock.calls[0][0]).toMatchObject({ image_profile_id: picture.profile_id })
        expect(draw.mock.calls[0][0]).not.toHaveProperty('credentials')
        expect(draw.mock.calls[0][1]).toMatchObject({ offeringRevision: picture.offer.offering_revision,
            maxCredits: 9, imageProfileVersion: picture.row_version })
        expect(quotes).toHaveBeenCalledWith(expect.objectContaining({
            expected_offering_revision: picture.offer.offering_revision,
        }), expect.any(AbortSignal))

        fireEvent.click(await screen.findByRole('button', { name: /^Music model: Google Lyria 4/ }))
        fireEvent.click(screen.getByRole('option', { name: /Demo Song.*Demo Media/ }))
        expect(musicWriteMock).toHaveBeenCalledWith('demo_song', wire.music.selection.preference_version)
        const compose = await screen.findByRole('button', { name: /generate theme/i })
        expect(compose).toBeDisabled()
        expect(screen.queryByText('Music model changed to Demo Song')).toBeNull()
        expect(quotes.mock.calls.some(([request]) => request.model_alias === demo.alias)).toBe(false)
        await act(async () => commit({ ...wire.music, selected_alias: demo.alias, selection: wire.songSaved }))
        await waitFor(() => expect(compose).toBeEnabled())
        expect(screen.getByText('Music model changed to Demo Song')).toBeInTheDocument()
        expect(quotes).toHaveBeenCalledWith(expect.objectContaining({
            model_alias: demo.alias, expected_offering_revision: demo.offer.offering_revision,
        }), expect.any(AbortSignal))
        fireEvent.click(compose)
        await waitFor(() => expect(themeMock).toHaveBeenCalledTimes(1))
        expect(themeMock.mock.calls[0][0]).toMatchObject({ model_alias: demo.alias, instrumental: false })
        expect(themeMock.mock.calls[0][0]).not.toHaveProperty('credentials')
        expect(themeMock.mock.calls[0][1]).toMatchObject({ offeringRevision: demo.offer.offering_revision, maxCredits: 8 })
        expect(musicReadMock).toHaveBeenCalledTimes(1)
        expect(images).toHaveBeenCalledTimes(1)
        expect(quotes).toHaveBeenCalledTimes(3)
        quotes.mockResolvedValue(null)
    })

    it('sends the model the server has chosen, and no instrumental flag', async () => {
        listMock.mockResolvedValue({ items: [] })
        themeMock.mockResolvedValue(themeJob('t1', 'pending'))
        renderPanel(savedCard())

        expect(await music(songModel.name)).toBeInTheDocument()
        fireEvent.click(screen.getByRole('button', { name: /generate theme/i }))

        await waitFor(() => expect(themeMock).toHaveBeenCalledTimes(1))
        expect(themeMock.mock.calls[0][0]).toEqual({
            target_type: 'character',
            target_id: 'card-1',
            description: 'An evocative theme song for Elara.',
            model_alias: songModel.alias,
            instrumental: false,
        })
        expect(await screen.findByText(/composing in tasks/i)).toBeInTheDocument()
    })

    it('keeps an unavailable default visible and lets the author select a working provider before generating', async () => {
        listMock.mockResolvedValue({ items: [] })
        const catalog = { ...musicModelList, models: [{ ...songModel, unavailable_reason: 'provider_unavailable' }, sketchModel] }
        musicReadMock.mockResolvedValue(catalog)
        renderPanel(savedCard())

        expect(await screen.findByText('Choose another music model to generate a song.')).toBeInTheDocument()
        expect(screen.getByRole('button', { name: /generate theme/i })).toBeDisabled()
        fireEvent.click(screen.getByRole('button', { name: /Music model: Google Lyria 4/ }))
        const missing = screen.getByRole('option', { name: /Google Lyria 4.*not configured/ })
        expect(missing).toHaveAttribute('aria-disabled', 'true')
        fireEvent.click(missing)
        expect(musicWriteMock).not.toHaveBeenCalled()
        fireEvent.click(screen.getByRole('option', { name: /ACE-Step/ }))
        expect(await music(sketchModel.name)).toBeInTheDocument()
        expect(screen.getByRole('button', { name: /generate theme/i })).toBeEnabled()
        expect(themeMock).not.toHaveBeenCalled()
    })

    it('waits for a confirmed model before asking the server to compose', async () => {
        listMock.mockResolvedValue({ items: [] })
        musicReadMock.mockReturnValue(new Promise(() => {}))
        themeMock.mockResolvedValue(themeJob('t1', 'pending'))
        renderPanel(savedCard())

        expect(screen.getByRole('status', { name: 'Loading music model' })).toBeInTheDocument()
        fireEvent.click(screen.getByRole('button', { name: /generate theme/i }))

        expect(screen.getByRole('button', { name: /generate theme/i })).toBeDisabled()
        expect(themeMock).not.toHaveBeenCalled()
    })

    it.each(['compact', 'full'] as const)('remembers the picked model and forwards it with the instrumental toggle in the %s layout', async (layout) => {
        listMock.mockResolvedValue({ items: [] })
        themeMock.mockResolvedValue(themeJob('t2', 'pending', { model_alias: sketchModel.alias, instrumental: true }))
        renderPanel({ layout, ...savedCard() })

        // One picker for the music generator, with the server's names and what each model is for.
        fireEvent.click(await music(songModel.name))
        fireEvent.click(screen.getByRole('option', { name: /ACE-Step.*quicker, lighter take/i }))
        expect(await music(sketchModel.name)).toBeInTheDocument()
        // Saved at once: there is no save step.
        expect(musicWriteMock).toHaveBeenCalledWith(sketchModel.alias)
        fireEvent.click(screen.getByRole('switch', { name: /instrumental/i }))
        expect(screen.getByText(/no vocals/i)).toBeInTheDocument()
        fireEvent.click(screen.getByRole('button', { name: /generate theme/i }))

        await waitFor(() => expect(themeMock).toHaveBeenCalledTimes(1))
        expect(themeMock.mock.calls[0][0]).toMatchObject({ model_alias: sketchModel.alias, instrumental: true })
    })

    it.each(['compact', 'full'] as const)('keeps the draft instrumental until the author resolves an incompatible pick in %s', async layout => {
        listMock.mockResolvedValue({ items: [] })
        themeMock.mockResolvedValue(themeJob('t2', 'pending', { model_alias: choirModel.alias }))
        const { props } = renderPanel({ ...savedCard(), layout })
        const selector = await music(songModel.name)
        const instrumental = screen.getByRole('switch', { name: /instrumental/i })
        const direction = screen.getByPlaceholderText(/tempo, instruments|brooding orchestral/i)
        fireEvent.change(direction, { target: { value: 'A quiet cello' } })
        fireEvent.click(instrumental)
        fireEvent.click(selector)
        fireEvent.click(screen.getByRole('option', { name: /Choir 1/ }))
        expect(await music(choirModel.name)).toBeEnabled()
        expect(await screen.findByText(/needs vocals/)).toBeInTheDocument()
        expect(instrumental).toBeChecked()
        expect(instrumental).toBeEnabled()
        const compose = screen.getByRole('button', { name: /generate theme/i })
        expect(compose).toBeDisabled()
        fireEvent.click(compose)
        expect(props.ensureSaved).not.toHaveBeenCalled()
        expect(direction).toHaveValue('A quiet cello')
        fireEvent.click(instrumental)
        expect(compose).toBeEnabled()
        fireEvent.click(compose)
        await waitFor(() => expect(themeMock).toHaveBeenCalledOnce())
        expect(themeMock.mock.calls[0][0]).toMatchObject({
            model_alias: choirModel.alias, instrumental: false, description: 'A quiet cello',
        })
    })

    it.each([
        ['en', 'up to 240 s'],
        ['es', 'hasta 240 s'],
    ])('shows the published maximum duration without a price (%s)', async (locale, limit) => {
        await i18n.changeLanguage(locale)
        try {
            const alias = 'minimax_music_3'
            const balance = creditFixture()
            balance.prices.songs = { [alias]: { credits: 67, seconds: 240 }, lyria_4: { credits: 14, seconds: 60 } }
            const models = wire.music.models.map(item => item.alias !== alias ? item : {
                ...item, unavailable_reason: undefined,
                offer: { ...item.offer, duration_seconds: 240, duration_mode: 'maximum',
                    uses: { theme_song_generation: { selectable: true, executable: true } } },
            })
            musicReadMock.mockResolvedValue({ ...wire.music, models, selected_alias: alias,
                selection: { ...wire.songSaved, pick: { kind: 'model', alias } } })
            listMock.mockResolvedValue({ items: [] })
            renderPanel(savedCard(), { ...fixtureContext, balance })
            const name = new RegExp(`MiniMax Music 3.*${limit}`)
            const picker = await screen.findByRole('button', { name })
            expect(picker).toHaveTextContent(limit)
            expect(picker).not.toHaveAccessibleName(/cr[eé]dit|\d+ cr\b/i)
            expect(document.body).not.toHaveTextContent(/cr[eé]dit|\d+ cr\b/i)
            fireEvent.click(picker)
            expect(screen.getByRole('option', { name })).toBeVisible()
            expect(screen.getByRole('option', { name: /^Google Lyria 4/ })).not.toHaveTextContent(/up to|hasta/)
            expect(themeMock).not.toHaveBeenCalled()
        } finally {
            await i18n.changeLanguage('en')
        }
    })

    it('refuses to use a price for a different duration and preserves the song direction', async () => {
        const balance = creditFixture()
        balance.prices.songs = { lyria_4: { credits: 9, seconds: 30 } }
        musicReadMock.mockResolvedValue(wire.music)
        listMock.mockResolvedValue({ items: [] })
        const { props } = renderPanel(savedCard(), { ...fixtureContext, balance })
        const direction = screen.getByPlaceholderText(/tempo, instruments/i)
        fireEvent.change(direction, { target: { value: 'A quiet cello' } })
        expect(await screen.findByText(/Refresh the model for 60 seconds/)).toBeInTheDocument()
        const compose = screen.getByRole('button', { name: /generate theme/i })
        expect(compose).toBeDisabled()
        fireEvent.click(compose)
        expect(props.ensureSaved).not.toHaveBeenCalled()
        expect(themeMock).not.toHaveBeenCalled()
        expect(direction).toHaveValue('A quiet cello')
        fireEvent.click(screen.getByRole('button', { name: /^Music model: Google Lyria 4/ }))
        expect(screen.getByRole('option', { name: /^Google Lyria 4.*60 s/ })).toHaveAttribute('aria-disabled', 'true')
        expect(screen.queryByRole('option', { name: /30 s/ })).toBeNull()
    })

    it.each(['reread', 'changed', 'login'])('checks the reviewed song after the card save (%s)', async change => {
        listMock.mockResolvedValue({ items: [] })
        let finish!: (id: string) => void
        const saving = new Promise<string>(resolve => { finish = resolve })
        const { props } = renderPanel({ ...savedCard(), ensureSaved: vi.fn(() => saving) })
        await music(songModel.name)
        fireEvent.click(screen.getByRole('button', { name: /generate theme/i }))
        expect(props.ensureSaved).toHaveBeenCalledOnce()
        themeMock.mockResolvedValue(themeJob('after-save', 'pending'))
        if (change === 'login') {
            await act(async () => { authSession.authenticate('alice', token) })
        } else {
            musicReadMock.mockResolvedValueOnce(withMusicChoice(change === 'changed' ? sketchModel.alias : songModel.alias))
            await act(async () => { await musicModels.refresh() })
        }
        await act(async () => { finish('card-1'); await saving })
        if (change === 'reread') {
            await waitFor(() => expect(themeMock).toHaveBeenCalledOnce())
            expect(themeMock.mock.calls[0][0].model_alias).toBe(songModel.alias)
        } else {
            expect(await screen.findByText(/changed while saving the card/)).toBeInTheDocument()
            expect(themeMock).not.toHaveBeenCalled()
            expect(await music(change === 'changed' ? sketchModel.name : songModel.name)).toBeEnabled()
        }
    })

    it.each(['retired', 'duration'])('explains a blocked choice without preparing a different song (%s)', async reason => {
        listMock.mockResolvedValue({ items: [] })
        const list = structuredClone(wire.music)
        if (reason === 'retired') {
            Object.assign(list.selection, { problem: 'model_retired', pick: { kind: 'model', alias: 'retired' } })
        } else {
            Object.assign(list.models[0].offer.uses.theme_song_generation, {
                selectable: false, executable: false, reason: 'duration_unsupported',
            })
        }
        musicReadMock.mockResolvedValue(list)
        const { props } = renderPanel(savedCard())
        expect(await screen.findByText(reason === 'retired' ? /saved model is no longer offered/ : /configured song length/)).toBeInTheDocument()
        expect(screen.getByRole('button', { name: /generate theme/i })).toBeDisabled()
        expect(props.ensureSaved).not.toHaveBeenCalled()
        expect(themeMock).not.toHaveBeenCalled()
        expect(musicWriteMock).not.toHaveBeenCalled()
    })

    it('starts with an unavailable instrumental switch for a model that always sings', async () => {
        listMock.mockResolvedValue({ items: [] })
        musicReadMock.mockResolvedValue(withMusicChoice(choirModel.alias))
        themeMock.mockResolvedValue(themeJob('t2', 'pending', { model_alias: choirModel.alias }))
        renderPanel(savedCard())

        expect(await music(choirModel.name)).toBeInTheDocument()
        const instrumental = screen.getByRole('switch', { name: /instrumental/i })
        expect(instrumental).toBeDisabled()
        expect(instrumental).not.toBeChecked()
        expect(screen.getByText('Choir 1 always sings, so it can\'t compose an instrumental.')).toBeInTheDocument()
        fireEvent.click(screen.getByRole('button', { name: /generate theme/i }))

        await waitFor(() => expect(themeMock).toHaveBeenCalledTimes(1))
        expect(themeMock.mock.calls[0][0]).toMatchObject({ model_alias: choirModel.alias, instrumental: false })
    })

    it.each(['compact', 'full'] as const)('keeps Generate busy until the song is composed, then shows it (%s layout)', async (layout) => {
        listMock.mockResolvedValue({ items: [] })
        themeMock.mockResolvedValue(themeJob('t4', 'pending'))
        const onGeneratedThemeSongUrl = vi.fn()
        renderPanel({ layout, ...savedCard(), onGeneratedThemeSongUrl })

        expect(await music(songModel.name)).toBeInTheDocument()
        fireEvent.click(screen.getByRole('button', { name: /generate theme/i }))

        // Accepted, still composing: busy, with the composing notice, and no second start.
        const composing = await screen.findByRole('button', { name: 'Composing…' })
        expect(composing).toBeDisabled()
        expect(screen.getByText('Theme is composing in Tasks.')).toBeInTheDocument()
        expect(background.register).toHaveBeenCalledWith(expect.objectContaining({ job_id: 't4' }))
        poll(themeJob('t4', 'synthesizing'))
        fireEvent.click(screen.getByRole('button', { name: 'Composing…' }))
        expect(themeMock).toHaveBeenCalledTimes(1)

        poll(themeJob('t4', 'completed', { assets: [{ asset_id: 'song-1', url: SONG_URL, content_type: 'audio/mpeg', file_size_bytes: 1024, output_format: 'mp3' }] }))
        expect(await screen.findByText('Theme is ready.')).toBeInTheDocument()
        expect(screen.getByTestId('theme-player')).toHaveTextContent(SONG_URL)
        expect(onGeneratedThemeSongUrl).toHaveBeenCalledWith(SONG_URL)
        expect(screen.getByRole('button', { name: 'Regenerate theme' })).toBeEnabled()
    })

    it.each([
        [{ category: 'provider_completion', detail: 'The music provider could not finish this song.' }, 'The music provider could not finish this song.'],
        [{ category: 'quota_exceeded', code: 'CREDIT_OPERATION_LIMIT', detail: 'Insufficient credits.' }, 'You reached the daily limit for this activity.'],
    ] as const)('explains a failed song job and makes Generate available again (%s)', async (error, message) => {
        listMock.mockResolvedValue({ items: [] })
        themeMock.mockResolvedValue(themeJob('t5', 'pending'))
        renderPanel(savedCard())

        expect(await music(songModel.name)).toBeInTheDocument()
        fireEvent.click(screen.getByRole('button', { name: /generate theme/i }))
        expect(await screen.findByRole('button', { name: 'Composing…' })).toBeDisabled()

        poll(themeJob('t5', 'failed', { error }))
        expect(await screen.findByText(message)).toBeInTheDocument()
        expect(document.body).not.toHaveTextContent(/credits/i)
        expect(screen.queryByText('Theme is composing in Tasks.')).not.toBeInTheDocument()
        expect(screen.getByRole('button', { name: 'Generate theme' })).toBeEnabled()
    })

    it('keeps Generate busy for a song this card was already composing when the creator opened', async () => {
        listMock.mockResolvedValue({ items: [] })
        background.set([taskFromThemeSongJob(themeJob('t6', 'in_progress'))])
        renderPanel(savedCard())

        expect(screen.getByRole('button', { name: 'Composing…' })).toBeDisabled()
        expect(screen.getByText('Theme is composing in Tasks.')).toBeInTheDocument()

        poll(themeJob('t6', 'completed', { assets: [{ asset_id: 'song-1', url: SONG_URL, content_type: 'audio/mpeg', file_size_bytes: 1024, output_format: 'mp3' }] }))
        expect(await screen.findByText('Theme is ready.')).toBeInTheDocument()
        expect(screen.getByRole('button', { name: 'Regenerate theme' })).toBeEnabled()
        expect(themeMock).not.toHaveBeenCalled()
    })

    it('is not held by a song composing for another card', async () => {
        listMock.mockResolvedValue({ items: [] })
        background.set([taskFromThemeSongJob(themeJob('t7', 'in_progress', { target: { type: 'character', id: 'card-2' } }))])
        renderPanel(savedCard())

        await waitFor(() => expect(screen.getByRole('button', { name: 'Generate theme' })).toBeEnabled())
        expect(screen.queryByText('Theme is composing in Tasks.')).not.toBeInTheDocument()
    })

    it("generates the theme in the card's own workspace when one is given", async () => {
        listMock.mockResolvedValue({ items: [] })
        themeMock.mockResolvedValue(themeJob('t3', 'pending'))
        renderPanel({ ...savedCard(), workspaceId: OTHER_WORKSPACE_ID })

        expect(await music(songModel.name)).toBeInTheDocument()
        fireEvent.click(screen.getByRole('button', { name: /generate theme/i }))

        await waitFor(() => expect(themeMock).toHaveBeenCalledTimes(1))
        expect(apiService.withWorkspace).toHaveBeenCalledWith(OTHER_WORKSPACE_ID)
        expect((themeMock.mock.contexts[0] as typeof apiService).workspaceScope?.workspaceId).toBe(OTHER_WORKSPACE_ID)
    })
})
