import { CreditsContext } from '@/features/credits/context'
import { creditFixture, fixtureContext } from '@/features/credits/credit.fixtures'
import { act, fireEvent, render, screen, waitFor, within } from '@testing-library/react'
import { afterEach, beforeEach, describe, expect, it, vi, type Mock } from 'vitest'
import { MediaStudioSection, type MediaStudioSectionProps } from './MediaStudioSection'
import { apiService } from '@/infrastructure/api'
import { AuthContext } from '@/app/providers/AuthProvider'
import { authSession } from '@/infrastructure/api/authSession'
import { imageKeyEndpoint, providerKeyVault } from '@/infrastructure/api/providerKeyVault'
import { gptProfile, kreaProfile, passedOverList, personalProfile, userList } from '@/features/imageProfiles/imageProfileFixtures'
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
        const art = await screen.findByRole('button', { name: /generate (profile image|portrait) · 3 cr/i })
        const song = await screen.findByRole('button', { name: /generate theme · 14 cr/i })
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

        fireEvent.click(await imageModel('Krea 2 Turbo · Scene 2 · Card 3 cr, recommended'))
        const panel = screen.getByRole('dialog', { name: 'Image model' })
        expect(within(panel).getByRole('option', { name: /GPT Image 2.5 Flare.*Scene 1 · Card 3 cr/ })).toBeInTheDocument()
        fireEvent.click(within(panel).getByRole('option', { name: /My Sana.*your key, no app credits/ }))

        // Picked at once; the panel stays open for the key.
        expect(await imageModel('My Sana · your key, no app credits, needs your key')).toBeInTheDocument()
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
        expect(await imageModel('My Sana, your default')).toBeInTheDocument()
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

        expect(await imageModel('My Sana, your default')).toBeInTheDocument()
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

        fireEvent.click(await imageModel('Krea 2 Turbo · Scene 2 · Card 3 cr, recommended'))
        expect(within(screen.getByRole('dialog', { name: 'Image model' })).getByText(
            'Your default, "Gemini Flash Image", can\'t run now: the app has no key for its provider. "Krea 2 Turbo" is used instead (Scene 2 · Card 3 cr).',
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

    it('asks for the key when the server ran a personal default the list did not know', async () => {
        profilesMock.mockRejectedValueOnce(new Error('offline'))
        profilesMock.mockRejectedValueOnce(new Error('offline'))
        profilesMock.mockResolvedValueOnce(userList)
        genMock.mockRejectedValueOnce(apiError(422, 'This profile runs on your own provider key; add the key before generating.',
            'validation', 'provider_credentials_missing'))
        genMock.mockResolvedValueOnce({ job_id: 'j1', status: 'completed', assets: [{ url: '/img.png' }] })
        const { props } = renderPanel()

        expect(await imageModel('Model, could not be loaded')).toBeInTheDocument()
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

    it('names no model before the list is in, so the server uses the remembered one', async () => {
        listMock.mockResolvedValue({ items: [] })
        musicReadMock.mockReturnValue(new Promise(() => {}))
        themeMock.mockResolvedValue(themeJob('t1', 'pending'))
        renderPanel(savedCard())

        expect(screen.getByRole('status', { name: 'Loading music model' })).toBeInTheDocument()
        fireEvent.click(screen.getByRole('button', { name: /generate theme/i }))

        await waitFor(() => expect(themeMock).toHaveBeenCalledTimes(1))
        expect(themeMock.mock.calls[0][0]).not.toHaveProperty('model_alias')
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

    it('turns instrumental off for a model that always sings', async () => {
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

    it('shows the failure when the composing song fails, and Generate is free again', async () => {
        listMock.mockResolvedValue({ items: [] })
        themeMock.mockResolvedValue(themeJob('t5', 'pending'))
        renderPanel(savedCard())

        expect(await music(songModel.name)).toBeInTheDocument()
        fireEvent.click(screen.getByRole('button', { name: /generate theme/i }))
        expect(await screen.findByRole('button', { name: 'Composing…' })).toBeDisabled()

        poll(themeJob('t5', 'failed', { error: { category: 'provider_completion', detail: 'The music provider could not finish this song.' } }))
        expect(await screen.findByText('The music provider could not finish this song.')).toBeInTheDocument()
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

        expect(screen.getByRole('button', { name: 'Generate theme' })).toBeEnabled()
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
