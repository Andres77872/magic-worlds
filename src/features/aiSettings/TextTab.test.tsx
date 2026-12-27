import { fireEvent, render, screen, waitFor, within } from '@testing-library/react'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { i18n } from '@/app/i18n'
import { mixedCompatibility } from '@/features/llmProfiles/llmCompatibilityFixtures'
import { catalogModels, personalStorytellerDetail } from '@/features/llmProfiles/llmProfileFixtures'
import { apiService } from '@/infrastructure/api'
import { authSession } from '@/infrastructure/api/authSession'
import { providerKeyVault, textKeyEndpoint } from '@/infrastructure/api/providerKeyVault'
import { setAllTestFeatureFlags } from '@/shared/hooks/testing/featureFlagTestUtils'
import { contextServer } from '@/test/aiContextServer'
import { TextTab } from './TextTab'

// A provider key only travels over HTTPS.
vi.mock('@/infrastructure/api/baseUrl', () => ({ API_BASE_URL: 'https://api.test.invalid' }))
vi.mock('@/app/hooks', () => ({ useAuth: () => ({ accountKey: 'user:alice:1', isAuthenticated: true }) }))

const token = `header.${btoa(JSON.stringify({ project_hash: 'project-one' }))}.signature`
const [storyteller, swift] = catalogModels
const page = (items = catalogModels) => ({ items, total: items.length, limit: 50, offset: 0, providers: ['fixture-router'] })

beforeEach(async () => {
    await i18n.changeLanguage('en')
    authSession.continueSignedOut()
    authSession.authenticate('alice', token)
    providerKeyVault.claimProject('project-one', authSession.getSnapshot().accountKey!)
    setAllTestFeatureFlags(true)
    vi.spyOn(apiService, 'getLlmModels').mockImplementation(async params => page(params?.q ? catalogModels.filter(model => model.display_name.toLowerCase().includes(params.q!)) : catalogModels))
    vi.spyOn(apiService, 'checkLlmProfileCompatibility').mockResolvedValue(mixedCompatibility)
    vi.spyOn(apiService, 'getLlmProfile').mockResolvedValue(personalStorytellerDetail)
    vi.spyOn(apiService, 'saveLlmProfile').mockImplementation(async draft => ({ ...personalStorytellerDetail, name: draft.name, description: draft.description,
        current: { ...personalStorytellerDetail.current!, config: draft.config } }))
})
afterEach(() => { providerKeyVault.clear(); authSession.continueSignedOut(); vi.restoreAllMocks() })

async function renderTab() {
    const server = contextServer()
    render(<TextTab store={server.store} />)
    await screen.findByRole('list', { name: 'What each activity uses' })
    return server
}

describe('your custom models', () => {
    it('shows each one from the model context, with what uses it and whether its key is held', async () => {
        const server = await renderTab()
        const card = (name: string) => screen.getByRole('heading', { name }).closest('div.flex.min-w-0.flex-col.gap-3') as HTMLElement
        expect(within(card('My writer')).getByText('Used for: Adventure chat')).toBeInTheDocument()
        expect(within(card('My writer')).getByText('Key needed')).toBeInTheDocument()
        expect(within(card('My endpoint')).getByText('Used for: Group chat')).toBeInTheDocument()

        providerKeyVault.remember(textKeyEndpoint(server.named('My writer').key_endpoint!), 'FAKE_KEY')
        expect(await within(card('My writer')).findByText('Key ready')).toBeInTheDocument()
        // The cards cost no request of their own, and app models are not listed as cards.
        expect(apiService.getLlmProfile).not.toHaveBeenCalled()
        expect(apiService.getLlmModels).not.toHaveBeenCalled()
        expect(screen.queryByRole('heading', { name: 'App writer' })).toBeNull()
    })

    it('adds one in three answers: the provider, the key, the model the server searches', async () => {
        await renderTab()
        fireEvent.click(screen.getByRole('button', { name: 'Add a custom model' }))
        const editor = await screen.findByRole('dialog', { name: 'Add a custom model' })
        // The catalog says which providers there are; the first is chosen, and its models are listed.
        await waitFor(() => expect(apiService.getLlmModels).toHaveBeenCalledWith(expect.objectContaining({ credential_mode: 'user_byok', provider_target: 'fixture-router' })))
        expect(within(editor).getByRole('combobox', { name: 'Provider' })).toHaveTextContent('fixture-router')

        // The key goes to the vault under the provider's endpoint, before anything is saved.
        fireEvent.change(within(editor).getByLabelText('Your fixture-router key'), { target: { value: 'FAKE_PROVIDER_KEY' } })
        fireEvent.click(within(editor).getByRole('button', { name: 'Use key' }))
        expect(providerKeyVault.has(textKeyEndpoint({ provider_target_key: 'fixture-router', routing: storyteller.routing_revision }))).toBe(true)

        // No "Load more": typing asks the server.
        expect(within(editor).queryByRole('button', { name: /load more/i })).toBeNull()
        expect(within(editor).getByRole('button', { name: 'Save' })).toBeDisabled()
        fireEvent.click(within(editor).getByRole('button', { name: /^Model: Choose a model/ }))
        const panel = await screen.findByRole('dialog', { name: 'Model' })
        fireEvent.change(within(panel).getByRole('combobox'), { target: { value: 'swift' } })
        await waitFor(() => expect(apiService.getLlmModels).toHaveBeenCalledWith(expect.objectContaining({ provider_target: 'fixture-router', q: 'swift' })))
        await waitFor(() => expect(within(panel).getAllByRole('option')).toHaveLength(1))
        fireEvent.click(within(panel).getByRole('option', { name: /Swift Small/ }))

        // Choosing the model fills the name.
        expect(within(editor).getByLabelText('Name')).toHaveValue('Swift Small')
        const review = within(editor).getByRole('switch', { name: 'Review content for this profile' })
        expect(review).toBeChecked()
        fireEvent.click(review)
        fireEvent.click(within(editor).getByRole('button', { name: 'Save' }))
        await waitFor(() => expect(apiService.saveLlmProfile).toHaveBeenCalledTimes(1))
        const [draft, systemAdmin, saved] = vi.mocked(apiService.saveLlmProfile).mock.calls[0]
        expect(systemAdmin).toBe(false)
        expect(saved).toBeUndefined()
        expect(draft).toMatchObject({ name: 'Swift Small', config: { moderation_enabled: false, provider_target_key: 'fixture-router', routing_revision: swift.routing_revision,
            platform_connection_key: null, roles: { primary: { catalog_model_key: swift.catalog_model_key } } } })
        // The key is not part of what is saved.
        expect(JSON.stringify(draft)).not.toContain('FAKE_PROVIDER_KEY')
        expect(await within(editor).findByText('Saved. The model is now in every model list.')).toBeInTheDocument()
    })

    it('says what the model can be used for in one line, with each activity behind it', async () => {
        await renderTab()
        fireEvent.click(screen.getByRole('button', { name: 'Edit My writer' }))
        const editor = await screen.findByRole('dialog', { name: 'Edit custom model' })
        expect(apiService.getLlmProfile).toHaveBeenCalledWith(expect.any(String), false)
        expect(await within(editor).findByText(/^Works for: /)).toBeInTheDocument()
        expect(within(editor).getByText(/^Not for: /)).toBeInTheDocument()
        // Limits, helper models and provider fields are one step away, not in the way.
        expect(within(editor).getByRole('button', { name: /^Advanced/ })).toHaveAttribute('aria-expanded', 'false')
        // Nothing changed yet: there is nothing to save.
        expect(within(editor).getByRole('button', { name: 'Save' })).toBeDisabled()
    })

    it('takes a custom endpoint by its address, and asks for its key once it is saved', async () => {
        await renderTab()
        fireEvent.click(screen.getByRole('button', { name: 'Add a custom model' }))
        const editor = await screen.findByRole('dialog', { name: 'Add a custom model' })
        await waitFor(() => expect(within(editor).getByRole('combobox', { name: 'Provider' })).toHaveTextContent('fixture-router'))
        fireEvent.click(within(editor).getByRole('combobox', { name: 'Provider' }))
        fireEvent.click(await screen.findByRole('option', { name: 'Custom (OpenAI-compatible)' }))

        expect(within(editor).getByText(/Save the model first/)).toBeInTheDocument()
        fireEvent.change(within(editor).getByLabelText('API base URL'), { target: { value: 'https://llm.example/v1' } })
        fireEvent.change(within(editor).getByLabelText('Model ID'), { target: { value: 'local-llama' } })
        fireEvent.change(within(editor).getByLabelText('Name'), { target: { value: 'Local Llama' } })
        fireEvent.click(within(editor).getByRole('button', { name: 'Save' }))
        await waitFor(() => expect(apiService.saveLlmProfile).toHaveBeenCalledTimes(1))
        expect(vi.mocked(apiService.saveLlmProfile).mock.calls[0][0]).toMatchObject({ name: 'Local Llama',
            config: { custom_provider: { base_url: 'https://llm.example/v1' }, roles: { primary: { provider_model_id: 'local-llama' } } } })
    })
})
