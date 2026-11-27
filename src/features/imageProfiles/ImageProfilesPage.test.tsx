import { fireEvent, render, screen, waitFor, within } from '@testing-library/react'
import { beforeEach, expect, it, vi } from 'vitest'
import { ApiError } from '@/infrastructure/api'
import { AdminImageProfilesPage } from './ImageProfilesPage'
import { gptProfile, imageCatalog, kreaProfile, rootList } from './imageProfileFixtures'

const mocks = vi.hoisted(() => ({
    root: false, authenticated: true, setPage: vi.fn(), login: vi.fn(),
    catalog: vi.fn(), profiles: vi.fn(), systemProfiles: vi.fn(), preference: vi.fn(), create: vi.fn(), update: vi.fn(),
    archive: vi.fn(), globalDefault: vi.fn(), starter: vi.fn(),
}))
vi.mock('@/app/hooks', () => ({
    useAuth: () => ({ isAuthenticated: mocks.authenticated, user: { user_type: mocks.root ? 'root' : 'consumer' }, openLoginModal: mocks.login }),
    useNavigation: () => ({ setPage: mocks.setPage }),
}))
vi.mock('@/infrastructure/api', async importOriginal => ({
    ...await importOriginal<typeof import('@/infrastructure/api')>(),
    apiService: {
        getImageCatalog: mocks.catalog, getImageProfiles: mocks.profiles, getSystemImageProfiles: mocks.systemProfiles,
        setImagePreference: mocks.preference, createImageProfile: mocks.create, updateImageProfile: mocks.update,
        archiveImageProfile: mocks.archive, setGlobalImageDefault: mocks.globalDefault, seedStarterImageProfiles: mocks.starter,
    },
}))

beforeEach(() => {
    vi.clearAllMocks(); mocks.root = false; mocks.authenticated = true
    mocks.catalog.mockResolvedValue(imageCatalog)
    mocks.systemProfiles.mockResolvedValue(rootList)
})

it('requires root before loading the root console', () => {
    render(<AdminImageProfilesPage />)
    expect(screen.getByText('This console requires root access.')).toBeInTheDocument()
    expect(mocks.systemProfiles).not.toHaveBeenCalled(); expect(mocks.catalog).not.toHaveBeenCalled()
})

it('asks a signed-out visitor to sign in', () => {
    mocks.authenticated = false
    render(<AdminImageProfilesPage />)
    fireEvent.click(screen.getByRole('button', { name: 'Log in' }))
    expect(mocks.login).toHaveBeenCalled(); expect(mocks.systemProfiles).not.toHaveBeenCalled()
})

it('lets root set the app default and names the missing server key', async () => {
    mocks.root = true
    mocks.globalDefault.mockResolvedValue({ ...rootList, system_default_profile_id: gptProfile.profile_id })
    render(<AdminImageProfilesPage />)

    expect(await screen.findByText(/has no OpenRouter key\. Set OPENROUTER_API_KEY/)).toBeInTheDocument()
    // Only an active, available profile that is not the default yet offers it (GPT here).
    fireEvent.click(screen.getByRole('button', { name: 'Make app default' }))

    await waitFor(() => expect(mocks.globalDefault).toHaveBeenCalledWith(gptProfile.profile_id))
    expect(await screen.findByText('Default image model updated.')).toBeInTheDocument()
})

it('does not offer an unavailable profile as the app default', async () => {
    mocks.root = true
    render(<AdminImageProfilesPage />)

    fireEvent.click(await screen.findByRole('combobox', { name: 'App default' }))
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
    expect(screen.queryByText(/has no OpenRouter key/)).not.toBeInTheDocument()
})

it('creates an app image model with a price from the catalog', async () => {
    mocks.root = true
    mocks.create.mockResolvedValue({ ...kreaProfile, profile_id: 'new-profile', name: 'Krea 2 Turbo' })
    render(<AdminImageProfilesPage />)

    fireEvent.click(await screen.findByRole('button', { name: 'New image model' }))
    expect(await screen.findByLabelText('Credits per image')).toHaveValue(1)
    fireEvent.click(screen.getByRole('button', { name: 'Save' }))

    await waitFor(() => expect(mocks.create).toHaveBeenCalledWith({ name: 'Krea 2 Turbo', description: '', provider: 'fal',
        model_id: 'fal-ai/krea-2/turbo', settings: {}, provider_options: {}, credit_cost: 1 }, true))
})

it('explains why the app default cannot be archived', async () => {
    mocks.root = true
    mocks.archive.mockRejectedValue(new ApiError(409, 'IMAGE_PROFILE_IS_DEFAULT', { code: 'IMAGE_PROFILE_IS_DEFAULT' }))
    render(<AdminImageProfilesPage />)

    const archiveButtons = await screen.findAllByRole('button', { name: 'Archive' })
    fireEvent.click(archiveButtons.find(button => !button.hasAttribute('disabled'))!)
    fireEvent.click(within(await screen.findByRole('dialog')).getByRole('button', { name: 'Archive' }))

    expect(await screen.findByText(/Make another model the default first/)).toBeInTheDocument()
    expect(mocks.archive).toHaveBeenCalledWith(gptProfile.profile_id, gptProfile.row_version, true)
})
