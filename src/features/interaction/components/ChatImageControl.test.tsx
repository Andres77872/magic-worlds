import { CreditsContext } from '@/features/credits/context'
import { fixtureContext } from '@/features/credits/credit.fixtures'
import { useState } from 'react'
import { fireEvent, render, screen, within } from '@testing-library/react'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { publishedCardOnly, publishedScene } from '@/test/fixtures/builtinScene'
import { i18n } from '@/app/i18n'
import { gptProfile, kreaProfile, personalProfile } from '@/features/imageProfiles/imageProfileFixtures'
import { authSession } from '@/infrastructure/api/authSession'
import { imageKeyEndpoint, providerKeyVault } from '@/infrastructure/api/providerKeyVault'
import { ChatImageControl, type ChatImageControlProps } from './ChatImageControl'

// A provider key only travels over HTTPS.
vi.mock('@/infrastructure/api/baseUrl', () => ({ API_BASE_URL: 'https://api.test.invalid' }))

const profiles = [gptProfile, kreaProfile, personalProfile]
const token = `header.${btoa(JSON.stringify({ project_hash: 'project-one' }))}.signature`

/** The control with the pick kept by its host, as the chat does. */
function Hosted({ onSelectProfile, profileId, ...props }: ChatImageControlProps) {
    const [picked, setPicked] = useState(profileId)
    return <ChatImageControl {...props} profileId={picked} onSelectProfile={next => { setPicked(next); onSelectProfile(next) }} />
}

function renderControl(props: Partial<ChatImageControlProps> = {}) {
    const handlers = { onToggle: vi.fn(), onSelectProfile: vi.fn(), onRetry: vi.fn() }
    render(<CreditsContext.Provider value={fixtureContext}><Hosted enabled profileId={null} profiles={profiles} defaultId={kreaProfile.profile_id} {...handlers} {...props} /></CreditsContext.Provider>)
    return handlers
}

beforeEach(async () => {
    await i18n.changeLanguage('en')
    authSession.continueSignedOut()
    authSession.authenticate('alice', token)
})
afterEach(() => { providerKeyVault.clear(); authSession.continueSignedOut() })

describe('ChatImageControl', () => {
    it('compares platform scene prices without advertising reference support on a text-only model', () => {
        renderControl({ forCharacterScene: true, profileId: gptProfile.profile_id })
        fireEvent.click(screen.getByRole('button', { name: 'Scene image model: GPT Image 2.5 Flare' }))
        const panel = within(screen.getByRole('dialog', { name: 'Scene image model' }))
        expect(panel.getByRole('option', { name: /GPT Image 2.5 Flare.*Text 1 · With reference 2 cr/ })).toBeVisible()
        expect(panel.getByRole('option', { name: /Krea 2 Turbo.*2 cr/ })).not.toHaveTextContent('With reference')
    })

    it('shows the scene rate alone for adventures, even when the model also supports references and cards', () => {
        const profile = publishedScene(gptProfile)
        renderControl({ forCharacterScene: false, profileId: profile.profile_id, profiles: [profile, publishedScene()] })
        fireEvent.click(screen.getByRole('button', { name: 'Scene image model: GPT Image 2.5 Flare' }))
        const panel = within(screen.getByRole('dialog', { name: 'Scene image model' }))
        const choice = panel.getByRole('option', { name: /GPT Image 2.5 Flare.*fal.ai.*1 cr/ })
        expect(choice).not.toHaveTextContent(/With reference|Card/)
    })

    it('names the saved card profile and the actual scene model without offering card-only execution', () => {
        const card = publishedCardOnly()
        const scene = publishedScene()
        renderControl({ profiles: [scene], known: [card, scene], defaultOpen: true,
            problem: { code: 'unsupported_use', profile_id: card.profile_id, source: 'user_default' } })
        expect(screen.getByText(/Gemini Flash Image.*saved for card images.*Krea 2 Turbo.*2 cr/)).toBeVisible()
        expect(screen.getByRole('option', { name: /Gemini Flash Image/ })).toHaveAttribute('aria-disabled', 'true')
    })

    it('toggles scene images and hides the model chip while they are off', () => {
        const handlers = renderControl({ enabled: false })
        const toggle = screen.getByRole('button', { name: 'Generated images off' })
        expect(toggle).toHaveAttribute('aria-pressed', 'false')
        expect(screen.queryByRole('button', { name: /scene image model/i })).toBeNull()

        fireEvent.click(toggle)
        expect(handlers.onToggle).toHaveBeenCalledTimes(1)
    })

    it('names the model in force on the chip and lists every chat model with its price', () => {
        renderControl()
        fireEvent.click(screen.getByRole('button', { name: 'Scene image model: Krea 2 Turbo · Scene 2 · Card 3 cr, recommended' }))

        const panel = screen.getByRole('dialog', { name: 'Scene image model' })
        expect(within(panel).getByRole('option', { name: /Krea 2 Turbo.*The app's choice.*Scene 2 · Card 3 cr/ })).toHaveAttribute('aria-selected', 'true')
        expect(within(panel).getByRole('option', { name: /GPT Image 2.5 Flare.*Scene 1 · Card 3 cr/ })).toBeInTheDocument()
        expect(within(panel).getByRole('option', { name: /My Sana.*your key, no app credits.*needs your key/ })).toBeInTheDocument()
        // The model the first row leads to is not listed twice.
        expect(within(panel).getAllByRole('option', { name: /Krea 2 Turbo/ })).toHaveLength(1)
        expect(within(panel).getByText('This choice is for this chat.')).toBeInTheDocument()
    })

    it('says when the default in force is the player’s own', () => {
        renderControl({ follows: 'default' })
        expect(screen.getByRole('button', { name: 'Scene image model: Krea 2 Turbo · Scene 2 · Card 3 cr, your default' })).toBeInTheDocument()
    })

    it('picks an app model, and goes back to the default', () => {
        const handlers = renderControl({ defaultOpen: true })
        fireEvent.click(screen.getByRole('option', { name: /GPT Image 2.5 Flare/ }))
        expect(handlers.onSelectProfile).toHaveBeenLastCalledWith(gptProfile.profile_id)
        // The pick closed the panel.
        expect(screen.queryByRole('dialog', { name: 'Scene image model' })).not.toBeInTheDocument()

        fireEvent.click(screen.getByRole('button', { name: 'Scene image model: GPT Image 2.5 Flare · Scene 1 · Card 3 cr' }))
        fireEvent.click(screen.getByRole('option', { name: /The app's choice/ }))
        expect(handlers.onSelectProfile).toHaveBeenLastCalledWith(null)
    })

    it('picks a model of the player’s own at once, and takes its key in the same panel', async () => {
        const handlers = renderControl({ defaultOpen: true })
        fireEvent.click(screen.getByRole('option', { name: /My Sana/ }))

        // Nothing stands between the pick and the model: no dialog, and the panel stays for the key.
        expect(handlers.onSelectProfile).toHaveBeenCalledWith(personalProfile.profile_id)
        expect(screen.getByRole('button', { name: 'Scene image model: My Sana · your key, no app credits, needs your key' })).toBeInTheDocument()
        const panel = screen.getByRole('dialog', { name: 'Scene image model' })
        expect(within(panel).getByText('This model uses your own fal.ai key. Enter it here, or when you generate.')).toBeInTheDocument()

        fireEvent.change(within(panel).getByLabelText('Your fal.ai key'), { target: { value: 'FAKE_FAL_KEY_CANARY' } })
        fireEvent.click(within(panel).getByRole('button', { name: 'Use key' }))

        expect(providerKeyVault.has(imageKeyEndpoint('fal'))).toBe(true)
        expect(await screen.findByRole('button', { name: 'Scene image model: My Sana · your key, no app credits' })).toBeInTheDocument()
        expect(within(panel).getByText('Your fal.ai key is kept in this tab until you close or reload it.')).toBeInTheDocument()

        fireEvent.click(within(panel).getByRole('button', { name: 'Forget key' }))
        expect(providerKeyVault.has(imageKeyEndpoint('fal'))).toBe(false)
        expect(await screen.findByRole('button', { name: 'Scene image model: My Sana · your key, no app credits, needs your key' })).toBeInTheDocument()
    })

    it('says why a key that cannot be kept was refused', () => {
        renderControl({ profileId: personalProfile.profile_id, defaultOpen: true })
        fireEvent.change(screen.getByLabelText('Your fal.ai key'), { target: { value: ' padded' } })
        fireEvent.click(screen.getByRole('button', { name: 'Use key' }))

        expect(screen.getByRole('alert')).toHaveTextContent('That doesn\'t look like a key.')
        expect(providerKeyVault.has(imageKeyEndpoint('fal'))).toBe(false)
    })

    it('offers a retry when the models could not be loaded', () => {
        const handlers = renderControl({ profiles: [], failed: true, defaultOpen: true })
        expect(screen.getByRole('button', { name: 'Scene image model: Model, could not be loaded' })).toBeInTheDocument()
        fireEvent.click(screen.getByRole('button', { name: 'Retry' }))
        expect(handlers.onRetry).toHaveBeenCalledTimes(1)
    })

    it('holds the chip’s place while the models load', () => {
        renderControl({ profiles: [], defaultId: null, loading: true })
        expect(screen.getByRole('status', { name: 'Loading image model' })).toBeInTheDocument()
    })
})
