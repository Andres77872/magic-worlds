import { CreditsContext } from '@/features/credits/context'
import { fixtureContext } from '@/features/credits/credit.fixtures'
import { referenceQuote } from '@/test/fixtures/characterVisual'
import { fireEvent, render, screen, waitFor, within } from '@testing-library/react'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { i18n } from '@/app/i18n'
import type { ChatImageGeneration } from '@/shared'
import { gptProfile, kreaProfile, personalProfile } from '@/features/imageProfiles/imageProfileFixtures'
import { providerKeyVault } from '@/infrastructure/api/providerKeyVault'
import { apiService } from '@/infrastructure/api'
import { ChatImageDetailsDialog, type ChatImageDetailsDialogProps } from './ChatImageDetailsDialog'

vi.mock('@/infrastructure/api/useAuthenticatedMediaUrl', () => ({
    useAuthenticatedMediaUrl: (src?: string | null) => ({ src: src ?? null, error: null }),
}))

const profiles = [gptProfile, kreaProfile, personalProfile]

const falPersonal = { ...gptProfile, profile_id: personalProfile.profile_id, name: 'Personal GPT',
    credential_mode: personalProfile.credential_mode, scope: personalProfile.scope, key_endpoint: personalProfile.key_endpoint,
    supports_character_reference: true, reference_scene_credits: 0 }
const room = { revision: 4, references: [{ card_id: 'mara', asset_id: 'face', name: 'Mara', role: 'character' as const }] }

function quoteReference() {
    return vi.spyOn(apiService, 'quoteMedia').mockResolvedValue(referenceQuote())
}

const generation: ChatImageGeneration = {
    job_id: 'chat-img-1',
    assistant_message_id: 101,
    turn_id: 'turn-1',
    status: 'completed',
    assets: [{ asset_id: 'asset-1', url: '/images/assets/asset-1', content_type: 'image/png', width: 1344, height: 768, seed: 7 }],
    trigger: 'auto',
    prompt: 'Lyra lifts a candle before the moonlit gate.',
    prompt_edited: false,
    model_prompt: 'Painterly fantasy illustration. Lyra lifts a candle before the moonlit gate.',
    model: 'fal-ai/krea-2/turbo',
    model_display_name: 'Krea 2 Turbo',
    provider: 'fal',
    credential_mode: 'platform',
    image_profile_id: kreaProfile.profile_id,
    profile_name: 'Krea 2 Turbo',
    credit_cost: 1,
    aspect_ratio: '16:9',
    created_at: '2026-10-16T12:00:00',
}

function renderDialog(props: Partial<ChatImageDetailsDialogProps> = {}) {
    const handlers = { onClose: vi.fn(), onRegenerate: vi.fn() }
    render(<CreditsContext.Provider value={fixtureContext}><ChatImageDetailsDialog generation={generation} profiles={profiles} defaultId={kreaProfile.profile_id} canGenerate {...handlers} {...props} /></CreditsContext.Provider>)
    return handlers
}

beforeEach(async () => { await i18n.changeLanguage('en') })
afterEach(() => vi.restoreAllMocks())

describe('ChatImageDetailsDialog', () => {
    it('quotes the app default and sends the exact platform price and subject without asking for a key', async () => {
        const quote = vi.spyOn(apiService, 'quoteMedia').mockResolvedValue(referenceQuote(2))
        const handlers = renderDialog({ generation: null, scene: { messageId: 101, prompt: 'Mara at the docks.' },
            visual: room, chatProfileId: null, defaultId: gptProfile.profile_id })
        const create = screen.getByRole('button', { name: 'Create image · 2 credits' })
        expect(create).toBeDisabled()
        expect(screen.getByText('With reference · 2 cr. Text only · 1 cr.')).toBeVisible()
        expect(await screen.findByText('2 cr would remain')).toBeVisible()
        expect(quote).toHaveBeenCalledWith({ activity: 'image_generation', profile_id: gptProfile.profile_id,
            expected_row_version: 1, with_character_reference: true }, expect.any(AbortSignal))
        fireEvent.click(screen.getByRole('button', { name: 'Text only' }))
        expect(screen.getByRole('button', { name: 'Create image · 1 credit' })).toBeEnabled()
        expect(screen.queryByText('2 cr would remain')).toBeNull()
        fireEvent.click(screen.getByRole('button', { name: /Mara/ }))
        await waitFor(() => expect(create).toBeEnabled())
        fireEvent.click(create)
        expect(handlers.onRegenerate).toHaveBeenCalledExactlyOnceWith({
            subject: { card_id: 'mara', revision: 4 }, imageProfileId: gptProfile.profile_id,
            maxCredits: 2, profileVersion: 1, prompt: 'Mara at the docks.',
        })
    })

    it('requires a matching platform estimate before regenerating and never switches payer', async () => {
        vi.spyOn(apiService, 'quoteMedia').mockResolvedValue(referenceQuote(4))
        const handlers = renderDialog({ visual: room, chatProfileId: gptProfile.profile_id })
        expect(await screen.findByText(/The estimate has changed/)).toBeVisible()
        expect(screen.getByRole('button', { name: 'Regenerate · 2 credits' })).toBeDisabled()
        expect(handlers.onRegenerate).not.toHaveBeenCalled()
    })

    it('keeps the user in control if the platform connection disappeared after the profiles loaded', async () => {
        vi.spyOn(apiService, 'quoteMedia').mockRejectedValue({ code: 'PLATFORM_CONNECTION_UNAVAILABLE' })
        const handlers = renderDialog({ visual: room, chatProfileId: gptProfile.profile_id })
        expect(await screen.findByText(/app’s connection to this provider is unavailable/)).toBeVisible()
        expect(screen.getByRole('button', { name: 'Regenerate · 2 credits' })).toBeDisabled()
        expect(screen.getByRole('button', { name: /Mara/ })).toHaveAttribute('aria-pressed', 'true')
        expect(handlers.onRegenerate).not.toHaveBeenCalled()
    })

    it('explains insufficient included funds and keeps an affordable text-only choice available', async () => {
        const balance = { ...fixtureContext.balance, included_available: 1 }
        vi.spyOn(apiService, 'quoteMedia').mockResolvedValue({
            ...referenceQuote(2), eligible: false, reason_code: 'CREDIT_DAY_EXHAUSTED', funding_options: [],
        })
        const regenerate = vi.fn()
        render(<CreditsContext.Provider value={{ ...fixtureContext, balance }}>
            <ChatImageDetailsDialog generation={generation} profiles={profiles} chatProfileId={gptProfile.profile_id}
                defaultId={gptProfile.profile_id} visual={room} canGenerate onClose={vi.fn()} onRegenerate={regenerate} />
        </CreditsContext.Provider>)
        expect(await screen.findByText(/don’t have enough included credits/)).toBeVisible()
        expect(screen.getByRole('button', { name: 'Regenerate · 2 credits' })).toBeDisabled()
        fireEvent.click(screen.getByRole('button', { name: 'Text only' }))
        expect(screen.getByRole('button', { name: 'Regenerate · 1 credit' })).toBeEnabled()
        expect(regenerate).not.toHaveBeenCalled()
    })

    it('offers extra balance confirmation for a priced reference without silently spending it', async () => {
        vi.spyOn(apiService, 'quoteMedia').mockResolvedValue({
            ...referenceQuote(2), requires_confirmation: true,
            funding_options: [{ source: 'promotional', max_credits: 2, requires_confirmation: true, remaining_after: 3 }],
        })
        const handlers = renderDialog({ visual: room, chatProfileId: gptProfile.profile_id })
        expect(await screen.findByText(/This needs additional credits/)).toBeVisible()
        expect(handlers.onRegenerate).not.toHaveBeenCalled()
        fireEvent.click(screen.getByRole('button', { name: 'Regenerate · 2 credits' }))
        expect(handlers.onRegenerate).toHaveBeenCalledExactlyOnceWith({ sourceJobId: 'chat-img-1',
            subject: { card_id: 'mara', revision: 4 }, imageProfileId: gptProfile.profile_id, maxCredits: 2, profileVersion: 1 })
    })

    it('waits for the account and an eligible reference quote before sending an image even with a personal key', async () => {
        const quote = quoteReference()
        const dialog = <ChatImageDetailsDialog generation={generation} profiles={[falPersonal]} chatProfileId={falPersonal.profile_id}
            defaultId={falPersonal.profile_id} visual={room} canGenerate onClose={vi.fn()} onRegenerate={vi.fn()} />
        const view = render(<CreditsContext.Provider value={{ ...fixtureContext, balance: null }}>{dialog}</CreditsContext.Provider>)
        expect(screen.getByRole('button', { name: 'Regenerate' })).toBeDisabled()
        expect(quote).not.toHaveBeenCalled()
        view.rerender(<CreditsContext.Provider value={fixtureContext}>{dialog}</CreditsContext.Provider>)
        await waitFor(() => expect(screen.getByRole('button', { name: 'Regenerate' })).toBeEnabled())
        expect(quote).toHaveBeenCalledOnce()
    })

    it.each([falPersonal, gptProfile])('waits for explicit text confirmation after a reference was removed on $name', profile => {
        const handlers = renderDialog({ profiles: [profile], chatProfileId: profile.profile_id,
            visual: { revision: 5, references: [] },
            generation: { ...generation, operation: 'reference_to_image', references_used: room.references } })
        expect(screen.getByText(/previous reference is no longer/)).toBeVisible()
        expect(screen.getByRole('button', { name: 'Regenerate' })).toBeDisabled()
        fireEvent.click(screen.getByRole('button', { name: 'Text only' }))
        const name = profile.credential_mode === 'platform' ? 'Regenerate · 1 credit' : 'Regenerate'
        expect(screen.getByRole('button', { name })).toBeEnabled()
        expect(handlers.onRegenerate).not.toHaveBeenCalled()
    })

    it('does not silently substitute the room model with a different payer', () => {
        renderDialog({ profiles: [kreaProfile], chatProfileId: falPersonal.profile_id, visual: room })
        expect(screen.getByText(/This image model is unavailable/)).toBeVisible()
        expect(screen.getByRole('button', { name: 'Regenerate' })).toBeDisabled()
    })

    it('previews a reference, retains the scene while switching to text and back, and sends only its subject', async () => {
        const quote = quoteReference()
        vi.spyOn(providerKeyVault, 'has').mockReturnValue(true)
        const handlers = renderDialog({ generation: null, scene: { messageId: 101, prompt: '' },
            visual: room, chatProfileId: falPersonal.profile_id, profiles: [kreaProfile, falPersonal] })
        expect(screen.getByRole('button', { name: /Mara/ })).toHaveAttribute('aria-pressed', 'true')
        const prompt = screen.getByRole('textbox', { name: 'Scene prompt' })
        fireEvent.change(prompt, { target: { value: 'Mara at the docks' } })
        fireEvent.click(screen.getByRole('button', { name: /^Model: Personal GPT/ }))
        fireEvent.click(await screen.findByRole('option', { name: /Krea 2 Turbo/ }))
        expect(screen.getByText(/won’t use character references/)).toBeVisible()
        expect(screen.queryByRole('button', { name: /Mara/ })).toBeNull()
        expect(handlers.onRegenerate).not.toHaveBeenCalled()
        fireEvent.click(screen.getByRole('button', { name: /^Model: Krea/ }))
        fireEvent.click(await screen.findByRole('option', { name: /Personal GPT/ }))
        expect(prompt).toHaveValue('Mara at the docks')
        expect(screen.getByRole('button', { name: /Mara/ })).toHaveAttribute('aria-pressed', 'true')
        await waitFor(() => expect(screen.getByRole('button', { name: 'Create scene image' })).toBeEnabled())
        fireEvent.click(screen.getByRole('button', { name: 'Create scene image' }))
        expect(quote).toHaveBeenCalledWith({ activity: 'image_generation', profile_id: falPersonal.profile_id,
            expected_row_version: 1, with_character_reference: true }, expect.any(AbortSignal))
        expect(handlers.onRegenerate).toHaveBeenCalledExactlyOnceWith({
            subject: { card_id: 'mara', revision: 4 }, imageProfileId: falPersonal.profile_id, provider: 'fal',
            maxCredits: 0, profileVersion: 1, prompt: 'Mara at the docks',
        })
    })

    it('requires an explicit text choice for unpriced edits and retains historical provenance', async () => {
        const handlers = renderDialog({
            generation: { ...generation, references_used: room.references, operation: 'reference_to_image' },
            visual: room, chatProfileId: gptProfile.profile_id,
            profiles: [{ ...gptProfile, supports_character_reference: true, reference_scene_credits: null }, kreaProfile],
        })
        expect(screen.getByText('References used')).toBeVisible()
        expect(screen.getByText(/This profile has no price for references/)).toBeVisible()
        expect(screen.getByRole('button', { name: 'Regenerate' })).toBeDisabled()
        fireEvent.click(screen.getByRole('button', { name: 'Text only' }))
        fireEvent.click(screen.getByRole('button', { name: 'Regenerate · 1 credit' }))
        expect(handlers.onRegenerate).toHaveBeenCalledExactlyOnceWith({ sourceJobId: 'chat-img-1',
            imageProfileId: gptProfile.profile_id, maxCredits: 1, profileVersion: 1 })
    })

    it('prices each distinct input once and submits separate identities and views for two namesakes', async () => {
        quoteReference()
        vi.spyOn(providerKeyVault, 'has').mockReturnValue(true)
        const sheet = { asset_id: 'sheet', kind: 'poses' as const, label: 'Journey', cells: [
            { x: 0, y: 0, width: .5, height: 1 }, { x: .5, y: 0, width: .5, height: 1 },
        ] }
        const visual = { ...room, references: [
            { ...room.references[0], views: [sheet, { asset_id: 'blue', label: 'Blue', kind: 'portrait' as const }] },
            { ...room.references[0], card_id: 'other', asset_id: 'blue', views: [sheet] },
        ] }
        const handlers = renderDialog({ visual, group: true, chatProfileId: falPersonal.profile_id, profiles: [falPersonal] })
        const [first, second] = screen.getAllByRole('button', { name: /Mara/ })
        fireEvent.click(first)
        fireEvent.click(screen.getByRole('button', { name: 'Blue' }))
        fireEvent.click(screen.getByRole('button', { name: 'Pose 2' }))
        fireEvent.click(second)
        const subject1 = screen.getByRole('group', { name: 'Mara #1' })
        const subject2 = screen.getByRole('group', { name: 'Mara #2' })
        expect(within(subject1).getByRole('button', { name: 'Pose 2' })).toHaveAttribute('aria-pressed', 'true')
        expect(within(subject2).getByRole('button', { name: 'Pose 2' })).toHaveAttribute('aria-pressed', 'false')
        await waitFor(() => expect(screen.getByRole('button', { name: 'Regenerate' })).toBeEnabled())
        expect(apiService.quoteMedia).toHaveBeenLastCalledWith(expect.objectContaining({ reference_count: 2 }), expect.any(AbortSignal))
        fireEvent.click(screen.getByRole('button', { name: 'Regenerate' }))
        expect(handlers.onRegenerate).toHaveBeenCalledExactlyOnceWith(expect.objectContaining({
            maxCredits: 0, provider: 'fal', sourceJobId: 'chat-img-1', subjects: [
                { card_id: 'mara', revision: 4, variant_asset_id: 'blue', pose: { asset_id: 'sheet', position: 2 } },
                { card_id: 'other', revision: 4 },
            ],
        }))
    })

    it('starts a group scene without choosing a subject by name and lets the player update the room', async () => {
        const refresh = vi.fn().mockResolvedValue(undefined)
        const handlers = renderDialog({ visual: room, group: true, chatProfileId: falPersonal.profile_id,
            onRefreshImages: refresh, profiles: [falPersonal] })
        expect(screen.getByRole('button', { name: 'Text only' })).toHaveAttribute('aria-pressed', 'true')
        fireEvent.click(screen.getByRole('button', { name: 'Update images in this chat' }))
        await screen.findByText(/references updated/)
        expect(refresh).toHaveBeenCalledOnce()
        expect(handlers.onRegenerate).not.toHaveBeenCalled()
    })
    it('shows the image, its scene prompt, the model and how it was made', () => {
        renderDialog()
        const dialog = screen.getByRole('dialog', { name: 'Scene image' })
        expect(within(dialog).getByRole('img', { name: 'Scene image' })).toHaveAttribute('src', '/images/assets/asset-1')
        expect(within(dialog).getByRole('textbox', { name: 'Scene prompt' })).toHaveValue(generation.prompt)
        expect(within(dialog).getByText('1344 × 768')).toBeInTheDocument()
        expect(within(dialog).getByText('With the reply')).toBeInTheDocument()
        expect(within(dialog).getByText('Ready')).toBeInTheDocument()
        expect(within(dialog).getByText(generation.model_prompt!)).toBeInTheDocument()
    })

    it('regenerates on the same model without resending an unchanged prompt', async () => {
        const handlers = renderDialog()
        fireEvent.click(screen.getByRole('button', { name: 'Regenerate · 2 credits' }))
        expect(handlers.onRegenerate).toHaveBeenCalledWith({ imageProfileId: kreaProfile.profile_id, maxCredits: 2, profileVersion: 3 })
        await waitFor(() => expect(handlers.onClose).toHaveBeenCalled())
    })

    it('regenerates an edited prompt on another model, and can reset the edit', async () => {
        const handlers = renderDialog()
        const prompt = screen.getByRole('textbox', { name: 'Scene prompt' })
        fireEvent.change(prompt, { target: { value: 'A storm breaks over the harbor.' } })
        fireEvent.click(screen.getByRole('button', { name: 'Reset to original' }))
        expect(prompt).toHaveValue(generation.prompt)

        fireEvent.change(prompt, { target: { value: '  A storm breaks over the harbor.  ' } })
        fireEvent.click(screen.getByRole('button', { name: /^Model: Krea/ }))
        fireEvent.click(await screen.findByRole('option', { name: /GPT Image 2.5 Flare/ }))
        fireEvent.click(screen.getByRole('button', { name: 'Regenerate · 1 credit' }))

        expect(handlers.onRegenerate).toHaveBeenCalledWith({ prompt: 'A storm breaks over the harbor.', imageProfileId: gptProfile.profile_id, maxCredits: 1, profileVersion: 1 })
    })

    it('refuses links before sending, and accepts a long scene', () => {
        const handlers = renderDialog()
        const prompt = screen.getByRole('textbox', { name: 'Scene prompt' })
        fireEvent.change(prompt, { target: { value: 'See https://example.com/ref.png' } })
        expect(screen.getByText('Describe the scene in plain words, without links.')).toBeInTheDocument()
        expect(screen.getByRole('button', { name: /^Regenerate/ })).toBeDisabled()
        expect(handlers.onRegenerate).not.toHaveBeenCalled()

        // No length limit: the prompt sent to the image model is fitted to that model's budget.
        fireEvent.change(prompt, { target: { value: 'x'.repeat(5000) } })
        expect(screen.queryByText(/under 2000 characters/)).not.toBeInTheDocument()
        expect(screen.getByRole('button', { name: /^Regenerate/ })).toBeEnabled()
    })

    it('asks for the key before regenerating on a personal profile', async () => {
        vi.spyOn(providerKeyVault, 'has').mockReturnValue(false)
        vi.spyOn(providerKeyVault, 'remember').mockImplementation(() => {})
        const handlers = renderDialog({ generation: { ...generation, image_profile_id: personalProfile.profile_id, credential_mode: 'user_byok', credit_cost: 0 } })

        fireEvent.click(screen.getByRole('button', { name: 'Regenerate' }))
        expect(handlers.onRegenerate).not.toHaveBeenCalled()
        const keyDialog = await screen.findByRole('dialog', { name: /fal/i })
        fireEvent.change(keyDialog.querySelector('input[type="password"]')!, { target: { value: 'fal-user-key' } })
        fireEvent.click(within(keyDialog).getByRole('button', { name: /use/i }))

        expect(handlers.onRegenerate).toHaveBeenCalledWith({ imageProfileId: personalProfile.profile_id, provider: 'fal', maxCredits: 0, profileVersion: 2 })
    })

    it('is read-only when the chat cannot make new images', () => {
        renderDialog({ canGenerate: false })
        expect(screen.queryByRole('button', { name: /^Regenerate/ })).toBeNull()
        expect(screen.getByRole('textbox', { name: 'Scene prompt' })).toHaveAttribute('readonly')
        expect(screen.queryByRole('button', { name: /^Model:/ })).toBeNull()
    })

    it('says so when the image cannot be loaded instead of showing a broken picture', () => {
        renderDialog()
        fireEvent.error(screen.getByRole('img', { name: 'Scene image' }))
        expect(screen.queryByRole('img', { name: 'Scene image' })).toBeNull()
        expect(screen.getByText('The image could not be loaded. Refresh the page to try again.')).toBeInTheDocument()
    })

    it('explains an older image whose prompt was not kept', () => {
        renderDialog({ generation: { ...generation, prompt: null, model_prompt: null } })
        expect(screen.getByRole('textbox', { name: 'Scene prompt' })).toHaveValue('')
        expect(screen.getByText(/made before prompts were kept/)).toBeInTheDocument()
    })
})
