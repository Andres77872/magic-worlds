import { useState } from 'react'
import { fireEvent, render, screen, waitFor, within } from '@testing-library/react'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { i18n } from '@/app/i18n'
import { ApiError, apiService } from '@/infrastructure/api'
import { useCharacterVisual } from '@/features/creation/character/useCharacterVisual'
import { cardAssistantAdapter } from '@/features/creation/common/components/assistant/cardAssistantAdapter'
import { CreditsContext } from '@/features/credits/context'
import { creditFixture } from '@/features/credits/credit.fixtures'
import { referenceQuote } from '@/test/fixtures/characterVisual'
import { gptProfile, rootList } from '@/features/imageProfiles/imageProfileFixtures'
import { imageModels } from '@/shared/ai/imageModels'
import { createWorkspaceTestState, TEST_WORKSPACE_ID, WorkspaceTestProvider } from '@/shared/hooks/testing/workspaceTestUtils'
import { charaStudioHash, isCharaStudioIndex, legacyContentRef, pageFromHash, parseCardEditHash } from '@/features/gallery/galleryLinks'
import type { CharacterVisual, VisualSuggestion } from '@/shared'
import { grid, readSuggestion, suggestionFromMessage } from './studioModel'
import CharaStudio from './CharaStudio'

vi.mock('@/infrastructure/api/useAuthenticatedMediaUrl', () => ({
    useAuthenticatedMediaUrl: (url?: string | null) => ({ src: url ?? undefined, loading: false, error: null }),
}))

const initial = (): CharacterVisual => ({
    revision: 8, primary_asset_id: 'cover',
    resources: [
        { asset_id: 'cover', label: 'Portrait', kind: 'portrait' },
        { asset_id: 'sheet', label: 'Postures', kind: 'poses', cells: grid(3, 1) },
        { asset_id: 'faces', label: 'Faces', kind: 'expressions', cells: grid(4, 2) },
    ],
})
const completed = {
    job_id: 'job', status_url: '', result_url: '', status: 'completed' as const,
    assets: [{ asset_id: 'new-art', url: '/images/assets/new-art', content_type: 'image/png' as const }],
}
const button = (name: string | RegExp) => screen.getByRole('button', { name })
const text = (name: string) => screen.getByRole('textbox', { name })
const click = (name: string | RegExp) => fireEvent.click(button(name))
const noop = () => {}

function mount(saved = initial(), readOnly = false) {
    const balance = creditFixture()
    const prices = balance.prices.images[gptProfile.model_id]
    prices.reference_prices = { scene: [2, 3, 4], '3:4': [4, 5, 6], '16:9': [4, 5, 6], '1:1': [4, 5, 6] }
    const model = { ...gptProfile, supports_image_edit: true }
    const snapshot = { ...imageModels.getSnapshot(), status: 'ready' as const,
        list: { ...rootList, items: [model], effective_default_profile_id: model.profile_id } }
    vi.spyOn(imageModels, 'getSnapshot').mockReturnValue(snapshot)
    const quote = vi.spyOn(apiService, 'quoteMedia').mockImplementation(async request => ({
        ...referenceQuote(request.activity === 'card_image_generation' && request.reference_count ? 4 : 3), operation: request.activity,
    }))
    const renderImage = vi.spyOn(apiService, 'generateCardPortrait').mockResolvedValue(completed)
    const load = vi.spyOn(apiService, 'getCharacter').mockResolvedValue({ id: 'mara', visual: saved })
    const patch = vi.spyOn(apiService, 'setCardMedia').mockImplementation(async (_card, id, body) => {
        if (!('visual' in body)) throw Error('Missing visual change')
        return { id, visual: { ...body.visual, revision: body.expected_visual_revision + 1 } }
    })
    const workspace = createWorkspaceTestState({ api: apiService })
    function Harness() {
        const [url, set] = useState<string | undefined>('/images/assets/cover')
        const [suggestion, setSuggestion] = useState<VisualSuggestion>()
        const visual = useCharacterVisual('mara', TEST_WORKSPACE_ID, readOnly, { url, set })
        return <CharaStudio name="Mara" race="Elf" description="Mapmaker" cover={url} cardId="mara" visual={visual}
            persona={false} readOnly={readOnly} submitting={false} onSave={noop} onHome={noop} onIdentity={noop} onBack={noop}
            onChatHost={noop} guided={false} onGuided={noop} onDirty={noop} suggestion={suggestion} onSuggestion={setSuggestion} />
    }
    render(<WorkspaceTestProvider state={workspace}><CreditsContext.Provider value={{ balance, failed: false, reload: noop }}>
        <Harness />
    </CreditsContext.Provider></WorkspaceTestProvider>)
    return { load, patch, quote, renderImage }
}

beforeEach(async () => { await i18n.changeLanguage('en') })
afterEach(() => { vi.restoreAllMocks() })

describe('Chara Studio', () => {
    it('routes the library, a new draft and direct links to a private character in its own workspace', () => {
        const hash = charaStudioHash('mara', true)
        expect(pageFromHash(hash)).toBe('chara-studio')
        expect(isCharaStudioIndex('#/chara-studio?workspace=home')).toBe(true)
        expect(isCharaStudioIndex(charaStudioHash(null))).toBe(false)
        expect(parseCardEditHash(hash)).toMatchObject({ cardId: 'mara', page: 'chara-studio', cardType: 'character' })
        expect(legacyContentRef('chara-studio', hash)).toEqual({ kind: 'card', id: 'mara', card_type: 'character' })
    })

    it('keeps the typed idea and accepts only structured assistant proposals without sending a draft', () => {
        const instruction = 'Cambia la pose 3 por una de pie.'
        const action = { kind: 'poses', position: 3, instruction }
        expect(suggestionFromMessage(instruction)).toEqual(action)
        expect(suggestionFromMessage('Cambia la expresión 5')).toMatchObject({ kind: 'expressions', position: 5 })
        expect(readSuggestion(instruction)).toBeUndefined()
        const tool = (name: string) => [{ type: 'function', function: { name, arguments: JSON.stringify({ visual_suggestion: action }) } }]
        expect(readSuggestion(tool('unknown'))).toBeUndefined()
        expect(readSuggestion(tool('mw_no_card_change'))).toEqual(action)
        expect(cardAssistantAdapter.turnBody({ cardType: 'character', targetId: null, title: 'Draft', visualStudio: true,
            current: { name: 'Private idea', image_url: '/images/assets/cover' } }, instruction, null)).toEqual({
            kind: 'card', message: instruction, card_type: 'character', current: null, visual_studio: true,
        })
    })

    it('requires explicit consent after a conflict, applies only the selected pose and restores its note with undo', async () => {
        const { renderImage, patch, quote } = mount()
        await waitFor(() => expect(button('Open Poses')).toBeEnabled())
        click('Open Poses')
        const board = screen.getByRole('group', { name: 'Numbered sheet' })
        fireEvent.keyDown(board, { key: '2' })
        fireEvent.change(text('What would you like to change?'), { target: { value: 'Change pose 3 to standing' } })
        expect(button(/Try change/)).toBeDisabled()
        click('Use 3')
        fireEvent.keyDown(board, { key: 'm' })
        fireEvent.keyDown(board, { key: 'ArrowRight' })
        click('Keep')
        fireEvent.change(text('Note'), { target: { value: 'Keep the compass' } })
        fireEvent.keyDown(text('Note'), { key: 'Enter' })
        await screen.findByText('Keep the compass')
        await waitFor(() => expect(button(/Try change/)).toBeEnabled())
        expect(renderImage).not.toHaveBeenCalled()
        expect(quote).toHaveBeenCalledWith(expect.objectContaining({ aspect_ratio: '3:4', reference_count: 1, studio_mode: 'edit' }), expect.anything())
        click(/Try change/)
        const slider = await screen.findByRole('slider', { name: 'Compare' })
        expect(renderImage).toHaveBeenCalledExactlyOnceWith(expect.objectContaining({
            card_type: 'character', card_id: 'mara', image_profile_id: gptProfile.profile_id, extra_direction: 'Change pose 3 to standing',
            studio: expect.objectContaining({ source_asset_id: 'sheet', position: 3, expected_visual_revision: 9,
                cell: grid(3, 1)[2], markers: [{ position: 3, x: .51, y: .5, note: 'Keep the compass', intent: 'keep' }] }),
        }), expect.objectContaining({ maxCredits: 4, imageProfileVersion: 1, requestId: expect.any(String) }))
        expect(renderImage.mock.calls[0][0]).not.toHaveProperty('credentials')
        fireEvent.change(slider, { target: { value: '70' } })
        expect(slider).toHaveValue('70')
        click('Proposal')
        expect(screen.queryByRole('slider')).toBeNull()
        expect(patch).toHaveBeenCalledTimes(1)
        click('Apply only to pose 3')
        await screen.findByText('Image saved to the visual sheet.')
        expect(patch.mock.calls[1][2]).toMatchObject({ expected_visual_revision: 9, visual: {
            primary_asset_id: 'cover', resources: [expect.objectContaining({ asset_id: 'new-art', parent_asset_id: 'sheet' }),
                expect.objectContaining({ asset_id: 'sheet' }), expect.anything(), expect.anything()],
        } })
        click('Undo')
        await screen.findByText('Visual change undone.')
        click('Open Poses')
        click('Pose 3')
        expect(screen.getByText('Keep the compass')).toBeVisible()
        expect(renderImage).toHaveBeenCalledOnce()
    })

    it('does not overwrite a newer library on reload and keeps the candidate visible', async () => {
        const { load, renderImage, patch } = mount()
        await waitFor(() => expect(button('Open Cover')).toBeEnabled())
        click('Open Cover')
        click('Outfit')
        await waitFor(() => expect(button(/Try edit/)).toBeEnabled())
        click(/Try edit/)
        await screen.findByRole('slider')
        patch.mockRejectedValueOnce(new ApiError(409, 'Revision changed', { code: 'VISUAL_REVISION_CONFLICT' }))
        load.mockResolvedValue({ id: 'mara', visual: { ...initial(), revision: 9, primary_asset_id: 'sheet' } })
        click('Save to sheet')
        fireEvent.click(await screen.findByRole('button', { name: 'Reload reference' }))
        await screen.findByText(/The original or price changed/)
        expect(button('Save to sheet')).toBeDisabled()
        expect(screen.getByRole('slider')).toBeVisible()
        expect(patch).toHaveBeenCalledOnce()
        expect(renderImage).toHaveBeenCalledOnce()
    })

    it('recovers a pending proposal through history without creating another job', async () => {
        const { renderImage, patch } = mount()
        const item = { ...completed, card_id: 'mara', created_at: '', updated_at: '',
            studio: { kind: 'portrait' as const, destination: 'candidate' as const, source_asset_id: 'cover', expected_visual_revision: 8 } }
        const history = vi.spyOn(apiService, 'listImageJobs')
            .mockResolvedValueOnce({ limit: 24, offset: 0, items: [{ ...item, status: 'pending', assets: [] }] })
            .mockResolvedValueOnce({ limit: 24, offset: 0, items: [item] })
        await waitFor(() => expect(button('Image history')).toBeEnabled())
        click('Image history')
        await screen.findByText('Queued')
        expect(history).toHaveBeenCalledWith({ cardId: 'mara', cardType: 'character', offset: 0, status: 'all' })
        click('Refresh history')
        const drawer = screen.getByRole('dialog', { name: 'Image history' })
        fireEvent.click(await within(drawer).findByRole('button', { name: 'Cover' }))
        expect(await screen.findByRole('slider')).toBeVisible()
        expect(renderImage).not.toHaveBeenCalled()
        expect(patch).not.toHaveBeenCalled()
    })

    it('keeps a draft marker and the selected cell when leaving the editor is cancelled', async () => {
        const { renderImage, patch } = mount()
        await waitFor(() => expect(button('Open Expressions')).toBeEnabled())
        click('Open Expressions')
        click('Expression 5')
        click('Add marker')
        fireEvent.change(text('Note'), { target: { value: 'Keep the crescent' } })
        click('Visual sheet')
        click('Keep editing')
        expect(text('Note')).toHaveValue('Keep the crescent')
        expect(button('Expression 5')).toHaveAttribute('aria-pressed', 'true')
        click('Visual sheet')
        click('Discard changes')
        expect(button('Open Expressions')).toBeVisible()
        expect(renderImage).not.toHaveBeenCalled()
        expect(patch).not.toHaveBeenCalled()
    })

    it('undoes the first custom template with an explicit empty list', async () => {
        const { patch } = mount({ revision: 0, primary_asset_id: null })
        await waitFor(() => expect(button('Add template')).toBeEnabled())
        click('Add template')
        fireEvent.click(within(screen.getByRole('dialog')).getByRole('button', { name: 'Add' }))
        await waitFor(() => expect(button('Undo')).toBeEnabled())
        click('Undo')
        await screen.findByText('Visual change undone.')
        expect(patch.mock.calls[1][2]).toMatchObject({ visual: { templates: [] } })
    })

    it('can inspect a historical sheet without writing media or requesting an edit', async () => {
        const { renderImage, patch } = mount(initial(), true)
        await waitFor(() => expect(button('Open Expressions')).toBeEnabled())
        click('Open Expressions')
        expect(button('Add marker')).toBeDisabled()
        expect(button(/Try change/)).toBeDisabled()
        expect(screen.queryByRole('button', { name: 'Save to sheet' })).toBeNull()
        expect(renderImage).not.toHaveBeenCalled()
        expect(patch).not.toHaveBeenCalled()
    })
})
