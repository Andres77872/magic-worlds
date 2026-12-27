import { act, fireEvent, render, screen, waitFor, within } from '@testing-library/react'
import { beforeEach, expect, it, vi } from 'vitest'
import { ApiError } from '@/infrastructure/api'
import { cardOffer, publication, operatorCatalog } from '@/features/admin/builtin/builtinAdminFixtures'
import { AdminImageProfilesPage } from './ImageProfilesPage'
import { gptProfile, imageCatalog, kreaProfile, rootList } from './imageProfileFixtures'

const mocks = vi.hoisted(() => ({
    root: false, authenticated: true, setPage: vi.fn(), login: vi.fn(),
    inventory: vi.fn(), review: vi.fn(), connections: vi.fn(), catalog: vi.fn(), profiles: vi.fn(), systemProfiles: vi.fn(), preference: vi.fn(), create: vi.fn(), update: vi.fn(),
    archive: vi.fn(), globalDefault: vi.fn(), starter: vi.fn(),
}))
vi.mock('@/app/hooks', () => ({
    useAuth: () => ({ isAuthenticated: mocks.authenticated, user: { user_type: mocks.root ? 'root' : 'consumer' }, openLoginModal: mocks.login }),
    useNavigation: () => ({ setPage: mocks.setPage }),
}))
vi.mock('@/infrastructure/api', async importOriginal => ({
    ...await importOriginal<typeof import('@/infrastructure/api')>(),
    apiService: {
        getBuiltinCatalog: mocks.inventory, reviewBuiltinChange: mocks.review,
        getBuiltinConnections: mocks.connections, getImageCatalog: mocks.catalog, getImageProfiles: mocks.profiles, getSystemImageProfiles: mocks.systemProfiles,
        setImagePreference: mocks.preference, createImageProfile: mocks.create, updateImageProfile: mocks.update,
        archiveImageProfile: mocks.archive, setGlobalImageDefault: mocks.globalDefault, seedStarterImageProfiles: mocks.starter,
    },
}))

beforeEach(() => {
    vi.clearAllMocks(); mocks.root = false; mocks.authenticated = true
    mocks.connections.mockRejectedValue(new Error('Unsupported on an older server'))
    mocks.catalog.mockResolvedValue(imageCatalog)
    mocks.inventory.mockResolvedValue(operatorCatalog)
    mocks.review.mockResolvedValue({ ...publication, action: 'create', before: [], after: [cardOffer] })
    mocks.systemProfiles.mockResolvedValue(rootList)
})

it('requires root before loading the root console', () => {
    render(<AdminImageProfilesPage />)
    expect(screen.getByText('This console requires root access.')).toBeInTheDocument()
    expect(mocks.connections).not.toHaveBeenCalled()
    expect(mocks.inventory).not.toHaveBeenCalled()
    expect(mocks.review).not.toHaveBeenCalled()
    expect(mocks.systemProfiles).not.toHaveBeenCalled(); expect(mocks.catalog).not.toHaveBeenCalled()
})

it('asks a signed-out visitor to sign in', () => {
    mocks.authenticated = false
    render(<AdminImageProfilesPage />)
    fireEvent.click(screen.getByRole('button', { name: 'Log in' }))
    expect(mocks.login).toHaveBeenCalled(); expect(mocks.systemProfiles).not.toHaveBeenCalled()
})

it('shows the status of each operation even if the image engine is down', async () => {
    mocks.root = true
    mocks.connections.mockResolvedValue({ revision: 'c'.repeat(64), providers: [{
        provider_id: 'openrouter', provider_name: 'OpenRouter', operations: [
            { operation: 'text', status: 'delegated', executor: 'api.magic_llm' },
            { operation: 'card_image_generation', status: 'engine_disabled', executor: 'magic-worlds-api' },
            { operation: 'theme_song_generation', status: 'configured', executor: 'magic-worlds-api' },
            { operation: 'image_generation', status: 'unsupported_use', executor: 'magic-worlds-api' },
        ],
    }] })
    mocks.systemProfiles.mockRejectedValueOnce(new Error('Disabled'))
    render(<AdminImageProfilesPage />)
    expect(await screen.findByRole('heading', { name: 'Platform connections' })).toBeInTheDocument()
    expect(screen.getByRole('heading', { name: 'OpenRouter' })).toBeInTheDocument()
    for (const text of ['Delegated', 'Configured', 'Not supported', 'Service off']) expect(screen.getByText(text)).toBeVisible()
    expect(mocks.connections).toHaveBeenCalledOnce()
})

it('keeps the console usable with the legacy catalog and reports missing connections', async () => {
    mocks.root = true
    mocks.globalDefault.mockResolvedValue({ ...rootList, system_default_profile_id: gptProfile.profile_id })
    render(<AdminImageProfilesPage />)

    expect(await screen.findByText(/Configure the OpenRouter connection on the server/)).toBeInTheDocument()
    // Only an active, available profile that is not the default yet offers it (GPT here).
    fireEvent.click(screen.getByRole('button', { name: 'Make app default' }))

    await waitFor(() => expect(mocks.globalDefault).toHaveBeenCalledWith(gptProfile.profile_id))
    expect(await screen.findByText('Default image model updated.')).toBeInTheDocument()
})

it('does not offer an unavailable profile as the app default', async () => {
    mocks.root = true
    render(<AdminImageProfilesPage />)

    fireEvent.click(await screen.findByRole('button', { name: /^App default: Krea/ }))
    // Gemini runs on OpenRouter, which has no app key here.
    const unavailable = await screen.findByRole('option', { name: /Gemini Flash Image/ })
    expect(unavailable).toHaveAttribute('aria-disabled', 'true')
    expect(unavailable).toHaveTextContent('Unavailable')
    expect(screen.getByRole('option', { name: /GPT Image 2.5 Flare/ })).not.toHaveAttribute('aria-disabled')
    fireEvent.click(unavailable)
    expect(mocks.globalDefault).not.toHaveBeenCalled()
})

it('does not warn about a missing key no active app model needs', async () => {
    mocks.root = true
    mocks.systemProfiles.mockResolvedValue({ ...rootList, items: rootList.items.filter(profile => profile.provider === 'fal') })
    render(<AdminImageProfilesPage />)

    expect(await screen.findByRole('heading', { name: kreaProfile.name })).toBeInTheDocument()
    expect(screen.queryByText(/Configure the OpenRouter connection/)).not.toBeInTheDocument()
})

it('creates an app image model with its settings and no separate price', async () => {
    mocks.root = true
    mocks.create.mockResolvedValue({ ...kreaProfile, profile_id: 'new-profile', name: 'Krea 2 Turbo' })
    render(<AdminImageProfilesPage />)

    fireEvent.click(await screen.findByRole('button', { name: 'New image model' }))
    fireEvent.click(await screen.findByRole('button', { name: 'Save' }))

    const review = await screen.findByRole('dialog', { name: 'Create profile' })
    expect(mocks.create).not.toHaveBeenCalled()
    expect(mocks.review).toHaveBeenCalledWith(expect.objectContaining({ domain: 'image', version: 0,
        payload: { action: 'create', profile: expect.objectContaining({ provider: 'fal', model_id: 'fal-ai/krea-2/turbo' }) } }))
    fireEvent.click(await within(review).findByRole('button', { name: 'Create profile' }))
    await waitFor(() => expect(mocks.create).toHaveBeenCalledWith({ name: 'Krea 2 Turbo', description: '', provider: 'fal',
        model_id: 'fal-ai/krea-2/turbo', settings: {}, provider_options: {}, moderation_enabled: true }, true, publication.review_id))
})

it('reviews a missing starter set, cancels freely and never repeats a completed installation', async () => {
    mocks.root = true
    const install = { ...publication, action: 'starter', initial_default: 'Demo Media · sky/iris',
        changes: ['added'], before: [], after: [cardOffer] }
    mocks.review.mockResolvedValueOnce(install).mockResolvedValueOnce(install)
        .mockResolvedValueOnce({ ...install, changes: [], after: [], initial_default: null })
    mocks.starter.mockResolvedValueOnce(rootList)
    render(<AdminImageProfilesPage />)
    const open = await screen.findByRole('button', { name: 'Add starter models' })
    fireEvent.click(open)
    const cancelled = within(await screen.findByRole('dialog', { name: 'Add starter models' }))
    expect(await cancelled.findByText(/New app default/)).toBeVisible()
    fireEvent.click(cancelled.getByRole('button', { name: 'Cancel' }))
    expect(mocks.starter).not.toHaveBeenCalled()
    fireEvent.click(open)
    const preview = within(await screen.findByRole('dialog', { name: 'Add starter models' }))
    fireEvent.click(await preview.findByRole('button', { name: 'Add starter models' }))
    expect(mocks.starter).toHaveBeenCalledExactlyOnceWith(publication.review_id)
    await waitFor(() => expect(open).toBeEnabled())
    fireEvent.click(open)
    const completed = within(await screen.findByRole('dialog', { name: 'Add starter models' }))
    expect(await completed.findByRole('button', { name: 'Add starter models' })).toBeDisabled()
})

it('explains why the app default cannot be archived', async () => {
    mocks.root = true
    mocks.review.mockResolvedValue({ ...publication, action: 'archive', before: [cardOffer], after: [] })
    mocks.archive.mockRejectedValue(new ApiError(409, 'IMAGE_PROFILE_IS_DEFAULT', { code: 'IMAGE_PROFILE_IS_DEFAULT' }))
    render(<AdminImageProfilesPage />)

    const archiveButtons = await screen.findAllByRole('button', { name: 'Archive' })
    fireEvent.click(archiveButtons.find(button => !button.hasAttribute('disabled'))!)
    fireEvent.click(await within(await screen.findByRole('dialog')).findByRole('button', { name: 'Archive' }))

    expect(await screen.findByText(/Make another model the default first/)).toBeInTheDocument()
    expect(mocks.archive).toHaveBeenCalledWith(gptProfile.profile_id, gptProfile.row_version, true, publication.review_id)
})

it('keeps the draft when a review is cancelled, interrupted or superseded and commits only once', async () => {
    mocks.root = true
    let resolve!: (value: unknown) => void
    mocks.review.mockReturnValueOnce(new Promise(done => { resolve = done })).mockRejectedValueOnce(new Error('offline'))
    render(<AdminImageProfilesPage />)
    fireEvent.click(await screen.findByRole('button', { name: 'New image model' }))
    fireEvent.click(await screen.findByRole('button', { name: 'Save' }))
    const pending = await screen.findByRole('dialog', { name: 'Create profile' })
    expect(within(pending).queryByRole('button', { name: 'Create profile' })).toBeNull()
    fireEvent.click(within(pending).getByRole('button', { name: 'Cancel' }))
    fireEvent.click(screen.getByRole('button', { name: 'Save' }))
    const reopened = await screen.findByRole('dialog', { name: 'Create profile' })
    expect(await within(reopened).findByRole('alert')).toBeInTheDocument()
    await act(async () => resolve(publication))
    expect(within(reopened).queryByRole('button', { name: 'Create profile' })).toBeNull()
    expect(mocks.create).not.toHaveBeenCalled()
    fireEvent.click(within(reopened).getByRole('button', { name: 'Try again' }))
    const approve = await within(reopened).findByRole('button', { name: 'Create profile' })
    fireEvent.click(approve)
    fireEvent.click(approve)
    await waitFor(() => expect(mocks.create).toHaveBeenCalledTimes(1))
    expect(mocks.review).toHaveBeenCalledTimes(3)
})

it('reads the catalog only on demand, separates connections and inspects withdrawal without mutations', async () => {
    mocks.root = true
    render(<AdminImageProfilesPage />)
    expect(mocks.inventory).not.toHaveBeenCalled()
    fireEvent.click(await screen.findByRole('button', { name: 'Provider catalog' }))
    const dialog = within(await screen.findByRole('dialog', { name: 'Provider catalog' }))
    const search = await dialog.findByRole('searchbox')
    expect(dialog.getByText('api.magic_llm')).toBeInTheDocument()
    expect(dialog.getAllByText('magic-worlds-api')).toHaveLength(2)
    fireEvent.change(search, { target: { value: 'demo_song' } })
    expect(dialog.queryByText('api.magic_llm')).toBeNull()
    fireEvent.click(dialog.getByText(/Music \(1\)/))
    expect(await dialog.findByText('Demo Song')).toBeVisible()
    expect(dialog.getByText('Price missing')).toBeVisible()
    fireEvent.click(dialog.getByText('Capabilities and prices'))
    expect(dialog.getByText('Writer · lyria_4')).toBeVisible()
    fireEvent.click(dialog.getByText('Review withdrawal'))
    expect(dialog.getByText(/This preview changes nothing/)).toBeVisible()
    expect(mocks.inventory).toHaveBeenCalledTimes(1)
    expect(mocks.archive).not.toHaveBeenCalled()
    expect(mocks.create).not.toHaveBeenCalled()
})
