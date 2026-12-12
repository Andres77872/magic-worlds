import { setAllTestFeatureFlags } from '@/shared/hooks/testing/featureFlagTestUtils'
import { useState } from 'react'
import { act, fireEvent, render, screen, waitFor, within } from '@testing-library/react'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import type { StoredConversationMessage, TurnEntry } from '../../../shared'
import { apiService } from '../../../infrastructure/api'
import { chatModels } from '@/shared/ai/chatModels'
import { llmIntents } from '@/infrastructure/api/llmIntent'
import { createWorkspaceTestState, TEST_WORKSPACE_ID, WorkspaceTestProvider, type WorkspaceTestState } from '@/shared/hooks/testing/workspaceTestUtils'
import { rootList } from '@/features/imageProfiles/imageProfileFixtures'
import { llmProfilesEn } from '@/app/i18n/locales/llmProfiles'
import { adventureChatConfig, characterChatConfig, type ChatSessionConfig } from '../chatSessionConfig'
import { InteractionCenterPanel } from './InteractionCenterPanel'

/**
 * A reply the reader already saw stream in is kept when its turn fails or is
 * stopped (the server stores it with the ended row, out of the model's
 * context), and a reply whose follow-up suggestions failed still completes.
 * These run the real socket hook over a scripted chat socket and the real
 * history projection over stored rows.
 */

interface ScriptedSocket {
    handlers: { onMessage: (frame: unknown) => void; onStatusChange?: (status: string) => void }
    sendChat: ReturnType<typeof vi.fn>
    cancel: ReturnType<typeof vi.fn>
}

const sockets = vi.hoisted(() => ({ list: [] as ScriptedSocket[] }))

vi.mock('../../../infrastructure/api', async (importOriginal) => {
    const actual = await importOriginal<typeof import('../../../infrastructure/api')>()
    const { vi: hoisted } = await import('vitest')
    class ScriptedChatSocket {
        handlers: ScriptedSocket['handlers']
        sendChat = hoisted.fn()
        sendTts = hoisted.fn()
        cancel = hoisted.fn()
        close = hoisted.fn()
        constructor(_sessionId: number, _workspaceId: string, handlers: ScriptedSocket['handlers']) {
            this.handlers = handlers
            sockets.list.push(this)
        }
        connect() { this.handlers.onStatusChange?.('open') }
    }
    return { ...actual, ChatSocket: ScriptedChatSocket }
})

vi.mock('../../../infrastructure/api/useAuthenticatedMediaUrl', () => ({
    useAuthenticatedMediaUrl: (url?: string | null) => ({ src: url ?? undefined, loading: false, error: null }),
}))

vi.mock('../../../app/hooks', () => ({
    useAuth: () => ({ isAuthenticated: true, openLoginModal: vi.fn(), token: 'token' }),
    useData: () => ({ lorebooks: [] }),
}))

vi.mock('@/app/hooks/usePageFocus', () => ({
    usePageFocus: () => true,
    isPageFocused: () => true,
    usePageVisible: () => true,
    isPageVisible: () => true,
}))

const USER_ROW: StoredConversationMessage = {
    message_id: 100, turn_id: 'turn-1', sequence_no: 1, role: 'user', status: 'completed', content: 'Open the door',
    metadata: {}, created_at: '2026-12-11T00:00:00', updated_at: '2026-12-11T00:00:00', completed_at: '2026-12-11T00:00:00',
}

function endedRow(overrides: Partial<StoredConversationMessage> & { metadata: Record<string, unknown> }): StoredConversationMessage {
    return {
        message_id: 101, turn_id: 'turn-1', sequence_no: 2, role: 'assistant', status: 'failed', content: '',
        created_at: '2026-12-11T00:00:01', updated_at: '2026-12-11T00:00:02', completed_at: '2026-12-11T00:00:02',
        image_generations: [], ...overrides,
    }
}

const flush = () => act(async () => { for (let i = 0; i < 12; i++) await Promise.resolve() })
const socket = () => sockets.list[sockets.list.length - 1]
const frame = (value: Record<string, unknown>) => act(() => { socket().handlers.onMessage(value) })

let workspace: WorkspaceTestState

function renderPanel(config: ChatSessionConfig, seed: TurnEntry[] = []) {
    function Harness() {
        const [turns, setTurns] = useState<TurnEntry[]>(seed)
        return <InteractionCenterPanel sessionId={7} turns={turns} setTurns={setTurns} config={config} />
    }
    return render(<WorkspaceTestProvider state={workspace}><Harness /></WorkspaceTestProvider>)
}

/** Send a message and let the hook put its frame on the socket; returns the request id. */
async function send(text: string): Promise<string> {
    fireEvent.change(screen.getByLabelText('Message'), { target: { value: text } })
    fireEvent.click(screen.getByLabelText('Send message'))
    await flush()
    const call = socket().sendChat.mock.calls[socket().sendChat.mock.calls.length - 1]
    expect(call?.[0]).toBe(text)
    return call[1] as string
}

/** The turn opens and the reader sees the first words of the reply. */
function streamOpening(requestId: string, json: string) {
    const ids = { request_id: requestId, turn_id: 'turn-1', user_message_id: 100, assistant_message_id: 101 }
    frame({ type: 'turn_started', ...ids })
    frame({ type: 'delta', content: json, request_id: requestId, turn_id: 'turn-1' })
    return ids
}

function expectOnlyCopyAndDelete(reply: HTMLElement) {
    expect(within(reply).getByRole('button', { name: 'Copy message' })).toBeInTheDocument()
    expect(within(reply).getByRole('button', { name: 'Delete message' })).toBeInTheDocument()
    // Edit, regenerate, narration and scene images need a completed reply on the server.
    expect(within(reply).queryByRole('button', { name: 'Edit message' })).toBeNull()
    expect(within(reply).queryByRole('button', { name: 'Regenerate' })).toBeNull()
    expect(within(reply).queryByRole('button', { name: 'Play narration' })).toBeNull()
    expect(within(reply).queryByTestId('chat-turn-images')).toBeNull()
}

beforeEach(() => {
    vi.restoreAllMocks()
    localStorage.clear()
    setAllTestFeatureFlags(true)
    sockets.list.length = 0
    llmIntents.clear()
    chatModels.clear()
    workspace = createWorkspaceTestState({ api: apiService })
    vi.spyOn(apiService, 'listLorebookAttachments').mockResolvedValue([])
    vi.spyOn(apiService, 'getVoiceCapabilities').mockRejectedValue(new Error('offline'))
    vi.spyOn(apiService, 'getImageProfiles').mockResolvedValue(rootList)
    Object.defineProperty(HTMLElement.prototype, 'scrollIntoView', { configurable: true, value: vi.fn() })
})

afterEach(() => {
    vi.unstubAllEnvs()
})

describe('a reply that ends early over the chat socket', () => {
    function liveConfig() {
        const config = adventureChatConfig({ workspaceId: TEST_WORKSPACE_ID, api: apiService })
        return { ...config, loadTurns: vi.fn(async () => [] as TurnEntry[]) }
    }

    it('keeps the text the reader saw when the server kept it with a failed turn', async () => {
        vi.spyOn(apiService, 'reconcileChatTurn').mockImplementation(async (_basePath, _sessionId, requestId) => ({
            status: 'failed', request_id: requestId, execution_id: '44444444-4444-4444-8444-444444444444', recovery_required: false }))
        renderPanel(liveConfig())
        await flush()
        const requestId = await send('Open the door')
        const ids = streamOpening(requestId, '{"segments":[{"kind":"narrator","content":"The gate creaks')
        frame({ type: 'error', category: 'upstream', message: 'Chat execution failed.', code: 'PROVIDER_UNAVAILABLE', partial: true, ...ids })
        await flush()

        const reply = screen.getByTestId('partial-reply')
        expect(within(reply).getByText('The gate creaks')).toBeInTheDocument()
        expect(within(reply).getByText('Incomplete')).toBeInTheDocument()
        const notice = within(reply).getByRole('status')
        expect(notice).toHaveTextContent("Game Master couldn't finish this reply")
        expect(notice).toHaveTextContent("What you saw is kept here, but it isn't part of the conversation.")
        expect(within(notice).getByRole('button', { name: 'Try again' })).toBeEnabled()
        expectOnlyCopyAndDelete(reply)
        expect(screen.queryByTestId('unsaved-reply')).toBeNull()
        expect(screen.getByLabelText('Send message')).toBeInTheDocument()

        // Try again answers the same stored message with a new reply, which takes the kept text's place.
        fireEvent.click(within(notice).getByRole('button', { name: 'Try again' }))
        await flush()
        expect(socket().sendChat).toHaveBeenCalledTimes(2)
        expect(socket().sendChat.mock.calls[1].slice(0, 3)).toEqual(['Open the door', expect.any(String), 100])
        expect(socket().sendChat.mock.calls[1][1]).not.toBe(requestId)
        expect(screen.queryByTestId('partial-reply')).toBeNull()
        expect(screen.queryByText('The gate creaks')).toBeNull()
    })

    it('drops the streamed text when the server kept none, as before', async () => {
        renderPanel(liveConfig())
        await flush()
        const requestId = await send('Open the door')
        const ids = streamOpening(requestId, '{"segments":[{"kind":"narrator","content":"The gate creaks')
        frame({ type: 'error', category: 'upstream', message: 'Chat execution failed.', code: 'LLM_EXECUTION_STREAM_INCOMPLETE', ...ids })
        await flush()

        expect(screen.queryByText('The gate creaks')).toBeNull()
        expect(screen.queryByTestId('partial-reply')).toBeNull()
        expect(screen.getByTestId('unsaved-reply')).toHaveTextContent("Game Master couldn't finish this reply")
    })

    it('keeps what was shown of a stopped reply and says it was stopped', async () => {
        renderPanel(liveConfig())
        await flush()
        const requestId = await send('Open the door')
        const ids = streamOpening(requestId, '{"segments":[{"kind":"narrator","content":"The gate"},{"kind":"narrator","content":"Dust falls')
        await act(async () => { await new Promise((resolve) => requestAnimationFrame(() => resolve(null))) })
        fireEvent.click(screen.getByLabelText('Stop response'))
        expect(socket().cancel).toHaveBeenCalledTimes(1)
        frame({ type: 'done', interrupted: true, partial: true, ...ids })
        await flush()

        const reply = screen.getByTestId('partial-reply')
        expect(within(reply).getByText('The gate')).toBeInTheDocument()
        expect(within(reply).getByText('Dust falls')).toBeInTheDocument()
        expect(within(reply).getByRole('status')).toHaveTextContent('You stopped this reply')
        expect(within(reply).getByRole('button', { name: 'Try again' })).toBeInTheDocument()
        expectOnlyCopyAndDelete(reply)
        // Stopping is the reader's own act: no error is shown for it.
        expect(screen.queryByRole('alert')).toBeNull()
    })

    it('shows a stopped reply the server kept nothing of as a notice, as before', async () => {
        renderPanel(liveConfig())
        await flush()
        const requestId = await send('Open the door')
        const ids = streamOpening(requestId, '{"segments":[{"kind":"narrator","content":"The gate')
        await act(async () => { await new Promise((resolve) => requestAnimationFrame(() => resolve(null))) })
        fireEvent.click(screen.getByLabelText('Stop response'))
        frame({ type: 'done', interrupted: true, ...ids })
        await flush()

        expect(screen.queryByText('The gate')).toBeNull()
        expect(screen.getByTestId('unsaved-reply')).toHaveTextContent('You stopped this reply')
    })

    it('settles a failed reply on the text the server stored, in place, and keeps the error', async () => {
        // The history answers at once, except the read that follows the failure, which the test answers.
        const pending: Array<(value: unknown) => void> = []
        let holdNextRead = false
        const read = vi.spyOn(apiService, 'getAdventureSessionMessages').mockImplementation((() => holdNextRead
            ? new Promise((resolve) => { pending.push(resolve) })
            : Promise.resolve({ messages: [] })) as never)
        renderPanel(adventureChatConfig({ workspaceId: TEST_WORKSPACE_ID, api: apiService }))
        await flush()
        const requestId = await send('Open the door')
        const ids = streamOpening(requestId, '{"segments":[{"kind":"narrator","content":"The gate creaks')
        // This chunk reached the reader, but the server stored the reply as of the chunk before it.
        frame({ type: 'delta', content: ' open', request_id: requestId, turn_id: 'turn-1' })
        holdNextRead = true
        const readsBefore = read.mock.calls.length
        frame({ type: 'error', category: 'upstream', message: 'Chat execution failed.', code: 'CHAT_TERMINAL_INVALID', partial: true, ...ids })
        await flush()

        // Like a finished turn, the failed one re-reads the history; until it answers, what was shown stays.
        expect(read.mock.calls.length).toBe(readsBefore + 1)
        const reply = screen.getByTestId('partial-reply')
        expect(within(reply).getByText('The gate creaks open')).toBeInTheDocument()

        await act(async () => {
            for (const answer of pending) answer({ messages: [USER_ROW, endedRow({ metadata: {
                interrupted: true, partial: true, error_category: 'execution_failed', request_id: requestId,
                response_format: 'mw_json_segments_v1', response_segments: [{ kind: 'narrator', content: 'The gate creaks' }],
                response_display_text: 'The gate creaks' } })] })
        })
        await flush()

        // The same reply, updated in place to what the server kept, with the failure still explained.
        expect(screen.getByTestId('partial-reply')).toBe(reply)
        expect(within(reply).getByText('The gate creaks')).toBeInTheDocument()
        expect(within(reply).queryByText('The gate creaks open')).toBeNull()
        const notice = within(reply).getByRole('status')
        expect(notice).toHaveTextContent(llmProfilesEn.recovery.CHAT_TERMINAL_INVALID)
        expect(within(notice).getByRole('button', { name: 'Try again' })).toBeEnabled()
    })

    it.each(['CHAT_RECORD_INVALID', 'CHAT_TERMINAL_INVALID', 'LLM_EXECUTION_REFUND_INVALID'] as const)(
        'explains a turn that ended with %s instead of a generic failure', async (code) => {
            renderPanel(liveConfig())
            await flush()
            const requestId = await send('Open the door')
            const ids = streamOpening(requestId, '{"segments":[{"kind":"narrator","content":"The gate creaks')
            frame({ type: 'error', category: 'upstream', message: 'Chat execution failed.', code, ...ids })
            await flush()

            const notice = screen.getByTestId('unsaved-reply')
            expect(notice).toHaveTextContent(llmProfilesEn.recovery[code])
            expect(notice).not.toHaveTextContent('Chat execution failed.')
        })

    it('finishes a reply whose suggestions never came, without waiting or erring', async () => {
        renderPanel(liveConfig())
        await flush()
        const requestId = await send('Open the door')
        const ids = streamOpening(requestId, '{"segments":[{"kind":"narrator","content":"The gate opens."}]}')
        // The metadata call failed: the server sends no `metadata` frame and schedules no image.
        frame({ type: 'segments', responseFormat: 'mw_json_segments_v1', segments: [{ kind: 'narrator', content: 'The gate opens.' }],
            displayText: 'The gate opens.', request_id: requestId, turn_id: 'turn-1' })
        frame({ type: 'done', image_scheduled: false, ...ids })
        await flush()

        expect(screen.getByText('The gate opens.', { selector: '.sr-only' })).toBeInTheDocument()
        expect(screen.queryByLabelText('Stop response')).toBeNull()
        expect(screen.getByLabelText('Send message')).toBeInTheDocument()
        expect(screen.queryByRole('alert')).toBeNull()
        expect(screen.queryByTestId('unsaved-reply')).toBeNull()
        expect(screen.queryByTestId('partial-reply')).toBeNull()
        // No suggestions and no scene image on their way.
        expect(screen.queryByText('Suggested Actions')).toBeNull()
        expect(screen.queryByTestId('chat-turn-images')).toBeNull()
        const articles = screen.getAllByRole('article')
        const reply = articles[articles.length - 1]
        expect(within(reply).getByText('The gate opens.')).toBeInTheDocument()
        expect(within(reply).getByRole('button', { name: 'Regenerate' })).toBeInTheDocument()
        expect(within(reply).getByRole('button', { name: 'Edit message' })).toBeInTheDocument()
    })
})

describe('a reply that ended early, read back from the history', () => {
    it('shows a failed reply with the text it kept, marked incomplete, with Try again at the tail', async () => {
        const read = vi.spyOn(apiService, 'getAdventureSessionMessages').mockResolvedValue({ messages: [USER_ROW, endedRow({
            metadata: { interrupted: true, partial: true, error_category: 'execution_failed', request_id: 'turn-request',
                response_format: 'mw_json_segments_v1', response_segments: [{ kind: 'narrator', content: 'The gate creaks' }],
                response_display_text: 'The gate creaks' },
        })] } as never)
        renderPanel(adventureChatConfig({ workspaceId: TEST_WORKSPACE_ID, api: apiService }))

        const reply = await screen.findByTestId('partial-reply')
        expect(within(reply).getByText('The gate creaks')).toBeInTheDocument()
        expect(within(reply).getByText('Incomplete')).toBeInTheDocument()
        expect(within(reply).getByRole('status')).toHaveTextContent("Game Master couldn't finish this reply")
        expect(within(reply).getByRole('button', { name: 'Try again' })).toBeInTheDocument()
        expectOnlyCopyAndDelete(reply)

        // Deleting it removes the stored row; the player message waits for a reply again.
        const remove = vi.spyOn(apiService, 'deleteAdventureSessionMessage').mockResolvedValue({} as never)
        read.mockResolvedValue({ messages: [USER_ROW] } as never)
        fireEvent.click(within(reply).getByRole('button', { name: 'Delete message' }))
        fireEvent.click(within(screen.getByTestId('message-delete-popover')).getByRole('button', { name: 'Delete' }))
        await waitFor(() => expect(screen.queryByTestId('partial-reply')).toBeNull())
        expect(remove).toHaveBeenCalledExactlyOnceWith(7, 101)
        expect(screen.getByRole('button', { name: 'Generate Response' })).toBeInTheDocument()
    })

    it('keeps a stopped reply the player moved on from, with its speakers, and no retry', async () => {
        vi.spyOn(apiService, 'getCharacterChatMessages').mockResolvedValue({ messages: [USER_ROW, endedRow({
            status: 'interrupted',
            metadata: { interrupted: true, partial: true, error_category: 'cancelled', response_format: 'mw_json_segments_v1',
                response_segments: [{ kind: 'narrator', content: 'Mira turns.' },
                    { kind: 'speech', speaker_id: 'char-1', speaker_name: 'Mira', content: 'Stay close' }],
                response_display_text: 'Mira turns.\n\nMira: Stay close' },
        }), { ...USER_ROW, message_id: 102, turn_id: 'turn-2', sequence_no: 3, content: 'Where are we going?' }] } as never)
        renderPanel(characterChatConfig({ workspaceId: TEST_WORKSPACE_ID, api: apiService }, 'Mira'))

        const reply = await screen.findByTestId('partial-reply')
        expect(within(reply).getByText('Mira turns.')).toBeInTheDocument()
        expect(within(reply).getByText('Stay close')).toBeInTheDocument()
        expect(within(reply).getByRole('status')).toHaveTextContent('You stopped this reply')
        expect(within(reply).queryByRole('button', { name: 'Try again' })).toBeNull()
        expectOnlyCopyAndDelete(reply)
        expect(screen.getByText('Where are we going?')).toBeInTheDocument()
    })

    it('shows a failed reply without kept text as the notice, as before', async () => {
        vi.spyOn(apiService, 'getAdventureSessionMessages').mockResolvedValue({ messages: [USER_ROW, endedRow({
            metadata: { interrupted: true, partial: false, error_category: 'execution_failed' },
        })] } as never)
        renderPanel(adventureChatConfig({ workspaceId: TEST_WORKSPACE_ID, api: apiService }))

        expect(await screen.findByTestId('unsaved-reply')).toHaveTextContent("Game Master couldn't finish this reply")
        expect(screen.queryByTestId('partial-reply')).toBeNull()
    })

    it('shows a completed reply whose suggestions are missing as a finished reply', async () => {
        vi.spyOn(apiService, 'getAdventureSessionMessages').mockResolvedValue({ messages: [USER_ROW, endedRow({
            status: 'completed', content: '{"segments":[{"kind":"narrator","content":"The gate opens."}]}',
            metadata: { response_format: 'mw_json_segments_v1', response_segments: [{ kind: 'narrator', content: 'The gate opens.' }],
                response_display_text: 'The gate opens.', response_segments_status: 'completed', turn_metadata_status: 'missing' },
        })] } as never)
        renderPanel(adventureChatConfig({ workspaceId: TEST_WORKSPACE_ID, api: apiService }))

        expect(await screen.findByText('The gate opens.')).toBeInTheDocument()
        await waitFor(() => expect(screen.getByRole('button', { name: 'Regenerate' })).toBeInTheDocument())
        expect(screen.queryByText('Suggested Actions')).toBeNull()
        expect(screen.queryByTestId('partial-reply')).toBeNull()
        expect(screen.queryByTestId('unsaved-reply')).toBeNull()
        expect(screen.queryByRole('alert')).toBeNull()
        expect(screen.queryByTestId('chat-turn-images')).toBeNull()
    })
})
