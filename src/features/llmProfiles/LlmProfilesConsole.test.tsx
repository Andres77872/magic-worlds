import { fireEvent, render, screen, waitFor, within } from '@testing-library/react'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { i18n } from '@/app/i18n'
import { apiService } from '@/infrastructure/api'
import { publication } from '@/features/admin/builtin/builtinAdminFixtures'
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
    vi.spyOn(apiService, 'reviewBuiltinChange').mockResolvedValue(publication)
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

    it('reviews a specific published version and cancels a blocked archive without writing it', async () => {
        const restore = vi.spyOn(apiService, 'rollbackLlmProfile').mockResolvedValue(appStorytellerDetail)
        const archive = vi.spyOn(apiService, 'archiveLlmProfile')
        vi.mocked(apiService.reviewBuiltinChange)
            .mockResolvedValueOnce({ ...publication, action: 'archive', after: [], blocked: true, issues: ['PROFILE_IN_USE'] })
            .mockResolvedValueOnce({ ...publication, action: 'rollback', changes: ['settings'],
                parameters: [{ role: 'primary', setting: 'max_messages', before: 123, after: 1000 }] })
        await renderConsole()
        fireEvent.click(within(screen.getByRole('heading', { name: 'Application storyteller' }).closest('div.flex.min-w-0.flex-col.gap-4') as HTMLElement)
            .getByRole('button', { name: 'Edit' }))
        const editor = within(await screen.findByRole('dialog', { name: 'Application storyteller' }))
        fireEvent.click(await editor.findByRole('tab', { name: /3. Publish/ }))
        fireEvent.click(editor.getByRole('button', { name: 'Archive model' }))
        const blocked = within(await screen.findByRole('dialog', { name: 'Archive' }))
        expect(await blocked.findByRole('button', { name: 'Archive' })).toBeDisabled()
        expect(blocked.getByRole('alert')).toHaveTextContent('saved choices')
        fireEvent.click(blocked.getByRole('button', { name: 'Cancel' }))
        expect(archive).not.toHaveBeenCalled()
        fireEvent.click(editor.getByRole('combobox', { name: 'Version to restore' }))
        fireEvent.click(await screen.findByRole('option', { name: 'v2' }))
        fireEvent.click(editor.getByRole('button', { name: 'Restore this version' }))
        const preview = within(await screen.findByRole('dialog', { name: 'Restore version' }))
        expect(await preview.findByText(/Max messages/)).toBeVisible()
        expect(restore).not.toHaveBeenCalled()
        fireEvent.click(preview.getByRole('button', { name: 'Restore version' }))
        expect(restore).toHaveBeenCalledExactlyOnceWith(appStoryteller.profile_id, appStorytellerDetail.revisions[1].revision_id,
            appStorytellerDetail.row_version, publication.review_id)
        await waitFor(() => expect(screen.queryByRole('dialog', { name: 'Restore version' })).not.toBeInTheDocument())
    })

    it('saves a change to moderation alone as a new draft', async () => {
        await renderConsole()
        const card = screen.getByRole('heading', { name: 'Application storyteller' }).closest('div.flex.min-w-0.flex-col.gap-4')
        fireEvent.click(within(card as HTMLElement).getByRole('button', { name: 'Edit' }))
        const editor = within(await screen.findByRole('dialog', { name: 'Application storyteller' }))
        const control = await editor.findByRole('switch', { name: 'Review content for this profile' })
        expect(control).toBeChecked()
        fireEvent.click(control)
        expect(editor.getByText('Draft — unsaved changes')).toBeVisible()
        fireEvent.click(editor.getByRole('button', { name: 'Save draft' }))
        await waitFor(() => expect(apiService.saveLlmProfile).toHaveBeenCalledWith(
            expect.objectContaining({ config: expect.objectContaining({ moderation_enabled: false }) }),
            true, { id: appStoryteller.profile_id, version: appStorytellerDetail.row_version }))
        expect(apiService.publishLlmProfile).not.toHaveBeenCalled()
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
        const review = await screen.findByRole('dialog', { name: 'Publish saved draft' })
        expect(await within(review).findByText('Proposed version')).toBeInTheDocument()
        expect(apiService.publishLlmProfile).not.toHaveBeenCalled()
        fireEvent.click(within(review).getByRole('button', { name: 'Publish saved draft' }))
        expect(apiService.publishLlmProfile).toHaveBeenCalledWith(appStoryteller.profile_id,
            appStorytellerDetail.row_version + 1, publication.review_id)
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

describe('builtin catalog parameters', () => {
    async function openProfile() {
        await renderConsole()
        fireEvent.click(screen.getAllByRole('button', { name: 'Edit' })[0])
        return within(await screen.findByRole('dialog', { name: 'Application storyteller' }))
    }

    it('looks up a role by key beyond the search page, explains invalid saved settings and only sends compatible values', async () => {
        const detail = structuredClone(appStorytellerDetail)
        detail.draft_config!.roles.primary.settings.temperature = 0.9
        vi.mocked(apiService.getLlmProfile).mockResolvedValue(detail)
        const [primary, helper] = catalogModels
        const restricted = { ...primary, metadata: { ...primary.metadata, parameters: {
            temperature: { minimum: 1, maximum: 1, exclusive_with: ['top_p'], allowed_values: [] },
            top_p: { minimum: 0.99, maximum: 0.99, exclusive_with: [], allowed_values: [] },
            reasoning_effort: { minimum: null, maximum: null, exclusive_with: [], allowed_values: ['low', 'high'] },
        } } }
        vi.mocked(apiService.getLlmModels).mockImplementation(async params => ({
            items: params?.catalog_model_key ? [restricted] : [helper], total: 2, limit: 1, offset: 0,
        }))
        const panel = await openProfile()
        await waitFor(() => expect(apiService.getLlmModels).toHaveBeenCalledWith({
            catalog_model_key: primary.catalog_model_key, credential_mode: 'platform', provider_target: primary.provider_target_key,
        }))
        await panel.findByText(/Review the advanced settings/)
        const toggle = panel.getByRole('button', { name: /Advanced settings/ })
        if (toggle.getAttribute('aria-expanded') !== 'true') fireEvent.click(toggle)
        const temp = panel.getAllByRole('spinbutton', { name: 'Temperature' })[0]
        const top = panel.getAllByRole('spinbutton', { name: 'Top P' })[0]
        expect(temp).toHaveAttribute('aria-invalid', 'true')
        expect(temp).toHaveAttribute('min', '1')
        expect(temp).toHaveAttribute('max', '1')
        expect(top).toBeDisabled()
        fireEvent.change(panel.getByLabelText('Name'), { target: { value: 'Revised' } })
        expect(panel.getByRole('button', { name: 'Save draft' })).toBeDisabled()
        fireEvent.click(panel.getByRole('button', { name: 'Use the model default' }))
        expect(top).toBeEnabled()
        expect(top).toHaveAttribute('min', '0.99')
        fireEvent.change(top, { target: { value: '0.99' } })
        expect(temp).toBeDisabled()
        fireEvent.click(panel.getByRole('combobox', { name: 'Reasoning effort' }))
        expect(await screen.findByRole('option', { name: 'High' })).toBeVisible()
        expect(screen.queryByRole('option', { name: 'Medium' })).toBeNull()
        fireEvent.click(screen.getByRole('option', { name: 'Low' }))
        fireEvent.click(panel.getByRole('button', { name: 'Save draft' }))
        await waitFor(() => expect(apiService.saveLlmProfile).toHaveBeenCalledOnce())
        const saved = vi.mocked(apiService.saveLlmProfile).mock.calls[0][0].config
        expect(saved.roles.primary.settings).toMatchObject({ temperature: null, top_p: 0.99, reasoning_effort: 'low' })
        expect(saved.roles.metadata).toEqual(appStorytellerDetail.draft_config!.roles.metadata)
    })

    it.each(['role', 'required', 'saved'])('keeps an unknown %s visible and cannot confirm a partial draft', async kind => {
        const detail = structuredClone(appStorytellerDetail)
        const roles = detail.draft_config!.roles
        if (kind === 'role') Object.assign(roles, { review: { ...roles.primary, catalog_model_key: 'future-review' } })
        if (kind === 'saved') Object.assign(roles.primary.settings, { future_choice: 'preserve-me' })
        if (kind === 'required') {
            const models = structuredClone(catalogModels)
            Object.assign(models[0].metadata.parameters, { future_control: { required: true } })
            vi.mocked(apiService.getLlmModels).mockResolvedValue({ items: models, total: models.length, limit: 50, offset: 0 })
        }
        vi.mocked(apiService.getLlmProfile).mockResolvedValue(detail)
        const panel = await openProfile()
        const note = await panel.findByText(/This editor cannot change/)
        expect(note).toHaveTextContent(kind === 'role' ? 'future-review' : kind === 'saved' ? 'preserve-me' : 'future_control')
        expect(panel.queryByRole('button', { name: 'Save draft' })).toBeNull()
        fireEvent.click(panel.getByRole('tab', { name: '3. Publish' }))
        expect(panel.getByRole('button', { name: 'Publish saved draft' })).toBeDisabled()
        expect(apiService.publishLlmProfile).not.toHaveBeenCalled()
        expect(apiService.saveLlmProfile).not.toHaveBeenCalled()
    })
})
