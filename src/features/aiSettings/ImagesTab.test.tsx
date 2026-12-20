import { act, fireEvent, render, screen, waitFor, within } from '@testing-library/react'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import wire from '@/test/fixtures/builtinMedia.json'
import type { ImageProfileList } from '@/shared/types/imageProfile.types'
import { i18n } from '@/app/i18n'
import { imageCatalog, kreaProfile, passedOverList, personalProfile, userList } from '@/features/imageProfiles/imageProfileFixtures'
import { apiService } from '@/infrastructure/api'
import { authSession } from '@/infrastructure/api/authSession'
import { setAllTestFeatureFlags } from '@/shared/hooks/testing/featureFlagTestUtils'
import { imageModels } from '@/shared/ai/imageModels'
import { ImagesTab } from './ImagesTab'

vi.mock('@/app/hooks', () => ({ useAuth: () => ({ isAuthenticated: true, user: { user_type: 'consumer' } }) }))

const token = `header.${btoa(JSON.stringify({ project_hash: 'project-one' }))}.signature`

beforeEach(async () => {
    await i18n.changeLanguage('en')
    // A new session each time: the shared image model list belongs to the account and is dropped with it.
    authSession.continueSignedOut()
    authSession.authenticate('alice', token)
    setAllTestFeatureFlags(true)
    vi.spyOn(apiService, 'getImageProfiles').mockResolvedValue(userList)
    vi.spyOn(apiService, 'getImageCatalog').mockResolvedValue(imageCatalog)
    vi.spyOn(apiService, 'getSystemImageProfiles')
})
afterEach(() => { authSession.continueSignedOut(); vi.restoreAllMocks() })

describe('the Images tab of AI settings', () => {
    it('describes the model the chat can inherit even when the account has a personal image default', async () => {
        render(<ImagesTab />)
        const help = await screen.findByText(/Chats without their own image model use/)
        expect(help).toHaveTextContent(kreaProfile.name)
        expect(help).toHaveTextContent(/won’t use character references/)
        expect(help).toHaveTextContent(/select a personal profile in the chat/)
        expect(apiService.getImageProfiles).toHaveBeenCalledOnce()
    })

    it('shows the caller’s own image models from the shared list, and never the app’s as editable', async () => {
        render(<ImagesTab />)
        expect(await screen.findByRole('heading', { name: personalProfile.name })).toBeInTheDocument()
        expect(screen.queryByRole('heading', { name: kreaProfile.name })).toBeNull()
        expect(screen.getAllByRole('button', { name: 'Edit' })).toHaveLength(1)
        // One read for the picker and the cards together; the catalog waits for the editor.
        expect(apiService.getImageProfiles).toHaveBeenCalledTimes(1)
        expect(apiService.getImageCatalog).not.toHaveBeenCalled()
        expect(apiService.getSystemImageProfiles).not.toHaveBeenCalled()
    })

    it('goes back to the app’s choice as soon as it is picked, and offers the way back', async () => {
        const followed = { ...userList, user_default_profile_id: null, effective_default_profile_id: kreaProfile.profile_id }
        const preference = vi.spyOn(apiService, 'setImagePreference').mockResolvedValue(followed)
        render(<ImagesTab />)

        fireEvent.click(await screen.findByRole('button', { name: /^Image model: My Sana/ }))
        fireEvent.click(await screen.findByRole('option', { name: /The app's choice/ }))
        await waitFor(() => expect(preference).toHaveBeenCalledWith(null))
        expect(await screen.findByText('Images went back to the app\'s choice.')).toBeInTheDocument()
        expect(screen.queryByRole('button', { name: /^Save/ })).toBeNull()

        preference.mockResolvedValue(userList)
        fireEvent.click(screen.getByRole('button', { name: 'Undo' }))
        await waitFor(() => expect(preference).toHaveBeenLastCalledWith(personalProfile.profile_id))
    })

    it('can clear an unavailable builtin default without offering to restore it', async () => {
        const base = wire.images as ImageProfileList
        const active = base.items[0]
        const old = { ...active, profile_id: kreaProfile.profile_id, name: 'Unplugged', available: false,
            offer: { ...active.offer!, uses: { ...active.offer!.uses, card_image_generation: {
                selectable: false, executable: false, reason: 'provider_unavailable' as const,
            } } } }
        const stored: ImageProfileList = { ...base, items: [old, active], user_default_profile_id: old.profile_id,
            selection: { ...base.selection!, pick: { kind: 'profile', profile_id: old.profile_id } },
            default_problem: { code: 'IMAGE_PROVIDER_UNAVAILABLE', source: 'user_default', profile_id: old.profile_id } }
        vi.mocked(apiService.getImageProfiles).mockResolvedValueOnce(stored).mockResolvedValue(base)
        const save = vi.spyOn(apiService, 'setImagePreference').mockResolvedValue(base)
        render(<ImagesTab />)
        fireEvent.click(await screen.findByRole('button', { name: /Image model: Unplugged/ }))
        expect(screen.getByText(/Your saved model is unavailable/)).toBeInTheDocument()
        fireEvent.click(screen.getByRole('option', { name: /The app's choice/ }))
        expect(await screen.findByText("Images went back to the app's choice.")).toBeInTheDocument()
        await act(async () => { await imageModels.refresh() })
        fireEvent.click(screen.getByRole('button', { name: /^Image model: Demo image/ }))
        expect(screen.getByRole('option', { name: /The app's choice/ })).toHaveAttribute('aria-selected', 'true')
        expect(screen.queryByText(/Your saved model is unavailable/)).toBeNull()
        expect(save).toHaveBeenCalledExactlyOnceWith(null, base.selection?.preference_version)
        expect(screen.queryByRole('button', { name: 'Undo' })).toBeNull()
    })

    it('can forget an omitted exception even when the visible fallback is already Krea', async () => {
        const followed = { ...passedOverList, user_default_profile_id: null, default_problem: null }
        vi.mocked(apiService.getImageProfiles).mockResolvedValueOnce(passedOverList).mockResolvedValue(followed)
        const save = vi.spyOn(apiService, 'setImagePreference').mockResolvedValue(followed)
        render(<ImagesTab />)
        fireEvent.click(await screen.findByRole('button', { name: /^Image model: Krea 2 Turbo/ }))
        fireEvent.click(screen.getByRole('option', { name: /The app's choice/ }))
        await screen.findByText("Images went back to the app's choice.")
        await act(async () => { await imageModels.refresh() })
        expect(imageModels.getSnapshot().confirmed?.user_default_profile_id).toBeNull()
        expect(save).toHaveBeenCalledExactlyOnceWith(null)
        expect(screen.queryByRole('button', { name: 'Undo' })).toBeNull()
    })

    it('orders a card action and a builtin pick together and emits a single undo', async () => {
        const catalog = wire.images as ImageProfileList
        const base = { ...catalog, items: [...catalog.items, personalProfile] }
        const builtin = catalog.items[0]
        const saved = (id: string, version: string): ImageProfileList => ({
            ...base, user_default_profile_id: id, effective_default_profile_id: id,
            selection: { origin: 'user_default', pick: { kind: 'profile', profile_id: id }, preference_version: version },
        })
        vi.mocked(apiService.getImageProfiles).mockResolvedValue(base)
        let confirmCard!: (list: ImageProfileList) => void
        const save = vi.spyOn(apiService, 'setImagePreference')
            .mockImplementationOnce(() => new Promise(resolve => { confirmCard = resolve }))
            .mockResolvedValueOnce(saved(builtin.profile_id, 'c'.repeat(64)))
            .mockResolvedValueOnce(base)
        render(<ImagesTab />)
        fireEvent.click(await screen.findByRole('button', { name: 'Use by default' }))
        const selector = screen.getByRole('button', { name: /^Image model: My Sana/ })
        fireEvent.click(selector)
        fireEvent.click(screen.getByRole('option', { name: /^Demo image/ }))
        expect(save).toHaveBeenCalledOnce()
        expect(screen.queryByText(/Images now use/)).toBeNull()
        await act(async () => confirmCard(saved(personalProfile.profile_id, 'b'.repeat(64))))
        expect(await screen.findByText('Images now use "Demo image".')).toBeInTheDocument()
        expect(screen.queryByText('Images now use "My Sana".')).toBeNull()
        expect(selector).toHaveFocus()
        fireEvent.click(screen.getByRole('button', { name: 'Undo' }))
        await waitFor(() => expect(imageModels.getSnapshot().confirmed).toEqual(base))
        expect(save.mock.calls).toEqual([[personalProfile.profile_id, base.selection?.preference_version],
            [builtin.profile_id, 'b'.repeat(64)], [null, 'c'.repeat(64)]])
    })

    it('says so when the change could not be saved', async () => {
        vi.spyOn(apiService, 'setImagePreference').mockRejectedValue(new Error('offline'))
        render(<ImagesTab />)
        fireEvent.click(await screen.findByRole('button', { name: /^Image model: My Sana/ }))
        fireEvent.click(await screen.findByRole('option', { name: /The app's choice/ }))
        expect(await screen.findByText('The image model couldn\'t be changed.')).toBeInTheDocument()
        expect(screen.queryByRole('button', { name: 'Undo' })).toBeNull()
    })

    it('names the default that can no longer run and what is used instead', async () => {
        vi.mocked(apiService.getImageProfiles).mockResolvedValue(passedOverList)
        render(<ImagesTab />)
        fireEvent.click(await screen.findByRole('button', { name: /^Image model: Krea 2 Turbo/ }))
        expect(await screen.findByText(/Your default, "Gemini Flash Image", can't run now: the app has no key for its provider\. "Krea 2 Turbo" is used instead/))
            .toBeInTheDocument()
    })

    it('sends a new image model’s name and description trimmed, as the caller’s own', async () => {
        const create = vi.spyOn(apiService, 'createImageProfile').mockResolvedValue({ ...personalProfile, profile_id: 'new-profile', name: 'My Flux' })
        render(<ImagesTab />)

        fireEvent.click(await screen.findByRole('button', { name: 'Add a custom image model' }))
        const editor = await screen.findByRole('dialog')
        expect(apiService.getImageCatalog).toHaveBeenCalledTimes(1)
        fireEvent.change(await within(editor).findByLabelText('Name'), { target: { value: 'My Flux ' } })
        fireEvent.change(within(editor).getByLabelText('Description'), { target: { value: 'Moody covers.\nOn my own key. ' } })
        fireEvent.click(within(editor).getByRole('button', { name: 'Save' }))

        await waitFor(() => expect(create).toHaveBeenCalledWith(expect.objectContaining({
            name: 'My Flux', description: 'Moody covers.\nOn my own key.' }), false))
        // The saved model reaches every picker: the shared list is read again.
        await waitFor(() => expect(apiService.getImageProfiles).toHaveBeenCalledTimes(2))
    })
})
