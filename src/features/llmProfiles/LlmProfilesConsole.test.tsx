import { fireEvent, render, screen, waitFor, within } from '@testing-library/react'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { i18n } from '@/app/i18n'
import { apiService } from '@/infrastructure/api'
import { setAllTestFeatureFlags } from '@/shared/hooks/testing/featureFlagTestUtils'
import { contextServer, rootContext } from '@/test/aiContextServer'
import { mixedCompatibility } from './llmCompatibilityFixtures'
import { appArchived, appStoryteller, appStorytellerDetail, appWriterDraft, auditTrail, catalogModels, fixtureConnections } from './llmProfileFixtures'
import { AdminLlmProfilesPage } from './LlmProfilesPage'

const mocks = vi.hoisted(() => ({ root: true, authenticated: true, login: vi.fn() }))
vi.mock('@/app/hooks', () => ({
    useAuth: () => ({ isAuthenticated: mocks.authenticated, accountKey: 'user:root:1', user: { user_type: mocks.root ? 'root' : 'consumer' }, openLoginModal: mocks.login }),
}))

const page = { items: [appStoryteller, appWriterDraft, appArchived], total: 3, limit: 25, offset: 0 }

beforeEach(async () => {
    mocks.root = true; mocks.authenticated = true
    setAllTestFeatureFlags(true)
    await i18n.changeLanguage('en')
    vi.spyOn(apiService, 'getLlmProfiles').mockResolvedValue(page)
    vi.spyOn(apiService, 'getLlmProfile').mockResolvedValue(appStorytellerDetail)
    vi.spyOn(apiService, 'getLlmModels').mockResolvedValue({ items: catalogModels, total: catalogModels.length, limit: 50, offset: 0, providers: ['fixture-router'] })
    vi.spyOn(apiService, 'getLlmConnections').mockResolvedValue({ connections: fixtureConnections })
    vi.spyOn(apiService, 'getLlmAudit').mockResolvedValue({ items: auditTrail, total: auditTrail.length, limit: 25, offset: 0 })
    vi.spyOn(apiService, 'checkLlmProfileCompatibility').mockResolvedValue(mixedCompatibility)
    vi.spyOn(apiService, 'saveLlmProfile').mockImplementation(async draft => ({ ...appStorytellerDetail, name: draft.name, description: draft.description,
        draft_config: draft.config, row_version: appStorytellerDetail.row_version + 1 }))
    vi.spyOn(apiService, 'publishLlmProfile').mockImplementation(async () => ({ ...appStorytellerDetail,
        current: { ...appStorytellerDetail.current!, revision_number: 4, config: appStorytellerDetail.draft_config! } }))
    vi.spyOn(apiService, 'getLlmPreferences')
})
afterEach(() => vi.restoreAllMocks())

async function renderConsole() {
    const server = contextServer(rootContext())
    render(<AdminLlmProfilesPage store={server.store} />)
    await screen.findByRole('heading', { name: 'Application storyteller' })
    return server
}

describe('root’s app model console', () => {
    it('requires root, and asks for nothing without it', () => {
        mocks.root = false
        render(<AdminLlmProfilesPage store={contextServer(rootContext()).store} />)
        expect(screen.getByText('This console requires root access.')).toBeInTheDocument()
        expect(apiService.getLlmProfiles).not.toHaveBeenCalled()
    })

    it('opens on two requests: the list, whose rows carry what the cards show, and the model context', async () => {
        const server = await renderConsole()
        const card = screen.getByRole('heading', { name: 'Application storyteller' }).closest('div.flex.min-w-0.flex-col.gap-4') as HTMLElement
        expect(within(card).getByText('Storyteller Large')).toBeInTheDocument()
        expect(within(card).getByText('fixture-router')).toBeInTheDocument()
        expect(within(card).getByText('Published v3')).toBeInTheDocument()
        expect(within(card).getByText('Unpublished changes')).toBeInTheDocument()
        expect(within(card).getByText('Custom fields (2)')).toBeInTheDocument()
        expect(within(card).getByText('Helper models: before the reply, after the reply')).toBeInTheDocument()

        expect(apiService.getLlmProfiles).toHaveBeenCalledTimes(1)
        expect(server.api.getAiContext).toHaveBeenCalledTimes(1)
        // Nothing per card, and nothing for parts that are not open.
        for (const call of [apiService.getLlmProfile, apiService.getLlmModels, apiService.getLlmConnections, apiService.getLlmAudit,
            apiService.getLlmPreferences]) expect(call).not.toHaveBeenCalled()
    })

    it('assigns models with the same list of pickers players use, and has no Save button', async () => {
        await renderConsole()
        expect(await screen.findByRole('button', { name: /^Model for App default: / })).toBeInTheDocument()
        expect(screen.getByRole('button', { name: /^Model for Novel writing: App novelist/ })).toBeInTheDocument()
        expect(screen.queryByRole('button', { name: /save assignments/i })).toBeNull()
    })

    it('reads the catalog and the audit trail when their panel is opened', async () => {
        await renderConsole()
        fireEvent.click(screen.getByRole('button', { name: /^Catalog and activity/ }))
        expect(await screen.findByText(`${catalogModels.length} models available for the platform key.`)).toBeInTheDocument()
        expect(apiService.getLlmAudit).toHaveBeenCalledTimes(1)
        // The count needs no rows.
        expect(apiService.getLlmModels).toHaveBeenCalledWith({ credential_mode: 'platform', limit: 1 })
    })

    it('edits a model in three steps: configure, check, publish', async () => {
        await renderConsole()
        fireEvent.click(within(screen.getByRole('heading', { name: 'Application storyteller' }).closest('div.flex.min-w-0.flex-col.gap-4') as HTMLElement)
            .getByRole('button', { name: 'Edit' }))
        const editor = await screen.findByRole('dialog', { name: 'Application storyteller' })
        expect(within(editor).getAllByRole('tab').map(tab => tab.textContent)).toEqual(['1. Configure', '2. Check', '3. Publish'])
        await waitFor(() => expect(apiService.getLlmProfile).toHaveBeenCalledWith(appStoryteller.profile_id, true))
        // The catalog and the connections are read for the editor, not for the page.
        await waitFor(() => expect(apiService.getLlmConnections).toHaveBeenCalledTimes(1))
        const name = await within(editor).findByLabelText('Name')
        expect(within(editor).getByText('Shown to players as the model’s name.')).toBeInTheDocument()

        // Configure ends in a saved draft: one action, named for what it does.
        fireEvent.change(name, { target: { value: 'Storyteller two' } })
        expect(within(editor).getByText('Draft — unsaved changes')).toBeInTheDocument()
        fireEvent.click(within(editor).getByRole('button', { name: 'Save draft' }))
        await waitFor(() => expect(apiService.saveLlmProfile).toHaveBeenCalledWith(expect.objectContaining({ name: 'Storyteller two' }), true,
            { id: appStoryteller.profile_id, version: appStorytellerDetail.row_version }))

        // Check shows what the saved draft can run, and the test, together.
        fireEvent.click(await within(editor).findByRole('button', { name: 'Continue to check' }))
        expect(await within(editor).findByRole('group', { name: 'What it can be used for' })).toBeVisible()
        expect(within(editor).getByRole('button', { name: 'Test saved draft' })).toBeEnabled()

        fireEvent.click(within(editor).getByRole('button', { name: 'Continue to publish' }))
        fireEvent.click(within(editor).getByRole('button', { name: 'Publish saved draft' }))
        fireEvent.click(within(await screen.findByRole('dialog', { name: 'Publish saved draft' })).getByRole('button', { name: 'Publish saved draft' }))
        await waitFor(() => expect(apiService.publishLlmProfile).toHaveBeenCalledTimes(1))
        // The list is read again after each write; still nothing per card.
        await waitFor(() => expect(apiService.getLlmProfiles).toHaveBeenCalledTimes(3))
        expect(apiService.getLlmProfile).toHaveBeenCalledTimes(1)
    })

    it('offers nothing to publish while the live version is the saved draft', async () => {
        vi.mocked(apiService.getLlmProfile).mockResolvedValue({ ...appStorytellerDetail, draft_config: appStorytellerDetail.current!.config })
        await renderConsole()
        fireEvent.click(within(screen.getByRole('heading', { name: 'Application storyteller' }).closest('div.flex.min-w-0.flex-col.gap-4') as HTMLElement)
            .getByRole('button', { name: 'Edit' }))
        const editor = await screen.findByRole('dialog', { name: 'Application storyteller' })
        await within(editor).findByLabelText('Name')
        fireEvent.click(within(editor).getByRole('tab', { name: '3. Publish' }))
        expect(within(editor).getByText('v3 is live and matches the saved draft.')).toBeVisible()
        expect(within(editor).getByRole('button', { name: 'Publish saved draft' })).toBeDisabled()
    })

    it('holds checking and publishing until the draft is saved, and says why', async () => {
        await renderConsole()
        fireEvent.click(screen.getByRole('button', { name: 'New app model' }))
        const editor = await screen.findByRole('dialog', { name: 'New app model' })
        await within(editor).findByLabelText('Name')
        fireEvent.click(within(editor).getByRole('tab', { name: '3. Publish' }))
        const publish = within(editor).getByRole('tabpanel', { name: '3. Publish' })
        expect(within(publish).getByText('Save the draft first: checking and publishing work on what is saved.')).toBeVisible()
        expect(within(editor).getByRole('button', { name: 'Publish saved draft' })).toBeDisabled()
    })
})
