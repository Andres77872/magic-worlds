import { fireEvent, render, screen, waitFor, within } from '@testing-library/react'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { i18n } from '@/app/i18n'
import { ApiError } from '@/infrastructure/api'
import { authSession } from '@/infrastructure/api/authSession'
import { providerKeyVault, textKeyEndpoint } from '@/infrastructure/api/providerKeyVault'
import { setAllTestFeatureFlags } from '@/shared/hooks/testing/featureFlagTestUtils'
import { contextServer, rootContext } from '@/test/aiContextServer'
import { builtinText } from '@/test/fixtures/builtinText'
import { ActivityRows } from './ActivityRows'

// A provider key only travels over HTTPS.
vi.mock('@/infrastructure/api/baseUrl', () => ({ API_BASE_URL: 'https://api.test.invalid' }))

const token = `header.${btoa(JSON.stringify({ project_hash: 'project-one' }))}.signature`

beforeEach(async () => { setAllTestFeatureFlags(true); await i18n.changeLanguage('en') })
afterEach(() => { providerKeyVault.clear(); authSession.continueSignedOut() })

async function renderRows(server = contextServer(), scope: 'personal' | 'app' = 'personal') {
    render(<ActivityRows scope={scope} isRoot={scope === 'app'} store={server.store} />)
    const list = await screen.findByRole('list', { name: 'What each activity uses' })
    const row = (label: string) => screen.getByRole('button', { name: new RegExp(`^Model for ${label}: `) })
    const pick = async (label: string, option: RegExp) => {
        fireEvent.click(row(label))
        fireEvent.click(within(await screen.findByRole('dialog', { name: `Model for ${label}` })).getByRole('option', { name: option }))
    }
    return { server, list, row, pick }
}

describe('what each activity uses', () => {
    it('lists the default, then a line per group, and opens a group whose activities differ', async () => {
        const { row } = await renderRows()
        expect(row('Everything')).toHaveAccessibleName('Model for Everything: App plain')
        // Adventure and group chats have picks of their own: the line says so, and shows what it is made of.
        expect(row('Roleplay chats')).toHaveAccessibleName(/^Model for Roleplay chats: Mixed/)
        const each = screen.getByRole('list', { name: 'Activities in Roleplay chats' })
        expect(within(each).getByRole('button', { name: 'Model for Adventure chat: My writer' })).toBeInTheDocument()
        expect(within(each).getByRole('button', { name: /^Model for Group chat: My endpoint/ })).toBeInTheDocument()
        // A group stays closed until asked, and opens to its activities.
        const closed = screen.getAllByRole('button', { name: /activities$/ }).find(button => button.getAttribute('aria-expanded') === 'false')!
        const open = screen.getAllByRole('list', { name: /^Activities in / }).length
        fireEvent.click(closed)
        expect(closed).toHaveAttribute('aria-expanded', 'true')
        expect(screen.getAllByRole('list', { name: /^Activities in / }).length).toBe(open + 1)
        // What the app assigns is said once, not listed.
        expect(screen.getByText('Image prompts and music lyrics always use the app\'s models.')).toBeInTheDocument()
        expect(screen.queryByRole('button', { name: /save/i })).toBeNull()
    })

    it('saves a change at once, with no Save button, and offers to undo it', async () => {
        const { server, pick, row } = await renderRows()
        const writer = server.named('App writer')
        await pick('Writing', /App writer/)

        await waitFor(() => expect(server.api.pickAiModelFor).toHaveBeenCalledTimes(1))
        const [features, profileId] = server.api.pickAiModelFor.mock.calls[0]
        expect(profileId).toBe(writer.profile_id)
        expect([...features].sort()).toEqual(['novel', 'novel_assistant'])
        expect(await screen.findByText('Writing now uses "App writer".')).toBeInTheDocument()
        await waitFor(() => expect(row('Writing')).toHaveAccessibleName('Model for Writing: App writer'))

        fireEvent.click(screen.getByRole('button', { name: 'Undo' }))
        // Back to what was stored before: no pick of its own.
        await waitFor(() => expect(server.api.pickAiModelFor).toHaveBeenLastCalledWith(expect.arrayContaining(['novel', 'novel_assistant']), null))
        await waitFor(() => expect(row('Writing')).not.toHaveAccessibleName('Model for Writing: App writer'))
    })

    it('puts a refused change back, with the reason on its line', async () => {
        const server = contextServer()
        server.api.pickAiDefault.mockRejectedValueOnce(new ApiError(422, 'PROFILE_INCOMPATIBLE', { code: 'PROFILE_INCOMPATIBLE' }))
        const { pick, row } = await renderRows(server)
        await pick('Everything', /App writer/)

        expect(await screen.findByRole('alert')).toHaveTextContent('Not changed: Not set up for this activity.')
        expect(row('Everything')).toHaveAccessibleName('Model for Everything: App plain')
        expect(screen.queryByRole('button', { name: 'Undo' })).toBeNull()
    })

    it('says in place when a line’s model cannot run it, and offers the app’s choice', async () => {
        const { server } = await renderRows()
        // Card generation follows the default, which has no JSON output.
        const line = screen.getByRole('button', { name: /^Model for Card generation: / }).closest('li')!
        expect(within(line).getByText('"App plain" can\'t run Card generation (Needs JSON output).')).toBeInTheDocument()

        fireEvent.click(within(line).getByRole('button', { name: 'Use recommended here' }))
        // Stored as the app's choice, not as the app's model by name: one write, and no pick of a model.
        await waitFor(() => expect(server.api.pickAiRecommended).toHaveBeenCalledExactlyOnceWith(['card_generation']))
        expect(server.api.pickAiModel).not.toHaveBeenCalled()
        const stored = () => server.document().activities.find(item => item.feature === 'card_generation')!
        expect(stored().pick).toEqual({ kind: 'recommended' })
        expect(stored().effective?.profile_id).toBe(stored().recommended_profile_id)

        fireEvent.click(await screen.findByRole('button', { name: 'Undo' }))
        // Back to what was stored before: nothing, so it follows the default again.
        await waitFor(() => expect(server.api.pickAiModel).toHaveBeenCalledExactlyOnceWith('card_generation', null))
        expect(stored().pick).toEqual({ kind: 'inherit' })
    })

    it('sets a line to the app’s choice from its list, says so, and undoes it to the model it had', async () => {
        const { server, pick, row } = await renderRows()
        // Group chat has a model of its own; its list offers the app's choice as the first row.
        await pick('Group chat', /App writer/)
        await waitFor(() => expect(server.api.pickAiRecommended).toHaveBeenCalledExactlyOnceWith(['chat_group']))
        expect(await screen.findByText('Group chat now follows the app\'s choice.')).toBeInTheDocument()
        await waitFor(() => expect(row('Group chat')).toHaveAccessibleName('Model for Group chat: App writer'))

        fireEvent.click(screen.getByRole('button', { name: 'Undo' }))
        await waitFor(() => expect(server.api.pickAiModel).toHaveBeenCalledExactlyOnceWith('chat_group', server.named('My endpoint').profile_id))
        await waitFor(() => expect(row('Group chat')).toHaveAccessibleName(/^Model for Group chat: My endpoint/))
    })

    it('never drops a key another activity uses when one activity changes model', async () => {
        authSession.continueSignedOut()
        authSession.authenticate('alice', token)
        providerKeyVault.claimProject('project-one', authSession.getSnapshot().accountKey!)
        // Signing in starts from the account's own permissions: the fixture's activities are granted again.
        setAllTestFeatureFlags(true)
        const server = contextServer()
        const endpoint = textKeyEndpoint(server.named('My endpoint').key_endpoint!)
        const other = textKeyEndpoint(server.named('My writer').key_endpoint!)
        providerKeyVault.remember(endpoint, 'FAKE_KEY_ONE')
        providerKeyVault.remember(other, 'FAKE_KEY_TWO')

        const { pick } = await renderRows(server)
        // Group chat leaves "My endpoint" for the app's choice; adventure chat still runs on "My writer".
        await pick('Group chat', /App writer/)
        await waitFor(() => expect(server.api.pickAiRecommended).toHaveBeenCalledWith(['chat_group']))

        expect(providerKeyVault.has(other)).toBe(true)
        // The key of the model it left is kept too: a key belongs to its endpoint, not to an activity.
        expect(providerKeyVault.has(endpoint)).toBe(true)
    })
})

describe('the app’s assignment', () => {
    it('lists every activity under its group and writes the app’s policy', async () => {
        const server = contextServer(rootContext())
        render(<ActivityRows scope="app" isRoot store={server.store} />)
        expect(await screen.findByRole('button', { name: /^Model for App default: / })).toBeInTheDocument()
        // The activities the app assigns for everyone are root's to set.
        expect(screen.getByRole('list', { name: 'Images and music' })).toBeInTheDocument()

        // The fixture's app default is gone from the provider: the app assistant can only run on "App plain".
        fireEvent.click(screen.getByRole('button', { name: /^Model for App assistant: / }))
        fireEvent.click(within(await screen.findByRole('dialog', { name: 'Model for App assistant' })).getByRole('option', { name: /App plain/ }))
        await waitFor(() => expect(server.api.saveLlmPreferences).toHaveBeenCalledTimes(1))
        const [payload] = server.api.saveLlmPreferences.mock.calls[0]
        expect(payload.feature_profiles.app_assistant).toBe(server.named('App plain').profile_id)
        // What was assigned before is kept.
        expect(payload.feature_profiles.novel).toBe(server.named('App novelist').profile_id)
    })
})

describe('builtin activity changes', () => {
    it('restores a mixed group by intention and verifies a partially refused undo', async () => {
        const initial = builtinText()
        const { server, pick } = await renderRows(contextServer(initial))
        const targets = initial.activities.filter(item => item.group === 'roleplay').map(item => item.feature)
        const lyra = server.named('Lyra')
        await pick('Roleplay chats', /Always use this model.*Lyra|Lyra.*Always use this model/)
        await waitFor(() => expect(server.api.pickAiModelFor).toHaveBeenCalledExactlyOnceWith(targets, lyra.profile_id))
        server.api.pickAiRecommended.mockRejectedValueOnce(new ApiError(422, 'blocked', { code: 'PROFILE_INCOMPATIBLE' }))
        fireEvent.click(await screen.findByRole('button', { name: 'Undo' }))
        const result = await screen.findByRole('alert')
        expect(result).toHaveTextContent(/Restored .*Adventure chat.*Group chat/)
        expect(result).toHaveTextContent(/Could not restore Character chat/)
        expect(server.api.getAiContext).toHaveBeenCalledTimes(2)
        expect(server.api.pickAiRecommended).toHaveBeenCalledExactlyOnceWith(['chat_character'])
        expect(server.api.pickAiModel).toHaveBeenCalledWith('chat_adventure', initial.models[1].profile_id)
        expect(server.api.pickAiModel).toHaveBeenCalledWith('chat_group', null)
        const after = server.store.getSnapshot().confirmed!
        expect(after.activities.find(item => item.feature === 'chat_character')?.pick).toEqual({ kind: 'profile', profile_id: lyra.profile_id })
        expect(screen.queryByRole('button', { name: 'Undo' })).toBeNull()
    })

    it('uses one write per uniform subset and never asserts success if the verification read fails', async () => {
        const { server, pick } = await renderRows(contextServer(builtinText()))
        await pick('Roleplay chats', /Lyra.*Always use this model/)
        const undo = await screen.findByRole('button', { name: 'Undo' })
        server.api.pickAiModel.mockRejectedValueOnce(new ApiError(422, 'blocked', { code: 'PROFILE_UNAVAILABLE' }))
        server.api.getAiContext.mockRejectedValue(new TypeError('offline'))
        fireEvent.click(undo)
        expect(await screen.findByRole('alert')).toHaveTextContent(/Could not verify .*Adventure chat.*Character chat.*Group chat/)
        expect(server.store.getSnapshot().offline).toBe(true)
    })
})
