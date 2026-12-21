import { fireEvent, render, screen, waitFor, within } from '@testing-library/react'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { i18n } from '@/app/i18n'
import { apiService } from '@/infrastructure/api'
import { CreditsContext } from '@/features/credits/context'
import { creditFixture } from '@/features/credits/credit.fixtures'
import { grid } from '@/features/charaStudio/studioModel'
import { gptProfile, rootList } from '@/features/imageProfiles/imageProfileFixtures'
import { imageModels } from '@/shared/ai/imageModels'
import { referenceQuote } from '@/test/fixtures/characterVisual'
import type { Character, StudioProposal } from '@/shared'
import { createWorkspaceTestState, TEST_WORKSPACE_ID, OTHER_WORKSPACE_ID, WorkspaceTestProvider } from '@/shared/hooks/testing/workspaceTestUtils'
import AppAssistantStudio from './AppAssistantStudio'

const loadData = vi.hoisted(() => vi.fn().mockResolvedValue(undefined))
vi.mock('@/app/hooks', () => ({
    useData: () => ({ loadData }),
    useNavigation: () => ({ registerNavigationInterceptor: () => () => undefined }),
}))
vi.mock('@/infrastructure/api/useAuthenticatedMediaUrl', () => ({
    useAuthenticatedMediaUrl: (url?: string) => ({ src: url, loading: false, error: null }),
}))

const character: Character = { id: 'char-1', role: 'character', name: 'Mara', race: 'Elf', stats: {} }
const persona: Character = { ...character, id: 'person-2', role: 'persona' }
const library = { revision: 7, primary_asset_id: 'portrait', resources: [
    { asset_id: 'portrait', kind: 'portrait', label: 'Original' },
    { asset_id: 'pose-sheet', kind: 'poses', cells: grid(3, 1), label: 'Dock' },
] }
const suggestion: StudioProposal['suggestion'] = { kind: 'poses', operation: 'edit', position: 3, instruction: 'Looking over her shoulder.' }
const button = (name: string | RegExp) => screen.getByRole('button', { name })

function open(request: StudioProposal) {
    const onClose = vi.fn()
    const workspace = createWorkspaceTestState({ api: apiService })
    const balance = creditFixture()
    balance.prices.images[gptProfile.model_id].reference_prices = {
        scene: [2,3,4], '3:4': [4,5,6], '1:1': [4,5,6], '16:9': [4,5,6],
    }
    const model = { ...gptProfile, supports_image_edit: true }
    const snapshot = { ...imageModels.getSnapshot(), status: 'ready' as const,
        list: { ...rootList, items: [model], effective_default_profile_id: model.profile_id } }
    vi.spyOn(imageModels, 'getSnapshot').mockReturnValue(snapshot)
    vi.spyOn(apiService, 'getImageProfiles').mockResolvedValue(snapshot.list)
    const quote = vi.spyOn(apiService, 'quoteMedia').mockImplementation(async req =>
        ({ ...referenceQuote(req.activity === 'card_image_generation' && req.reference_count ? 4 : 3), operation: req.activity }))
    const generate = vi.spyOn(apiService, 'generateCardPortrait').mockResolvedValue({
        job_id: 'job', status_url: '', result_url: '', status: 'completed',
        assets: [{ asset_id: 'proposal', url: '/images/assets/proposal', content_type: 'image/png' }],
    })
    const save = vi.spyOn(apiService, 'setCardMedia').mockImplementation(async (_type, id, body) => {
        if (!('visual' in body)) throw Error('Missing media change')
        return { id, visual: { ...body.visual, revision: body.expected_visual_revision + 1 } }
    })
    const create = vi.spyOn(apiService, 'createCharacter').mockResolvedValue({ id: 'new-id', role: 'persona' })
    const foreign = { ...character, id: 'other', name: 'Elsewhere', organization: { workspace_id: OTHER_WORKSPACE_ID, collection_ids: [] } }
    render(<WorkspaceTestProvider state={workspace}><CreditsContext.Provider value={{ balance, failed: false, reload: vi.fn() }}>
        <AppAssistantStudio characters={[character, persona, foreign]} workspaceId={TEST_WORKSPACE_ID} onClose={onClose} request={request} />
    </CreditsContext.Provider></WorkspaceTestProvider>)
    return { onClose, quote, generate, save, create }
}

beforeEach(async () => { await i18n.changeLanguage('en') })
afterEach(() => { vi.restoreAllMocks(); loadData.mockClear() })

describe('General assistant visual actions', () => {
    it('uses the selected homonym and its draft, quotes a crop, and saves it only after confirmation', async () => {
        const read = vi.spyOn(apiService, 'getCharacter').mockResolvedValue({ ...persona, visual: library, has_draft: true })
        const draft = vi.spyOn(apiService, 'getCardDraft').mockResolvedValue({ ...persona, name: 'Mara at sea', description: 'Blue coat.' })
        const writeText = vi.spyOn(apiService, 'saveCardDraft')
        const { onClose, quote, generate, save, create } = open({ ref: null, suggestion })
        expect(screen.queryByText('Elsewhere')).toBeNull()
        expect(read).not.toHaveBeenCalled()
        fireEvent.click(button(/Mara.*Persona/))
        await screen.findByRole('heading', { name: 'Mara at sea' })
        expect(read).toHaveBeenCalledWith('person-2')
        expect(draft).toHaveBeenCalledWith('character', 'person-2')
        expect(quote).not.toHaveBeenCalled()
        fireEvent.click(button('Edit · Review in editor'))
        await waitFor(() => expect(button(/Try change/)).toBeEnabled())
        expect(generate).not.toHaveBeenCalled()
        fireEvent.click(button(/Try change/))
        await screen.findByRole('slider', { name: 'Compare' })
        expect(generate).toHaveBeenCalledExactlyOnceWith(expect.objectContaining({
            card_id: persona.id, name: 'Mara at sea', description: 'Blue coat.', extra_direction: suggestion.instruction,
            studio: expect.objectContaining({ position: 3, cell: grid(3, 1)[2], source_asset_id: 'pose-sheet', expected_visual_revision: 7 }),
        }), expect.objectContaining({ maxCredits: 4 }))
        expect(save).not.toHaveBeenCalled()
        fireEvent.click(button('Apply only to pose 3'))
        await screen.findByText('Image saved to the visual sheet.')
        expect(save).toHaveBeenCalledExactlyOnceWith('character', persona.id, expect.objectContaining({
            expected_visual_revision: 7, visual: expect.objectContaining({ primary_asset_id: 'portrait' }),
        }))
        fireEvent.click(button('Back to the assistant'))
        expect(onClose).toHaveBeenCalledOnce()
        expect(writeText).not.toHaveBeenCalled()
        expect(create).not.toHaveBeenCalled()
    })

    it.each([
        { ...persona, id: character.id },
        { ...character, organization: { workspace_id: OTHER_WORKSPACE_ID } },
        { ...character, id: 'another' },
    ])('refuses a changed role, workspace or id on a saved proposal', async changed => {
        vi.spyOn(apiService, 'getCharacter').mockResolvedValue({ ...changed, visual: library })
        const { quote, generate, save } = open({ ref: { id: character.id, kind: 'character' }, suggestion })
        await screen.findByRole('alert')
        expect(screen.queryByText('Prepare an image')).toBeNull()
        expect(quote).not.toHaveBeenCalled()
        expect(generate).not.toHaveBeenCalled()
        expect(save).not.toHaveBeenCalled()
    })

    it('creates a new persona only on explicit card save and does not submit an image for it', async () => {
        const read = vi.spyOn(apiService, 'getCharacter').mockResolvedValue({ ...persona, id: 'new-id', visual: library })
        const { create, generate, save } = open({ ref: null, suggestion: { kind: 'portrait', instruction: 'By the sea' } })
        fireEvent.click(button('New persona'))
        fireEvent.click(button('Visual sheet'))
        expect(create).not.toHaveBeenCalled()
        fireEvent.click(button('Save character'))
        const dialog = within(screen.getByRole('dialog', { name: i18n.t('charaStudio.editIdentity') }))
        const [name, race, description] = dialog.getAllByRole('textbox')
        fireEvent.change(name, { target: { value: 'Mara' } })
        fireEvent.change(race, { target: { value: 'Elf' } })
        // A card that does not exist yet needs its description: name and species are not enough to save.
        expect(dialog.getByRole('button', { name: 'Save character' })).toBeDisabled()
        fireEvent.change(description, { target: { value: 'A mapmaker who never sleeps on land.' } })
        fireEvent.click(dialog.getByRole('button', { name: 'Save character' }))
        await waitFor(() => expect(create).toHaveBeenCalledExactlyOnceWith(expect.objectContaining({
            role: 'persona', name: 'Mara', race: 'Elf', description: 'A mapmaker who never sleeps on land.',
        })))
        await waitFor(() => expect(read).toHaveBeenCalledWith('new-id'))
        await screen.findByRole('heading', { name: 'Mara' })
        expect(screen.queryByRole('button', { name: 'Save character' })).toBeNull()
        expect(generate).not.toHaveBeenCalled()
        expect(save).not.toHaveBeenCalled()
    })

    it('keeps an image on a new persona and retries only the link if its first write fails', async () => {
        const { create, generate, save, onClose } = open({ ref: null, suggestion: {
            kind: 'portrait', operation: 'create', instruction: 'Morning light.',
        } })
        save.mockRejectedValueOnce(new Error('Offline'))
        fireEvent.click(button('New persona'))
        fireEvent.click(button('Create · Review in editor'))
        fireEvent.click(button(i18n.t('charaStudio.emptyName')))
        const identity = within(screen.getByRole('dialog', { name: i18n.t('charaStudio.editIdentity') }))
        const [name, race, description] = identity.getAllByRole('textbox')
        fireEvent.change(name, { target: { value: 'Mara' } })
        fireEvent.change(race, { target: { value: 'Elf' } })
        fireEvent.change(description, { target: { value: 'A mapmaker who never sleeps on land.' } })
        fireEvent.click(identity.getByRole('button', { name: 'Apply' }))
        await waitFor(() => expect(button(/Create image/)).toBeEnabled())
        fireEvent.click(button(/Create image/))
        fireEvent.click(await screen.findByRole('button', { name: 'Save to sheet' }))
        const commit = await screen.findByRole('button', { name: 'Save character' })
        expect(create).not.toHaveBeenCalled()
        expect(save).not.toHaveBeenCalled()
        fireEvent.click(commit)
        const retry = await screen.findByRole('button', { name: i18n.t('chatImages.visual.retry') })
        expect(screen.getByRole('alert')).toHaveTextContent(i18n.t('charaStudio.assistant.linkPending'))
        expect(screen.queryByRole('button', { name: 'Save character' })).toBeNull()
        expect(save).toHaveBeenCalledExactlyOnceWith('character', 'new-id', expect.objectContaining({
            expected_visual_revision: 0, visual: expect.objectContaining({
                resources: [expect.objectContaining({ asset_id: 'proposal', kind: 'portrait' })],
            }),
        }))
        fireEvent.click(retry)
        await waitFor(() => expect(screen.queryByRole('alert')).toBeNull())
        expect(save).toHaveBeenCalledTimes(2)
        expect(save.mock.calls[1]).toEqual(save.mock.calls[0])
        expect(create).toHaveBeenCalledOnce()
        expect(generate).toHaveBeenCalledOnce()
        fireEvent.click(button('Back to the assistant'))
        expect(onClose).toHaveBeenCalledOnce()
    })
})
