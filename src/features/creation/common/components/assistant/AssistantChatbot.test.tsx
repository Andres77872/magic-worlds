import { act, fireEvent, render, screen, waitFor } from '@testing-library/react'
import { beforeEach, describe, expect, it, vi } from 'vitest'
import type { AssistantConversation, AssistantStreamEvent, AssistantTurnResponse } from '@/shared/types/assistant.types'
import type { Lorebook } from '@/shared/types/lorebook.types'
import {
    createWorkspaceTestState,
    OTHER_WORKSPACE_ID,
    TEST_COLLECTION_ID,
    type WorkspaceTestState,
} from '@/shared/hooks/testing/workspaceTestUtils'

const mocks = vi.hoisted(() => ({
    createAssistantConversation: vi.fn(),
    listAssistantConversations: vi.fn(),
    getAssistantConversation: vi.fn(),
    getAssistantTurn: vi.fn(),
    deleteAssistantConversation: vi.fn(),
    streamAssistantMessage: vi.fn(),
    withWorkspace: vi.fn(),
    workspace: null as WorkspaceTestState | null,
}))

// Workspace R1: the assistant's conversations live in the committed workspace here.
vi.mock('@/app/hooks/useWorkspace', () => ({ useWorkspace: () => mocks.workspace!.value() }))

const navigation = vi.hoisted(() => ({ currentHash: '', replaceHash: vi.fn() }))

vi.mock('@/app/hooks', () => ({ useNavigation: () => navigation }))

vi.mock('@/infrastructure/api', () => {
    class ApiError extends Error {
        status: number
        code?: string
        retryable?: boolean
        action?: string
        constructor(status: number, message: string, metadata: Record<string, unknown> = {}) {
            super(message)
            this.name = 'ApiError'
            this.status = status
            Object.assign(this, metadata)
        }
        get isTransient(): boolean {
            return this.status >= 500 || this.retryable === true
        }
    }
    return {
        ApiError,
        apiService: mocks,
        resolveMediaUrl: (url?: string | null) => url ?? undefined,
        isProtectedMediaUrl: () => false,
    }
})

import { ApiError } from '@/infrastructure/api'
import { lorebookAssistantAdapter } from '@/features/lorebook/lorebookAssistantAdapter'
import { DEFAULT_LOREBOOK_SETTINGS } from '@/features/lorebook/lorebookTransforms'
import { assistantConversationFixture, assistantTurnFixture } from '@/test/assistantFixtures'
import { AssistantChatbot } from './AssistantChatbot'
import { cardAssistantAdapter } from './cardAssistantAdapter'

const CONVO = assistantConversationFixture('card', { title: 'Alpha', updated_at: '2026-06-10T10:00:00Z' })
const OTHER = assistantConversationFixture('card', { conversation_id: 3, title: 'Beta', updated_at: '2026-06-09T10:00:00Z' })

function cardProps(overrides: Record<string, unknown> = {}) {
    return {
        adapter: cardAssistantAdapter,
        binding: { cardType: 'world' as const, targetId: null, title: 'Untitled World', current: { name: '' } },
        onTarget: vi.fn(),
        isAuthenticated: true,
        onAuthRequired: vi.fn(),
        ...overrides,
    }
}

function openPanel(name = /open card assistant/i) {
    fireEvent.click(screen.getByRole('button', { name }))
}

function sendMessage(text: string, placeholder = /write a message/i) {
    fireEvent.change(screen.getByPlaceholderText(placeholder), { target: { value: text } })
    fireEvent.click(screen.getByRole('button', { name: /send message/i }))
}

function finalEvent(requestId: string, overrides: Partial<AssistantTurnResponse<'card'>> = {}, conversation: AssistantConversation = CONVO): AssistantStreamEvent<'card'> {
    return { type: 'final', ...assistantTurnFixture('card', requestId, { conversation, ...overrides }) }
}

type StreamHandler = (id: number, body: unknown, onEvent: (event: AssistantStreamEvent) => void, settings: { requestId: string; signal?: AbortSignal }) => Promise<void>

beforeEach(() => {
    mocks.withWorkspace.mockImplementation((workspaceId: string, options: { initialCollectionIds?: readonly string[] } = {}) =>
        Object.assign(Object.create(mocks), { workspaceScope: { workspaceId, initialCollectionIds: [...(options.initialCollectionIds ?? [])] } }))
    mocks.workspace = createWorkspaceTestState({ api: mocks })
    vi.clearAllMocks()
    navigation.currentHash = ''
    mocks.listAssistantConversations.mockResolvedValue({ conversations: [] })
    mocks.createAssistantConversation.mockResolvedValue({ conversation: CONVO, messages: [], target: null, target_cas: null })
    mocks.getAssistantConversation.mockResolvedValue({ conversation: CONVO, messages: [], target: null, target_cas: null })
    mocks.getAssistantTurn.mockResolvedValue(null)
    mocks.deleteAssistantConversation.mockResolvedValue(undefined)
    mocks.streamAssistantMessage.mockImplementation((async (_id, _body, onEvent, settings) => {
        onEvent(finalEvent(settings.requestId))
    }) satisfies StreamHandler)
})

describe('AssistantChatbot (card)', () => {
    it.each([
        ['Regenera los ocho gestos sin cambiar el orden.', 'expressions', 'regenerate'],
        ['Crea un retrato en acuarela.', 'portrait', 'create'],
        ['Cambia el abrigo del retrato.', 'portrait', 'edit'],
        ['Cambia la referencia del chat.', 'portrait', 'manage'],
    ])('opens the published card suggestion using the author’s action for %s', async (question, kind, operation) => {
        const conversation = { ...CONVO, card_type: 'character' as const }
        const record = assistantTurnFixture('card', 'studio-published', { conversation })
        const suggestion = { kind, instruction: 'Luz cálida al atardecer.' }
        record.user_message.content = question
        record.assistant_message.content = 'Revisa la dirección en Chara Studio.'
        record.assistant_message.tool_calls = [{ id: 'call-test', type: 'function', function: {
            name: 'mw_no_card_change', arguments: JSON.stringify({
                response: record.assistant_message.content, visual_suggestion: suggestion,
            }),
        } }]
        mocks.listAssistantConversations.mockResolvedValue({ conversations: [conversation] })
        mocks.getAssistantConversation.mockResolvedValue(record)
        const onStudio = vi.fn()
        render(<AssistantChatbot {...cardProps()} binding={{ cardType: 'character', title: 'Mara', targetId: null, current: {} }}
            onStudio={onStudio} />)
        openPanel()
        await screen.findByText(record.assistant_message.content)
        expect(onStudio).not.toHaveBeenCalled()
        fireEvent.click(screen.getByRole('button', { name: /^Prepare / }))
        expect(onStudio).toHaveBeenCalledExactlyOnceWith({ ...suggestion, operation })
        expect(mocks.streamAssistantMessage).not.toHaveBeenCalled()
    })

    it.each([true, false])('prepares a character image from a saved conversation with structured support %s', async structured => {
        const conversation = { ...CONVO, card_type: 'character' as const }
        const record = assistantTurnFixture('card', 'studio-1', { conversation })
        const suggestion = { kind: 'expressions', operation: 'edit', position: 5, instruction: 'An amused smile.' }
        record.user_message.content = 'Cambia el gesto 5 por una sonrisa.'
        record.assistant_message.content = 'A slight smile, with the original light.'
        record.assistant_message.tool_calls = [{ id: 'call-test', type: 'function', function: {
            name: 'mw_no_card_change', arguments: JSON.stringify({
                response: record.assistant_message.content, ...(structured && { visual_suggestion: suggestion }),
            }),
        } }]
        mocks.listAssistantConversations.mockResolvedValue({ conversations: [conversation] })
        mocks.getAssistantConversation.mockResolvedValue(record)
        const onStudio = vi.fn()
        render(<AssistantChatbot {...cardProps()} binding={{ cardType: 'character', title: 'Mara', targetId: null, current: {} }}
            onStudio={onStudio} />)
        openPanel()
        await screen.findByText(record.assistant_message.content)
        expect(onStudio).not.toHaveBeenCalled()
        const prepare = screen.getByRole('button', { name: 'Prepare Expression 5' })
        if (structured) {
            expect(screen.queryByRole('button', { name: 'Use reply as art direction' })).toBeNull()
            fireEvent.click(prepare)
            expect(onStudio).toHaveBeenCalledExactlyOnceWith(suggestion)
        } else {
            fireEvent.click(prepare)
            expect(onStudio).toHaveBeenCalledWith({ kind: 'expressions', position: 5, instruction: record.user_message.content })
            fireEvent.click(screen.getByRole('button', { name: 'Use reply as art direction' }))
            expect(onStudio).toHaveBeenLastCalledWith({ kind: 'expressions', position: 5, instruction: record.assistant_message.content })
        }
        expect(mocks.streamAssistantMessage).not.toHaveBeenCalled()
    })

    it("runs in the creator's captured workspace and adds the origin's collection to the first card", async () => {
        render(<AssistantChatbot {...cardProps({ workspaceId: OTHER_WORKSPACE_ID, initialCollectionIds: [TEST_COLLECTION_ID] })} />)
        openPanel()
        await waitFor(() => expect(mocks.listAssistantConversations).toHaveBeenCalled())
        sendMessage('Invent a glass world')

        await waitFor(() => expect(mocks.streamAssistantMessage).toHaveBeenCalledTimes(1))
        const scope = (index: number, fn: { mock: { contexts: unknown[] } }) =>
            (fn.mock.contexts[index] as { workspaceScope?: unknown }).workspaceScope
        expect(scope(0, mocks.listAssistantConversations)).toEqual({ workspaceId: OTHER_WORKSPACE_ID, initialCollectionIds: [] })
        expect(scope(0, mocks.createAssistantConversation)).toEqual({ workspaceId: OTHER_WORKSPACE_ID, initialCollectionIds: [] })
        expect(scope(0, mocks.streamAssistantMessage)).toEqual({ workspaceId: OTHER_WORKSPACE_ID, initialCollectionIds: [TEST_COLLECTION_ID] })
    })

    it('opens on a conversation handed over from the assistant page and drops the hand-off from the URL', async () => {
        navigation.currentHash = '#/world?card=x-1&assistant=3'
        mocks.listAssistantConversations.mockResolvedValue({ conversations: [CONVO, OTHER] })
        mocks.getAssistantConversation.mockResolvedValue({
            conversation: OTHER,
            messages: [{ message_id: 1, conversation_id: 3, sequence_no: 1, role: 'user', status: 'completed', content: 'Make it misty' }],
            target: null,
            target_cas: null,
        })
        render(<AssistantChatbot {...cardProps()} />)

        expect(screen.getByRole('dialog', { name: /card assistant/i })).toBeInTheDocument()
        expect(await screen.findByText('Make it misty')).toBeInTheDocument()
        expect(mocks.getAssistantConversation).toHaveBeenCalledWith('card', 3, expect.any(Object))
        expect(navigation.replaceHash).toHaveBeenCalledWith('#/world?card=x-1')
    })

    it('stays closed without a hand-off', () => {
        navigation.currentHash = '#/world?card=x-1'
        render(<AssistantChatbot {...cardProps()} />)
        expect(screen.queryByRole('dialog')).not.toBeInTheDocument()
        expect(navigation.replaceHash).not.toHaveBeenCalled()
    })

    it('opens the panel from its visible launcher and shows the empty state with suggestions', async () => {
        render(<AssistantChatbot {...cardProps()} />)

        openPanel()

        expect(screen.getByRole('dialog', { name: /card assistant/i })).toBeInTheDocument()
        await waitFor(() => expect(screen.getByText('Shape this card with words')).toBeInTheDocument())
        expect(screen.getByText('Invent a world from scratch')).toBeInTheDocument()
        expect(mocks.listAssistantConversations).toHaveBeenCalledWith({ kind: 'card', card_type: 'world' }, expect.any(Object))
    })

    it('keeps unsent text on Escape and brings focus back to the header', async () => {
        render(<AssistantChatbot {...cardProps()} />)
        const launcher = screen.getByRole('button', { name: /open card assistant/i })
        expect(launcher).toHaveTextContent('Assistant')
        launcher.focus()
        openPanel()
        const input = await screen.findByRole('textbox')
        fireEvent.change(input, { target: { value: 'Make it foggy' } })
        fireEvent.keyDown(input, { key: 'Escape' })
        await waitFor(() => expect(launcher).toHaveFocus())
        expect(screen.queryByRole('dialog')).toBeNull()
        openPanel()
        expect(await screen.findByRole('textbox')).toHaveValue('Make it foggy')
        expect(mocks.streamAssistantMessage).not.toHaveBeenCalled()
    })

    it('keeps history readable but blocks editing a historical version', async () => {
        render(<AssistantChatbot {...cardProps({ historicalVersion: 2 })} />)
        openPanel()
        expect(await screen.findByText(/Viewing version 2/)).toBeVisible()
        expect(screen.getByRole('textbox')).toBeDisabled()
        expect(screen.queryByText('Invent a world from scratch')).toBeNull()
        expect(mocks.streamAssistantMessage).not.toHaveBeenCalled()
    })

    it('a suggestion drafts editable text and only Send starts a turn', async () => {
        render(<AssistantChatbot {...cardProps()} />)

        openPanel()
        await waitFor(() => expect(screen.getByText('Invent a world from scratch')).toBeInTheDocument())
        fireEvent.click(screen.getByText('Invent a world from scratch'))
        expect(mocks.createAssistantConversation).not.toHaveBeenCalled()
        expect(screen.getByRole('textbox')).toHaveValue('Invent a world where the tide rises only once a year.')
        expect(screen.getByRole('textbox')).toHaveFocus()
        sendMessage('Invent a world where the tide rises twice a year.')

        await waitFor(() => expect(mocks.streamAssistantMessage).toHaveBeenCalledTimes(1))
        expect(mocks.streamAssistantMessage.mock.calls[0][1]).toMatchObject({
            kind: 'card',
            message: 'Invent a world where the tide rises twice a year.',
        })
    })

    it('does not let a late save overwrite an editor that switched to a historical version', async () => {
        let finish: (() => void) | undefined
        const props = cardProps()
        mocks.streamAssistantMessage.mockImplementation(((_id, _body, emit, options) => new Promise<void>(resolve => {
            finish = () => {
                emit(finalEvent(options.requestId, {
                    target: { id: 'world-1', name: 'A new world' } as AssistantTurnResponse<'card'>['target'],
                    applied_actions: [{ type: 'replace_card', target_id: 'world-1' }],
                }, { ...CONVO, card_id: 'world-1' }))
                resolve()
            }
        })) satisfies StreamHandler)
        const { rerender } = render(<AssistantChatbot {...props} />)
        openPanel()
        sendMessage('Make a new world')
        await waitFor(() => expect(finish).toBeDefined())
        rerender(<AssistantChatbot {...props} historicalVersion={2} />)
        await act(async () => finish?.())
        expect(props.onTarget).not.toHaveBeenCalled()
        expect(screen.queryByRole('button', { name: 'Load in editor' })).toBeNull()
        expect(screen.getByRole('textbox')).toBeDisabled()
    })

    it('keeps the panel open when Escape dismisses the history menu', async () => {
        render(<AssistantChatbot {...cardProps()} />)
        openPanel()
        const history = screen.getByRole('button', { name: 'Conversations' })
        await waitFor(() => expect(history).toBeEnabled())
        fireEvent.click(history)
        fireEvent.keyDown(screen.getByRole('menu'), { key: 'Escape' })
        expect(screen.queryByRole('menu')).toBeNull()
        expect(screen.getByRole('dialog')).toBeVisible()
        expect(history).toHaveFocus()
    })

    it('renders assistant replies as markdown', async () => {
        mocks.streamAssistantMessage.mockImplementation((async (_id, _body, onEvent, settings) => {
            onEvent(finalEvent(settings.requestId, {
                assistant_message: { message_id: 21, conversation_id: 2, sequence_no: 2, role: 'assistant', status: 'completed', content: 'I renamed it to **Glass**.' },
            }))
        }) satisfies StreamHandler)
        render(<AssistantChatbot {...cardProps()} />)

        openPanel()
        sendMessage('Rename it')

        await waitFor(() => expect(screen.getByText('Glass')).toBeInTheDocument())
        expect(screen.getByText('Glass').tagName).toBe('STRONG')
    })

    it('shows applied-change chips from the final event', async () => {
        mocks.streamAssistantMessage.mockImplementation((async (_id, _body, onEvent, settings) => {
            onEvent(finalEvent(settings.requestId, {
                applied_actions: [{ type: 'patch_card', target_id: 'world-1', fields: ['name', 'description'] }],
            }))
        }) satisfies StreamHandler)
        render(<AssistantChatbot {...cardProps()} />)

        openPanel()
        sendMessage('Rename it')

        await waitFor(() => expect(screen.getByText('Updated: name, description')).toBeInTheDocument())
    })

    it('offers Stop during a hanging stream and aborts on click', async () => {
        let abortSignal: AbortSignal | undefined
        mocks.streamAssistantMessage.mockImplementation(((_id, _body, _onEvent, options) => {
            abortSignal = options.signal
            return new Promise<void>((_resolve, reject) => {
                options.signal?.addEventListener('abort', () => reject(new DOMException('aborted', 'AbortError')), { once: true })
            })
        }) satisfies StreamHandler)
        render(<AssistantChatbot {...cardProps()} />)

        openPanel()
        sendMessage('Generate something long')

        const stopButton = await screen.findByRole('button', { name: /stop response/i })
        fireEvent.click(stopButton)

        await waitFor(() => expect(abortSignal?.aborted).toBe(true))
        await waitFor(() => expect(screen.getByText(/stopped\. the assistant may still finish/i)).toBeInTheDocument())
        expect(screen.getByRole('button', { name: /send message/i })).toBeInTheDocument()
    })

    it('lists conversations in the menu and resets locally via New chat', async () => {
        mocks.listAssistantConversations.mockResolvedValue({ conversations: [CONVO, OTHER] })
        mocks.getAssistantConversation.mockResolvedValue({
            conversation: CONVO,
            messages: [{ message_id: 10, conversation_id: 2, sequence_no: 1, role: 'user', status: 'completed', content: 'old message' }],
            target: null,
            target_cas: null,
        })
        render(<AssistantChatbot {...cardProps()} />)

        openPanel()
        await waitFor(() => expect(screen.getByText('old message')).toBeInTheDocument())

        fireEvent.click(screen.getByRole('button', { name: /conversations/i }))
        expect(screen.getByRole('menu')).toBeInTheDocument()
        expect(screen.getByText('Alpha')).toBeInTheDocument()
        expect(screen.getByText('Beta')).toBeInTheDocument()

        fireEvent.click(screen.getByText('New chat'))

        await waitFor(() => expect(screen.getByText('Shape this card with words')).toBeInTheDocument())
        expect(mocks.createAssistantConversation).not.toHaveBeenCalled()
    })

    it('resets locally from the header New chat shortcut', async () => {
        mocks.listAssistantConversations.mockResolvedValue({ conversations: [CONVO] })
        mocks.getAssistantConversation.mockResolvedValue({
            conversation: CONVO,
            messages: [{ message_id: 10, conversation_id: 2, sequence_no: 1, role: 'user', status: 'completed', content: 'old message' }],
            target: null,
            target_cas: null,
        })
        render(<AssistantChatbot {...cardProps()} />)

        openPanel()
        await waitFor(() => expect(screen.getByText('old message')).toBeInTheDocument())

        fireEvent.click(screen.getByRole('button', { name: /new chat/i }))

        await waitFor(() => expect(screen.getByText('Shape this card with words')).toBeInTheDocument())
        expect(screen.queryByRole('menu')).not.toBeInTheDocument()
        expect(mocks.createAssistantConversation).not.toHaveBeenCalled()
    })

    it('deletes a conversation after the inline confirm', async () => {
        mocks.listAssistantConversations.mockResolvedValue({ conversations: [CONVO, OTHER] })
        render(<AssistantChatbot {...cardProps()} />)

        openPanel()
        await waitFor(() => expect(mocks.getAssistantConversation).toHaveBeenCalled())

        fireEvent.click(screen.getByRole('button', { name: /conversations/i }))
        fireEvent.click(screen.getByRole('button', { name: /delete beta/i }))
        fireEvent.click(screen.getByText('Delete?'))

        await waitFor(() => expect(mocks.deleteAssistantConversation).toHaveBeenCalledWith('card', 3, expect.any(Object)))
    })

    it('lists past conversations without a delete control while read-only', async () => {
        mocks.listAssistantConversations.mockResolvedValue({ conversations: [CONVO, OTHER] })
        render(<AssistantChatbot {...cardProps()} readOnly />)

        openPanel()
        await waitFor(() => expect(mocks.getAssistantConversation).toHaveBeenCalled())

        fireEvent.click(screen.getByRole('button', { name: /conversations/i }))
        expect(screen.getByRole('menuitem', { name: /beta/i })).toBeInTheDocument()
        expect(screen.queryByRole('button', { name: /delete beta/i })).not.toBeInTheDocument()
        expect(mocks.deleteAssistantConversation).not.toHaveBeenCalled()
    })

    it('stages a switched conversation card behind an explicit Apply', async () => {
        const onTarget = vi.fn()
        const snapshot = { id: 'world-9', name: 'Older Glass' }
        mocks.listAssistantConversations.mockResolvedValue({ conversations: [CONVO, OTHER] })
        render(<AssistantChatbot {...cardProps({ onTarget })} />)

        openPanel()
        await waitFor(() => expect(mocks.getAssistantConversation).toHaveBeenCalled())

        mocks.getAssistantConversation.mockResolvedValue({
            conversation: OTHER,
            messages: [{ message_id: 30, conversation_id: 3, sequence_no: 1, role: 'user', status: 'completed', content: 'older chat' }],
            target: snapshot,
            target_cas: null,
        })
        fireEvent.click(screen.getByRole('button', { name: /conversations/i }))
        fireEvent.click(screen.getByText('Beta'))

        await waitFor(() => expect(screen.getByText(/saved card snapshot/i)).toBeInTheDocument())
        expect(onTarget).not.toHaveBeenCalled()

        fireEvent.click(screen.getByRole('button', { name: /load in editor/i }))
        await waitFor(() => expect(onTarget).toHaveBeenCalledWith(snapshot, { organizationWarnings: [] }))
    })

    it('surfaces stream failures with a Retry that re-sends the message', async () => {
        mocks.streamAssistantMessage.mockRejectedValue(new ApiError(502, 'upstream down', { retryable: true }))
        render(<AssistantChatbot {...cardProps()} />)

        openPanel()
        sendMessage('Generate it')

        await waitFor(() => expect(screen.getByRole('alert')).toBeInTheDocument())

        mocks.streamAssistantMessage.mockImplementation((async (_id, _body, onEvent, settings) => {
            onEvent(finalEvent(settings.requestId))
        }) satisfies StreamHandler)
        fireEvent.click(screen.getByRole('button', { name: /retry/i }))

        await waitFor(() => expect(mocks.streamAssistantMessage).toHaveBeenCalledTimes(2))
        expect(mocks.streamAssistantMessage.mock.calls[1][1]).toMatchObject({ message: 'Generate it' })
    })

    it('shows a switched-off assistant as a quiet note with no starters and a disabled composer', async () => {
        mocks.listAssistantConversations.mockRejectedValue(new ApiError(503, 'Disabled', { code: 'ASSISTANT_DISABLED' }))
        render(<AssistantChatbot {...cardProps()} />)

        openPanel()

        await waitFor(() => expect(screen.getByText('This assistant is switched off on this server.')).toBeInTheDocument())
        expect(screen.queryByText('Invent a world from scratch')).not.toBeInTheDocument()
        expect(screen.queryByRole('button', { name: /retry/i })).not.toBeInTheDocument()
        fireEvent.change(screen.getByPlaceholderText(/write a message/i), { target: { value: 'Hello' } })
        expect(screen.getByRole('button', { name: /send message/i })).toBeDisabled()
    })
})

describe('AssistantChatbot (lorebook)', () => {
    const draft: Lorebook = {
        id: '', name: 'Saltmarsh lore', description: '', tags: [], enabled: true,
        settings: { ...DEFAULT_LOREBOOK_SETTINGS }, entries: [], attachments: [],
    }

    it('renders a legacy lorebook receipt without loading its historical document', async () => {
        const saved = { ...draft, id: 'lb-1' }
        const conversation = assistantConversationFixture('lorebook', { title: 'Saltmarsh lore' })
        mocks.createAssistantConversation.mockResolvedValue({ conversation, messages: [], target: null, target_cas: null })
        mocks.streamAssistantMessage.mockImplementation((async (_id, _body, onEvent, settings) => {
            onEvent({ type: 'final', ...assistantTurnFixture('lorebook', settings.requestId, {
                conversation: { ...conversation, lorebook_id: 'lb-1' },
                target: saved,
                applied_actions: [{ type: 'replace_lorebook', target_id: 'lb-1' }],
            }) })
        }) satisfies StreamHandler)
        const onTarget = vi.fn()
        render(
            <AssistantChatbot
                adapter={lorebookAssistantAdapter}
                binding={{ targetId: null, title: 'Saltmarsh lore', current: draft, mode: 'ask', draftKey: '00000000-0000-4000-8000-000000000001', draftVersion: 0 }}
                onTarget={onTarget}
                isAuthenticated
                onAuthRequired={vi.fn()}
            />,
        )

        openPanel(/open lorebook assistant/i)

        expect(screen.getByRole('dialog', { name: /lorebook assistant/i })).toBeInTheDocument()
        await waitFor(() => expect(screen.getByText('Shape this lorebook with words')).toBeInTheDocument())
        expect(screen.getByText('Create a new lorebook')).toBeInTheDocument()
        expect(mocks.listAssistantConversations).toHaveBeenCalledWith({ kind: 'lorebook' }, expect.any(Object))

        sendMessage('Add a guild', /write a message/i)

        expect(await screen.findByText('Lorebook saved')).toBeInTheDocument()
        expect(onTarget).not.toHaveBeenCalled()
        expect(mocks.createAssistantConversation).toHaveBeenCalledWith({ kind: 'lorebook', title: 'Saltmarsh lore' }, expect.any(Object))
        expect(mocks.streamAssistantMessage.mock.calls[0][1]).toMatchObject({ kind: 'lorebook', message: 'Add a guild', current: { name: 'Saltmarsh lore' } })
        expect(screen.getByText('Lorebook saved')).toBeInTheDocument()
    })
})
