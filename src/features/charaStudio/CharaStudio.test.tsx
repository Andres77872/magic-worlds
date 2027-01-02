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
import { acceptImageReview } from '@/test-utils/generateImage'
import { gptProfile, rootList } from '@/features/imageProfiles/imageProfileFixtures'
import { imageModels } from '@/shared/ai/imageModels'
import { createWorkspaceTestState, TEST_WORKSPACE_ID, WorkspaceTestProvider } from '@/shared/hooks/testing/workspaceTestUtils'
import { charaStudioHash, isCharaStudioIndex, unstampedContentRef, pageFromHash, parseCardEditHash } from '@/features/gallery/galleryLinks'
import type { CharacterVisual, VisualResource, VisualSuggestion } from '@/shared'
import type { McpOperation } from '@/shared/types/appAssistantTools.types'
import { IMAGE_UPLOAD_MAX_BYTES } from '@/shared/imageAssets'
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

function mount(saved = initial(), readOnly = false, offer = gptProfile.offer!, idea?: VisualSuggestion) {
    const balance = creditFixture()
    const prices = balance.prices.images[gptProfile.model_id]
    prices.reference_prices = { scene: [2, 3, 4], '3:4': [4, 5, 6], '16:9': [4, 5, 6], '1:1': [4, 5, 6] }
    const model = { ...gptProfile, offer }
    const snapshot = { ...imageModels.getSnapshot(), status: 'ready' as const,
        list: { ...rootList, items: [model], effective_default_profile_id: model.profile_id } }
    vi.spyOn(imageModels, 'getSnapshot').mockReturnValue(snapshot)
    const quote = vi.spyOn(apiService, 'quoteMedia').mockImplementation(async request => ({
        ...referenceQuote(request.activity === 'card_image_generation' && request.reference_count ? 4 : 3), operation: request.activity,
        basis: {
            offering_revision: offer.offering_revision,
            effective_model: request.activity === 'card_image_generation' && request.reference_count ? offer.inputs?.model_id : offer.model_id,
        },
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
        const [suggestion, setSuggestion] = useState<VisualSuggestion | undefined>(idea)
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
    it('shows the automatic identity and all named crops and saves the author’s tags without a new job', async () => {
        const { renderImage, patch } = mount({ ...initial(), primary_asset_id: null })
        const catalog = await screen.findByRole('region', { name: 'Scene references' })
        await waitFor(() => expect(within(catalog).getAllByRole('figure')).toHaveLength(12))
        expect(within(catalog).getByText('Identity')).toBeVisible()
        expect(within(catalog).getByText('Surprise')).toBeVisible()
        expect(within(catalog).getByText('Tracking')).toBeVisible()
        click('Open Poses')
        fireEvent.click(await screen.findByText('Scene labels'))
        fireEvent.change(text('Reference label 3'), { target: { value: 'Agachada siguiendo huellas' } })
        click('Save labels')
        await waitFor(() => expect(patch).toHaveBeenCalledOnce())
        const written = patch.mock.calls[0][2]
        expect(written).toMatchObject({ visual: { primary_asset_id: null,
            resources: expect.arrayContaining([expect.objectContaining({ asset_id: 'sheet',
                reference_labels: ['Walking', 'Reading a map', 'Agachada siguiendo huellas'] })]) } })
        click('Visual sheet')
        expect(await screen.findByText('Agachada siguiendo huellas')).toBeVisible()
        expect(renderImage).not.toHaveBeenCalled()
    })

    it('reopens private sheets on their tiles and reviews the exact draft without fetching or spending', async () => {
        const drafts: VisualResource[] = [
            { asset_id: 'eight-faces', kind: 'expressions', label: '', cells: grid(4, 2) },
            { asset_id: 'walking', kind: 'poses', label: '', cells: grid(3, 1) },
            { asset_id: 'harbour', kind: 'scene', label: '' },
        ]
        const queue = vi.spyOn(apiService, 'listMcpOperations')
        const { patch, quote, renderImage } = mount({ revision: 2, primary_asset_id: null, drafts })
        const poses = await screen.findByRole('button', { name: 'Review draft · Poses' })
        expect(poses.querySelector('img')).toHaveAttribute('src', '/images/assets/walking')
        expect(button('Review draft · Expressions').querySelector('img')).toHaveAttribute('src', '/images/assets/eight-faces')
        expect(button('Review draft · Test scene').querySelector('img')).toHaveAttribute('src', '/images/assets/harbour')
        fireEvent.click(poses)
        expect(button('Enlarge image').querySelector('img')).toHaveAttribute('src', '/images/assets/walking')
        expect(screen.getByText('Expected canvas 16:9 · 3 × 1 grid')).toBeVisible()
        expect(queue).not.toHaveBeenCalled()
        expect(patch).not.toHaveBeenCalled()
        click('Add to visual sheet')
        await screen.findByText('Image added to the visual sheet.')
        expect(patch).toHaveBeenCalledExactlyOnceWith('character', 'mara', {
            expected_visual_revision: 2, visual: { primary_asset_id: null,
                resources: [{ ...drafts[1], label: expect.any(String) }] },
        })
        expect(button('Open Poses').querySelector('img')).toHaveAttribute('src', '/images/assets/walking')
        expect(quote).not.toHaveBeenCalled()
        expect(renderImage).not.toHaveBeenCalled()
    })

    it('keeps the chosen cover visible and changes it only on the explicit draft action', async () => {
        const portrait = { asset_id: 'received', kind: 'portrait' as const, label: '' }
        const { patch, renderImage } = mount({ ...initial(), drafts: [portrait] })
        const review = await screen.findByRole('button', { name: 'Review draft · Cover' })
        expect(button('Open Cover').querySelector('img')).toHaveAttribute('src', '/images/assets/cover')
        expect(review.querySelector('img')).toHaveAttribute('src', '/images/assets/received')
        fireEvent.click(review)
        expect(patch).not.toHaveBeenCalled()
        click('Use as cover')
        await screen.findByText('Image added to the sheet and set as the card cover.')
        expect(patch).toHaveBeenCalledExactlyOnceWith('character', 'mara', {
            expected_visual_revision: 8, image_url: '/images/assets/received',
            visual: { primary_asset_id: 'cover', resources: [{ ...portrait, label: expect.any(String) }, ...initial().resources!] },
        })
        expect(button('Open Cover').querySelector('img')).toHaveAttribute('src', '/images/assets/received')
        expect(renderImage).not.toHaveBeenCalled()
    })

    it('finds the intended private draft and saved versions in history even if Worlds jobs fail', async () => {
        vi.spyOn(apiService, 'listImageJobs').mockRejectedValue(new Error('offline'))
        const { patch, renderImage } = mount({ ...initial(), drafts: ['one', 'two'].map(asset_id => ({
            asset_id, kind: 'poses' as const, label: '', cells: grid(3, 1),
        })) })
        await screen.findByText('Image drafts (2)')
        click('Image history')
        const history = screen.getByRole('dialog', { name: 'Image history' })
        expect(await within(history).findByText(/load the image history/)).toBeVisible()
        expect(within(history).getByText('Saved versions')).toBeVisible()
        fireEvent.click(within(history).getByRole('button', { name: 'Review draft · Poses · 2' }))
        expect(button('Enlarge image').querySelector('img')).toHaveAttribute('src', '/images/assets/two')
        click('Close')
        expect(button('Review draft · Poses')).toBeEnabled()
        expect(patch).not.toHaveBeenCalled()
        expect(renderImage).not.toHaveBeenCalled()
    })

    it('picks up a draft on return without replacing local text, the chosen cover or a later revision', async () => {
        const { load, patch, renderImage } = mount()
        await screen.findByText('Saved versions')
        click('Open Cover')
        const field = text('What would you like to change?')
        fireEvent.change(field, { target: { value: 'Keep this unsaved idea' } })
        const visual = { ...initial(), revision: 9, drafts: [{ asset_id: 'arrived', kind: 'body', label: '' }] }
        load.mockResolvedValue({ id: 'mara', image_url: '/images/assets/cover', visual })
        fireEvent.focus(window)
        await waitFor(() => expect(load).toHaveBeenCalledTimes(2))
        expect(field).toHaveValue('Keep this unsaved idea')
        vi.spyOn(apiService, 'listImageJobs').mockResolvedValue({ items: [], offset: 0, limit: 1 })
        fireEvent.change(field, { target: { value: '' } })
        click('Image history')
        await screen.findByText('Saved drafts')
        const history = screen.getByRole('dialog', { name: 'Image history' })
        expect(within(history).getByRole('button', { name: /Review draft · Full body/ })).toBeVisible()
        load.mockResolvedValue({ id: 'mara', image_url: '/images/assets/cover', visual: initial() })
        fireEvent.focus(window)
        await waitFor(() => expect(load).toHaveBeenCalledTimes(3))
        expect(within(history).getByText('Saved drafts')).toBeVisible()
        expect(patch).not.toHaveBeenCalled()
        expect(renderImage).not.toHaveBeenCalled()
    })

    it('explains private drafts in Spanish and opens only the selected sheet without losing the others', async () => {
        await i18n.changeLanguage('es')
        const first = { asset_id: 'first', kind: 'poses' as const, label: '', cells: grid(3, 1) }
        const second = { ...first, asset_id: 'second' }
        const other = { asset_id: 'other', kind: 'body' as const, label: '' }
        const { patch, renderImage } = mount({ revision: 7, primary_asset_id: null, drafts: [first, other, second] })
        const tile = await screen.findByRole('button', { name: 'Revisar borrador · Posturas' })
        expect(within(tile).getByText('2 borradores')).toBeVisible()
        expect(button('Historial de imágenes')).toBeVisible()
        fireEvent.click(tile)
        click('Posturas · 2')
        expect(button('Ampliar imagen').querySelector('img')).toHaveAttribute('src', '/images/assets/second')
        click('Quitar borrador')
        await screen.findByText('Borrador quitado. El archivo sigue en la galería.')
        expect(patch).toHaveBeenCalledExactlyOnceWith('character', 'mara', {
            expected_visual_revision: 7, visual: { primary_asset_id: null, drafts: [first, other] },
        })
        expect(button('Revisar borrador · Posturas').querySelector('img')).toHaveAttribute('src', '/images/assets/first')
        expect(renderImage).not.toHaveBeenCalled()
    })

    it('lets the author open an empty template without applying the image draft', async () => {
        const { patch, renderImage } = mount({ revision: 3, primary_asset_id: null,
            drafts: [{ asset_id: 'orig', kind: 'body', label: '' }] })
        fireEvent.click(await screen.findByRole('button', { name: 'Review draft · Full body' }))
        click('Open editor without using this draft')
        await screen.findByRole('heading', { name: 'Create Full body' })
        expect(patch).not.toHaveBeenCalled()
        expect(renderImage).not.toHaveBeenCalled()
    })

    it('never exposes private drafts in the read-only editor', async () => {
        vi.spyOn(apiService, 'listImageJobs').mockResolvedValue({ items: [], offset: 0, limit: 1 })
        mount({ ...initial(), drafts: [{ asset_id: 'private', kind: 'scene', label: '' }] }, true)
        await screen.findByText('Saved versions')
        click('Image history')
        await screen.findByText('No Worlds generations on this page.')
        expect(screen.queryByText('Saved drafts')).toBeNull()
        expect(screen.queryByRole('button', { name: /Review draft/ })).toBeNull()
        expect(document.querySelector('img[src="/images/assets/private"]')).toBeNull()
    })

    it('reviews the exact client file, saves a visual draft, then adds the whole sheet without an image order', async () => {
        const item: McpOperation = {
            group: 'cards_edit', preparation_id: 'pending', state: 'pending', review_hash: 'a'.repeat(64),
            target: { kind: 'character', id: 'mara' }, changes: [{ field: 'chara_studio_draft', before: null,
                after: { template: 'poses', sha256: 'b'.repeat(64), width: 1600, height: 900 } }],
        }
        const list = vi.spyOn(apiService, 'listMcpOperations').mockResolvedValue({ operations: [item], next_cursor: null })
        const preview = vi.spyOn(apiService, 'getMcpStudioPreview').mockResolvedValue(new Blob(['image'], { type: 'image/png' }))
        const approve = vi.spyOn(apiService, 'saveMcpStudioDraft').mockResolvedValue(undefined)
        const revoke = vi.fn()
        vi.stubGlobal('URL', class extends URL {
            static createObjectURL = () => 'blob:review'
            static revokeObjectURL = revoke
        })
        try {
            const { load, patch, renderImage, quote } = mount()
            const draft = { asset_id: 'imported', kind: 'poses' as const, label: '', cells: grid(3, 1) }
            await waitFor(() => expect(button('Image drafts')).toBeEnabled())
            expect(list).not.toHaveBeenCalled()
            click('Image drafts')
            const view = await screen.findByRole('button', { name: 'Enlarge image' })
            expect(view.querySelector('img')).toHaveAttribute('src', 'blob:review')
            expect(list).toHaveBeenCalledWith(expect.any(AbortSignal), undefined, { studioCardId: 'mara', pendingOnly: false })
            expect(screen.getByText('mw_cards_edit')).toBeVisible()
            expect(screen.getByText('stage_image')).toBeVisible()
            click('Exact changes (JSON)')
            expect(JSON.parse(screen.getByLabelText('Exact changes (JSON)').textContent!)).toEqual(item.changes)
            expect(preview).toHaveBeenCalledExactlyOnceWith(item)
            expect(approve).not.toHaveBeenCalled()
            expect(patch).not.toHaveBeenCalled()
            expect(within(view).getByText('3')).toBeVisible()
            expect(screen.getByText('Expected canvas 16:9 · 3 × 1 grid')).toBeVisible()
            fireEvent.click(screen.getByRole('switch', { name: 'Show crop guides' }))
            expect(within(view).queryByText('3')).toBeNull()
            load.mockResolvedValue({ id: 'mara', visual: { ...initial(), revision: 9, drafts: [draft] } })
            click('Save as draft')
            await screen.findByText('Saved drafts')
            expect(approve).toHaveBeenCalledExactlyOnceWith(item)
            expect(revoke).toHaveBeenCalledWith('blob:review')
            expect(patch).not.toHaveBeenCalled()
            click('Add to visual sheet')
            await screen.findByText('Image added to the visual sheet.')
            expect(patch).toHaveBeenCalledExactlyOnceWith('character', 'mara', {
                expected_visual_revision: 9,
                visual: { primary_asset_id: 'cover', resources: [
                    { ...draft, label: expect.any(String) }, ...initial().resources!,
                ] },
            })
            expect(renderImage).not.toHaveBeenCalled()
            expect(quote).not.toHaveBeenCalled()
        } finally { vi.unstubAllGlobals() }
    })

    it('filters incoming images separately from saved visual drafts', async () => {
        const item: McpOperation = {
            group: 'cards_edit', action: 'stage_image', preparation_id: 'accepted', state: 'approved',
            decided_by: 'app', review_hash: 'a'.repeat(64), target: { kind: 'character', id: 'mara' },
            changes: [{ field: 'chara_studio_draft', before: null,
                after: { template: 'poses', sha256: 'b'.repeat(64), width: 1600, height: 900 } }],
        }
        const list = vi.spyOn(apiService, 'listMcpOperations').mockResolvedValueOnce({ operations: [item], next_cursor: null })
            .mockResolvedValue({ operations: [], next_cursor: null })
        vi.spyOn(apiService, 'getMcpStudioPreview').mockRejectedValue(new Error('offline'))
        mount({ ...initial(), drafts: [{ asset_id: 'external', kind: 'portrait', label: '' }] })
        await waitFor(() => expect(button('Image drafts (1)')).toBeEnabled())
        click('Image drafts (1)')
        await screen.findByText('Approved · Not saved')
        click('Pending only')
        await screen.findByText('No changes to review.')
        expect(list).toHaveBeenLastCalledWith(expect.any(AbortSignal), undefined, { studioCardId: 'mara', pendingOnly: true })
        expect(screen.queryByText('Approved · Not saved')).toBeNull()
        expect(screen.getByText('Saved drafts')).toBeVisible()
    })

    it('rechecks the image queue after a failed decision and hides stale changes if reloading fails', async () => {
        const item: McpOperation = {
            group: 'cards_edit', action: 'stage_image', preparation_id: 'pending', state: 'pending',
            review_hash: 'a'.repeat(64), target: { kind: 'character', id: 'mara' },
            changes: [{ field: 'chara_studio_draft', before: null,
                after: { template: 'poses', sha256: 'b'.repeat(64), width: 1600, height: 900 } }],
        }
        const list = vi.spyOn(apiService, 'listMcpOperations').mockResolvedValueOnce({ operations: [item], next_cursor: null })
            .mockRejectedValueOnce(new Error('offline')).mockResolvedValue({ operations: [], next_cursor: null })
        vi.spyOn(apiService, 'getMcpStudioPreview').mockRejectedValue(new Error('offline'))
        const save = vi.spyOn(apiService, 'saveMcpStudioDraft').mockRejectedValue(new Error('stale'))
        mount()
        await waitFor(() => expect(button('Image drafts')).toBeEnabled())
        click('Image drafts')
        fireEvent.click(await screen.findByRole('button', { name: 'Save as draft' }))
        await screen.findByText(/Pending images could not be loaded/)
        expect(screen.queryByRole('button', { name: 'Save as draft' })).toBeNull()
        expect(save).toHaveBeenCalledExactlyOnceWith(item)
        click('Refresh image drafts')
        await waitFor(() => expect(list).toHaveBeenCalledTimes(3))
        await waitFor(() => expect(screen.queryByText(/Pending images could not be loaded/)).toBeNull())
        expect(screen.queryByText(/The image could not be updated/)).toBeNull()
    })

    it('keeps existing drafts available if the connection queue cannot load and removes only the selected draft', async () => {
        vi.spyOn(apiService, 'listMcpOperations').mockRejectedValue(new Error('offline'))
        const draft = { asset_id: 'external', kind: 'portrait' as const, label: '' }
        const other = { ...draft, asset_id: 'another' }
        const { patch, renderImage } = mount({ ...initial(), drafts: [draft, other] })
        await waitFor(() => expect(button('Image drafts (2)')).toBeEnabled())
        click('Image drafts (2)')
        await screen.findByText(/Pending images could not be loaded/)
        expect(screen.getByText('Expected canvas 3:4 · one image')).toBeVisible()
        click('Remove draft')
        await screen.findByText('Draft removed. The file is still in your gallery.')
        expect(patch).toHaveBeenCalledWith('character', 'mara', {
            expected_visual_revision: 8,
            visual: { primary_asset_id: 'cover', resources: initial().resources, drafts: [other] },
        })
        expect(renderImage).not.toHaveBeenCalled()
    })

    it('prepares a numbered expression from chat and applies a new version only after review', async () => {
        const instruction = 'Cambia el gesto 5 a una sonrisa.'
        const { renderImage, patch, quote } = mount(initial(), false, undefined, suggestionFromMessage(instruction))
        await screen.findByText('Prepare an image')
        expect(screen.getByRole('spinbutton')).toHaveValue(5)
        expect(quote).not.toHaveBeenCalled()
        click('Edit · Review in editor')
        expect(text('New expression for face 5')).toHaveValue(instruction)
        await waitFor(() => expect(button(/Change expression 5/)).toBeEnabled())
        expect(renderImage).not.toHaveBeenCalled()
        click(/Change expression 5/)
        await acceptImageReview()
        await screen.findByRole('slider', { name: 'Compare' })
        expect(renderImage).toHaveBeenCalledExactlyOnceWith(expect.objectContaining({
            card_id: 'mara', extra_direction: instruction,
            studio: expect.objectContaining({ mode: 'edit', position: 5, source_asset_id: 'faces',
                expected_visual_revision: 8, cell: grid(4, 2)[4] }),
        }), expect.objectContaining({ maxCredits: 4 }))
        expect(patch).not.toHaveBeenCalled()
        click('Apply only to expression 5')
        await waitFor(() => expect(patch).toHaveBeenCalledTimes(1))
        expect(patch.mock.calls[0][2]).toMatchObject({ expected_visual_revision: 8, visual: {
            primary_asset_id: 'cover', resources: expect.arrayContaining([
                expect.objectContaining({ asset_id: 'new-art', parent_asset_id: 'faces' }),
                expect.objectContaining({ asset_id: 'faces' }),
            ]),
        } })
    })

    it('regenerates all eight from chat with their original order and no individual crop', async () => {
        const instruction = 'Regenera los 8 gestos con luz suave.'
        const saved = initial()
        const names = Array.from({ length: 8 }, (_, i) => 'Face ' + (i + 1))
        saved.resources![2].expression_names = names
        const { renderImage, patch } = mount(saved, false, undefined, suggestionFromMessage(instruction))
        vi.spyOn(apiService, 'listImageJobs').mockResolvedValue({ limit: 1, offset: 0, items: [] })
        await screen.findByText('Prepare an image')
        click('Regenerate · Review in editor')
        const dialog = within(await screen.findByRole('dialog', { name: 'Regenerate 8 expressions' }))
        expect(dialog.getByRole('textbox', { name: 'Expression 8' })).toHaveValue('Face 8')
        const submit = () => dialog.getByRole('button', { name: /Generate 8 expressions/ })
        await waitFor(() => expect(submit()).toBeEnabled())
        expect(renderImage).not.toHaveBeenCalled()
        fireEvent.click(submit())
        await acceptImageReview()
        await screen.findByRole('button', { name: 'Review positions' })
        expect(renderImage).toHaveBeenCalledExactlyOnceWith(expect.objectContaining({
            extra_direction: expect.stringContaining(instruction),
            studio: expect.objectContaining({ mode: 'create', kind: 'expressions', columns: 4, rows: 2,
                references: [{ usage: 'identity', asset_id: 'cover' }] }),
        }), expect.objectContaining({ maxCredits: 4 }))
        expect(renderImage.mock.calls[0][0].studio).not.toHaveProperty('position')
        expect(renderImage.mock.calls[0][0].studio).not.toHaveProperty('source_asset_id')
        expect(patch).not.toHaveBeenCalled()
    })

    it('compares a regenerated portrait to the selected source and treats it as an identity reference', async () => {
        const { renderImage, patch } = mount(initial(), false, undefined, suggestionFromMessage('Regenerate the portrait'))
        await screen.findByText('Prepare an image')
        click('Regenerate · Review in editor')
        await waitFor(() => expect(button(/Create image/)).toBeEnabled())
        click(/Create image/)
        await acceptImageReview()
        await screen.findByRole('slider', { name: 'Compare' })
        expect(renderImage.mock.calls[0][0].studio).toMatchObject({ mode: 'create', kind: 'portrait',
            references: [{ asset_id: 'cover', usage: 'identity' }] })
        expect(renderImage.mock.calls[0][0].studio?.source_asset_id).toBeUndefined()
        expect(patch).not.toHaveBeenCalled()
        click('Save to sheet')
        await screen.findByText('Image saved to the visual sheet.')
        expect(patch.mock.calls[0][2]).toMatchObject({ visual: { primary_asset_id: 'cover',
            resources: expect.arrayContaining([expect.objectContaining({ asset_id: 'new-art', parent_asset_id: 'cover' })]) } })
    })

    it('creates a new cover without editing the old one and keeps the chat reference', async () => {
        const { renderImage, patch } = mount(initial(), false, undefined, suggestionFromMessage('Create a new portrait'))
        await screen.findByText('Prepare an image')
        click('Create · Review in editor')
        await waitFor(() => expect(button(/Create image/)).toBeEnabled())
        expect(renderImage).not.toHaveBeenCalled()
        click(/Create image/)
        await acceptImageReview()
        await screen.findByRole('button', { name: 'Use as cover' })
        expect(renderImage.mock.calls[0][0].studio).toMatchObject({ mode: 'create', kind: 'portrait', references: [] })
        expect(renderImage.mock.calls[0][0].studio?.source_asset_id).toBeUndefined()
        expect(patch).not.toHaveBeenCalled()
        click('Use as cover')
        await waitFor(() => expect(patch).toHaveBeenCalledTimes(1))
        expect(patch.mock.calls[0][2]).toMatchObject({ visual: { primary_asset_id: 'cover' }, image_url: '/images/assets/new-art' })
    })

    it.each(['Edit pose 4', 'Edit pose 2 and pose 3'])('stops a bad selection before quoting %s', async instruction => {
        const { renderImage, quote } = mount(initial(), false, undefined, suggestionFromMessage(instruction))
        await screen.findByText('Prepare an image')
        expect(button('Edit · Review in editor')).toBeDisabled()
        expect(screen.getByRole('alert')).toBeVisible()
        expect(quote).not.toHaveBeenCalled()
        expect(renderImage).not.toHaveBeenCalled()
    })

    it('never converts a missing original to creation without a new choice', async () => {
        const { renderImage, quote } = mount({ revision: 2, primary_asset_id: null }, false, undefined,
            { operation: 'edit', kind: 'body', instruction: 'Change the coat.' })
        await screen.findByText('Prepare an image')
        expect(button('Edit · Review in editor')).toBeDisabled()
        click('Create')
        expect(button('Create · Review in editor')).toBeEnabled()
        expect(quote).not.toHaveBeenCalled()
        expect(renderImage).not.toHaveBeenCalled()
    })

    it('routes the library, a new draft and direct links to a private character in its own workspace', () => {
        const hash = charaStudioHash('mara', true)
        expect(pageFromHash(hash)).toBe('chara-studio')
        expect(isCharaStudioIndex('#/chara-studio?workspace=home')).toBe(true)
        expect(isCharaStudioIndex(charaStudioHash(null))).toBe(false)
        expect(parseCardEditHash(hash)).toMatchObject({ cardId: 'mara', page: 'chara-studio', cardType: 'character' })
        expect(unstampedContentRef('chara-studio', hash)).toEqual({ kind: 'card', id: 'mara', card_type: 'character' })
    })

    it.each([
        ['Crea un retrato con gesto serio.', 'portrait', 'create'],
        ['Dibuja a Mara de cuerpo entero.', 'body', 'create'],
        ['Regenerate all 8 expressions from this portrait.', 'expressions', 'regenerate'],
        ['Cambia la referencia del chat.', 'portrait', 'manage'],
        ['Organize my images.', 'portrait', 'manage'],
    ])('prepares the requested image and marks a visual card turn for %s', (message, kind, operation) => {
        expect(suggestionFromMessage(message)).toMatchObject({ instruction: message, kind, operation })
        expect(cardAssistantAdapter.turnBody({ cardType: 'character', targetId: null, title: 'Draft', current: {} },
            message, null)).toMatchObject({ visual_studio: true, message })
    })

    it.each(['Cambia esa expresión en el saludo.', 'Write a cover story for Mara.', 'Usa este saludo para sus chats.'])(
        'keeps the regular narrative conversation for %s', message => {
            expect(cardAssistantAdapter.turnBody({ cardType: 'character', targetId: null, title: 'Draft', current: {} },
                message, null)).not.toHaveProperty('visual_studio')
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

    it('blocks an edit whose quote names the text model even at the approved price', async () => {
        const offer = gptProfile.offer!
        const { quote, renderImage } = mount(initial(), false, offer)
        quote.mockResolvedValue({
            ...referenceQuote(4), operation: 'card_image_generation',
            basis: { offering_revision: offer.offering_revision, effective_model: offer.model_id },
        })
        await waitFor(() => expect(button('Open Poses')).toBeEnabled())
        click('Open Poses')
        fireEvent.keyDown(screen.getByRole('group', { name: 'Numbered sheet' }), { key: '2' })
        fireEvent.change(text('What would you like to change?'), { target: { value: 'Change pose 3 to standing' } })
        click('Use 3')
        expect(await screen.findByText(/The request has changed/)).toBeVisible()
        expect(button(/Try change/)).toBeDisabled()
        expect(renderImage).not.toHaveBeenCalled()
    })

    it('reviews the exact crop and the input model again after a canceled pose edit', async () => {
        const offer = gptProfile.offer!
        const { renderImage, patch } = mount(initial(), false, offer)
        await waitFor(() => expect(button('Open Poses')).toBeEnabled())
        click('Open Poses')
        const board = screen.getByRole('group', { name: 'Numbered sheet' })
        const prompt = text('What would you like to change?')
        fireEvent.change(prompt, { target: { value: 'Keep the compass' } })
        for (const position of [2, 3]) {
            fireEvent.keyDown(board, { key: String(position) })
            await waitFor(() => expect(button(/Try change/)).toBeEnabled())
            click(/Try change/)
            const review = within(await screen.findByRole('dialog', { name: 'Review image' }))
            expect(review.getByText('Pose ' + position)).toBeVisible()
            expect(review.getByText(offer.inputs!.model_id)).toBeVisible()
            expect(review.getByText('Keep the compass')).toBeVisible()
            expect(renderImage).not.toHaveBeenCalled()
            if (position === 2) {
                fireEvent.click(review.getByRole('button', { name: 'Cancel' }))
                expect(prompt).toHaveValue('Keep the compass')
            } else {
                fireEvent.click(review.getByRole('button', { name: 'Generate' }))
            }
        }
        await screen.findByRole('slider', { name: 'Compare' })
        expect(renderImage).toHaveBeenCalledExactlyOnceWith(expect.objectContaining({
            studio: expect.objectContaining({ position: 3, source_asset_id: 'sheet', cell: grid(3, 1)[2] }),
        }), expect.objectContaining({ offeringRevision: offer.offering_revision, referenceCount: 1, maxCredits: 4 }))
        expect(patch).not.toHaveBeenCalled()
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
        await acceptImageReview()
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
        await acceptImageReview()
        await screen.findByRole('slider')
        patch.mockRejectedValueOnce(new ApiError(409, 'Revision changed', { code: 'VISUAL_REVISION_CONFLICT' }))
        load.mockResolvedValue({ id: 'mara', visual: { ...initial(), revision: 9, primary_asset_id: 'sheet' } })
        click('Save to sheet')
        fireEvent.click(await screen.findByRole('button', { name: 'Reload reference' }))
        await screen.findByText(/The original or model changed/)
        expect(button('Save to sheet')).toBeDisabled()
        expect(screen.getByRole('slider')).toBeVisible()
        click('Open this image separately')
        expect(screen.getByRole('img', { name: 'Cover' })).toHaveAttribute('src', '/images/assets/new-art')
        expect(button('Save to sheet')).toBeEnabled()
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

    it('opens the current saved positions and markers from an older history entry', async () => {
        const saved = initial()
        saved.resources![2].markers = [{ position: 5, note: 'Keep the earring', intent: 'keep', x: .5, y: .5 }]
        const { patch, renderImage } = mount(saved)
        vi.spyOn(apiService, 'listImageJobs').mockResolvedValue({
            limit: 24, offset: 0, items: [{ ...completed, card_id: 'mara', created_at: '', updated_at: '',
                assets: [{ ...completed.assets[0], asset_id: 'faces', url: '/images/assets/faces' }],
                studio: { kind: 'expressions', destination: 'candidate', expected_visual_revision: 0 } }],
        })
        await waitFor(() => expect(button('Open Expressions')).toBeEnabled())
        click('Image history')
        const drawer = screen.getByRole('dialog', { name: 'Image history' })
        fireEvent.click(await within(drawer).findByRole('button', { name: 'Expressions' }))
        const sheet = screen.getByRole('group', { name: 'Numbered sheet' })
        expect(within(sheet).queryByRole('button', { name: /Edit marker A/ })).toBeNull()
        expect(button('Expression 5')).toHaveAccessibleDescription('Has notes')
        click('Expression 5')
        expect(within(sheet).getByRole('button', { name: /Edit marker A/ })).toBeEnabled()
        expect(screen.getByText('Keep the earring')).toBeVisible()
        expect(screen.queryByText(/The original or model changed/)).toBeNull()
        expect(renderImage).not.toHaveBeenCalled()
        expect(patch).not.toHaveBeenCalled()
    })

    it('reuses the selected original as identity, keeps the proposal and never spends on template switches', async () => {
        const revision = 'a'.repeat(64)
        const { quote, patch, renderImage } = mount({ revision: 8, primary_asset_id: null }, false, {
            ...gptProfile.offer!, offering_revision: revision,
        })
        vi.spyOn(apiService, 'listWorkspaceMedia').mockResolvedValue({
            items: [{ media_kind: 'image', asset_id: 'working', job_id: null, organization: { workspace_id: TEST_WORKSPACE_ID },
                asset: { asset_id: 'working', url: '/images/assets/working' } }], total: 1, limit: 24, offset: 0,
        })
        await waitFor(() => expect(button('Open Cover')).toBeEnabled())
        click('Open Cover')
        click('Gallery')
        fireEvent.doubleClick(await screen.findByRole('button', { name: 'Image 1' }))
        fireEvent.change(text('What would you like to change?'), { target: { value: 'Save the crescent' } })
        click('Expressions')
        expect(screen.getByRole('img', { name: 'Face reference' })).toHaveAttribute('src', '/images/assets/working')
        await waitFor(() => expect(button(/Create image/)).toBeEnabled())
        expect(quote).toHaveBeenLastCalledWith(expect.objectContaining({
            aspect_ratio: '16:9', studio_mode: 'create', reference_count: 1, expected_offering_revision: revision,
        }), expect.anything())
        click(/Create image/)
        const review = within(await screen.findByRole('dialog', { name: 'Review image' }))
        expect(review.getByRole('img', { name: 'Input image 1' })).toHaveAttribute('src', '/images/assets/working')
        expect(review.getByText(/16:9/)).toBeVisible()
        expect(renderImage).not.toHaveBeenCalled()
        fireEvent.click(review.getByRole('button', { name: 'Generate' }))
        await screen.findByRole('button', { name: 'Review positions' })
        expect(renderImage).toHaveBeenCalledExactlyOnceWith(expect.objectContaining({
            studio: expect.objectContaining({ kind: 'expressions', mode: 'create', columns: 4, rows: 2,
                references: [{ asset_id: 'working', usage: 'identity' }] }),
        }), expect.objectContaining({ maxCredits: 4, offeringRevision: revision, referenceCount: 1 }))
        click('Body')
        click('Cover')
        expect(text('What would you like to change?')).toHaveValue('Save the crescent')
        click('Expressions')
        expect(screen.getByRole('img', { name: 'Expressions' })).toHaveAttribute('src', '/images/assets/new-art')
        click('Review positions')
        click('Expression 5')
        click('Poses')
        click('Expressions')
        expect(button('Expression 5')).toHaveAttribute('aria-pressed', 'true')
        expect(screen.getByRole('img', { name: 'Expressions' })).toHaveAttribute('src', '/images/assets/new-art')
        expect(patch).not.toHaveBeenCalled()
        expect(renderImage).toHaveBeenCalledOnce()
    })

    it('never reapplies a stale panel edit as a new original after the source changed', async () => {
        const { patch, renderImage } = mount()
        vi.spyOn(apiService, 'listImageJobs').mockResolvedValue({
            limit: 24, offset: 0, items: [{ ...completed, card_id: 'mara', created_at: '', updated_at: '',
                studio: { kind: 'expressions', destination: 'candidate', expected_visual_revision: 7,
                    position: 5, cell: grid(4, 2)[4], source_asset_id: 'faces' } }],
        })
        await waitFor(() => expect(button('Open Expressions')).toBeEnabled())
        click('Image history')
        const drawer = screen.getByRole('dialog', { name: 'Image history' })
        fireEvent.click(await within(drawer).findByRole('button', { name: 'Expressions 5' }))
        expect(await screen.findByText(/The original or model changed/)).toBeVisible()
        expect(screen.queryByRole('button', { name: 'Open this image separately' })).toBeNull()
        expect(button(/Apply only to/)).toBeDisabled()
        expect(renderImage).not.toHaveBeenCalled()
        expect(patch).not.toHaveBeenCalled()
    })

    it('keeps different instructions on custom templates sharing the same kind', async () => {
        const { renderImage, patch } = mount({ ...initial(), templates: ['Travel', 'Evening'].map(label => ({
            id: label.toLowerCase(), label, kind: 'custom', direction: '', columns: 1, rows: 1,
        })) })
        await waitFor(() => expect(button('Open Travel')).toBeEnabled())
        click('Open Travel')
        fireEvent.change(text('Art direction'), { target: { value: 'Forest' } })
        click('Evening')
        expect(text('Art direction')).toHaveValue('')
        fireEvent.change(text('Art direction'), { target: { value: 'Campfire' } })
        click('Travel')
        expect(text('Art direction')).toHaveValue('Forest')
        click('Evening')
        expect(text('Art direction')).toHaveValue('Campfire')
        expect(renderImage).not.toHaveBeenCalled()
        expect(patch).not.toHaveBeenCalled()
    })

    it('changes only the selected face, quotes the crop and keeps the original available after applying', async () => {
        const { renderImage, patch, quote } = mount()
        vi.spyOn(apiService, 'listImageJobs').mockResolvedValue({ limit: 1, offset: 0, items: [] })
        await waitFor(() => expect(button('Open Expressions')).toBeEnabled())
        click('Open Expressions')
        click('Expression 5')
        click('Edit expression 5')
        const field = text('New expression for face 5')
        await waitFor(() => expect(field).toHaveFocus())
        expect(button(/Regenerate expression 5/)).toBeEnabled()
        fireEvent.keyDown(field, { key: 'Enter' })
        expect(renderImage).not.toHaveBeenCalled()
        click('Smile')
        expect(quote).toHaveBeenCalledWith(expect.objectContaining({
            aspect_ratio: '1:1', reference_count: 1, studio_mode: 'edit',
        }), expect.anything())
        click(/Change expression 5/)
        await acceptImageReview()
        await screen.findByRole('slider', { name: 'Compare' })
        expect(renderImage).toHaveBeenCalledExactlyOnceWith(expect.objectContaining({
            extra_direction: expect.stringContaining('confident smile'),
            studio: expect.objectContaining({ source_asset_id: 'faces', position: 5, cell: grid(4, 2)[4], references: [] }),
        }), expect.objectContaining({ maxCredits: 4 }))
        expect(patch).not.toHaveBeenCalled()
        const name = text('Expression 5 for the next sheet (optional)')
        expect(name).toHaveValue('Smile')
        fireEvent.change(name, { target: { value: 'Subtle smile' } })
        click('Apply only to expression 5')
        await waitFor(() => expect(button('Expression 5')).toHaveAttribute('aria-pressed', 'true'))
        expect(patch.mock.calls[0][2]).toMatchObject({ visual: { primary_asset_id: 'cover', resources: [
            expect.objectContaining({ asset_id: 'new-art', cells: grid(4, 2), parent_asset_id: 'faces' }),
            expect.anything(), expect.anything(), expect.objectContaining({ asset_id: 'faces' }),
        ] } })
        click('Regenerate all 8')
        expect(text('Expression 5')).toHaveValue('Subtle smile')
        expect(text('Expression 1')).toHaveValue('Calm')
        fireEvent.click(within(screen.getByRole('dialog', { name: 'Regenerate 8 expressions' })).getByRole('button', { name: 'Cancel' }))
        click('Switch sheet')
        const modal = screen.getByRole('dialog', { name: 'Sheet versions' })
        fireEvent.click(within(modal).getByText('Previous sheet'))
        expect(button('Make this the current sheet')).toBeEnabled()
        expect(patch).toHaveBeenCalledOnce()
        click('Make this the current sheet')
        await screen.findByText('Image saved to the visual sheet.')
        expect(patch.mock.calls[1][2]).toMatchObject({ visual: {
            resources: [expect.objectContaining({ asset_id: 'faces' }), expect.objectContaining({ asset_id: 'new-art' }),
                expect.anything(), expect.anything()],
        } })
        expect(renderImage).toHaveBeenCalledOnce()
    })

    it('quotes a new sheet separately when the selected offer allows references but not local edits', async () => {
        const allowed = { selectable: true, executable: true }
        const denied = { selectable: false, executable: false, reason: 'unsupported_use' as const }
        const { quote, renderImage, patch } = mount(initial(), false, {
            provider_id: 'fal', provider_name: 'fal', model_id: gptProfile.model_id, result: 'image',
            credential_mode: 'platform', payer: 'platform', offering_id: 'studio', offering_revision: 'b'.repeat(64),
            price_key: gptProfile.model_id, uses: { image_generation: allowed, card_image_generation: allowed },
            inputs: { model_id: 'reference', price_key: 'reference', max_inputs: 1, scene_reference: allowed,
                card_reference: allowed, image_edit: denied, markup: denied },
        })
        vi.spyOn(apiService, 'listImageJobs').mockResolvedValue({ limit: 1, offset: 0, items: [] })
        await waitFor(() => expect(button('Open Expressions')).toBeEnabled())
        click('Open Expressions')
        click('Expression 5')
        expect(button('Regenerate expression 5')).toBeDisabled()
        expect(screen.getByText(/can’t edit an existing image/)).toBeVisible()
        expect(quote).not.toHaveBeenCalled()
        click('Regenerate all 8')
        await waitFor(() => expect(button(/Generate 8 expressions/)).toBeEnabled())
        expect(quote).toHaveBeenCalledExactlyOnceWith(expect.objectContaining({
            studio_mode: 'create', reference_count: 1, aspect_ratio: '16:9',
        }), expect.anything())
        expect(renderImage).not.toHaveBeenCalled()
        expect(patch).not.toHaveBeenCalled()
    })

    it('recovers the actual identity, edits the set without touching the active face and saves a separate version', async () => {
        const { renderImage, patch, quote } = mount()
        const lookup = vi.spyOn(apiService, 'listImageJobs').mockResolvedValue({ limit: 1, offset: 0, items: [{
            ...completed, created_at: '', updated_at: '', assets: [{ ...completed.assets[0], asset_id: 'faces' }],
            studio: { kind: 'expressions', destination: 'candidate', references: [{ asset_id: 'original-face', usage: 'identity' }] },
        }] })
        await waitFor(() => expect(button('Open Expressions')).toBeEnabled())
        click('Open Expressions')
        click('Expression 5')
        fireEvent.change(text('New expression for face 5'), { target: { value: 'Keep her scar' } })
        click('Regenerate all 8')
        const dialog = () => screen.getByRole('dialog', { name: 'Regenerate 8 expressions' })
        const submit = () => within(dialog()).getByRole('button', { name: /Generate 8 expressions/ })
        await waitFor(() => expect(submit()).toBeEnabled())
        expect(lookup).toHaveBeenCalledWith({ assetId: 'faces', limit: 1 })
        expect(within(dialog()).getByRole('img', { name: 'Identity reference' })).toHaveAttribute('src', '/images/assets/original-face')
        const title = text('Expression 8')
        fireEvent.change(title, { target: { value: '' } })
        expect(submit()).toBeDisabled()
        fireEvent.change(title, { target: { value: 'Playful wink' } })
        fireEvent.click(within(dialog()).getByRole('button', { name: 'Cancel' }))
        expect(text('New expression for face 5')).toHaveValue('Keep her scar')
        expect(button('Expression 5')).toHaveAttribute('aria-pressed', 'true')
        expect(renderImage).not.toHaveBeenCalled()
        expect(patch).not.toHaveBeenCalled()
        click('Regenerate all 8')
        await waitFor(() => expect(submit()).toBeEnabled())
        expect(text('Expression 8')).toHaveValue('Playful wink')
        expect(quote).toHaveBeenLastCalledWith(expect.objectContaining({
            aspect_ratio: '16:9', studio_mode: 'create', reference_count: 1,
        }), expect.anything())
        fireEvent.click(submit())
        await acceptImageReview()
        await screen.findByRole('button', { name: 'Review positions' })
        expect(renderImage).toHaveBeenCalledExactlyOnceWith(expect.objectContaining({
            extra_direction: expect.stringContaining('Playful wink'),
            studio: expect.objectContaining({ mode: 'create', references: [{ usage: 'identity', asset_id: 'original-face' }],
                columns: 4, rows: 2, expected_visual_revision: 8 }),
        }), expect.objectContaining({ maxCredits: 4 }))
        expect(renderImage.mock.calls[0][0].studio).not.toHaveProperty('position')
        expect(renderImage.mock.calls[0][0].studio).not.toHaveProperty('source_asset_id')
        expect(patch).not.toHaveBeenCalled()
        click('Compare')
        expect(screen.getByRole('slider', { name: 'Compare' })).toBeInTheDocument()
        click('Body')
        click('Expressions')
        click('Regenerate all 8')
        fireEvent.change(text('Expression 8'), { target: { value: 'Not accepted' } })
        fireEvent.click(within(dialog()).getByRole('button', { name: 'Cancel' }))
        click('Save without positions')
        await screen.findByText('Image saved to the visual sheet.')
        expect(patch.mock.calls[0][2]).toMatchObject({ visual: {
            primary_asset_id: 'cover', resources: [expect.objectContaining({ asset_id: 'new-art', parent_asset_id: 'faces',
                expression_names: expect.arrayContaining(['Playful wink']) }), expect.anything(), expect.anything(),
                expect.objectContaining({ asset_id: 'faces' })],
        } })
        expect(renderImage).toHaveBeenCalledOnce()
    })

    it('lets a failed preview retry without another generation, and returns to the unsaved sheet', async () => {
        const { renderImage, patch } = mount({ revision: 8, primary_asset_id: null })
        const result = { ...completed, created_at: '', updated_at: '', card_id: 'mara',
            assets: [{ ...completed.assets[0], asset_id: 'unlinked' }],
            studio: { kind: 'expressions' as const, destination: 'candidate' as const, expected_visual_revision: 8,
                references: [{ usage: 'identity' as const, asset_id: 'portrait' }] } }
        vi.spyOn(apiService, 'listImageJobs').mockResolvedValue({ limit: 24, offset: 0, items: [result] })
        await waitFor(() => expect(button('Open Expressions')).toBeEnabled())
        click('Open Expressions')
        click('Open previous generations')
        const history = screen.getByRole('dialog', { name: 'Image history' })
        fireEvent.click(await within(history).findByRole('button', { name: 'Expressions' }))
        click('Regenerate all 8')
        const submit = await screen.findByRole('button', { name: /Generate 8 expressions/ })
        await waitFor(() => expect(submit).toBeEnabled())
        fireEvent.click(submit)
        await acceptImageReview()
        await screen.findByRole('button', { name: 'Back to the previous sheet' })
        const preview = () => screen.getByRole('img', { name: 'Expressions' })
        fireEvent.error(preview())
        expect(button('Review positions')).toBeDisabled()
        click('Reload preview')
        Object.defineProperties(preview(), { naturalWidth: { value: 1344 }, naturalHeight: { value: 768 } })
        fireEvent.load(preview())
        expect(button('Review positions')).toBeEnabled()
        expect(screen.queryByRole('button', { name: 'Reload preview' })).toBeNull()
        click('Back to the previous sheet')
        expect(preview()).toHaveAttribute('src', '/images/assets/unlinked')
        expect(renderImage).toHaveBeenCalledOnce()
        expect(patch).not.toHaveBeenCalled()
    })

    it('can regenerate or review an older unlinked sheet without accepting its stale revision', async () => {
        const { renderImage, patch } = mount()
        const job = { ...completed, card_id: 'mara', created_at: '', updated_at: '',
            studio: { kind: 'expressions' as const, destination: 'candidate' as const, expected_visual_revision: 1,
                references: [{ usage: 'identity' as const, asset_id: 'original' }] } }
        vi.spyOn(apiService, 'listImageJobs').mockResolvedValue({ limit: 24, offset: 0, items: [job] })
        await waitFor(() => expect(button('Open Expressions')).toBeEnabled())
        click('Image history')
        const history = screen.getByRole('dialog', { name: 'Image history' })
        fireEvent.click(await within(history).findByRole('button', { name: 'Expressions' }))
        expect(button('Save without positions')).toBeDisabled()
        click('Regenerate all 8')
        const dialog = screen.getByRole('dialog', { name: 'Regenerate 8 expressions' })
        expect(within(dialog).getByRole('img', { name: 'Identity reference' })).toHaveAttribute('src', '/images/assets/original')
        fireEvent.click(within(dialog).getByRole('button', { name: 'Cancel' }))
        click('Edit one expression')
        expect(button('Confirm positions and save')).toBeInTheDocument()
        expect(renderImage).not.toHaveBeenCalled()
        expect(patch).not.toHaveBeenCalled()
    })

    it('recovers the saved sheet, selected face, instruction and quote after a lost connection', async () => {
        const { renderImage, patch, quote } = mount()
        await waitFor(() => expect(button('Open Expressions')).toBeEnabled())
        quote.mockRejectedValueOnce(new Error('offline'))
        click('Open Expressions')
        click('Expression 5')
        fireEvent.change(text('New expression for face 5'), { target: { value: 'Keep the golden crescent' } })
        const board = screen.getByRole('group', { name: 'Numbered sheet' })
        const image = () => within(board).getByRole('img', { name: 'Expressions' })
        fireEvent.error(image())
        await screen.findByRole('button', { name: 'Refresh request' })
        expect(button(/Change expression 5/)).toBeDisabled()
        const attempts = quote.mock.calls.length
        click('Reload preview')
        Object.defineProperties(image(), { naturalWidth: { value: 1344 }, naturalHeight: { value: 768 } })
        fireEvent.load(image())
        await waitFor(() => expect(button(/Change expression 5/)).toBeEnabled())
        expect(quote).toHaveBeenCalledTimes(attempts + 1)
        expect(text('New expression for face 5')).toHaveValue('Keep the golden crescent')
        expect(button('Expression 5')).toHaveAttribute('aria-pressed', 'true')
        expect(renderImage).not.toHaveBeenCalled()
        expect(patch).not.toHaveBeenCalled()
    })

    it('retries a failed quote without changing the balance, model, or face', async () => {
        const { renderImage, patch, quote } = mount()
        await waitFor(() => expect(button('Open Expressions')).toBeEnabled())
        quote.mockRejectedValueOnce(new Error('offline'))
        click('Open Expressions')
        click('Expression 5')
        fireEvent.click(await screen.findByRole('button', { name: 'Refresh request' }))
        await waitFor(() => expect(button(/Regenerate expression 5/)).toBeEnabled())
        expect(quote).toHaveBeenCalledTimes(2)
        expect(quote.mock.calls[1][0]).toEqual(quote.mock.calls[0][0])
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
        click('Poses')
        expect(screen.queryByRole('textbox', { name: 'Note' })).toBeNull()
        click('Expressions')
        expect(text('Note')).toHaveValue('Keep the crescent')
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
        click('Expression 5')
        const board = screen.getByRole('group', { name: 'Numbered sheet' })
        fireEvent.keyDown(board, { key: 'm' })
        expect(screen.queryByRole('textbox', { name: 'Note' })).toBeNull()
        expect(button('Expression 5')).toHaveAttribute('aria-pressed', 'true')
        expect(button('Add marker')).toBeDisabled()
        expect(button(/Try change/)).toBeDisabled()
        expect(screen.queryByRole('button', { name: 'Save to sheet' })).toBeNull()
        expect(renderImage).not.toHaveBeenCalled()
        expect(patch).not.toHaveBeenCalled()
    })
})

/** What the browser hands to a drop target. Types are readable during the drag, data only on drop. */
function transfer(files: File[] = []) {
    const data = new Map<string, string>()
    return {
        files, effectAllowed: 'all', dropEffect: 'none',
        get types() { return [...data.keys(), ...(files.length ? ['Files'] : [])] },
        setData: (type: string, value: string) => { data.set(type, value) },
        getData: (type: string) => data.get(type) ?? '',
    }
}
const picture = (name = 'mara.png', type = 'image/png') => new File(['pixels'], name, { type })
const dragOnto = (target: Element, dataTransfer: ReturnType<typeof transfer>) => fireEvent.dragEnter(target, { dataTransfer })
const dropOn = (target: Element, dataTransfer: ReturnType<typeof transfer>) => {
    dragOnto(target, dataTransfer)
    fireEvent.drop(target, { dataTransfer })
}
const stored = () => vi.spyOn(apiService, 'uploadCardImage').mockResolvedValue({
    asset_id: 'dropped', url: '/images/assets/dropped', content_type: 'image/png',
})
const image = (name: string) => screen.getByRole('img', { name })

describe('Chara Studio image drops', () => {
    it('says what each template does with a file and opens the cover with the dropped image selected', async () => {
        const { patch, renderImage } = mount({ revision: 8, primary_asset_id: null })
        const upload = stored()
        await waitFor(() => expect(button('Open Cover')).toBeEnabled())
        const file = picture()
        dragOnto(button('Open Cover'), transfer([file]))
        expect(screen.getByText('Drop to open as Cover')).toBeVisible()
        expect(screen.getByText('Drop to open as Full body')).toBeVisible()
        expect(screen.getByText('Drop a portrait or a finished sheet')).toBeVisible()
        expect(screen.getByText('Drop a reference for Poses')).toBeVisible()
        fireEvent.drop(button('Open Cover'), { dataTransfer: transfer([file]) })
        expect(await screen.findByRole('heading', { name: 'Edit Cover' })).toBeVisible()
        expect(image('Cover')).toHaveAttribute('src', '/images/assets/dropped')
        expect(screen.getByText('Your image opened as the original.')).toBeVisible()
        expect(upload).toHaveBeenCalledExactlyOnceWith(file, expect.anything())
        expect(patch).not.toHaveBeenCalled()
        click('Use as cover')
        await waitFor(() => expect(patch).toHaveBeenCalledOnce())
        expect(patch.mock.calls[0][2]).toMatchObject({ image_url: '/images/assets/dropped' })
        expect(renderImage).not.toHaveBeenCalled()
    })

    it('draws a sheet from a dropped portrait and lets the author open the same file as the sheet', async () => {
        const { patch, quote, renderImage } = mount({ revision: 8, primary_asset_id: null })
        const upload = stored()
        await waitFor(() => expect(button('Open Expressions')).toBeEnabled())
        dropOn(button('Open Expressions'), transfer([picture()]))
        expect(await screen.findByRole('heading', { name: 'Create Expressions' })).toBeVisible()
        expect(image('Face reference')).toHaveAttribute('src', '/images/assets/dropped')
        expect(screen.getByText('Using your image as the reference.')).toBeVisible()
        await waitFor(() => expect(button(/Create image/)).toBeEnabled())
        expect(quote).toHaveBeenLastCalledWith(expect.objectContaining({ studio_mode: 'create', reference_count: 1 }), expect.anything())
        click('It’s already a finished sheet')
        expect(image('Expressions')).toHaveAttribute('src', '/images/assets/dropped')
        expect(screen.getByText('Your image opened as a finished sheet.')).toBeVisible()
        expect(button('Confirm positions and save')).toBeVisible()
        click('Use it as the reference instead')
        expect(image('Face reference')).toHaveAttribute('src', '/images/assets/dropped')
        expect(upload).toHaveBeenCalledOnce()
        expect(patch).not.toHaveBeenCalled()
        expect(renderImage).not.toHaveBeenCalled()
    })

    it('carries a saved portrait to another template without uploading and keeps a saved sheet in its own', async () => {
        const { patch } = mount()
        const upload = stored()
        await waitFor(() => expect(button('Open Poses')).toBeEnabled())
        const portrait = transfer()
        fireEvent.dragStart(button('Portrait · 3'), { dataTransfer: portrait })
        dragOnto(button('Open Poses'), portrait)
        expect(screen.getByText('Drop to open as Cover')).toBeVisible()
        expect(screen.getByText('Drop a reference for Expressions')).toBeVisible()
        fireEvent.drop(button('Open Poses'), { dataTransfer: portrait })
        expect(await screen.findByRole('heading', { name: 'Create Poses' })).toBeVisible()
        expect(image('Character reference')).toHaveAttribute('src', '/images/assets/cover')
        expect(screen.queryByText('Using your image as the reference.')).toBeNull()
        click('Visual sheet')
        const faces = transfer()
        fireEvent.dragStart(button('Faces · 1'), { dataTransfer: faces })
        dragOnto(button('Open Cover'), faces)
        expect(screen.getByText('Drop to open as Expressions')).toBeVisible()
        expect(screen.queryByText('Drop to open as Cover')).toBeNull()
        fireEvent.drop(button('Open Cover'), { dataTransfer: faces })
        expect(button('Open Cover')).toBeVisible()
        expect(upload).not.toHaveBeenCalled()
        expect(patch).not.toHaveBeenCalled()
    })

    it('refuses a file the upload would refuse and stays on the sheet when the upload fails', async () => {
        mount({ revision: 8, primary_asset_id: null })
        const upload = vi.spyOn(apiService, 'uploadCardImage').mockRejectedValue(new ApiError(503, 'Storage unavailable'))
        await waitFor(() => expect(button('Open Poses')).toBeEnabled())
        dropOn(button('Open Poses'), transfer([picture('notes.pdf', 'application/pdf')]))
        expect(screen.getByRole('alert')).toHaveTextContent('Use a PNG, JPEG or WebP image.')
        const large = picture()
        Object.defineProperty(large, 'size', { value: IMAGE_UPLOAD_MAX_BYTES + 1 })
        dropOn(button('Open Poses'), transfer([large]))
        expect(screen.getByRole('alert')).toHaveTextContent('This image is larger than 15 MiB.')
        dropOn(button('Open Poses'), transfer([picture('a.png'), picture('b.png')]))
        expect(screen.getByRole('alert')).toHaveTextContent('Drop one image at a time.')
        expect(upload).not.toHaveBeenCalled()
        dropOn(button('Open Poses'), transfer([picture()]))
        expect(await screen.findByText(/The image couldn’t be uploaded/)).toBeVisible()
        expect(upload).toHaveBeenCalledOnce()
        expect(button('Open Poses')).toBeVisible()
        click('Close')
        expect(screen.queryByRole('alert')).toBeNull()
    })

    it('asks before a drop replaces an unfinished edit and uploads only after the author agrees', async () => {
        mount()
        const upload = stored()
        await waitFor(() => expect(button('Open Cover')).toBeEnabled())
        click('Open Cover')
        fireEvent.change(text('What would you like to change?'), { target: { value: 'Add a scarf' } })
        dropOn(image('Cover'), transfer([picture()]))
        expect(screen.getByRole('dialog', { name: 'Leave this edit?' })).toBeVisible()
        click('Keep editing')
        expect(upload).not.toHaveBeenCalled()
        expect(text('What would you like to change?')).toHaveValue('Add a scarf')
        dropOn(image('Cover'), transfer([picture()]))
        click('Discard changes')
        await waitFor(() => expect(image('Cover')).toHaveAttribute('src', '/images/assets/dropped'))
        expect(text('What would you like to change?')).toHaveValue('')
        expect(upload).toHaveBeenCalledOnce()
    })

    it('offers no drop target in a read-only studio', async () => {
        mount(initial(), true)
        const upload = stored()
        await waitFor(() => expect(button('Open Cover')).toBeEnabled())
        dropOn(button('Open Cover'), transfer([picture()]))
        expect(screen.queryByText('Drop to open as Cover')).toBeNull()
        expect(button('Open Cover')).toBeVisible()
        expect(upload).not.toHaveBeenCalled()
    })
})
