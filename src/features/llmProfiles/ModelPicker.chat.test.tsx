import { beforeEach as beforeEachGrantedFeatures } from 'vitest'
import { setAllTestFeatureFlags as grantFixtureFeatures } from '@/shared/hooks/testing/featureFlagTestUtils'
beforeEachGrantedFeatures(() => grantFixtureFeatures(true))
import { act, fireEvent, render, screen, waitFor, within } from '@testing-library/react'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { ApiError, apiService } from '@/infrastructure/api'
import { parseAiContext } from '@/infrastructure/api/aiContext'
import { authSession } from '@/infrastructure/api/authSession'
import { chatModels, type ChatRef } from '@/shared/ai/chatModels'
import memberWire from '@/test/fixtures/aiContext.member.json'
import { builtinText } from '@/test/fixtures/builtinText'
import { ModelPicker } from './ModelPicker'

const member = parseAiContext(JSON.parse(JSON.stringify(memberWire)))
const named = (name: string) => member.models.find(model => model.name === name)!
const WORKSPACE = '0f1e2d3c-4b5a-4978-8a6b-5c4d3e2f1a0b'
const chat: ChatRef = { basePath: 'adventure-sessions', sessionId: 7, workspaceId: WORKSPACE }
const draft: ChatRef = { basePath: 'adventure-sessions', sessionId: null, draftKey: 'draft-1', workspaceId: WORKSPACE }
const scoped = vi.fn()

beforeEach(() => {
    authSession.continueSignedOut()
    authSession.authenticate('alice', 'FAKE_APP_TOKEN')
    // A new account starts without permissions: grant them again.
    grantFixtureFeatures(true)
    chatModels.clear()
    vi.spyOn(apiService, 'getAiContext').mockResolvedValue(member)
    vi.spyOn(apiService, 'pickAiModel').mockResolvedValue(member)
    vi.spyOn(apiService, 'setChatLlmSelection').mockImplementation(async (_basePath, _sessionId, profileId) => ({ llm_profile_id: profileId, image_profile_id: null }))
    // The chat's writes go through its workspace's client.
    const withWorkspace = apiService.withWorkspace.bind(apiService)
    vi.spyOn(apiService, 'withWorkspace').mockImplementation((workspaceId, options) => { scoped(workspaceId); return withWorkspace(workspaceId, options) })
})
afterEach(() => { vi.restoreAllMocks(); scoped.mockReset(); authSession.continueSignedOut() })

const trigger = (name: RegExp) => screen.findByRole('button', { name })
const panel = () => screen.getByRole('dialog', { name: 'Model for Adventure chat' })

describe('the model picker of a chat', () => {
    it('names what all chats of its kind run on while the chat keeps no model', async () => {
        render(<ModelPicker feature="chat_adventure" chat={chat} />)
        expect(await trigger(/^Model for Adventure chat: My writer$/)).toBeInTheDocument()
    })

    it('names the chat\'s own model once its messages said so', async () => {
        render(<ModelPicker feature="chat_adventure" chat={chat} />)
        await trigger(/^Model for Adventure chat: My writer$/)
        act(() => chatModels.reading(chat)({ llm_profile_id: named('App writer').profile_id, image_profile_id: null }))
        expect(await trigger(/^Model for Adventure chat: App writer$/)).toBeInTheDocument()
    })

    it('stores a pick with the chat, in its workspace, and leaves the saved choice for the activity alone', async () => {
        render(<ModelPicker feature="chat_adventure" chat={chat} />)
        fireEvent.click(await trigger(/^Model for Adventure chat: My writer$/))
        expect(within(panel()).getByRole('button', { name: 'This chat' })).toHaveAttribute('aria-pressed', 'true')
        fireEvent.click(within(panel()).getByRole('option', { name: /App writer/ }))

        // Shown at once.
        expect(await trigger(/^Model for Adventure chat: App writer/)).toBeInTheDocument()
        await waitFor(() => expect(apiService.setChatLlmSelection).toHaveBeenCalledExactlyOnceWith('adventure-sessions', 7, named('App writer').profile_id))
        expect(scoped).toHaveBeenCalledWith(WORKSPACE)
        expect(apiService.pickAiModel).not.toHaveBeenCalled()
    })

    it('gives the chat\'s model up through the first row', async () => {
        chatModels.reading(chat)({ llm_profile_id: named('App writer').profile_id, image_profile_id: null })
        render(<ModelPicker feature="chat_adventure" chat={chat} />)
        fireEvent.click(await trigger(/^Model for Adventure chat: App writer$/))
        fireEvent.click(within(panel()).getByRole('option', { name: /My writer/ }))
        await waitFor(() => expect(apiService.setChatLlmSelection).toHaveBeenCalledExactlyOnceWith('adventure-sessions', 7, null))
        expect(await trigger(/^Model for Adventure chat: My writer$/)).toBeInTheDocument()
    })

    it('saves a pick for all chats of its kind as the caller\'s choice for the activity, not with this chat', async () => {
        render(<ModelPicker feature="chat_adventure" chat={chat} />)
        fireEvent.click(await trigger(/^Model for Adventure chat: My writer$/))
        fireEvent.click(within(panel()).getByRole('button', { name: 'All adventure chats' }))
        fireEvent.click(within(panel()).getByRole('option', { name: /My endpoint/ }))
        await waitFor(() => expect(apiService.pickAiModel).toHaveBeenCalledExactlyOnceWith('chat_adventure', named('My endpoint').profile_id))
        expect(apiService.setChatLlmSelection).not.toHaveBeenCalled()
    })

    it('goes back to the previous model and says why when the server refuses', async () => {
        vi.mocked(apiService.setChatLlmSelection).mockRejectedValueOnce(new ApiError(422, 'no', { code: 'PROFILE_INCOMPATIBLE' }))
        render(<ModelPicker feature="chat_adventure" chat={chat} />)
        fireEvent.click(await trigger(/^Model for Adventure chat: My writer$/))
        fireEvent.click(within(panel()).getByRole('option', { name: /App writer/ }))
        const toast = await screen.findByRole('alert')
        expect(toast).toHaveTextContent('That model wasn\'t saved')
        expect(toast).toHaveTextContent('Not set up for this activity')
        expect(await trigger(/^Model for Adventure chat: My writer$/)).toBeInTheDocument()
    })

    it('holds a draft\'s pick in memory, and writes it once the chat exists', async () => {
        render(<ModelPicker feature="chat_adventure" chat={draft} />)
        fireEvent.click(await trigger(/^Model for Adventure chat: My writer$/))
        fireEvent.click(within(panel()).getByRole('option', { name: /App writer/ }))
        expect(await trigger(/^Model for Adventure chat: App writer$/)).toBeInTheDocument()
        expect(apiService.setChatLlmSelection).not.toHaveBeenCalled()

        await act(() => chatModels.adopt(draft, { ...draft, sessionId: 19 }))
        expect(apiService.setChatLlmSelection).toHaveBeenCalledExactlyOnceWith('adventure-sessions', 19, named('App writer').profile_id)
        expect(chatModels.read({ ...draft, sessionId: 19 })).toMatchObject({ status: 'known', llmProfileId: named('App writer').profile_id })
    })

    it('asks no such question outside a chat', async () => {
        render(<ModelPicker feature="chat_adventure" />)
        fireEvent.click(await trigger(/^Model for Adventure chat: My writer$/))
        expect(within(panel()).queryByRole('group', { name: 'Use for' })).toBeNull()
    })
})

it.each(['chat_adventure', 'chat_character', 'chat_group'] as const)('keeps a delayed builtin pick in its original %s chat', async feature => {
    const document = builtinText()
    vi.mocked(apiService.getAiContext).mockResolvedValue(document)
    const current = { ...chat, basePath: feature === 'chat_adventure' ? 'adventure-sessions' as const : 'character-chats' as const }
    const next = { ...current, sessionId: 42 }
    const [left, right] = document.models
    let release!: () => void
    vi.mocked(apiService.setChatLlmSelection).mockImplementationOnce(() => new Promise(resolve => {
        release = () => resolve({ llm_profile_id: right.profile_id, image_profile_id: null })
    }))
    chatModels.reading(current)({ llm_profile_id: left.profile_id, image_profile_id: null })
    chatModels.reading(next)({ llm_profile_id: left.profile_id, image_profile_id: null })
    const { rerender } = render(<ModelPicker feature={feature} chat={current} />)
    fireEvent.click(await trigger(/^Model for .*Atlas.*OpenRouter/))
    const fixed = within(screen.getByRole('group', { name: 'App models' }))
    fireEvent.click(fixed.getByRole('option', { name: /Atlas.*Northern Star/ }))
    await waitFor(() => expect(apiService.setChatLlmSelection).toHaveBeenCalledExactlyOnceWith(current.basePath, 7, right.profile_id))
    fireEvent.click(await trigger(/^Model for .*OpenRouter.*Saving.*Northern Star/))
    rerender(<ModelPicker feature={feature} chat={next} />)
    expect(screen.queryByRole('dialog')).toBeNull()
    await act(async () => release())
    expect(await trigger(/^Model for .*Atlas.*OpenRouter/)).toBeInTheDocument()
    expect(chatModels.read(current).llmProfileId).toBe(right.profile_id)
    expect(chatModels.read(next).llmProfileId).toBe(left.profile_id)
    expect(apiService.pickAiModel).not.toHaveBeenCalled()
    expect(screen.queryByText(/Model changed to/)).toBeNull()
})
