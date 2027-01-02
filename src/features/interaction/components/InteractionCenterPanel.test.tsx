import * as account from '@/features/credits/context'
import { creditFixture } from '@/features/credits/credit.fixtures'
import { beforeEach as beforeEachGrantedFeatures } from 'vitest'
import { setAllTestFeatureFlags as grantFixtureFeatures } from '@/shared/hooks/testing/featureFlagTestUtils'
beforeEachGrantedFeatures(() => {
    localStorage.clear()
    grantFixtureFeatures(true)
})
import { setTestFeatureFlags } from '@/shared/hooks/testing/featureFlagTestUtils'
import { useEffect, useState } from 'react'
import { act, fireEvent, render, screen, waitFor, within } from '@testing-library/react'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import type { ChatSpeakerRosterEntry, TurnEntry } from '../../../shared'
import type { ChatSessionConfig } from '../chatSessionConfig'
import { ApiError, apiService } from '../../../infrastructure/api'
import { parseAiContext } from '@/infrastructure/api/aiContext'
import { authSession } from '@/infrastructure/api/authSession'
import { chatModels } from '@/shared/ai/chatModels'
import memberWire from '@/test/fixtures/aiContext.member.json'
import {
    createWorkspaceTestState,
    OTHER_WORKSPACE_ID,
    TEST_WORKSPACE_ID,
    testWorkspace,
    WorkspaceTestProvider,
    type WorkspaceTestState,
} from '@/shared/hooks/testing/workspaceTestUtils'
import { toVoiceCapabilities } from '@/shared/voice/voiceCapabilities'
import { gptProfile, kreaProfile, rootList } from '@/features/imageProfiles/imageProfileFixtures'
import { mediaQuote } from '@/test/fixtures/mediaQuote'
import { InteractionCenterPanel } from './InteractionCenterPanel'
import { SessionPersonaError } from '@/utils/characterRoles'

vi.mock('../../../infrastructure/api/useAuthenticatedMediaUrl', () => ({
    useAuthenticatedMediaUrl: (url?: string | null) => ({ src: url ?? undefined, loading: false, error: null }),
}))

const hookMocks = vi.hoisted(() => ({
    useAdventureChatSocket: vi.fn(),
    pageFocused: true,
    // Scene images poll while the page is visible, focused or not.
    pageVisible: true,
}))

vi.mock('../../../app/hooks', () => ({
    useAuth: () => ({
        isAuthenticated: true,
        openLoginModal: vi.fn(),
        token: 'token',
    }),
    useData: () => ({ lorebooks: [] }),
}))

vi.mock('../hooks/useAdventureChatSocket', () => ({
    useAdventureChatSocket: hookMocks.useAdventureChatSocket,
}))

vi.mock('@/app/hooks/usePageFocus', () => ({
    usePageFocus: () => hookMocks.pageFocused,
    isPageFocused: () => hookMocks.pageFocused,
    usePageVisible: () => hookMocks.pageVisible,
    isPageVisible: () => hookMocks.pageVisible,
}))

afterEach(() => vi.unstubAllEnvs())

const initialTurns: TurnEntry[] = [
    { id: '100', type: 'user', content: 'Open the door', timestamp: '2026-06-04T00:00:00' },
    { id: '101', type: 'ai', content: 'The door opens.', timestamp: '2026-06-04T00:00:01', assistantMessageId: 101, turnId: 'turn-1' },
]

// With no approved image price the client explicitly opts out of a paid default.
function textOnlyTurn(content: string, existing?: number) {
    return [content, expect.any(String), existing, undefined, false, { generate: false }] as const
}

function makeConfig(overrides: Partial<ChatSessionConfig> = {}): ChatSessionConfig {
    return {
        kind: 'adventure',
        basePath: 'adventure-sessions',
        workspaceId: TEST_WORKSPACE_ID,
        api: apiService,
        loadTurns: vi.fn(async () => []),
        updateMessage: vi.fn(async () => initialTurns),
        deleteMessage: vi.fn(async (_sessionId, messageId) => initialTurns.filter((turn) => turn.id !== String(messageId))),
        selectReply: vi.fn(async () => initialTurns),
        clearMessages: vi.fn(async () => []),
        aiLabel: 'Game Master',
        showForwardOptions: true,
        showImages: true,
        autoNarrateKeyPrefix: 'test:autonarrate:',
        copy: {
            emptyTitle: 'No turns',
            emptyBody: 'Start writing.',
            emptyHint: 'Begin.',
            waitingTitle: 'Waiting',
            waitingHint: 'Generate.',
            placeholder: 'What next?',
            loadingHint: 'Loading.',
            resetConfirm: 'Clear messages?',
        },
        ...overrides,
    }
}

let workspace: WorkspaceTestState

function renderPanel(config: ChatSessionConfig, seed: TurnEntry[] = initialTurns, sessionId = 7, speakerRoster?: ChatSpeakerRosterEntry[], observe?: (turns: TurnEntry[]) => void, ensureSession?: () => Promise<number>) {
    function Harness() {
        const [turns, setTurns] = useState<TurnEntry[]>(seed)
        useEffect(() => { observe?.(turns) }, [turns])
        return <InteractionCenterPanel sessionId={sessionId} ensureSession={ensureSession} turns={turns} setTurns={setTurns} config={config} speakerRoster={speakerRoster} />
    }

    const view = render(<WorkspaceTestProvider state={workspace}><Harness /></WorkspaceTestProvider>)
    return {
        ...view,
        /** Re-render after `workspace.switchTo(...)`. */
        rerenderWorkspace: () => view.rerender(<WorkspaceTestProvider state={workspace}><Harness /></WorkspaceTestProvider>),
    }
}

describe('InteractionCenterPanel message deletion', () => {
    beforeEach(() => {
        vi.restoreAllMocks()
        workspace = createWorkspaceTestState({ api: apiService })
        hookMocks.pageFocused = true
        hookMocks.pageVisible = true
        // The session-lore hook lists attachments on mount; keep it empty + offline-safe.
        vi.spyOn(apiService, 'listLorebookAttachments').mockResolvedValue([])
        // Narration availability reads the capabilities; offline reads fail open.
        vi.spyOn(apiService, 'getVoiceCapabilities').mockRejectedValue(new Error('offline'))
        // The composer's image control lists the image profiles.
        vi.spyOn(apiService, 'getImageProfiles').mockResolvedValue(rootList)
        vi.spyOn(apiService, 'quoteMedia').mockImplementation(async request => mediaQuote(request))
        // The models a chat keeps for itself live in a store shared by the tab: each test starts with none.
        chatModels.clear()
        vi.spyOn(apiService, 'setChatImageSelection').mockImplementation(async (_basePath, _sessionId, profileId) => ({ llm_profile_id: null, image_profile_id: profileId }))
        vi.spyOn(apiService, 'setChatLlmSelection').mockImplementation(async (_basePath, _sessionId, profileId) => ({ llm_profile_id: profileId, image_profile_id: null }))
        // A plain failed turn is spent on the server, so Retry starts a new request.
        vi.spyOn(apiService, 'reconcileChatTurn').mockImplementation(async (_basePath, _sessionId, requestId) => {
            const send = hookMocks.useAdventureChatSocket.mock.results[hookMocks.useAdventureChatSocket.mock.results.length - 1]?.value.sendChat
            const command = send?.mock.calls.find((call: unknown[]) => call[1] === requestId)
            return { status: 'failed', request_id: requestId, execution_id: '44444444-4444-4444-8444-444444444444', recovery_required: true,
                dispatch: { content: command?.[0] ?? 'Open the door', existing_user_message_id: command?.[2] ?? null, llm: { selection: { mode: 'inherit' } } } }
        })
        hookMocks.useAdventureChatSocket.mockReturnValue({
            status: 'open',
            sendChat: vi.fn(),
            sendTts: vi.fn(),
            cancel: vi.fn(),
        })
        Object.defineProperty(HTMLElement.prototype, 'scrollIntoView', {
            configurable: true,
            value: vi.fn(),
        })
    })

    afterEach(() => {
        vi.useRealTimers()
        vi.unstubAllEnvs()
    })

    it('uses the adventure history already loaded on entry and refreshes it on reconnect', async () => {
        const loadTurns = vi.fn(async () => [...initialTurns, {
            id: '102', type: 'user' as const, content: 'Step outside', timestamp: '2026-06-04T00:00:02',
        }])
        const config = makeConfig({ loadTurns })
        function Adventure() {
            const [turns, setTurns] = useState(initialTurns)
            return <WorkspaceTestProvider state={workspace}>
                <InteractionCenterPanel sessionId={7} initialHistoryLoaded turns={turns} setTurns={setTurns} config={config} />
            </WorkspaceTestProvider>
        }
        const socket = { status: 'connecting', sendChat: vi.fn(), sendTts: vi.fn(), cancel: vi.fn() }
        hookMocks.useAdventureChatSocket.mockReturnValue(socket)
        const panel = render(<Adventure />)
        const connection = (status: string) => {
            hookMocks.useAdventureChatSocket.mockReturnValue({ ...socket, status })
            panel.rerender(<Adventure />)
        }
        connection('open')
        expect(screen.getByText('Open the door')).toBeVisible()
        expect(loadTurns).not.toHaveBeenCalled()
        connection('closed')
        connection('open')
        expect(await screen.findByText('Step outside')).toBeVisible()
        expect(loadTurns).toHaveBeenCalledExactlyOnceWith(7)
        expect(socket.sendChat).not.toHaveBeenCalled()
    })

    it('keeps a draft disconnected and ignores whitespace without creating a session', () => {
        const ensureSession = vi.fn(async () => 19)
        const config = makeConfig()
        renderPanel(config, [], Number.NaN, undefined, undefined, ensureSession)
        expect(hookMocks.useAdventureChatSocket).toHaveBeenLastCalledWith(null, expect.any(Object), 'token', 'adventure-sessions', undefined, TEST_WORKSPACE_ID, undefined)
        fireEvent.change(screen.getByPlaceholderText('What next?'), { target: { value: '  ' } })
        fireEvent.click(screen.getByLabelText('Send message'))
        expect(ensureSession).not.toHaveBeenCalled()
        expect(config.loadTurns).not.toHaveBeenCalled()
        expect(apiService.listLorebookAttachments).not.toHaveBeenCalled()
    })

    it('lets a player edit a sample greeting without a session or a send', () => {
        const ensureSession = vi.fn(async () => 19)
        const sendChat = vi.fn()
        hookMocks.useAdventureChatSocket.mockReturnValue({ status: 'closed', sendChat, sendTts: vi.fn(), cancel: vi.fn() })
        const config = makeConfig({ kind: 'character', basePath: 'character-chats', aiLabel: 'Iria' })
        renderPanel(config, [], Number.NaN, undefined, undefined, ensureSession)
        expect(screen.getByText(/Sending saves the chat/)).toBeVisible()
        fireEvent.click(screen.getByRole('button', { name: 'Insert a sample greeting' }))
        const composer = screen.getByPlaceholderText('What next?')
        expect(composer).toHaveFocus()
        expect(composer).toHaveValue('Hello, I think we’ve met before. Do you remember me?')
        fireEvent.change(composer, { target: { value: 'I have a map.' } })
        expect(screen.queryByRole('button', { name: 'Insert a sample greeting' })).toBeNull()
        expect(ensureSession).not.toHaveBeenCalled()
        expect(sendChat).not.toHaveBeenCalled()
    })

    it('creates the draft on Send and sends the first message exactly once on its new socket', async () => {
        let finish!: (id: number) => void
        const ensureSession = vi.fn(() => new Promise<number>((resolve) => { finish = resolve }))
        const sendChat = vi.fn()
        hookMocks.useAdventureChatSocket.mockReturnValue({ status: 'closed', sendChat, sendTts: vi.fn(), cancel: vi.fn() })
        renderPanel(makeConfig(), [], Number.NaN, undefined, undefined, ensureSession)
        fireEvent.change(screen.getByPlaceholderText('What next?'), { target: { value: 'Hello Lyra' } })
        fireEvent.click(screen.getByLabelText('Send message'))
        expect(ensureSession).toHaveBeenCalledTimes(1)
        expect(sendChat).not.toHaveBeenCalled()
        await act(async () => { finish(19) })
        expect(hookMocks.useAdventureChatSocket).toHaveBeenLastCalledWith(19, expect.any(Object), 'token', 'adventure-sessions', undefined, TEST_WORKSPACE_ID, undefined)
        expect(sendChat).toHaveBeenCalledExactlyOnceWith(...textOnlyTurn('Hello Lyra'))
        expect(screen.getByText('Hello Lyra')).toBeInTheDocument()
    })

    it('preserves the first message when creation fails and retries from the composer', async () => {
        const ensureSession = vi.fn().mockRejectedValueOnce(new Error('offline')).mockResolvedValueOnce(19)
        const sendChat = vi.fn()
        hookMocks.useAdventureChatSocket.mockReturnValue({ status: 'closed', sendChat, sendTts: vi.fn(), cancel: vi.fn() })
        renderPanel(makeConfig(), [], Number.NaN, undefined, undefined, ensureSession)
        fireEvent.change(screen.getByPlaceholderText('What next?'), { target: { value: 'Hello Lyra' } })
        await act(async () => { fireEvent.click(screen.getByLabelText('Send message')) })
        expect(screen.getByPlaceholderText('What next?')).toHaveValue('Hello Lyra')
        expect(sendChat).not.toHaveBeenCalled()
        await act(async () => { fireEvent.click(screen.getByLabelText('Send message')) })
        expect(sendChat).toHaveBeenCalledExactlyOnceWith(...textOnlyTurn('Hello Lyra'))
        expect(ensureSession).toHaveBeenCalledTimes(2)
    })

    it.each([
        new SessionPersonaError('invalid'),
        { status: 422, message: 'persona_id must reference a persona card' },
        { status: 404, message: 'Persona not found' },
    ])('preserves the first message and explains persona setup rejection: %j', async (error) => {
        const ensureSession = vi.fn().mockRejectedValue(error)
        const sendChat = vi.fn()
        hookMocks.useAdventureChatSocket.mockReturnValue({ status: 'closed', sendChat, sendTts: vi.fn(), cancel: vi.fn() })
        renderPanel(makeConfig(), [], Number.NaN, undefined, undefined, ensureSession)
        fireEvent.change(screen.getByPlaceholderText('What next?'), { target: { value: 'Hello Lyra' } })
        await act(async () => { fireEvent.click(screen.getByLabelText('Send message')) })
        expect(screen.getByPlaceholderText('What next?')).toHaveValue('Hello Lyra')
        expect(screen.getByText(/Choose an available persona card before starting/)).toBeInTheDocument()
        expect(sendChat).not.toHaveBeenCalled()
    })

    it('does not send a first message if the draft was left while creation was pending', async () => {
        let finish!: (id: number) => void
        const ensureSession = vi.fn(() => new Promise<number>((resolve) => { finish = resolve }))
        const sendChat = vi.fn()
        hookMocks.useAdventureChatSocket.mockReturnValue({ status: 'closed', sendChat, sendTts: vi.fn(), cancel: vi.fn() })
        const { unmount } = renderPanel(makeConfig(), [], Number.NaN, undefined, undefined, ensureSession)
        fireEvent.change(screen.getByPlaceholderText('What next?'), { target: { value: 'Hello Lyra' } })
        fireEvent.click(screen.getByLabelText('Send message'))
        unmount()
        await act(async () => { finish(19) })
        expect(sendChat).not.toHaveBeenCalled()
    })

    it('opens a compact delete popover', () => {
        const deleteMessage = vi.fn(async () => [initialTurns[1]])
        const config = makeConfig({ deleteMessage })

        renderPanel(config)
        const trigger = screen.getAllByLabelText('Delete message')[0]
        fireEvent.click(trigger)

        expect(screen.queryByRole('dialog', { name: 'Delete message' })).not.toBeInTheDocument()
        const popover = screen.getByRole('dialog', { name: 'Delete message?' })
        expect(within(popover).getByText('Delete message?')).toBeInTheDocument()

        const cancel = within(popover).getByRole('button', { name: 'Cancel' })
        expect(cancel).toHaveFocus()
        fireEvent.click(cancel)
        expect(trigger).toHaveFocus()

        expect(deleteMessage).not.toHaveBeenCalled()
        expect(screen.queryByRole('dialog', { name: 'Delete message?' })).not.toBeInTheDocument()
        expect(screen.getByText('Open the door')).toBeInTheDocument()
    })

    it('deletes stored messages through the session config and adopts the server projection', async () => {
        const deleteMessage = vi.fn(async () => [initialTurns[1]])
        const config = makeConfig({ deleteMessage })

        renderPanel(config)
        fireEvent.click(screen.getAllByLabelText('Delete message')[0])
        fireEvent.click(within(screen.getByRole('dialog', { name: 'Delete message?' })).getByRole('button', { name: 'Delete' }))

        await waitFor(() => expect(deleteMessage).toHaveBeenCalledWith(7, 100))
        expect(screen.queryByText('Open the door')).not.toBeInTheDocument()
        expect(screen.getByText('The door opens.')).toBeInTheDocument()
    })

    it('rolls back the local removal when stored delete fails', async () => {
        const deleteMessage = vi.fn(async () => {
            throw new Error('conflict')
        })
        const config = makeConfig({ deleteMessage })

        renderPanel(config)
        fireEvent.click(screen.getAllByLabelText('Delete message')[0])
        fireEvent.click(within(screen.getByRole('dialog', { name: 'Delete message?' })).getByRole('button', { name: 'Delete' }))

        expect(await screen.findByText('Failed to delete message. Please try again.')).toBeInTheDocument()
        expect(screen.getByText('Open the door')).toBeInTheDocument()
        expect(screen.getByText('The door opens.')).toBeInTheDocument()
    })

    it('clears messages through the stored clear endpoint', async () => {
        const clearMessages = vi.fn(async () => [])
        const config = makeConfig({ clearMessages })

        renderPanel(config)
        fireEvent.click(screen.getByRole('button', { name: 'Clear messages' }))

        const dialog = screen.getByRole('dialog', { name: 'Clear messages' })
        expect(within(dialog).getByText('Clear messages?')).toBeInTheDocument()
        fireEvent.click(within(dialog).getByRole('button', { name: 'Clear messages' }))

        await waitFor(() => expect(clearMessages).toHaveBeenCalledWith(7))
        expect(screen.queryByText('Open the door')).not.toBeInTheDocument()
        expect(screen.queryByText('The door opens.')).not.toBeInTheDocument()
        expect(screen.getByText('No turns')).toBeInTheDocument()
    })

    it('keeps Stop usable during filtered silence and still expires a stalled generation', async () => {
        const sendChat = vi.fn()
        hookMocks.useAdventureChatSocket.mockReturnValue({ status: 'open', sendChat, sendTts: vi.fn(), cancel: vi.fn() })
        renderPanel(makeConfig(), [])
        await act(async () => {})
        vi.useFakeTimers()
        try {
            fireEvent.change(screen.getByLabelText('Message'), { target: { value: 'Look around' } })
            fireEvent.click(screen.getByLabelText('Send message'))
            await act(async () => { await vi.advanceTimersByTimeAsync(130_001) })
            expect(screen.getByLabelText('Stop response')).toBeEnabled()
            expect(screen.queryByText(/timed out/i)).toBeNull()
            await act(async () => { await vi.advanceTimersByTimeAsync(170_000) })
            expect(screen.queryByLabelText('Stop response')).toBeNull()
            expect(screen.getByRole('button', { name: 'Try again' })).toBeInTheDocument()
        } finally { vi.useRealTimers() }
    })

    it('paints live speaker attribution from speakers + delta frames, then reconciles with authoritative segments', async () => {
        let handlers: { onSpeakers: Function; onDelta: Function; onSegments: Function; onDone: Function } | undefined
        const sendChat = vi.fn()
        hookMocks.useAdventureChatSocket.mockImplementation((_sessionId: unknown, h: never) => {
            handlers = h
            return { status: 'open', sendChat, sendTts: vi.fn(), cancel: vi.fn() }
        })

        const loadTurns = vi.fn()
            .mockResolvedValueOnce([])
            .mockResolvedValueOnce([])
            .mockResolvedValue([
                { id: '100', type: 'user', content: 'Look around', timestamp: '', turnId: 'turn-9' },
                {
                    id: '999',
                    type: 'ai',
                    content: 'Aria: Who goes there?',
                    timestamp: '',
                    assistantMessageId: 999,
                    turnId: 'turn-9',
                    segments: [{ kind: 'speech', speaker_id: 'aria', speaker_name: 'Aria', content: 'Who goes there?' }],
                },
            ])
        renderPanel(makeConfig({ loadTurns }), [])
        await waitFor(() => expect(loadTurns).toHaveBeenCalledTimes(2))

        // Start a generation so there is a streaming AI turn to paint into.
        fireEvent.change(screen.getByLabelText('Message'), { target: { value: 'Look around' } })
        fireEvent.click(screen.getByLabelText('Send message'))
        await waitFor(() => expect(sendChat).toHaveBeenCalled())

        // Roster + partial JSON → live "Aria is speaking…" with her portrait.
        act(() => {
            handlers!.onSpeakers({
                roster: [{ speaker_id: 'aria', name: 'Aria', image_url: '/portraits/aria.png', has_voice: true }],
                narrator: { name: 'Game Master', image_url: null, kind: 'narrator' },
            })
            handlers!.onDelta('{"segments":[{"kind":"speech","speaker_id":"aria","content":"Who goes')
        })

        expect(await screen.findByText('Aria is speaking…')).toBeInTheDocument()
        expect(screen.getByText('Who goes')).toBeInTheDocument()
        expect(screen.getByRole('img', { name: 'Aria' })).toHaveAttribute('src', '/portraits/aria.png')

        // Authoritative segments arrive and replace the live ones.
        act(() => {
            handlers!.onSegments({
                responseFormat: 'mw_json_segments_v1',
                segments: [{ kind: 'speech', speaker_id: 'aria', speaker_name: 'Aria', content: 'Who goes there?' }],
                displayText: 'Aria: Who goes there?',
            })
            handlers!.onDone({ interrupted: false, assistantMessageId: 999, turnId: 'turn-9' })
        })

        await waitFor(() => expect(loadTurns).toHaveBeenCalledTimes(3))
        expect(screen.getByText('Aria: Who goes there?', { selector: '.sr-only' })).toBeInTheDocument()
        // Live status line is gone once streaming ends.
        expect(screen.queryByText('Aria is speaking…')).not.toBeInTheDocument()
    })

    it('keeps structured dialog when post-done hydration returns a plain turn projection', async () => {
        let handlers: { onSpeakers: Function; onDelta: Function; onSegments: Function; onDone: Function } | undefined
        const sendChat = vi.fn()
        hookMocks.useAdventureChatSocket.mockImplementation((_sessionId: unknown, h: never) => {
            handlers = h
            return { status: 'open', sendChat, sendTts: vi.fn(), cancel: vi.fn() }
        })
        const hydratedPlainTurns: TurnEntry[] = [
            { id: '100', type: 'user', content: 'Look around', timestamp: '2026-06-04T00:00:00', turnId: 'turn-9' },
            {
                id: '999',
                type: 'ai',
                content: 'Aria: Who goes there?',
                timestamp: '2026-06-04T00:00:01',
                assistantMessageId: 999,
                turnId: 'turn-9',
            },
        ]
        const loadTurns = vi.fn()
            .mockResolvedValueOnce([])
            .mockResolvedValueOnce([])
            .mockResolvedValue(hydratedPlainTurns)
        renderPanel(makeConfig({ loadTurns }), [])
        await waitFor(() => expect(loadTurns).toHaveBeenCalledTimes(2))

        fireEvent.change(screen.getByLabelText('Message'), { target: { value: 'Look around' } })
        fireEvent.click(screen.getByLabelText('Send message'))
        await waitFor(() => expect(sendChat).toHaveBeenCalled())

        act(() => {
            handlers!.onSpeakers({
                roster: [{ speaker_id: 'aria', name: 'Aria', image_url: null, has_voice: true }],
                narrator: { name: 'Game Master', image_url: null, kind: 'narrator' },
            })
            handlers!.onSegments({
                responseFormat: 'mw_json_segments_v1',
                segments: [{ kind: 'speech', speaker_id: 'aria', speaker_name: 'Aria', content: 'Who goes there?' }],
                displayText: 'Aria: Who goes there?',
            })
            handlers!.onDone({ interrupted: false, userMessageId: 100, assistantMessageId: 999, turnId: 'turn-9' })
        })

        await waitFor(() => expect(loadTurns).toHaveBeenCalledTimes(3))
        expect(screen.getByText('Aria')).toBeInTheDocument()
        expect(screen.getByText('Who goes there?')).toBeInTheDocument()
        expect(screen.queryByText('Aria: Who goes there?', { selector: '.chat-prose *' })).not.toBeInTheDocument()
    })

    it('keeps live structured dialog after done when no authoritative segments frame arrives', async () => {
        let handlers: { onSpeakers: Function; onDelta: Function; onDone: Function } | undefined
        const sendChat = vi.fn()
        hookMocks.useAdventureChatSocket.mockImplementation((_sessionId: unknown, h: never) => {
            handlers = h
            return { status: 'open', sendChat, sendTts: vi.fn(), cancel: vi.fn() }
        })
        const hydratedPlainTurns: TurnEntry[] = [
            { id: '100', type: 'user', content: 'Look around', timestamp: '2026-06-04T00:00:00', turnId: 'turn-9' },
            {
                id: '999',
                type: 'ai',
                content: 'Aria: Who goes there?',
                timestamp: '2026-06-04T00:00:01',
                assistantMessageId: 999,
                turnId: 'turn-9',
            },
        ]
        const loadTurns = vi.fn()
            .mockResolvedValueOnce([])
            .mockResolvedValueOnce([])
            .mockResolvedValue(hydratedPlainTurns)

        renderPanel(makeConfig({ loadTurns }), [])
        await waitFor(() => expect(loadTurns).toHaveBeenCalledTimes(2))

        fireEvent.change(screen.getByLabelText('Message'), { target: { value: 'Look around' } })
        fireEvent.click(screen.getByLabelText('Send message'))
        await waitFor(() => expect(sendChat).toHaveBeenCalled())

        act(() => {
            handlers!.onSpeakers({
                roster: [{ speaker_id: 'aria', name: 'Aria', image_url: null, has_voice: true }],
                narrator: { name: 'Game Master', image_url: null, kind: 'narrator' },
            })
            handlers!.onDelta('{"segments":[{"kind":"speech","speaker_id":"aria","content":"Who goes there?')
        })

        expect(await screen.findByText('Aria is speaking…')).toBeInTheDocument()

        act(() => {
            handlers!.onDone({ interrupted: false, userMessageId: 100, assistantMessageId: 999, turnId: 'turn-9' })
        })

        await waitFor(() => expect(loadTurns).toHaveBeenCalledTimes(3))
        expect(screen.getByText('Aria')).toBeInTheDocument()
        expect(screen.getByText('Who goes there?')).toBeInTheDocument()
        expect(screen.queryByText('Aria is speaking…')).not.toBeInTheDocument()
        expect(screen.queryByText('Aria: Who goes there?', { selector: '.chat-prose *' })).not.toBeInTheDocument()
    })

    it('lets keyboard readers skip directly to their unsent draft', () => {
        renderPanel(makeConfig(), initialTurns)
        const input = screen.getByRole('textbox', { name: 'Message' })
        fireEvent.change(input, { target: { value: 'Unsure about the map' } })
        fireEvent.click(screen.getByRole('button', { name: 'Skip to message input' }))
        expect(input).toHaveFocus()
        expect(input).toHaveValue('Unsure about the map')
    })

    it('does not yank a reader who scrolled up; offers a jump pill instead', async () => {
        let handlers: { onDelta: (chunk: string) => void } | undefined
        const sendChat = vi.fn()
        hookMocks.useAdventureChatSocket.mockImplementation((_sessionId: unknown, h: never) => {
            handlers = h
            return { status: 'open', sendChat, sendTts: vi.fn(), cancel: vi.fn() }
        })
        const scrollIntoView = vi.fn()
        Object.defineProperty(HTMLElement.prototype, 'scrollIntoView', { configurable: true, value: scrollIntoView })
        renderPanel(makeConfig(), initialTurns)

        fireEvent.change(screen.getByLabelText('Message'), { target: { value: 'Look around' } })
        fireEvent.click(screen.getByLabelText('Send message'))
        await waitFor(() => expect(sendChat).toHaveBeenCalled())

        // Reader scrolls far away from the bottom mid-stream.
        const scroller = screen.getByRole('region', { name: 'Conversation history' })
        Object.defineProperty(scroller, 'scrollHeight', { configurable: true, value: 2000 })
        Object.defineProperty(scroller, 'clientHeight', { configurable: true, value: 600 })
        Object.defineProperty(scroller, 'scrollTop', { configurable: true, value: 0, writable: true })
        fireEvent.scroll(scroller)
        expect(screen.getByRole('button', { name: 'Jump to latest message' })).toBeVisible()
        expect(screen.queryByRole('button', { name: 'New messages' })).toBeNull()
        scrollIntoView.mockClear()

        act(() => {
            handlers!.onDelta(JSON.stringify({ segments: [{ kind: 'narrator', content: 'The gate creaks open…' }] }))
        })

        expect(scrollIntoView).not.toHaveBeenCalled()
        const pill = await screen.findByRole('button', { name: 'New messages' })

        fireEvent.click(pill)
        expect(scrollIntoView).toHaveBeenCalledTimes(1)
        expect(scroller).toHaveFocus()
        expect(screen.queryByRole('button', { name: 'Jump to latest message' })).toBeNull()
        expect(screen.queryByRole('button', { name: 'New messages' })).toBeNull()
    })

    it('keeps following the stream while the reader is near the bottom', async () => {
        let handlers: { onDelta: (chunk: string) => void } | undefined
        const sendChat = vi.fn()
        hookMocks.useAdventureChatSocket.mockImplementation((_sessionId: unknown, h: never) => {
            handlers = h
            return { status: 'open', sendChat, sendTts: vi.fn(), cancel: vi.fn() }
        })
        const scrollIntoView = vi.fn()
        Object.defineProperty(HTMLElement.prototype, 'scrollIntoView', { configurable: true, value: scrollIntoView })
        renderPanel(makeConfig(), initialTurns)

        fireEvent.change(screen.getByLabelText('Message'), { target: { value: 'Look around' } })
        fireEvent.click(screen.getByLabelText('Send message'))
        await waitFor(() => expect(sendChat).toHaveBeenCalled())

        const scroller = screen.getByRole('region', { name: 'Conversation history' })
        Object.defineProperty(scroller, 'scrollHeight', { configurable: true, value: 2000 })
        Object.defineProperty(scroller, 'clientHeight', { configurable: true, value: 600 })
        Object.defineProperty(scroller, 'scrollTop', { configurable: true, value: 1_380, writable: true })
        fireEvent.scroll(scroller)
        scrollIntoView.mockClear()

        act(() => {
            handlers!.onDelta(JSON.stringify({ segments: [{ kind: 'narrator', content: 'The gate creaks open…' }] }))
        })

        await waitFor(() => expect(scrollIntoView).toHaveBeenCalled())
        expect(screen.queryByRole('button', { name: 'New messages' })).toBeNull()
    })

    it('regenerates a new version of the reply and keeps the current one', async () => {
        let handlers: import('../hooks/useAdventureChatSocket').AdventureChatHandlers = {}
        const sendChat = vi.fn()
        hookMocks.useAdventureChatSocket.mockImplementation((_sessionId: unknown, h: typeof handlers) => {
            handlers = h
            return { status: 'open', sendChat, sendTts: vi.fn(), cancel: vi.fn() }
        })
        const observe = vi.fn()
        const config = makeConfig()
        renderPanel(config, initialTurns, 7, undefined, observe)
        fireEvent.click(screen.getByLabelText('Regenerate'))

        await waitFor(() => expect(sendChat).toHaveBeenCalledWith(...textOnlyTurn('Open the door', 100)))
        expect(config.deleteMessage).not.toHaveBeenCalled()
        // The new version is written in the reply's slot, as the second of two.
        expect(screen.queryByText('The door opens.')).toBeNull()
        expect(screen.getByText('Version 2 of 2')).toBeInTheDocument()
        expect(screen.getByLabelText('Next version')).toBeDisabled()
        act(() => {
            handlers.onTurnStarted?.({ type: 'turn_started', user_message_id: 100, assistant_message_id: 102, turn_id: 'turn-2' })
            handlers.onDelta?.(JSON.stringify({ segments: [{ kind: 'narrator', content: 'The door is locked.' }] }))
            handlers.onDone?.({ interrupted: false, userMessageId: 100, assistantMessageId: 102, turnId: 'turn-2' })
        })

        const latest = observe.mock.calls[observe.mock.calls.length - 1][0] as TurnEntry[]
        expect(latest.map((turn) => [turn.id, turn.metadata?.inactive_variant === true])).toEqual([
            ['100', false], ['101', true], ['102', false],
        ])
        // (The live region repeats the finished text, so read the transcript itself.)
        const articles = document.querySelectorAll('article')
        expect(articles).toHaveLength(2)
        expect(articles[1]).toHaveTextContent('The door is locked.')
        expect(screen.queryByText('The door opens.')).toBeNull()
        expect(screen.getByLabelText('Previous version')).toBeEnabled()
    })

    it('switches the shown version through the server', async () => {
        const versions: TurnEntry[] = [
            initialTurns[0],
            { ...initialTurns[1], metadata: { inactive_variant: true } },
            { id: '102', type: 'ai', content: 'The door is locked.', timestamp: '', assistantMessageId: 102, turnId: 'turn-2' },
        ]
        const selectReply = vi.fn(async () => [versions[0], { ...versions[1], metadata: {} }, { ...versions[2], metadata: { inactive_variant: true } }])
        const config = makeConfig({ selectReply })
        renderPanel(config, versions)
        expect(screen.getByText('The door is locked.')).toBeInTheDocument()
        expect(screen.queryByText('The door opens.')).toBeNull()
        expect(screen.getByText('Version 2 of 2')).toBeInTheDocument()

        const previous = screen.getByLabelText('Previous version')
        previous.focus()
        fireEvent.click(previous)
        // Optimistic: the earlier version shows at once, in the same slot.
        expect(screen.getByText('The door opens.')).toBeInTheDocument()
        expect(screen.getByText('Version 1 of 2')).toBeInTheDocument()
        expect(document.activeElement).toBe(previous)
        await waitFor(() => expect(selectReply).toHaveBeenCalledWith(7, 101))
        expect(screen.queryByText('The door is locked.')).toBeNull()
        expect(screen.getAllByLabelText('Regenerate')).toHaveLength(1)
    })

    it('rolls back a version switch the server rejects', async () => {
        const versions: TurnEntry[] = [
            initialTurns[0],
            { ...initialTurns[1], metadata: { inactive_variant: true } },
            { id: '102', type: 'ai', content: 'The door is locked.', timestamp: '', assistantMessageId: 102, turnId: 'turn-2' },
        ]
        const config = makeConfig({ selectReply: vi.fn(async () => { throw new Error('conflict') }) })
        renderPanel(config, versions)
        fireEvent.click(screen.getByLabelText('Previous version'))

        expect(await screen.findByText("Couldn't switch to that version. Please try again.")).toBeInTheDocument()
        expect(screen.getByText('The door is locked.')).toBeInTheDocument()
        expect(screen.getByText('Version 2 of 2')).toBeInTheDocument()
    })

    it('shows no version switcher on older exchanges', () => {
        renderPanel(makeConfig(), [
            initialTurns[0],
            { ...initialTurns[1], metadata: { inactive_variant: true } },
            { id: '102', type: 'ai', content: 'The door is locked.', timestamp: '', assistantMessageId: 102 },
            { id: '103', type: 'user', content: 'Knock', timestamp: '' },
            { id: '104', type: 'ai', content: 'Nobody answers.', timestamp: '', assistantMessageId: 104 },
        ])
        // The earlier exchange shows only the version the conversation continued from.
        expect(screen.getByText('The door is locked.')).toBeInTheDocument()
        expect(screen.queryByText('The door opens.')).toBeNull()
        expect(screen.queryByLabelText('Previous version')).toBeNull()
    })

    it('offers regenerate only on the latest reply', () => {
        renderPanel(makeConfig(), [
            ...initialTurns,
            { id: '102', type: 'user', content: 'Step inside', timestamp: '' },
            { id: '103', type: 'ai', content: 'The hall is dark.', timestamp: '', assistantMessageId: 103 },
        ])
        expect(screen.getAllByLabelText('Regenerate')).toHaveLength(1)
    })

    it('hides failed attempts and keeps every stored reply when regenerating', async () => {
        const sendChat = vi.fn()
        hookMocks.useAdventureChatSocket.mockReturnValue({ status: 'open', sendChat, sendTts: vi.fn(), cancel: vi.fn() })
        const seed: TurnEntry[] = [
            initialTurns[0],
            { id: '150', type: 'ai', content: '', timestamp: '', assistantMessageId: 150,
                metadata: { interrupted: true, error_category: 'execution_failed', request_id: 'first' } },
            { ...initialTurns[1], id: '151', assistantMessageId: 151 },
        ]
        const config = makeConfig({ loadTurns: vi.fn(async () => seed) })
        renderPanel(config, seed)
        expect(screen.queryByTestId('unsaved-reply')).toBeNull()
        expect(document.querySelectorAll('article')).toHaveLength(2)

        fireEvent.click(screen.getByLabelText('Regenerate'))
        // The server answers the stored player message again; nothing is deleted.
        await waitFor(() => expect(sendChat).toHaveBeenCalledWith(...textOnlyTurn('Open the door', 100)))
        expect(config.deleteMessage).not.toHaveBeenCalled()
    })

    it.each(['adventure', 'character'] as const)('keeps one stored user message after a failed %s turn, retry, and reload', async (kind) => {
        let handlers: import('../hooks/useAdventureChatSocket').AdventureChatHandlers = {}
        let stored: TurnEntry[] = []
        let nextId = 100
        const sendChat = vi.fn((content: string, requestId: string, existingUserMessageId?: number) => {
            const user = stored.find((turn) => turn.id === String(existingUserMessageId)) ?? {
                id: String(nextId++), type: 'user' as const, content, timestamp: '',
            }
            if (!stored.includes(user)) stored.push(user)
            const assistant: TurnEntry = {
                id: String(nextId++), type: 'ai', content: '', timestamp: '', isStreaming: true,
            }
            stored.push(assistant)
            assistant.assistantMessageId = Number(assistant.id)
            assistant.turnId = `turn-${assistant.id}`
            handlers.onTurnStarted?.({
                type: 'turn_started', request_id: requestId, user_message_id: Number(user.id),
                assistant_message_id: Number(assistant.id), turn_id: assistant.turnId,
            })
        })
        hookMocks.useAdventureChatSocket.mockImplementation((_sessionId: unknown, h: typeof handlers) => {
            handlers = h
            return { status: 'open', sendChat, sendTts: vi.fn(), cancel: vi.fn() }
        })
        const config = makeConfig({
            kind, basePath: kind === 'character' ? 'character-chats' : 'adventure-sessions',
            loadTurns: vi.fn(async () => stored.map((turn) => ({ ...turn }))),
            deleteMessage: vi.fn(async (_sessionId, messageId) => {
                stored = stored.filter((turn) => turn.id !== String(messageId))
                return [...stored]
            }),
        })
        const view = renderPanel(config, [])
        await waitFor(() => expect(config.loadTurns).toHaveBeenCalledTimes(2))
        fireEvent.change(screen.getByLabelText('Message'), { target: { value: 'Open the door' } })
        fireEvent.click(screen.getByLabelText('Send message'))
        act(() => {
            // The reply failed before anything was shown: the server keeps no text of it, outside the model's context.
            Object.assign(stored[1], { isStreaming: false, metadata: { interrupted: true, error_category: 'execution_failed' } })
            handlers.onError?.('Generation failed', {})
        })
        fireEvent.click(screen.getByRole('button', { name: 'Try again' }))
        await waitFor(() => expect(sendChat).toHaveBeenCalledTimes(2))
        // The failed attempt stays stored, outside the context, and is not shown.
        expect(config.deleteMessage).not.toHaveBeenCalled()
        expect(sendChat).toHaveBeenLastCalledWith(...textOnlyTurn('Open the door', 100))
        act(() => {
            const assistant = stored[stored.length - 1]
            assistant.content = 'The door opens.'
            assistant.isStreaming = false
            handlers.onDelta?.(JSON.stringify({ segments: [{ kind: 'narrator', content: assistant.content }] }))
            handlers.onDone?.({
                interrupted: false, userMessageId: 100,
                assistantMessageId: Number(assistant.id), turnId: assistant.turnId,
            })
        })
        // Mount + connection, the pre-regenerate sync, then post-done reconciliation.
        await waitFor(() => expect(config.loadTurns).toHaveBeenCalledTimes(4))
        view.unmount()
        renderPanel(config, stored.map((turn) => ({ ...turn })))
        await waitFor(() => expect(config.loadTurns).toHaveBeenCalledTimes(6))
        expect(screen.getAllByText('Open the door')).toHaveLength(1)
        expect(screen.getByText('The door opens.')).toBeInTheDocument()
        expect(screen.queryByTestId('unsaved-reply')).toBeNull()
        expect(stored.map((turn) => [turn.type, turn.id])).toEqual([['user', '100'], ['ai', '101'], ['ai', '102']])
    })

    it('keeps the reply and skips generation when the conversation cannot be read first', async () => {
        const sendChat = vi.fn()
        hookMocks.useAdventureChatSocket.mockReturnValue({ status: 'open', sendChat, sendTts: vi.fn(), cancel: vi.fn() })
        const config = makeConfig({ loadTurns: vi.fn(async () => { throw new Error('offline') }) })

        renderPanel(config)
        fireEvent.click(screen.getByLabelText('Regenerate'))

        expect(await screen.findByText('Could not write another reply. Please try again.')).toBeInTheDocument()
        expect(sendChat).not.toHaveBeenCalled()
        expect(screen.getByText('The door opens.')).toBeInTheDocument()
    })

    it.each([true, false])('keeps the reply when a regeneration fails and tries again as another version (acknowledged: %s)', async (acknowledged) => {
        let handlers: import('../hooks/useAdventureChatSocket').AdventureChatHandlers = {}
        const sendChat = vi.fn()
        hookMocks.useAdventureChatSocket.mockImplementation((_sessionId: unknown, h: typeof handlers) => {
            handlers = h
            return { status: 'open', sendChat, sendTts: vi.fn(), cancel: vi.fn() }
        })
        const config = makeConfig()
        renderPanel(config)
        fireEvent.click(screen.getByLabelText('Regenerate'))
        await waitFor(() => expect(sendChat).toHaveBeenCalledOnce())
        act(() => {
            if (acknowledged) handlers.onTurnStarted?.({
                type: 'turn_started', user_message_id: 100, assistant_message_id: 201, turn_id: 'retry-turn',
            })
            handlers.onError?.('Generation failed', {})
        })
        // A failed version changes nothing: the current reply is still the one in context.
        expect(screen.getByText('The door opens.')).toBeInTheDocument()
        expect(screen.queryByText('Version 1 of 1')).toBeNull()
        expect(screen.getByTestId('unsaved-reply')).toHaveTextContent("Game Master couldn't finish this reply")
        fireEvent.click(screen.getByRole('button', { name: 'Try again' }))
        await waitFor(() => expect(sendChat).toHaveBeenCalledTimes(2))
        expect(config.deleteMessage).not.toHaveBeenCalled()
        expect(sendChat).toHaveBeenLastCalledWith(...textOnlyTurn('Open the door', 100))
        expect(sendChat.mock.calls[1][1]).not.toBe(sendChat.mock.calls[0][1])
    })

    it('reuses a trailing stored user message when requesting its missing reply', async () => {
        const sendChat = vi.fn()
        hookMocks.useAdventureChatSocket.mockReturnValue({ status: 'open', sendChat, sendTts: vi.fn(), cancel: vi.fn() })
        renderPanel(makeConfig(), [initialTurns[0]])
        fireEvent.click(screen.getByRole('button', { name: 'Generate Response' }))
        await waitFor(() => expect(sendChat).toHaveBeenCalledWith(...textOnlyTurn('Open the door', 100)))
    })

    it('treats an intentionally repeated user message as new input', async () => {
        const sendChat = vi.fn()
        hookMocks.useAdventureChatSocket.mockReturnValue({ status: 'open', sendChat, sendTts: vi.fn(), cancel: vi.fn() })
        renderPanel(makeConfig())
        fireEvent.change(screen.getByLabelText('Message'), { target: { value: 'Open the door' } })
        fireEvent.click(screen.getByLabelText('Send message'))
        await waitFor(() => expect(sendChat).toHaveBeenCalledWith(...textOnlyTurn('Open the door')))
    })

    it('keeps speaker portraits when post-done hydration returns segments without image_url', async () => {
        let handlers: { onSpeakers: Function; onSegments: Function; onDone: Function } | undefined
        const sendChat = vi.fn()
        hookMocks.useAdventureChatSocket.mockImplementation((_sessionId: unknown, h: never) => {
            handlers = h
            return { status: 'open', sendChat, sendTts: vi.fn(), cancel: vi.fn() }
        })
        // The persisted projection strips image_url from segments — only the
        // roster (seed or live frame) knows the portraits.
        const hydratedTurns: TurnEntry[] = [
            { id: '100', type: 'user', content: 'Look around', timestamp: '2026-06-04T00:00:00', turnId: 'turn-9' },
            {
                id: '999',
                type: 'ai',
                content: 'Aria: Who goes there?',
                timestamp: '2026-06-04T00:00:01',
                assistantMessageId: 999,
                turnId: 'turn-9',
                segments: [{ kind: 'speech', speaker_id: 'aria', speaker_name: 'Aria', content: 'Who goes there?' }],
            } as TurnEntry,
        ]
        const loadTurns = vi.fn()
            .mockResolvedValueOnce([])
            .mockResolvedValueOnce([])
            .mockResolvedValue(hydratedTurns)

        renderPanel(makeConfig({ loadTurns }), [], 7, [
            { speaker_id: 'aria', name: 'Aria', image_url: '/portraits/aria.png', has_voice: true },
        ])
        await waitFor(() => expect(loadTurns).toHaveBeenCalledTimes(2))

        fireEvent.change(screen.getByLabelText('Message'), { target: { value: 'Look around' } })
        fireEvent.click(screen.getByLabelText('Send message'))
        await waitFor(() => expect(sendChat).toHaveBeenCalled())

        act(() => {
            handlers!.onSpeakers({
                roster: [{ speaker_id: 'aria', name: 'Aria', image_url: '/portraits/aria.png', has_voice: true }],
                narrator: { name: 'Game Master', image_url: null, kind: 'narrator' },
            })
            handlers!.onSegments({
                responseFormat: 'mw_json_segments_v1',
                segments: [{ kind: 'speech', speaker_id: 'aria', speaker_name: 'Aria', content: 'Who goes there?' }],
                displayText: 'Aria: Who goes there?',
            })
            handlers!.onDone({ interrupted: false, userMessageId: 100, assistantMessageId: 999, turnId: 'turn-9' })
        })

        await waitFor(() => expect(loadTurns).toHaveBeenCalledTimes(3))
        expect(screen.getByText('Who goes there?')).toBeInTheDocument()
        expect(screen.getByRole('img', { name: 'Aria' })).toHaveAttribute('src', '/portraits/aria.png')
    })

    it('resolves speaker portraits for hydrated turns at mount (reload)', () => {
        const seed: TurnEntry[] = [
            { id: '100', type: 'user', content: 'Hello', timestamp: '2026-06-04T00:00:00', turnId: 'turn-1' },
            {
                id: '101',
                type: 'ai',
                content: 'Aria: Well met.',
                timestamp: '2026-06-04T00:00:01',
                assistantMessageId: 101,
                turnId: 'turn-1',
                segments: [{ kind: 'speech', speaker_id: 'aria', speaker_name: 'Aria', content: 'Well met.' }],
            } as TurnEntry,
        ]

        renderPanel(makeConfig(), seed, 7, [
            { speaker_id: 'aria', name: 'Aria', image_url: '/portraits/aria.png', has_voice: true },
        ])

        expect(screen.getByText('Well met.')).toBeInTheDocument()
        expect(screen.getByRole('img', { name: 'Aria' })).toHaveAttribute('src', '/portraits/aria.png')
    })

    it('renders character-chat suggestions and generated image lifecycle from turn metadata', () => {
        const config = makeConfig({
            kind: 'character',
            basePath: 'character-chats',
            aiLabel: 'Lyra',
            showForwardOptions: true,
            showImages: true,
        })
        const seed: TurnEntry[] = [
            {
                id: '201',
                type: 'ai',
                content: 'The mirror catches candlelight.',
                timestamp: '2026-06-04T00:00:01',
                assistantMessageId: 201,
                turnId: 'turn-char-1',
                forwardOptions: [{ label: 'Ask about the mirror', message: 'What do you see in the mirror?' }],
                imagePrompt: 'A candlelit mirror in a fantasy parlor.',
                imageGenerations: [{ job_id: 'img-char-1', status: 'in_progress', assets: [] }],
            } as TurnEntry,
        ]

        renderPanel(config, seed)

        expect(screen.getByText('The mirror catches candlelight.')).toBeInTheDocument()
        expect(screen.getByText('Suggested Actions')).toBeInTheDocument()
        expect(screen.getByRole('button', { name: /ask about the mirror/i })).toBeInTheDocument()
        expect(screen.getByText('Generating image…')).toBeInTheDocument()

        fireEvent.click(screen.getByRole('button', { name: /ask about the mirror/i }))
        expect(screen.getByRole('textbox', { name: 'Message' })).toHaveValue('What do you see in the mirror?')
        expect(screen.getByRole('textbox', { name: 'Message' })).toHaveFocus()
        const socketResult = hookMocks.useAdventureChatSocket.mock.results[hookMocks.useAdventureChatSocket.mock.results.length - 1]
        expect(socketResult.value.sendChat).not.toHaveBeenCalled()
    })

    it('keeps the suggested-actions toggle removed and sends stored chat content without an unpriced image', async () => {
        const sendChat = vi.fn()
        hookMocks.useAdventureChatSocket.mockReturnValue({
            status: 'open',
            sendChat,
            sendTts: vi.fn(),
            cancel: vi.fn(),
        })

        renderPanel(makeConfig(), [])

        expect(screen.queryByRole('button', { name: /suggested actions/i })).not.toBeInTheDocument()

        fireEvent.change(screen.getByLabelText('Message'), { target: { value: 'Look around' } })
        fireEvent.click(screen.getByLabelText('Send message'))

        await waitFor(() => expect(sendChat).toHaveBeenCalled())
        expect(sendChat).toHaveBeenCalledWith(...textOnlyTurn('Look around'))
    })
    it('keeps polling scene images while visible but unfocused, and pauses them while hidden', async () => {
        hookMocks.pageFocused = false
        const seed: TurnEntry[] = [{
            id: '201',
            type: 'ai',
            content: 'The mirror catches candlelight.',
            timestamp: '2026-06-04T00:00:01',
            assistantMessageId: 201,
            turnId: 'turn-char-1',
            imageGenerations: [{ job_id: 'img-char-1', status: 'in_progress', assets: [] }],
        }]
        const loadTurns = vi.fn(async () => seed)
        const getImageJob = vi.spyOn(apiService, 'getImageJob').mockResolvedValue({
            job_id: 'img-char-1',
            status: 'in_progress',
            status_url: '',
            result_url: '',
        })
        vi.useFakeTimers()
        renderPanel(makeConfig({ loadTurns }), seed)

        await act(async () => { await vi.advanceTimersByTimeAsync(2_000) })
        // Text hydration still waits for focus; the image poll does not.
        expect(loadTurns).not.toHaveBeenCalled()
        expect(getImageJob).toHaveBeenCalledTimes(1)

        hookMocks.pageVisible = false
        fireEvent.change(screen.getByLabelText('Message'), { target: { value: 'Hidden now' } })
        await act(async () => { await vi.advanceTimersByTimeAsync(30_000) })
        expect(getImageJob).toHaveBeenCalledTimes(1)

        hookMocks.pageVisible = true
        fireEvent.change(screen.getByLabelText('Message'), { target: { value: 'Visible again' } })
        await act(async () => { await vi.advanceTimersByTimeAsync(0) })
        expect(getImageJob).toHaveBeenCalledTimes(2)
    })


    it('keeps image and narration polling single-flight during slow responses', async () => {
        const seed: TurnEntry[] = [{
            id: '201',
            type: 'ai',
            content: 'The mirror catches candlelight.',
            timestamp: '2026-06-04T00:00:01',
            assistantMessageId: 201,
            turnId: 'turn-char-1',
            imageGenerations: [{ job_id: 'img-char-1', status: 'in_progress', assets: [] }],
            ttsStatus: 'in_progress',
            ttsJobId: 'tts-char-1',
        }]
        const imageResult = { job_id: 'img-char-1', status: 'in_progress' as const, status_url: '', result_url: '' }
        const ttsResult = { job_id: 'tts-char-1', status: 'in_progress' as const, status_url: '', result_url: '' }
        let finishImage!: (value: typeof imageResult) => void
        let finishTts!: (value: typeof ttsResult) => void
        const getImageJob = vi.spyOn(apiService, 'getImageJob')
            .mockImplementationOnce(() => new Promise((resolve) => { finishImage = resolve }))
            .mockResolvedValue(imageResult)
        const getTtsJob = vi.spyOn(apiService, 'getTtsJob')
            .mockImplementationOnce(() => new Promise((resolve) => { finishTts = resolve }))
            .mockResolvedValue(ttsResult)
        vi.useFakeTimers()
        renderPanel(makeConfig({ loadTurns: vi.fn(async () => seed) }), seed)

        await act(async () => { await vi.advanceTimersByTimeAsync(12_000) })
        expect(getImageJob).toHaveBeenCalledTimes(1)
        expect(getTtsJob).toHaveBeenCalledTimes(1)

        await act(async () => {
            finishImage(imageResult)
            finishTts(ttsResult)
        })
        // The image backs off 4 s after its first answer; narration keeps its 3 s interval.
        await act(async () => { await vi.advanceTimersByTimeAsync(4_000) })
        expect(getImageJob).toHaveBeenCalledTimes(2)
        expect(getTtsJob).toHaveBeenCalledTimes(2)
    })


    it('stops a sequential media scan before its next job when the page goes away mid-request', async () => {
        const seed: TurnEntry[] = [201, 202].map((id) => ({
            id: String(id),
            type: 'ai',
            content: 'The mirror catches candlelight.',
            timestamp: '2026-06-04T00:00:01',
            assistantMessageId: id,
            turnId: 'turn-char-1',
            imageGenerations: [{ job_id: 'img-char-' + id, status: 'in_progress', assets: [] }],
            ttsStatus: 'in_progress',
            ttsJobId: 'tts-char-' + id,
        }))
        const imageResult = { job_id: 'img-char-201', status: 'in_progress' as const, status_url: '', result_url: '' }
        const ttsResult = { job_id: 'tts-char-201', status: 'in_progress' as const, status_url: '', result_url: '' }
        let finishImage!: (value: typeof imageResult) => void
        let finishTts!: (value: typeof ttsResult) => void
        const getImageJob = vi.spyOn(apiService, 'getImageJob')
            .mockImplementationOnce(() => new Promise((resolve) => { finishImage = resolve }))
            .mockResolvedValue(imageResult)
        const getTtsJob = vi.spyOn(apiService, 'getTtsJob')
            .mockImplementationOnce(() => new Promise((resolve) => { finishTts = resolve }))
            .mockResolvedValue(ttsResult)
        vi.useFakeTimers()
        renderPanel(makeConfig({ loadTurns: vi.fn(async () => seed) }), seed)

        await act(async () => { await vi.advanceTimersByTimeAsync(3_000) })
        expect(getImageJob).toHaveBeenCalledTimes(1)
        expect(getTtsJob).toHaveBeenCalledTimes(1)

        // This changes the live readings before React cleans up either poller.
        hookMocks.pageFocused = false
        hookMocks.pageVisible = false
        await act(async () => {
            finishImage(imageResult)
            finishTts(ttsResult)
        })
        expect(getImageJob).toHaveBeenCalledTimes(1)
        expect(getTtsJob).toHaveBeenCalledTimes(1)
    })

    it('carries a scene image from "starting" to painted, regenerates it and pages between both', async () => {
        vi.spyOn(account, 'useCredits').mockReturnValue({ balance: creditFixture(), failed: false, reload: vi.fn() })
        type Handler = (...args: unknown[]) => void
        let handlers: { onTurnStarted: Handler; onDelta: Handler; onDone: Handler; onImageJob: Handler; onImageComplete: Handler } | undefined
        const sendChat = vi.fn()
        hookMocks.useAdventureChatSocket.mockImplementation((_sessionId: unknown, h: never) => {
            handlers = h
            return { status: 'open', capabilities: { chat_images: true }, sendChat, sendTts: vi.fn(), cancel: vi.fn() }
        })
        vi.spyOn(apiService, 'getImageJob').mockImplementation(async (jobId) => ({ job_id: jobId, status: 'in_progress', status_url: '', result_url: '' }))
        const generate = vi.spyOn(apiService, 'generateChatMessageImage').mockResolvedValue({
            job_id: 'img-2', status: 'pending', assets: [], trigger: 'regenerate', image_profile_id: 'prof-1', created_at: '2026-06-04T00:05:00Z',
        })
        const projection: TurnEntry[] = [
            ...initialTurns,
            { id: '102', type: 'user', content: 'Look around', timestamp: '2026-06-04T00:00:02', turnId: 'turn-2' },
            { id: '103', type: 'ai', content: 'The hall glows.', timestamp: '2026-06-04T00:00:03', assistantMessageId: 103, turnId: 'turn-2' },
        ]
        const loadTurns = vi.fn(async () => projection)
        renderPanel(makeConfig({ loadTurns }))

        fireEvent.change(screen.getByLabelText('Message'), { target: { value: 'Look around' } })
        fireEvent.click(screen.getByLabelText('Send message'))
        await waitFor(() => expect(sendChat).toHaveBeenCalled())
        act(() => {
            handlers!.onTurnStarted({ type: 'turn_started', user_message_id: 102, assistant_message_id: 103, turn_id: 'turn-2' })
            handlers!.onDelta(JSON.stringify({ segments: [{ kind: 'narrator', content: 'The hall glows.' }] }))
            handlers!.onDone({ interrupted: false, userMessageId: 102, assistantMessageId: 103, turnId: 'turn-2', imageScheduled: true })
        })
        // The placeholder appears as the reply finishes, before any image frame.
        expect(await screen.findByText('Starting image generation…')).toBeInTheDocument()

        // Frames carry ids and status only.
        act(() => handlers!.onImageJob({ type: 'image_job', adventure_id: 7, assistant_message_id: 103, turn_id: 'turn-2', job_id: 'img-1', status: 'pending', status_url: '', result_url: '' }))
        expect(screen.getByText('Image queued…')).toBeInTheDocument()
        act(() => handlers!.onImageComplete({ type: 'image_complete', adventure_id: 7, assistant_message_id: 103, turn_id: 'turn-2', job_id: 'img-1', status: 'completed',
            assets: [{ asset_id: 'a1', url: '/generated-images/a1.png', content_type: 'image/png' }] }))
        const first = screen.getByRole('img', { name: 'Generated scene' })
        expect(first).toHaveAttribute('src', '/generated-images/a1.png')
        // The earlier reply never picked up this turn's image.
        expect(screen.getAllByRole('img', { name: 'Generated scene' })).toHaveLength(1)
        fireEvent.load(first)

        fireEvent.click(screen.getByRole('button', { name: 'Regenerate image' }))
        expect(generate).not.toHaveBeenCalled()
        const review = screen.getByRole('dialog', { name: 'Scene image' })
        await waitFor(() => expect(within(review).getByRole('button', { name: 'Regenerate' })).toBeEnabled())
        fireEvent.click(within(review).getByRole('button', { name: 'Regenerate' }))
        await waitFor(() => expect(generate).toHaveBeenCalledWith('adventure-sessions', 7, 103,
            { image_profile_id: kreaProfile.profile_id, source_job_id: 'img-1' },
            { profileVersion: 3, maxCredits: 2, offeringRevision: kreaProfile.offer!.offering_revision, referenceCount: 0, requestId: expect.any(String) }))
        expect(await screen.findByText('Image 2 of 2')).toBeInTheDocument()
        expect(screen.getByText('Image queued…')).toBeInTheDocument()

        // Paging back while the new one is generating shows the first image again.
        fireEvent.click(screen.getByRole('button', { name: 'Previous image' }))
        expect(screen.getByText('Image 1 of 2')).toBeInTheDocument()
        expect(screen.getByRole('img', { name: 'Generated scene' })).toHaveAttribute('src', '/generated-images/a1.png')
    })

    it('asks for the provider key before regenerating a personal-key image', async () => {
        const generate = vi.spyOn(apiService, 'generateChatMessageImage')
        const seed: TurnEntry[] = [
            initialTurns[0],
            { ...initialTurns[1], imageGenerations: [{ job_id: 'img-1', status: 'completed', image_profile_id: 'prof-byok', provider: 'fal', credential_mode: 'user_byok',
                assets: [{ asset_id: 'a1', url: '/generated-images/a1.png', content_type: 'image/png' }] }] },
        ]
        renderPanel(makeConfig(), seed)
        fireEvent.load(screen.getByRole('img', { name: 'Generated scene' }))
        fireEvent.click(screen.getByRole('button', { name: 'Regenerate image' }))
        expect(await screen.findByRole('dialog', { name: /fal/i })).toBeInTheDocument()
        expect(generate).not.toHaveBeenCalled()
    })

    it('keeps a reply\'s scene images when its text is edited', async () => {
        const seed: TurnEntry[] = [
            initialTurns[0],
            { ...initialTurns[1], imageGenerations: [{ job_id: 'img-1', status: 'completed', assets: [{ asset_id: 'a1', url: '/generated-images/a1.png', content_type: 'image/png' }] }] },
        ]
        // The edit's projection comes from a server that leaves images out of it.
        const updateMessage = vi.fn(async () => [initialTurns[0], { ...initialTurns[1], content: 'The door swings wide.' }])
        renderPanel(makeConfig({ updateMessage }), seed)
        expect(screen.getByRole('img', { name: 'Generated scene' })).toBeInTheDocument()

        const reply = screen.getByText('The door opens.').closest('article')!
        fireEvent.click(within(reply).getByRole('button', { name: 'Edit message' }))
        fireEvent.change(within(reply).getByRole('textbox'), { target: { value: 'The door swings wide.' } })
        fireEvent.click(within(reply).getByRole('button', { name: 'Save' }))

        await waitFor(() => expect(updateMessage).toHaveBeenCalledWith(7, 101, 'The door swings wide.'))
        expect(await screen.findByText('The door swings wide.')).toBeInTheDocument()
        expect(screen.getByRole('img', { name: 'Generated scene' })).toHaveAttribute('src', '/generated-images/a1.png')
    })

    it('says why a reply that did not complete cannot be edited', async () => {
        // The server refuses to edit a reply that failed or was stopped (CHAT_MESSAGE_NOT_COMPLETED).
        const updateMessage = vi.fn(async () => { throw new ApiError(409, 'CHAT_MESSAGE_NOT_COMPLETED', { code: 'CHAT_MESSAGE_NOT_COMPLETED' }) })
        renderPanel(makeConfig({ updateMessage }))

        const reply = screen.getByText('The door opens.').closest('article')!
        fireEvent.click(within(reply).getByRole('button', { name: 'Edit message' }))
        fireEvent.change(within(reply).getByRole('textbox'), { target: { value: 'The door swings wide.' } })
        fireEvent.click(within(reply).getByRole('button', { name: 'Save' }))

        expect(await screen.findByText('Only a reply that finished can be edited. This one failed or was stopped, so it is not part of the conversation.')).toBeInTheDocument()
        expect(screen.getByText('The door opens.')).toBeInTheDocument()
    })

    it('sends turns with the scene image model picked in the composer', async () => {
        vi.spyOn(account, 'useCredits').mockReturnValue({ balance: creditFixture(), failed: false, reload: vi.fn() })
        const sendChat = vi.fn()
        hookMocks.useAdventureChatSocket.mockReturnValue({ status: 'open', capabilities: { chat_images: true }, sendChat, sendTts: vi.fn(), cancel: vi.fn() })
        renderPanel(makeConfig())

        fireEvent.click(await screen.findByRole('button', { name: /^Scene image model: Krea 2 Turbo/ }))
        fireEvent.click(await within(screen.getByRole('dialog', { name: 'Scene image model' })).findByRole('option', { name: /GPT Image 2.5 Flare/ }))
        await screen.findByRole('button', { name: /^Scene image model: GPT Image 2.5 Flare/ })
        expect(document.body).not.toHaveTextContent(/\d+ cr\b|credits/i)
        fireEvent.change(screen.getByLabelText('Message'), { target: { value: 'Look around' } })
        fireEvent.click(screen.getByLabelText('Send message'))

        await waitFor(() => expect(sendChat).toHaveBeenCalledWith('Look around', expect.any(String), undefined, undefined, false,
            { generate: true, image_profile_id: gptProfile.profile_id, profile_version: 1, offering_revision: gptProfile.offer!.offering_revision, max_credits: 1 }))
        // The model is this chat's own: stored with the chat on the server, not in this browser.
        expect(apiService.setChatImageSelection).toHaveBeenCalledExactlyOnceWith('adventure-sessions', 7, gptProfile.profile_id)
        expect(localStorage.getItem('mw:chat-image:adventure:7')).toBeNull()
    })

    it('draws scenes with the image model the chat\'s messages named', async () => {
        vi.spyOn(account, 'useCredits').mockReturnValue({ balance: creditFixture(), failed: false, reload: vi.fn() })
        const sendChat = vi.fn()
        hookMocks.useAdventureChatSocket.mockReturnValue({ status: 'open', capabilities: { chat_images: true }, sendChat, sendTts: vi.fn(), cancel: vi.fn() })
        chatModels.reading({ basePath: 'adventure-sessions', sessionId: 7, workspaceId: TEST_WORKSPACE_ID })({ llm_profile_id: null, image_profile_id: gptProfile.profile_id })
        renderPanel(makeConfig())

        expect(await screen.findByRole('button', { name: /^Scene image model: GPT Image 2.5 Flare/ })).toBeInTheDocument()
        fireEvent.change(screen.getByLabelText('Message'), { target: { value: 'Look around' } })
        fireEvent.click(screen.getByLabelText('Send message'))
        await waitFor(() => expect(sendChat).toHaveBeenCalledWith('Look around', expect.any(String), undefined, undefined, false,
            { generate: true, image_profile_id: gptProfile.profile_id, profile_version: 1, offering_revision: gptProfile.offer!.offering_revision, max_credits: 1 }))
        expect(apiService.setChatImageSelection).not.toHaveBeenCalled()
    })

    it('shows the previous image model again and says why when the server refuses the pick', async () => {
        vi.mocked(apiService.setChatImageSelection).mockRejectedValueOnce(new ApiError(404, 'gone', { code: 'IMAGE_PROFILE_UNAVAILABLE' }))
        hookMocks.useAdventureChatSocket.mockReturnValue({ status: 'open', capabilities: { chat_images: true }, sendChat: vi.fn(), sendTts: vi.fn(), cancel: vi.fn() })
        renderPanel(makeConfig())

        fireEvent.click(await screen.findByRole('button', { name: /^Scene image model: Krea 2 Turbo/ }))
        fireEvent.click(await within(screen.getByRole('dialog', { name: 'Scene image model' })).findByRole('option', { name: /GPT Image 2.5 Flare/ }))

        expect(await screen.findByText('The image model for this chat wasn\'t saved: it is no longer available.')).toBeInTheDocument()
        expect(screen.getByRole('button', { name: /^Scene image model: Krea 2 Turbo/ })).toBeInTheDocument()
    })

    it('holds a draft\'s image model until the chat exists, then stores it and draws the first scene with it', async () => {
        vi.spyOn(account, 'useCredits').mockReturnValue({ balance: creditFixture(), failed: false, reload: vi.fn() })
        let finish!: (id: number) => void
        const ensureSession = vi.fn(() => new Promise<number>((resolve) => { finish = resolve }))
        const sendChat = vi.fn()
        hookMocks.useAdventureChatSocket.mockReturnValue({ status: 'open', capabilities: { chat_images: true }, sendChat, sendTts: vi.fn(), cancel: vi.fn() })
        renderPanel(makeConfig(), [], Number.NaN, undefined, undefined, ensureSession)

        fireEvent.click(await screen.findByRole('button', { name: /^Scene image model: Krea 2 Turbo/ }))
        fireEvent.click(await within(screen.getByRole('dialog', { name: 'Scene image model' })).findByRole('option', { name: /GPT Image 2.5 Flare/ }))
        expect(await screen.findByRole('button', { name: /^Scene image model: GPT Image 2.5 Flare/ })).toBeInTheDocument()
        // There is no chat to store it on yet.
        expect(apiService.setChatImageSelection).not.toHaveBeenCalled()

        fireEvent.change(screen.getByPlaceholderText('What next?'), { target: { value: 'Hello Lyra' } })
        fireEvent.click(screen.getByLabelText('Send message'))
        await act(async () => { finish(19) })

        expect(apiService.setChatImageSelection).toHaveBeenCalledExactlyOnceWith('adventure-sessions', 19, gptProfile.profile_id)
        expect(sendChat).toHaveBeenCalledExactlyOnceWith('Hello Lyra', expect.any(String), undefined, undefined, false,
            { generate: true, image_profile_id: gptProfile.profile_id, profile_version: 1, offering_revision: gptProfile.offer!.offering_revision, max_credits: 1 })
        expect(screen.getByRole('button', { name: /^Scene image model: GPT Image 2.5 Flare/ })).toBeInTheDocument()
    })

    describe('a draft with a text model picked for it', () => {
        const member = parseAiContext(JSON.parse(JSON.stringify(memberWire)))
        const writer = member.models.find(model => model.name === 'App writer')!
        let finish!: (id: number) => void
        let sendChat: ReturnType<typeof vi.fn>

        // The composer's model control needs a signed-in account and its model context.
        beforeEach(() => {
            authSession.authenticate('alice', 'FAKE_APP_TOKEN')
            grantFixtureFeatures(true)
            vi.spyOn(apiService, 'getAiContext').mockResolvedValue(member)
            vi.spyOn(apiService, 'pickAiModel').mockResolvedValue(member)
            sendChat = vi.fn()
            hookMocks.useAdventureChatSocket.mockReturnValue({ status: 'open', sendChat, sendTts: vi.fn(), cancel: vi.fn() })
        })
        afterEach(() => { authSession.continueSignedOut() })

        /** Opens a draft, picks "App writer" for it in the composer, and sends its first message. */
        async function pickAndSend() {
            const ensureSession = vi.fn(() => new Promise<number>((resolve) => { finish = resolve }))
            // Only this chat's renders are looked at below.
            hookMocks.useAdventureChatSocket.mockClear()
            renderPanel(makeConfig({ showImages: false }), [], Number.NaN, undefined, undefined, ensureSession)
            fireEvent.click(await screen.findByRole('button', { name: /^Model for Adventure chat: My writer$/ }))
            const panel = screen.getByRole('dialog', { name: 'Model for Adventure chat' })
            expect(within(panel).getByRole('button', { name: 'This chat' })).toHaveAttribute('aria-pressed', 'true')
            fireEvent.click(within(panel).getByRole('option', { name: /App writer/ }))
            expect(await screen.findByRole('button', { name: /^Model for Adventure chat: App writer$/ })).toBeInTheDocument()
            // There is no chat yet: nothing is stored anywhere, and the choice for all adventure chats is untouched.
            expect(apiService.setChatLlmSelection).not.toHaveBeenCalled()
            expect(apiService.pickAiModel).not.toHaveBeenCalled()
            fireEvent.change(screen.getByPlaceholderText('What next?'), { target: { value: 'Hello Lyra' } })
            fireEvent.click(screen.getByLabelText('Send message'))
        }

        it('runs the first turn on that model, and stores it once the chat exists', async () => {
            await pickAndSend()
            await act(async () => { finish(19) })

            expect(sendChat).toHaveBeenCalledExactlyOnceWith('Hello Lyra', expect.any(String))
            // From its first render the new chat's socket is told the chat's model, so the first turn names it.
            const created = hookMocks.useAdventureChatSocket.mock.calls.filter(call => call[0] === 19)
            expect(created.length).toBeGreaterThan(0)
            for (const call of created) expect(call[6]).toEqual({ mode: 'profile', profile_id: writer.profile_id })
            expect(apiService.setChatLlmSelection).toHaveBeenCalledExactlyOnceWith('adventure-sessions', 19, writer.profile_id)
            expect(screen.getByRole('button', { name: /^Model for Adventure chat: App writer/ })).toBeInTheDocument()
        })

        it('says so when the model could not be stored with the new chat', async () => {
            vi.mocked(apiService.setChatLlmSelection).mockRejectedValueOnce(new ApiError(422, 'no', { code: 'PROFILE_INCOMPATIBLE' }))
            await pickAndSend()
            await act(async () => { finish(19) })

            expect(apiService.setChatLlmSelection).toHaveBeenCalledExactlyOnceWith('adventure-sessions', 19, writer.profile_id)
            expect(await screen.findByText('The model picked for this chat wasn\'t saved: Not set up for this activity. The chat follows the model for all chats of its kind.')).toBeInTheDocument()
            // Nothing is shown as kept that the server does not hold.
            expect(chatModels.read({ basePath: 'adventure-sessions', sessionId: 19, workspaceId: TEST_WORKSPACE_ID }).llmProfileId).toBeNull()
            expect(screen.getByRole('button', { name: /^Model for Adventure chat: My writer$/ })).toBeInTheDocument()
        })
    })

    it('names the chat\'s own text model in its turns and its key check, and follows the activity without one', async () => {
        const OWN = '11111111-1111-4111-8111-111111111111'
        const view = renderPanel(makeConfig())
        // A chat that keeps none: turns follow the activity's model.
        expect(hookMocks.useAdventureChatSocket.mock.lastCall?.[6]).toBeUndefined()

        act(() => chatModels.reading({ basePath: 'adventure-sessions', sessionId: 7, workspaceId: TEST_WORKSPACE_ID })({ llm_profile_id: OWN, image_profile_id: null }))
        expect(hookMocks.useAdventureChatSocket.mock.lastCall?.[6]).toEqual({ mode: 'profile', profile_id: OWN })

        // Another chat of the same kind is untouched by it.
        view.unmount()
        renderPanel(makeConfig(), initialTurns, 8)
        expect(hookMocks.useAdventureChatSocket.mock.lastCall?.[6]).toBeUndefined()
    })

    it.each([false, true])('sends the turn without an implicit paid scene when balance is missing (failed %s)', async failed => {
        vi.spyOn(account, 'useCredits').mockReturnValue({ balance: null, failed, reload: vi.fn() })
        const sendChat = vi.fn()
        hookMocks.useAdventureChatSocket.mockReturnValue({ status: 'open', capabilities: { chat_images: true }, sendChat, sendTts: vi.fn(), cancel: vi.fn() })
        renderPanel(makeConfig())
        expect(await screen.findByRole('button', { name: /^Scene image model: Krea 2 Turbo/ })).toBeVisible()
        expect(screen.getByText(/The reply will continue without an image/)).toBeVisible()
        fireEvent.change(screen.getByLabelText('Message'), { target: { value: 'Continue' } })
        fireEvent.click(screen.getByLabelText('Send message'))
        await waitFor(() => expect(sendChat).toHaveBeenCalledExactlyOnceWith(
            'Continue', expect.any(String), undefined, undefined, false, { generate: false },
        ))
    })

    it('turns scene images off for this chat from the composer', async () => {
        const sendChat = vi.fn()
        hookMocks.useAdventureChatSocket.mockReturnValue({ status: 'open', capabilities: { chat_images: true }, sendChat, sendTts: vi.fn(), cancel: vi.fn() })
        renderPanel(makeConfig())

        fireEvent.click(screen.getByRole('button', { name: 'Generated images on' }))
        expect(screen.getByRole('button', { name: 'Generated images off' })).toHaveAttribute('aria-pressed', 'false')
        expect(screen.queryByRole('button', { name: /Scene image model/ })).toBeNull()
        // Only the switch is this browser's; the model is stored with the chat.
        expect(JSON.parse(localStorage.getItem('mw:chat-image:adventure:7')!)).toEqual({ enabled: false })
        expect(apiService.setChatImageSelection).not.toHaveBeenCalled()

        fireEvent.change(screen.getByLabelText('Message'), { target: { value: 'Look around' } })
        fireEvent.click(screen.getByLabelText('Send message'))
        await waitFor(() => expect(sendChat).toHaveBeenCalledWith('Look around', expect.any(String), undefined, undefined, false, { generate: false }))
    })

    it('hides the image control when the server has no image engine', () => {
        hookMocks.useAdventureChatSocket.mockReturnValue({ status: 'open', capabilities: { chat_images: false }, sendChat: vi.fn(), sendTts: vi.fn(), cancel: vi.fn() })
        renderPanel(makeConfig())
        expect(screen.queryByRole('button', { name: /Generated images/ })).toBeNull()
    })

    it('skips the image when the chat release cannot identify the visible characters', async () => {
        vi.spyOn(account, 'useCredits').mockReturnValue({ balance: creditFixture(), failed: false, reload: vi.fn() })
        const sendChat = vi.fn()
        hookMocks.useAdventureChatSocket.mockReturnValue({ status: 'open', sendChat, sendTts: vi.fn(), cancel: vi.fn() })
        const visual = { revision: 5, automatic_references: false,
            references: [{ card_id: 'mara', name: 'Mara', asset_id: 'face', role: 'character' as const }] }
        const config = makeConfig({ kind: 'character', basePath: 'character-chats' })
        function Harness() {
            const [turns, setTurns] = useState<TurnEntry[]>([])
            return <InteractionCenterPanel sessionId={7} turns={turns} setTurns={setTurns} config={config} visual={visual}
                initialScene={{ selection: visual, subjects: [{ card_id: 'mara', revision: 5 }], maximum: 2,
                    profileId: gptProfile.profile_id, profileVersion: 1 }} />
        }
        render(<WorkspaceTestProvider state={workspace}><Harness /></WorkspaceTestProvider>)
        await screen.findByText(/Illustrations with references are paused/)
        expect(screen.queryByRole('button', { name: /Next scene/ })).toBeNull()
        fireEvent.change(screen.getByPlaceholderText('What next?'), { target: { value: 'At the dock' } })
        fireEvent.click(screen.getByLabelText('Send message'))
        await waitFor(() => expect(sendChat).toHaveBeenCalledOnce())
        expect(sendChat.mock.calls[0][5]).toEqual({ generate: false })
    })

    it('leaves the pose to the agent and only authorizes the pinned identity and price ceiling', async () => {
        const balance = creditFixture()
        balance.prices.images[gptProfile.model_id].reference_prices = { scene: [2, 3, 4], '3:4': [4], '1:1': [4], '16:9': [4] }
        vi.spyOn(account, 'useCredits').mockReturnValue({ balance, failed: false, reload: vi.fn() })
        const sendChat = vi.fn()
        hookMocks.useAdventureChatSocket.mockReturnValue({ status: 'open', sendChat, sendTts: vi.fn(), cancel: vi.fn() })
        const visual = { revision: 5, references: [{ card_id: 'mara', name: 'Mara', asset_id: 'face', role: 'character' as const,
            views: [{ asset_id: 'poses', kind: 'poses' as const, label: 'Poses', reference_labels: ['Walking'],
                cells: [{ x: 0, y: 0, width: 1, height: 1 }] }] }] }
        const subjects = [{ card_id: 'mara', revision: 5, pose: { asset_id: 'poses', position: 1 } }]
        const config = makeConfig({ kind: 'character', basePath: 'character-chats' })
        function Harness() {
            const [turns, setTurns] = useState<TurnEntry[]>([])
            return <InteractionCenterPanel sessionId={7} turns={turns} setTurns={setTurns} config={config} visual={visual}
                initialScene={{ selection: visual, subjects, maximum: 3, profileId: gptProfile.profile_id, profileVersion: 1,
                    offeringRevision: gptProfile.offer!.offering_revision }} />
        }
        render(<WorkspaceTestProvider state={workspace}><Harness /></WorkspaceTestProvider>)
        await screen.findByText(/References are used only for characters confirmed in the scene/)
        fireEvent.change(screen.getByPlaceholderText('What next?'), { target: { value: 'At the dock' } })
        fireEvent.click(screen.getByLabelText('Send message'))
        await waitFor(() => expect(sendChat).toHaveBeenCalledOnce())
        expect(sendChat.mock.calls[0][5]).toEqual({ generate: true, image_profile_id: gptProfile.profile_id,
            profile_version: 1, offering_revision: gptProfile.offer!.offering_revision, max_credits: 3, subjects: [{ card_id: 'mara', revision: 5 }], reference_limit: 2 })
        expect(screen.queryByRole('button', { name: /Next scene/ })).not.toBeInTheDocument()
        const calls = hookMocks.useAdventureChatSocket.mock.calls
        const handlers = calls[calls.length - 1][1]
        act(() => handlers.onDone({ interrupted: false, assistantMessageId: 201, turnId: 'turn-new', imageScheduled: true }))
        await waitFor(() => expect(screen.queryByRole('button', { name: 'Use chat defaults' })).not.toBeInTheDocument())
    })

    it('reviews GPT Image to Krea, cancels without sharing, then confirms text only', async () => {
        vi.spyOn(account, 'useCredits').mockReturnValue({ balance: creditFixture(), failed: false, reload: vi.fn() })
        const generate = vi.spyOn(apiService, 'generateChatMessageImage').mockResolvedValue({
            job_id: 'img-2', status: 'pending', assets: [], trigger: 'regenerate', image_profile_id: kreaProfile.profile_id,
        })
        const seed: TurnEntry[] = [initialTurns[0], { ...initialTurns[1], imageGenerations: [{
            job_id: 'blue', status: 'completed', trigger: 'regenerate', prompt: 'The blue coat.',
            operation: 'reference_to_image', references_used: [{ card_id: 'mara', asset_id: 'face', name: 'Mara', role: 'character' }],
            image_profile_id: gptProfile.profile_id, credit_cost: 3, credential_mode: 'platform', provider: 'fal', model: gptProfile.model_id,
            assets: [{ asset_id: 'a1', url: '/generated-images/a1.png', content_type: 'image/png' }],
        }] }]
        renderPanel(makeConfig({ kind: 'character', basePath: 'character-chats', loadTurns: async () => seed }), seed)
        await screen.findByText('This model won’t use character references.')
        fireEvent.load(screen.getByRole('img', { name: 'Generated scene' }))
        const open = () => fireEvent.click(screen.getByRole('button', { name: 'Regenerate image' }))
        open()
        const dialog = screen.getByRole('dialog', { name: 'Scene image' })
        expect(within(dialog).getByText(/No previous reference will be shared/)).toBeVisible()
        expect(within(dialog).getByRole('textbox', { name: 'Scene prompt' })).toHaveValue('The blue coat.')
        fireEvent.click(within(dialog).getAllByRole('button', { name: 'Close' })[0])
        expect(generate).not.toHaveBeenCalled()
        open()
        const reopened = screen.getByRole('dialog', { name: 'Scene image' })
        await waitFor(() => expect(within(reopened).getByRole('button', { name: 'Regenerate' })).toBeEnabled())
        fireEvent.click(within(reopened).getByRole('button', { name: 'Regenerate' }))
        expect(generate).toHaveBeenCalledExactlyOnceWith('character-chats', 7, 101,
            { source_job_id: 'blue', image_profile_id: kreaProfile.profile_id },
            { maxCredits: 2, profileVersion: 3, offeringRevision: kreaProfile.offer!.offering_revision, referenceCount: 0, requestId: expect.any(String) })
    })

    it('opens a manual scene for a saved character greeting without calling the provider until confirmation', async () => {
        vi.spyOn(account, 'useCredits').mockReturnValue({ balance: creditFixture(), failed: false, reload: vi.fn() })
        const generate = vi.spyOn(apiService, 'generateChatMessageImage').mockResolvedValue({
            job_id: 'scene', status: 'pending', assets: [], trigger: 'regenerate',
        })
        renderPanel(makeConfig({ kind: 'character', basePath: 'character-chats', loadTurns: async () => initialTurns }))
        await screen.findByText('This model won’t use character references.')
        fireEvent.click(await screen.findByRole('button', { name: 'Generate image' }))
        const dialog = screen.getByRole('dialog', { name: 'Scene image' })
        expect(generate).not.toHaveBeenCalled()
        const submit = within(dialog).getByRole('button', { name: 'Create scene image' })
        expect(submit).toBeDisabled()
        fireEvent.change(within(dialog).getByRole('textbox', { name: 'Scene prompt' }), { target: { value: 'Mara in the harbor.' } })
        await waitFor(() => expect(submit).toBeEnabled())
        fireEvent.click(submit)
        await waitFor(() => expect(generate).toHaveBeenCalledExactlyOnceWith('character-chats', 7, 101,
            { prompt: 'Mara in the harbor.', image_profile_id: kreaProfile.profile_id },
            { maxCredits: 2, profileVersion: 3, offeringRevision: kreaProfile.offer!.offering_revision, referenceCount: 0, requestId: expect.any(String) }))
    })

    it('opens an image\'s prompt and model, and regenerates an edited prompt on another model', async () => {
        vi.spyOn(account, 'useCredits').mockReturnValue({ balance: creditFixture(), failed: false, reload: vi.fn() })
        const generate = vi.spyOn(apiService, 'generateChatMessageImage').mockResolvedValue({
            job_id: 'img-2', status: 'pending', assets: [], trigger: 'regenerate', image_profile_id: gptProfile.profile_id, created_at: '2026-06-04T00:05:00Z',
        })
        const seed: TurnEntry[] = [
            initialTurns[0],
            { ...initialTurns[1], imageGenerations: [{ job_id: 'img-1', status: 'completed', trigger: 'auto', prompt: 'A heavy oak door creaks open.',
                image_profile_id: kreaProfile.profile_id, model_display_name: 'Krea 2 Turbo', credit_cost: 1,
                assets: [{ asset_id: 'a1', url: '/generated-images/a1.png', content_type: 'image/png' }] }] },
        ]
        renderPanel(makeConfig(), seed)
        await screen.findByRole('button', { name: /Scene image model/ })
        fireEvent.load(screen.getByRole('img', { name: 'Generated scene' }))

        fireEvent.click(screen.getByRole('button', { name: 'Image details' }))
        const dialog = screen.getByRole('dialog', { name: 'Scene image' })
        const prompt = within(dialog).getByRole('textbox', { name: 'Scene prompt' })
        expect(prompt).toHaveValue('A heavy oak door creaks open.')
        fireEvent.change(prompt, { target: { value: 'The door bursts into splinters.' } })
        fireEvent.click(within(dialog).getByRole('button', { name: /^Model: Krea/ }))
        fireEvent.click(await screen.findByRole('option', { name: /GPT Image 2.5 Flare/ }))
        await waitFor(() => expect(within(dialog).getByRole('button', { name: 'Regenerate' })).toBeEnabled())
        fireEvent.click(within(dialog).getByRole('button', { name: 'Regenerate' }))

        await waitFor(() => expect(generate).toHaveBeenCalledWith('adventure-sessions', 7, 101,
            { prompt: 'The door bursts into splinters.', image_profile_id: gptProfile.profile_id, source_job_id: 'img-1' },
            { maxCredits: 1, profileVersion: 1, offeringRevision: gptProfile.offer!.offering_revision, referenceCount: 0, requestId: expect.any(String) }))
        expect(screen.queryByRole('dialog', { name: 'Scene image' })).toBeNull()
        expect(await screen.findByText('Image 2 of 2')).toBeInTheDocument()
    })

    it('defers interrupted-turn recovery until the page regains focus', async () => {
        hookMocks.pageFocused = false
        let handlers: { onConnectionLost: () => void } | undefined
        hookMocks.useAdventureChatSocket.mockImplementation((_sessionId: unknown, callbacks: never) => {
            handlers = callbacks
            return { status: 'open', sendChat: vi.fn(), sendTts: vi.fn(), cancel: vi.fn() }
        })
        const loadTurns = vi.fn(async () => [])
        vi.useFakeTimers()
        renderPanel(makeConfig({ loadTurns }), [])

        fireEvent.change(screen.getByLabelText('Message'), { target: { value: 'Look around' } })
        fireEvent.click(screen.getByLabelText('Send message'))
        act(() => handlers!.onConnectionLost())
        await act(async () => { vi.advanceTimersByTime(6_000) })
        expect(loadTurns).not.toHaveBeenCalled()

        hookMocks.pageFocused = true
        fireEvent.change(screen.getByLabelText('Message'), { target: { value: 'Back on this tab' } })
        await act(async () => {})
        expect(loadTurns).toHaveBeenCalledTimes(1)

        await act(async () => { vi.advanceTimersByTime(2_000) })
        expect(loadTurns).toHaveBeenCalledTimes(2)
    })


    describe('retained history after reload', () => {
        const parent = '44444444-4444-4444-8444-444444444444'
        const child = '55555555-5555-4555-8555-555555555555'
        const seed: TurnEntry[] = [
            { id: '100', type: 'user', content: 'Open the door', timestamp: '', turnId: parent, metadata: { request_id: 'original' } },
            { id: '101', type: 'ai', content: '', timestamp: '', assistantMessageId: 101, turnId: parent,
                metadata: { request_id: 'original', interrupted: true, error_category: 'execution_failed' } },
        ]
        const command = { content: 'Open the door', existing_user_message_id: null, llm: { selection: { mode: 'inherit' as const } } }

        it.each(['adventure', 'character'] as const)('answers a confirmed %s failure anew and keeps the attempt stored', async kind => {
            const sendChat = vi.fn(), observe = vi.fn()
            hookMocks.useAdventureChatSocket.mockReturnValue({ status: 'open', sendChat, sendTts: vi.fn(), cancel: vi.fn() })
            vi.mocked(apiService.reconcileChatTurn).mockResolvedValueOnce({ status: 'failed', request_id: 'original', execution_id: parent,
                recovery_required: true, dispatch: command })
            const config = makeConfig({ kind, basePath: kind === 'adventure' ? 'adventure-sessions' : 'character-chats', loadTurns: vi.fn(async () => seed) })
            renderPanel(config, seed, 7, undefined, observe)
            // A failed reply is a notice, not a message with its own actions.
            expect(screen.queryByLabelText('Regenerate')).toBeNull()
            fireEvent.click(screen.getByRole('button', { name: 'Try again' }))
            await waitFor(() => expect(sendChat).toHaveBeenCalledOnce())
            expect(sendChat).toHaveBeenCalledWith(...textOnlyTurn('Open the door', 100))
            expect(sendChat.mock.calls[0][1]).not.toBe('original')
            expect(config.deleteMessage).not.toHaveBeenCalled()
            const latest = observe.mock.calls[observe.mock.calls.length - 1][0] as TurnEntry[]
            expect(latest.map((turn) => turn.type)).toEqual(['user', 'ai', 'ai'])
            expect(latest[2].isStreaming).toBe(true)
            expect(screen.queryByTestId('unsaved-reply')).toBeNull()
        })

        it('recovers a pending child with its original request and tuple after reload', async () => {
            const sendChat = vi.fn()
            hookMocks.useAdventureChatSocket.mockReturnValue({ status: 'open', sendChat, sendTts: vi.fn(), cancel: vi.fn() })
            const pending: TurnEntry[] = [...seed, { id: '102', type: 'ai', content: '', timestamp: '', assistantMessageId: 102,
                turnId: child, metadata: { request_id: 'child-request', interrupted: true } }]
            const target = { selection: { mode: 'inherit' as const }, retry_of_execution_id: parent }
            vi.mocked(apiService.reconcileChatTurn).mockResolvedValueOnce({ status: 'running', request_id: 'child-request', execution_id: child,
                recovery_required: true, dispatch: { ...command, llm: target } })
            const config = makeConfig({ loadTurns: vi.fn(async () => pending) })
            renderPanel(config, pending)
            // Only the latest attempt surfaces, as a single notice.
            expect(screen.getAllByTestId('unsaved-reply')).toHaveLength(1)
            fireEvent.click(screen.getByRole('button', { name: 'Try again' }))
            await waitFor(() => expect(sendChat).toHaveBeenCalledOnce())
            expect(sendChat).toHaveBeenCalledWith('Open the door', 'child-request', undefined, target, true)
            expect(config.deleteMessage).not.toHaveBeenCalled()
            expect(screen.getAllByText('Open the door')).toHaveLength(1)
        })

        it('does not send after a retry lookup was canceled', async () => {
            const sendChat = vi.fn()
            hookMocks.useAdventureChatSocket.mockReturnValue({ status: 'open', sendChat, sendTts: vi.fn(), cancel: vi.fn() })
            let finish!: (value: Awaited<ReturnType<typeof apiService.reconcileChatTurn>>) => void
            let signal: AbortSignal | undefined
            vi.mocked(apiService.reconcileChatTurn).mockImplementationOnce((_base, _id, _request, received) => {
                signal = received; return new Promise(resolve => { finish = resolve })
            })
            const config = makeConfig({ loadTurns: vi.fn(async () => seed) })
            renderPanel(config, seed)
            fireEvent.click(screen.getByRole('button', { name: 'Try again' }))
            await waitFor(() => expect(signal).toBeDefined())
            await act(async () => { await new Promise(resolve => setTimeout(resolve, 25)) })
            fireEvent.click(screen.getByLabelText('Stop response'))
            expect(signal?.aborted).toBe(true)
            await act(async () => finish({ status: 'failed', request_id: 'original', execution_id: parent, recovery_required: true, dispatch: command }))
            expect(sendChat).not.toHaveBeenCalled(); expect(config.deleteMessage).not.toHaveBeenCalled()
        })
    })

    describe('same-request recovery', () => {
        function sendFirstTurn() {
            let handlers: import('../hooks/useAdventureChatSocket').AdventureChatHandlers = {}
            const sendChat = vi.fn()
            hookMocks.useAdventureChatSocket.mockImplementation((_sessionId: unknown, h: typeof handlers) => {
                handlers = h
                return { status: 'open', sendChat, sendTts: vi.fn(), cancel: vi.fn() }
            })
            const config = makeConfig()
            renderPanel(config, [])
            fireEvent.change(screen.getByLabelText('Message'), { target: { value: 'Open the door' } })
            fireEvent.click(screen.getByLabelText('Send message'))
            const requestId = sendChat.mock.calls[0][1] as string
            act(() => handlers.onTurnStarted?.({ type: 'turn_started', request_id: requestId, user_message_id: 100, assistant_message_id: 201, turn_id: 'turn-1' }))
            return { handlers: () => handlers, sendChat, config, requestId }
        }

        it('resumes an unfinished turn with its request ID and original frame, deleting nothing', async () => {
            const { handlers, sendChat, config, requestId } = sendFirstTurn()
            act(() => handlers().onError?.('Chat execution requires recovery.', { category: 'conflict', code: 'LLM_EXECUTION_RECOVERY_REQUIRED', requestId }))
            expect(screen.getByText('The connection dropped before the result arrived. Try again to recover it without running it twice.')).toBeInTheDocument()
            vi.mocked(apiService.reconcileChatTurn).mockResolvedValueOnce({ status: 'running', request_id: requestId, execution_id: '44444444-4444-4444-8444-444444444444', recovery_required: true, dispatch: { content: 'Open the door', existing_user_message_id: null, llm: { selection: { mode: 'inherit' } } } })

            fireEvent.click(screen.getByRole('button', { name: 'Try again' }))
            await waitFor(() => expect(sendChat).toHaveBeenCalledTimes(2))
            expect(apiService.reconcileChatTurn).toHaveBeenCalledWith('adventure-sessions', 7, requestId, expect.any(AbortSignal))
            expect(sendChat.mock.calls[1]).toEqual(['Open the door', requestId, undefined, { selection: { mode: 'inherit' } }, true])
            expect(config.deleteMessage).not.toHaveBeenCalled()
        })

        it('follows a turn that is still running instead of starting it again', async () => {
            const { handlers, sendChat, requestId } = sendFirstTurn()
            act(() => handlers().onConnectionLost?.())
            vi.mocked(apiService.reconcileChatTurn).mockResolvedValueOnce({ status: 'running', request_id: requestId, execution_id: '44444444-4444-4444-8444-444444444444', recovery_required: false, dispatch: { content: 'Open the door', existing_user_message_id: null, llm: { selection: { mode: 'inherit' } } } })

            fireEvent.click(screen.getByRole('button', { name: 'Try again' }))
            expect(await screen.findByText('This request is still running. Wait a moment, then try again to pick up its result.')).toBeInTheDocument()
            expect(sendChat).toHaveBeenCalledOnce()
        })

        it('starts a fresh reply in the same slot once the spent turn is confirmed', async () => {
            const { handlers, sendChat, config, requestId } = sendFirstTurn()
            act(() => handlers().onError?.('Chat execution failed.', { category: 'conflict', code: 'LLM_EXECUTION_FINISHED', requestId }))

            fireEvent.click(screen.getByRole('button', { name: 'Try again' }))
            await waitFor(() => expect(sendChat).toHaveBeenCalledTimes(2))
            expect(apiService.reconcileChatTurn).toHaveBeenCalledOnce()
            expect(config.deleteMessage).not.toHaveBeenCalled()
            expect(sendChat.mock.calls[1]).toEqual(textOnlyTurn('Open the door', 100))
            expect(sendChat.mock.calls[1][1]).not.toBe(requestId)
        })

        it('shows a stopped reply as a notice without a connection error', async () => {
            const { handlers } = sendFirstTurn()
            act(() => {
                handlers().onDelta?.(JSON.stringify({ segments: [{ kind: 'narrator', content: 'The door creaks' }] }))
                handlers().onDone?.({ interrupted: true, userMessageId: 100, assistantMessageId: 201, turnId: 'turn-1' })
            })
            const notice = await screen.findByTestId('unsaved-reply')
            expect(notice).toHaveTextContent('You stopped this reply')
            expect(screen.queryByText('The door creaks')).toBeNull()
            expect(screen.queryByRole('alert')).toBeNull()
        })
    })

    describe('Workspace R1', () => {
        function captureHandlers(sendChat = vi.fn()) {
            const ref: { current: import('../hooks/useAdventureChatSocket').AdventureChatHandlers } = { current: {} }
            hookMocks.useAdventureChatSocket.mockImplementation((_sessionId: unknown, h: typeof ref.current) => {
                ref.current = h
                return { status: 'open', sendChat, sendTts: vi.fn(), cancel: vi.fn() }
            })
            return ref
        }

        it('turns an archived workspace into a read-only notice instead of a failure with retry', async () => {
            const sendChat = vi.fn()
            const handlers = captureHandlers(sendChat)
            renderPanel(makeConfig())
            fireEvent.change(screen.getByLabelText('Message'), { target: { value: 'Open the gate' } })
            fireEvent.click(screen.getByLabelText('Send message'))
            await waitFor(() => expect(sendChat).toHaveBeenCalledOnce())

            act(() => handlers.current.onError?.('Workspace archived.', { category: 'conflict', code: 'WORKSPACE_ARCHIVED', requestId: sendChat.mock.calls[0][1] }))

            const notice = await screen.findByTestId('chat-read-only')
            expect(notice).toHaveTextContent('This workspace is archived. Restore it to continue the conversation.')
            expect(screen.queryByLabelText('Message')).toBeNull()
            expect(screen.queryByRole('button', { name: 'Try again' })).toBeNull()
            expect(screen.queryByRole('button', { name: 'Retry' })).toBeNull()
            expect(screen.queryByRole('alert')).toBeNull()
            expect(screen.queryByLabelText('Regenerate')).toBeNull()
        })

        it('explains a conversation the server no longer finds in this workspace', async () => {
            const handlers = captureHandlers()
            renderPanel(makeConfig())
            act(() => handlers.current.onError?.('This conversation is not available in this workspace.', { category: 'not_found', code: 'CHAT_SESSION_NOT_FOUND' }))

            expect(await screen.findByTestId('chat-read-only')).toHaveTextContent('This conversation is not available in this workspace.')
            expect(screen.queryByText(/reconnecting/i)).toBeNull()
        })

        it('opens a session of an archived workspace read-only', () => {
            workspace = createWorkspaceTestState({
                api: apiService,
                workspaces: [
                    testWorkspace(TEST_WORKSPACE_ID, 'Main library'),
                    testWorkspace(OTHER_WORKSPACE_ID, 'Novel A', { archived_at: '2026-10-02T00:00:00Z' }),
                ],
            })
            renderPanel(makeConfig({ workspaceId: OTHER_WORKSPACE_ID }))

            expect(screen.getByTestId('chat-read-only')).toHaveTextContent('This workspace is archived.')
        })

        it('keeps stored narration playable but stops requesting it in an archived workspace', () => {
            workspace = createWorkspaceTestState({
                api: apiService,
                workspaces: [
                    testWorkspace(TEST_WORKSPACE_ID, 'Main library'),
                    testWorkspace(OTHER_WORKSPACE_ID, 'Novel A', { archived_at: '2026-10-02T00:00:00Z' }),
                ],
            })
            const narrated: TurnEntry[] = [
                ...initialTurns,
                { id: '102', type: 'user', content: 'Listen', timestamp: '2026-06-04T00:00:02' },
                {
                    id: '103',
                    type: 'ai',
                    content: 'A song drifts in.',
                    timestamp: '2026-06-04T00:00:03',
                    assistantMessageId: 103,
                    turnId: 'turn-3',
                    ttsSegments: [{ segment_index: 0, status: 'completed', job_id: 'tts-103', url: '/tts/assets/asset-103.mp3' }],
                },
            ]
            renderPanel(makeConfig({ workspaceId: OTHER_WORKSPACE_ID }), narrated)

            // Only the stored clip offers Play; the turn without audio offers nothing to request.
            expect(screen.getAllByRole('button', { name: 'Play narration' })).toHaveLength(1)
            expect(screen.getByText('AI voice')).toBeInTheDocument()
        })

        it('offers narration requests in an active workspace', () => {
            renderPanel(makeConfig())
            expect(screen.getByRole('button', { name: 'Play narration' })).toBeInTheDocument()
        })

        it('shows the archived notice for a workspace_archived narration refusal', async () => {
            const handlers = captureHandlers()
            renderPanel(makeConfig())
            act(() => handlers.current.onTtsFailed?.({
                type: 'tts_failed',
                adventure_id: 7,
                assistant_message_id: 101,
                turn_id: 'turn-1',
                job_id: null,
                status: 'invalid',
                error: { category: 'invalid', detail: 'Workspace archived.', code: 'workspace_archived', retryable: false },
            }))

            expect(await screen.findByTestId('chat-read-only')).toHaveTextContent('This workspace is archived. Restore it to continue the conversation.')
            expect(screen.queryByText(/Narration failed/)).toBeNull()
            expect(screen.queryByRole('button', { name: 'Play narration' })).toBeNull()
        })

        it('passes the session workspace to the socket and keeps it after a switch', () => {
            const view = renderPanel(makeConfig())
            expect(hookMocks.useAdventureChatSocket).toHaveBeenLastCalledWith(7, expect.any(Object), 'token', 'adventure-sessions', undefined, TEST_WORKSPACE_ID, undefined)

            workspace.switchTo(OTHER_WORKSPACE_ID)
            view.rerenderWorkspace()
            // The hook closes it because the session's workspace is no longer selected; it never moves.
            expect(hookMocks.useAdventureChatSocket).toHaveBeenLastCalledWith(7, expect.any(Object), 'token', 'adventure-sessions', undefined, TEST_WORKSPACE_ID, undefined)
        })
    })
})

describe('InteractionCenterPanel narration allowance (D24)', () => {
    beforeEach(() => {
        vi.restoreAllMocks()
        workspace = createWorkspaceTestState({ api: apiService })
        hookMocks.pageFocused = true
        vi.spyOn(apiService, 'listLorebookAttachments').mockResolvedValue([])
        // Auto-narrate also reads the capabilities (pause flag); keep it offline.
        vi.spyOn(apiService, 'getVoiceCapabilities').mockRejectedValue(new Error('offline'))
        hookMocks.useAdventureChatSocket.mockReturnValue({ status: 'open', sendChat: vi.fn(), sendTts: vi.fn(), cancel: vi.fn() })
        Object.defineProperty(HTMLElement.prototype, 'scrollIntoView', { configurable: true, value: vi.fn() })
    })

    function narrationBalance(used: number) {
        const balance = creditFixture()
        Object.assign(balance.limits.tts_generation, { quantity_used: used, quantity_limit: 2500 })
        vi.spyOn(account, 'useCredits').mockReturnValue({ balance, failed: false, reload: vi.fn() })
    }

    it('reads nothing while narration is not in use', () => {
        const getUserProfile = vi.spyOn(apiService, 'getUserProfile')
        renderPanel(makeConfig())
        expect(getUserProfile).not.toHaveBeenCalled()
        expect(screen.queryByTestId('narration-allowance')).not.toBeInTheDocument()
    })

    it('shows the characters left while auto-narrate is on', async () => {
        localStorage.setItem('test:autonarrate:7', '1')
        narrationBalance(500)
        renderPanel(makeConfig())

        expect(await screen.findByTestId('narration-allowance')).toHaveTextContent('2,000 narration characters left today')
    })

    it('shows the daily-limit copy once the characters run out', async () => {
        localStorage.setItem('test:autonarrate:7', '1')
        narrationBalance(2500)
        renderPanel(makeConfig())

        expect(await screen.findByTestId('narration-allowance')).toHaveTextContent('Daily voice limit reached. Narration resumes tomorrow.')
    })

    it('stays hidden while the balance is unavailable', async () => {
        localStorage.setItem('test:autonarrate:7', '1')
        const getUserProfile = vi.spyOn(apiService, 'getUserProfile')
        vi.spyOn(account, 'useCredits').mockReturnValue({ balance: null, failed: true, reload: vi.fn() })
        renderPanel(makeConfig())

        expect(getUserProfile).not.toHaveBeenCalled()
        expect(screen.queryByTestId('narration-allowance')).not.toBeInTheDocument()
    })
})

describe('InteractionCenterPanel auto-narration pause (D37)', () => {
    type Handlers = import('../hooks/useAdventureChatSocket').AdventureChatHandlers

    beforeEach(() => {
        vi.restoreAllMocks()
        workspace = createWorkspaceTestState({ api: apiService })
        hookMocks.pageFocused = true
        vi.spyOn(apiService, 'listLorebookAttachments').mockResolvedValue([])
        Object.defineProperty(HTMLElement.prototype, 'scrollIntoView', { configurable: true, value: vi.fn() })
        localStorage.setItem('test:autonarrate:7', '1')
    })

    function capabilities(status?: Record<string, boolean>) {
        return toVoiceCapabilities({ providers: [], ...(status ? { status } : {}) })!
    }

    function captureSocket() {
        const ref: { current: Handlers } = { current: {} }
        const sendChat = vi.fn()
        const sendTts = vi.fn()
        hookMocks.useAdventureChatSocket.mockImplementation((_sessionId: unknown, h: Handlers) => {
            ref.current = h
            return { status: 'open', sendChat, sendTts, cancel: vi.fn() }
        })
        return { handlers: ref, sendChat, sendTts }
    }

    async function finishTurn(socket: ReturnType<typeof captureSocket>) {
        fireEvent.change(screen.getByLabelText('Message'), { target: { value: 'Open the gate' } })
        fireEvent.click(screen.getByLabelText('Send message'))
        await waitFor(() => expect(socket.sendChat).toHaveBeenCalledOnce())
        act(() => {
            socket.handlers.current.onTurnStarted?.({ type: 'turn_started', user_message_id: 200, assistant_message_id: 201, turn_id: 'turn-2' })
            socket.handlers.current.onDelta?.(JSON.stringify({ segments: [{ kind: 'narrator', content: 'The gate creaks.' }] }))
            socket.handlers.current.onDone?.({ interrupted: false, userMessageId: 200, assistantMessageId: 201, turnId: 'turn-2' })
        })
    }

    it('hides narration and makes no voice requests with voices off, even with calls and a saved preference on', async () => {
        setTestFeatureFlags({ voices: false })
        setTestFeatureFlags({ calls: true })
        const getCapabilities = vi.spyOn(apiService, 'getVoiceCapabilities').mockResolvedValue(capabilities())
        const getTtsJob = vi.spyOn(apiService, 'getTtsJob')
        const socket = captureSocket()
        renderPanel(makeConfig())
        await act(async () => {})
        expect(screen.queryByRole('button', { name: /auto.narrat/i })).not.toBeInTheDocument()
        expect(screen.queryByRole('button', { name: /narrat/i })).not.toBeInTheDocument()
        expect(screen.queryByTestId('narration-availability-status')).not.toBeInTheDocument()
        await finishTurn(socket)
        expect(socket.sendTts).not.toHaveBeenCalled()
        expect(getCapabilities).not.toHaveBeenCalled()
        expect(getTtsJob).not.toHaveBeenCalled()
        expect(localStorage.getItem('test:autonarrate:7')).toBe('1')
    })

    it('omits automatic narration visibly if no per-turn budget was confirmed', async () => {
        vi.spyOn(apiService, 'getVoiceCapabilities').mockResolvedValue(capabilities())
        const socket = captureSocket()
        renderPanel(makeConfig())
        await finishTurn(socket)
        expect(socket.sendTts).not.toHaveBeenCalled()
        expect(await screen.findByText(/Automatic narration skipped/)).toBeInTheDocument()
        expect(screen.getByText('The gate creaks.', { selector: 'p' })).toBeVisible()
    })

    it('auto-narrates with calls off when the parent voices flag is on', async () => {
        vi.spyOn(account, 'useCredits').mockReturnValue({ balance: creditFixture(), failed: false, reload: vi.fn() })
        setTestFeatureFlags({ voices: true })
        setTestFeatureFlags({ calls: false })
        const getCapabilities = vi.spyOn(apiService, 'getVoiceCapabilities').mockResolvedValue(capabilities())
        const socket = captureSocket()
        renderPanel(makeConfig())
        await waitFor(() => expect(getCapabilities).toHaveBeenCalled())

        fireEvent.change(screen.getByRole('spinbutton', { name: /Automatic narration/ }), { target: { value: '3' } })
        await finishTurn(socket)

        expect(socket.sendTts).toHaveBeenCalledWith(201, 'turn-2', expect.any(String), 'auto', 3)
        expect(screen.queryByTestId('auto-narration-paused')).toBeNull()
    })

    it('skips the auto request and shows the notice while capabilities report auto_narration_paused', async () => {
        vi.spyOn(apiService, 'getVoiceCapabilities').mockResolvedValue(capabilities({ auto_narration_paused: true }))
        const socket = captureSocket()
        renderPanel(makeConfig())

        expect(await screen.findByTestId('auto-narration-paused')).toHaveTextContent('Auto-narration is paused for now. You can still play turns.')
        await finishTurn(socket)

        expect(socket.sendTts).not.toHaveBeenCalled()
        // Manual play still requests narration.
        fireEvent.click(screen.getAllByRole('button', { name: 'Play narration' })[0])
        expect(socket.sendTts).toHaveBeenCalledWith(101, 'turn-1', expect.any(String))
    })

    it('returns to Play immediately after declining the price and ignores a dismissal from an older request', async () => {
        vi.spyOn(apiService, 'getVoiceCapabilities').mockResolvedValue(capabilities())
        const socket = captureSocket()
        renderPanel(makeConfig())
        fireEvent.click(screen.getByRole('button', { name: 'Play narration' }))
        const id = socket.sendTts.mock.calls[0][2]
        act(() => socket.handlers.current.onTtsDismissed?.(101, 'older'))
        expect(screen.queryByRole('button', { name: 'Play narration' })).toBeNull()
        act(() => socket.handlers.current.onTtsDismissed?.(101, id))
        expect(screen.getByRole('button', { name: 'Play narration' })).toBeEnabled()
        expect(screen.queryByRole('alert')).toBeNull()
        expect(socket.sendTts).toHaveBeenCalledOnce()
    })

    it('clears the failed narration banner on retry and never polls the failed job again when pricing is canceled', async () => {
        vi.spyOn(apiService, 'getVoiceCapabilities').mockResolvedValue(capabilities())
        const getJob = vi.spyOn(apiService, 'getTtsJob')
        const socket = captureSocket()
        renderPanel(makeConfig())
        act(() => socket.handlers.current.onTtsFailed?.({
            type: 'tts_failed', adventure_id: 7, assistant_message_id: 101, turn_id: 'turn-1',
            job_id: 'failed-audio', status: 'failed',
            error: { category: 'internal', detail: 'TTS generation failed.', retryable: true },
        }))
        expect(await screen.findByRole('alert')).toHaveTextContent('Narration failed')
        fireEvent.click(screen.getByRole('button', { name: /tap to retry/i }))
        expect(screen.queryByRole('alert')).toBeNull()
        expect(socket.sendTts).toHaveBeenCalledOnce()
        act(() => socket.handlers.current.onTtsDismissed?.(101, socket.sendTts.mock.calls[0][2]))
        expect(screen.getByRole('button', { name: 'Play narration' })).toBeEnabled()
        expect(getJob).not.toHaveBeenCalled()
    })

    it('treats a tts_failed auto_narration_paused refusal as a pause, not a failure', async () => {
        vi.spyOn(apiService, 'getVoiceCapabilities').mockResolvedValue(capabilities())
        const socket = captureSocket()
        renderPanel(makeConfig())

        act(() => socket.handlers.current.onTtsFailed?.({
            type: 'tts_failed',
            adventure_id: 7,
            assistant_message_id: 101,
            turn_id: 'turn-1',
            job_id: null,
            status: 'unavailable',
            error: { category: 'unavailable', detail: 'Auto-narration is paused.', code: 'auto_narration_paused', retryable: false },
        }))

        expect(await screen.findByTestId('auto-narration-paused')).toBeInTheDocument()
        expect(screen.queryByRole('alert')).toBeNull()
        expect(screen.queryByText(/Narration failed/)).toBeNull()
        // The refused turn stays playable by hand, not marked failed.
        expect(screen.getByRole('button', { name: 'Play narration' })).toBeInTheDocument()

        await finishTurn(socket)
        expect(socket.sendTts).not.toHaveBeenCalled()
    })

    it('reports a tapped request refused with auto_narration_paused as a failure, not a silent pause', async () => {
        vi.spyOn(apiService, 'getVoiceCapabilities').mockResolvedValue(capabilities())
        const socket = captureSocket()
        renderPanel(makeConfig())

        fireEvent.click(screen.getAllByRole('button', { name: 'Play narration' })[0])
        expect(socket.sendTts).toHaveBeenCalledWith(101, 'turn-1', expect.any(String))
        act(() => socket.handlers.current.onTtsFailed?.({
            type: 'tts_failed',
            adventure_id: 7,
            assistant_message_id: 101,
            turn_id: 'turn-1',
            job_id: null,
            status: 'unavailable',
            error: { category: 'unavailable', detail: 'Auto-narration is paused.', code: 'auto_narration_paused', retryable: false },
        }))

        expect(await screen.findByRole('alert')).toHaveTextContent('Narration failed: Auto-narration is paused.')
        expect(screen.queryByTestId('auto-narration-paused')).toBeNull()
        // The pending spinner is rolled back so the turn can be tried again.
        expect(screen.getAllByRole('button', { name: 'Play narration' })[0]).toBeInTheDocument()
    })

    it('keeps the pause live region mounted so a mid-session pause is announced', async () => {
        vi.spyOn(apiService, 'getVoiceCapabilities').mockResolvedValue(capabilities())
        const socket = captureSocket()
        renderPanel(makeConfig())

        const region = screen.getByTestId('auto-narration-status')
        expect(region).toHaveAttribute('role', 'status')
        expect(region).toHaveAttribute('aria-live', 'polite')
        expect(region).toBeEmptyDOMElement()

        act(() => socket.handlers.current.onTtsFailed?.({
            type: 'tts_failed',
            adventure_id: 7,
            assistant_message_id: 101,
            turn_id: 'turn-1',
            job_id: null,
            status: 'unavailable',
            error: { category: 'unavailable', detail: 'Auto-narration is paused.', code: 'auto_narration_paused', retryable: false },
        }))

        expect(await screen.findByTestId('auto-narration-paused')).toBeInTheDocument()
        expect(screen.getByTestId('auto-narration-status')).toBe(region)
        expect(region).toContainElement(screen.getByTestId('auto-narration-paused'))
    })

    it('shows no pause notice while auto-narrate is off', async () => {
        localStorage.setItem('test:autonarrate:7', '0')
        // Read for narration availability (09 §7); the pause flag itself is ignored.
        const getCapabilities = vi.spyOn(apiService, 'getVoiceCapabilities').mockResolvedValue(capabilities({ auto_narration_paused: true }))
        captureSocket()
        renderPanel(makeConfig())

        await waitFor(() => expect(getCapabilities).toHaveBeenCalled())
        await act(async () => {})
        expect(screen.queryByTestId('auto-narration-paused')).toBeNull()
        expect(screen.queryByTestId('auto-narration-status')).toBeNull()
        expect(screen.queryByTestId('narration-unavailable')).toBeNull()
    })

    it('disables narrate with copy and requests nothing while narration is unavailable', async () => {
        vi.spyOn(apiService, 'getVoiceCapabilities').mockResolvedValue(capabilities({ narration_available: false, calls_available: true }))
        const socket = captureSocket()
        renderPanel(makeConfig())

        // The live region is mounted before the switch-off lands, so the notice is announced.
        const region = screen.getByTestId('narration-availability-status')
        expect(region).toHaveAttribute('role', 'status')
        expect(region).toBeEmptyDOMElement()
        expect(await screen.findByTestId('narration-unavailable')).toHaveTextContent('Narration is unavailable right now. Saved narration still plays.')
        expect(screen.getByTestId('narration-availability-status')).toBe(region)
        expect(region).toContainElement(screen.getByTestId('narration-unavailable'))
        const button = screen.getByRole('button', { name: 'Narration is unavailable right now' })
        expect(button).toBeDisabled()
        expect(screen.queryByRole('button', { name: 'Play narration' })).toBeNull()
        fireEvent.click(button)
        // The pause notice does not stack on top of the unavailable one.
        expect(screen.queryByTestId('auto-narration-paused')).toBeNull()

        await finishTurn(socket)
        expect(socket.sendTts).not.toHaveBeenCalled()
    })

    it('fails open: a capabilities response without narration_available keeps narrate enabled', async () => {
        localStorage.setItem('test:autonarrate:7', '0')
        const getCapabilities = vi.spyOn(apiService, 'getVoiceCapabilities').mockResolvedValue(capabilities({ calls_available: false }))
        const socket = captureSocket()
        renderPanel(makeConfig())

        await waitFor(() => expect(getCapabilities).toHaveBeenCalled())
        await act(async () => {})
        expect(screen.queryByTestId('narration-unavailable')).toBeNull()
        fireEvent.click(screen.getByRole('button', { name: 'Play narration' }))
        expect(socket.sendTts).toHaveBeenCalledWith(101, 'turn-1', expect.any(String))
    })
})
