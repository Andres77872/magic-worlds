import { fireEvent, render, screen, waitFor, within } from '@testing-library/react'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { i18n } from '@/app/i18n'
import { personalProfile } from '@/features/imageProfiles/imageProfileFixtures'
import { personalCapacityUsage } from '@/features/llmProfiles/llmCapacityFixtures'
import { apiService } from '@/infrastructure/api'
import { authSession } from '@/infrastructure/api/authSession'
import { imageKeyEndpoint, providerKeyVault, textKeyEndpoint } from '@/infrastructure/api/providerKeyVault'
import { setAllTestFeatureFlags } from '@/shared/hooks/testing/featureFlagTestUtils'
import type { ImageProfileList } from '@/shared/types/imageProfile.types'
import { contextServer } from '@/test/aiContextServer'
import { KeysTab } from './KeysTab'

// A provider key only travels over HTTPS.
vi.mock('@/infrastructure/api/baseUrl', () => ({ API_BASE_URL: 'https://api.test.invalid' }))

const token = `header.${btoa(JSON.stringify({ project_hash: 'project-one' }))}.signature`
const images: ImageProfileList = { version: 'v1', items: [personalProfile], system_default_profile_id: null, user_default_profile_id: null,
    effective_default_profile_id: null, default_problem: null }

beforeEach(async () => {
    await i18n.changeLanguage('en')
    authSession.continueSignedOut()
    authSession.authenticate('alice', token)
    providerKeyVault.claimProject('project-one', authSession.getSnapshot().accountKey!)
    setAllTestFeatureFlags(true)
    vi.spyOn(apiService, 'getImageProfiles').mockResolvedValue(images)
    vi.spyOn(apiService, 'getLlmCapacityUsage').mockResolvedValue(personalCapacityUsage)
})
afterEach(() => { providerKeyVault.clear(); authSession.continueSignedOut(); vi.restoreAllMocks() })

async function renderTab() {
    const server = contextServer()
    render(<KeysTab store={server.store} />)
    const list = await screen.findByRole('list', { name: 'Provider keys' })
    await waitFor(() => expect(within(list).getAllByRole('listitem')).toHaveLength(3))
    const row = (text: string | RegExp) => within(list).getByText(text).closest('li')!
    return { server, list, row }
}

describe('provider keys', () => {
    it('lists one line per endpoint, for text and image models alike, with the models that use it', async () => {
        const { server, row } = await renderTab()
        const writer = row('Used by: My writer')
        expect(within(writer).getByText(server.named('My writer').key_endpoint!.label)).toBeInTheDocument()
        expect(within(writer).getByText('Text')).toBeInTheDocument()
        expect(within(writer).getByText('Not entered')).toBeInTheDocument()
        expect(within(row('Used by: My endpoint')).getByText('Text')).toBeInTheDocument()
        expect(within(row(`Used by: ${personalProfile.name}`)).getByText('Images')).toBeInTheDocument()
        expect(screen.getByRole('button', { name: 'Forget all keys' })).toBeDisabled()
    })

    it('takes a key in place, and forgets it', async () => {
        const { server, row } = await renderTab()
        const endpoint = textKeyEndpoint(server.named('My writer').key_endpoint!)
        const line = row('Used by: My writer')
        fireEvent.click(within(line).getByRole('button', { name: `Enter the key for ${endpoint.label}` }))
        fireEvent.change(within(line).getByLabelText(`Your ${endpoint.label} key`), { target: { value: 'FAKE_TEXT_KEY_CANARY' } })
        fireEvent.click(within(line).getByRole('button', { name: 'Use key' }))

        expect(providerKeyVault.has(endpoint)).toBe(true)
        expect(await within(line).findByText('Ready')).toBeInTheDocument()
        // The key is never put on the page.
        expect(document.body.innerHTML).not.toContain('FAKE_TEXT_KEY_CANARY')

        fireEvent.click(within(line).getByRole('button', { name: `Forget the key for ${endpoint.label}` }))
        expect(providerKeyVault.has(endpoint)).toBe(false)
        expect(await within(line).findByText('Not entered')).toBeInTheDocument()
    })

    it('says why a key that cannot be kept was refused', async () => {
        const { server, row } = await renderTab()
        const endpoint = textKeyEndpoint(server.named('My writer').key_endpoint!)
        const line = row('Used by: My writer')
        fireEvent.click(within(line).getByRole('button', { name: `Enter the key for ${endpoint.label}` }))
        fireEvent.change(within(line).getByLabelText(`Your ${endpoint.label} key`), { target: { value: ' padded' } })
        fireEvent.click(within(line).getByRole('button', { name: 'Use key' }))
        expect(within(line).getByRole('alert')).toHaveTextContent('That doesn\'t look like a key.')
        expect(providerKeyVault.has(endpoint)).toBe(false)
    })

    it('forgets every key at once, and still shows a key no model uses any more', async () => {
        providerKeyVault.remember(imageKeyEndpoint('openrouter', 'OpenRouter'), 'FAKE_IMAGE_KEY')
        providerKeyVault.remember(textKeyEndpoint({ provider_target_key: 'left-behind', routing: 'r1', label: 'Old provider' }), 'FAKE_OLD_KEY')
        const server = contextServer()
        render(<KeysTab store={server.store} />)
        const orphan = (await screen.findByText('Old provider')).closest('li')!
        expect(within(orphan).getByText('No model uses this key any more.')).toBeInTheDocument()
        expect(within(orphan).getByText('Ready')).toBeInTheDocument()

        fireEvent.click(screen.getByRole('button', { name: 'Forget all keys' }))
        expect(providerKeyVault.held()).toEqual([])
        await waitFor(() => expect(screen.queryByText('Old provider')).toBeNull())
    })

    it('reads the usage table with the tab, not before', async () => {
        await renderTab()
        expect(apiService.getLlmCapacityUsage).toHaveBeenCalledTimes(1)
        expect(await screen.findByText(/UTC$/)).toBeInTheDocument()
    })
})
