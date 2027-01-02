import { act, fireEvent, render, screen, waitFor, within } from '@testing-library/react'
import { afterEach, beforeAll, beforeEach, describe, expect, it, vi } from 'vitest'
import type { CatalogPage, Character, CharacterVoiceV2, CharacterVoiceV3, StoredCharacterVoice, VoiceCapabilities, VoiceContext } from '@/shared/types'
import type { VoiceCallState } from '@/shared/types/voice.types'
import { apiService } from '@/infrastructure/api'
import { authSession } from '@/infrastructure/api/authSession'
import { setAllTestFeatureFlags } from '@/shared/hooks/testing/featureFlagTestUtils'
import { toVoiceCapabilities } from '@/shared/voice/voiceCapabilities'
import { BFF_R0_BODY } from '@/shared/voice/voiceCapabilities.fixtures'
import fishContract from '@/shared/voice/fishAudioContract.fixture.json'
import { createWorkspaceTestState, TEST_WORKSPACE_ID, testWorkspace, WorkspaceTestProvider } from '@/shared/hooks/testing/workspaceTestUtils'
import { installVoiceNarrationCopy } from '@/test-utils/voiceNarrationCopy'
import { voiceFromCatalog } from '@/features/voices/voiceFromCatalog'
import { voiceFromPreset } from '@/features/voices/voiceFromPreset'
import {
    ELDRIN,
    LIST_KEYS,
    MAREN,
    ORRIN_NARRATION_ONLY,
    SAVED_HARBOUR,
    SAVED_LIGHTHOUSE,
    USABLE,
    listContext,
    listVoice,
    refusedEverywhere,
    savedVoice,
} from '@/features/voices/voiceListFixtures'
import { clearVoiceListMemory } from '@/features/voices/voiceListMemory'
import { readCallVoicePick, saveCallVoicePick } from '../callVoicePick'
import { CallScreen } from './CallScreen'

const controller = vi.hoisted(() => ({
    state: 'idle' as VoiceCallState,
    error: null as null | { category: string; code?: string; message: string; fatal?: boolean },
    startCall: vi.fn(async () => true),
    options: null as null | { callVoice?: unknown },
}))
const model = vi.hoisted(() => ({ unassigned: false, disabled: false }))

vi.mock('@/features/interaction/hooks/useVoiceCallController', () => ({
    useVoiceCallController: (options: { callVoice?: unknown }) => {
        controller.options = options
        return {
            state: controller.state, isMuted: false, elapsedSeconds: 0, remainingSeconds: null, inputLevel: 0,
            transcript: null, assistantText: '', transcriptLines: [], error: controller.error, endReason: null,
            autoplayBlocked: false, echoCancellationOff: false, audioFormat: null, effectiveVoice: null,
            originalVoiceName: null, substitutionReason: null, replacedVoiceName: null, audioUnsupported: false,
            startCall: controller.startCall, endCall: vi.fn(async () => undefined), resumePlayback: vi.fn(),
            dismissError: vi.fn(), mute: vi.fn(), unmute: vi.fn(), bargeIn: vi.fn(),
        }
    },
}))

vi.mock('@/app/hooks', () => ({
    useAuth: () => ({ isAuthenticated: true, token: 'token', userHash: 'user-a' }),
    useData: () => ({ refreshCharacterChatVoice: vi.fn() }),
}))

// The shared model choice says whether anything can run the conversation; the picker itself is a stand-in.
vi.mock('@/shared/ai/useModelChoice', () => ({
    useModelChoice: () => ({ status: 'ready', app: [{ profile_id: 'other-builtin' }], current: model.unassigned ? null : { profile_id: 'call-model', name: 'Haiku' } }),
}))
vi.mock('@/features/llmProfiles/ModelPicker', () => ({
    ModelPicker: ({ disabled = false, onSelectionChange }: { disabled?: boolean; onSelectionChange: (pick: unknown) => void }) => {
        model.disabled = disabled
        return <button disabled={disabled} onClick={() => onSelectionChange({ mode: 'profile', profile_id: 'other-builtin' })}>
            {model.unassigned ? 'No model' : 'Haiku'}</button>
    },
}))


/** The chat's own voice: a Fish voice while Fish has no call runtime. */
const FISH: CharacterVoiceV3 = {
    schema_version: 3, provider: 'fish_audio', voice_key: LIST_KEYS.wren, voice_name: 'Marisol',
    settings: null, language_code: 'es', preset_id: null, preset_name: null,
}
const FISH_ENTRY = listVoice({ voice_key: LIST_KEYS.wren, display_name: 'Marisol', provider: 'fish_audio', usable: refusedEverywhere('provider_unavailable') })
const ELEVEN: CharacterVoiceV2 = voiceFromCatalog(MAREN) as CharacterVoiceV2
const savedFish = (model_id: 'drama-3' | 's3-pro') => savedVoice({
    preset_id: 'saved-marisol', name: 'Marisol · Español', provider: 'fish_audio', schema_version: 3,
    model_id, settings: null, emotion: null, language_code: 'es',
    voice: { ...FISH_ENTRY, usable: USABLE }, usable: USABLE,
})

const catalogPage = (): CatalogPage => ({ items: [ELDRIN, MAREN], next_cursor: null, version: 'cat-call' })
const callContext = (extra: Partial<VoiceContext> = {}) => listContext({ saved: [SAVED_HARBOUR, SAVED_LIGHTHOUSE], voices: [FISH_ENTRY, MAREN, ORRIN_NARRATION_ONLY], ...extra })

let account = 0
let getVoiceContext: ReturnType<typeof vi.spyOn>
let listVoiceCatalog: ReturnType<typeof vi.spyOn>

function renderCall(voice: StoredCharacterVoice | null, onSwitchToText = vi.fn(), initialSessionId = 7) {
    const character = { id: 'char-1', name: 'Lyra', role: 'character', image_url: null, voice } as unknown as Character
    const workspace = createWorkspaceTestState({ workspaces: [testWorkspace(TEST_WORKSPACE_ID, 'Main library')] })
    const element = (sessionId = initialSessionId) => (
        <WorkspaceTestProvider state={workspace}>
            <CallScreen character={character} sessionId={sessionId} workspaceId={TEST_WORKSPACE_ID} onSwitchToText={onSwitchToText} />
        </WorkspaceTestProvider>
    )
    const view = render(element())
    return { ...view, rerenderCall: (sessionId?: number) => view.rerender(element(sessionId)) }
}

const startButton = () => screen.getByRole('button', { name: 'I consent and start call' })
const startDialog = () => screen.getByRole('dialog', { name: 'Start a voice call' })

beforeAll(() => installVoiceNarrationCopy())

beforeEach(() => {
    // A new account per test (the shared voice store and list memory start empty), with every feature granted.
    authSession.authenticate(`usr-call-setup-${++account}`, 'call-setup-token')
    setAllTestFeatureFlags(true)
    clearVoiceListMemory()
    vi.spyOn(apiService, 'getVoiceCapabilities').mockResolvedValue(toVoiceCapabilities(BFF_R0_BODY) as VoiceCapabilities)
    getVoiceContext = vi.spyOn(apiService, 'getVoiceContext').mockResolvedValue(callContext())
    listVoiceCatalog = vi.spyOn(apiService, 'listVoiceCatalog').mockResolvedValue(catalogPage())
    vi.spyOn(apiService, 'fetchProtectedMediaBlob').mockResolvedValue(new Blob(['audio'], { type: 'audio/mpeg' }))
    Object.assign(URL, { createObjectURL: vi.fn(() => 'blob:sample'), revokeObjectURL: vi.fn() })
    vi.spyOn(window.HTMLMediaElement.prototype, 'pause').mockImplementation(() => undefined)
    vi.spyOn(window.HTMLMediaElement.prototype, 'load').mockImplementation(() => undefined)
    Object.assign(controller, { state: 'idle', error: null, options: null })
    controller.startCall.mockClear()
    model.unassigned = false
    model.disabled = false
})

afterEach(() => {
    localStorage.clear()
    vi.restoreAllMocks()
})

describe('CallScreen call setup', () => {
    it('uses the chat microphone disclosure even with an ElevenLabs playback voice', async () => {
        const capabilities = toVoiceCapabilities({
            ...BFF_R0_BODY, call_input: {
                mode: 'pcm_v1', provider: 'fish', model: 'transcribe-stream-2', consent_version: 'voice-v4',
            },
        })
        getVoiceContext.mockResolvedValue(callContext({ capabilities }))
        renderCall(ELEVEN)
        await waitFor(() => expect(startButton()).toBeEnabled())
        expect(startDialog()).toHaveTextContent('Fish Audio receives live audio')
        expect(startDialog()).toHaveTextContent('Silero')
        expect(startDialog()).not.toHaveTextContent('Groq')
        expect(controller.options).toMatchObject({ consentVersion: 'voice-v4' })
    })

    it('holds a call the server says cannot start on its voice, until another voice is picked in the same dialog', async () => {
        renderCall(FISH)

        expect(within(startDialog()).getByTestId('call-setup-voice')).toHaveTextContent('Marisol')
        expect(await within(startDialog()).findByTestId('call-setup-voice-unavailable')).toBeInTheDocument()
        expect(startButton()).toBeDisabled()
        // Read in the scope of the chat the call would start in, naming its voice.
        expect(getVoiceContext.mock.calls[0][1]).toMatchObject({ callSessionId: 7, keys: [LIST_KEYS.wren] })

        fireEvent.click(within(startDialog()).getByRole('button', { name: 'Change voice' }))

        // The voice list is a step of the start dialog: still one dialog, now titled for whose voice it is.
        expect(screen.getAllByRole('dialog')).toHaveLength(1)
        const step = screen.getByRole('dialog', { name: 'Voice for Lyra' })
        expect(within(step).getByTestId('voice-list')).toBeInTheDocument()
        expect(within(step).getByTestId('voice-picker')).toHaveAttribute('data-surface', 'call')
        expect(screen.getByTestId('voice-consent-step')).toHaveFocus()

        // Only voices that work in calls, judged for this chat.
        const rows = await within(step).findAllByTestId('voice-row')
        expect(rows).toHaveLength(2)
        expect(listVoiceCatalog.mock.calls[0][0]).toMatchObject({ works_in_calls: true })
        expect(listVoiceCatalog.mock.calls[0][2]).toMatchObject({ callSessionId: 7 })

        fireEvent.click(within(step).getByRole('button', { name: 'Use Eldrin' }))

        // Back on the setup, with that voice.
        const dialog = startDialog()
        expect(screen.getAllByRole('dialog')).toHaveLength(1)
        expect(within(dialog).getByTestId('call-setup-voice')).toHaveTextContent('Eldrin')
        expect(within(dialog).getByText('Calls only')).toBeInTheDocument()
        expect(within(dialog).getByRole('button', { name: 'Change voice' })).toHaveFocus()
        await waitFor(() => expect(startButton()).toBeEnabled())
        expect(controller.options?.callVoice).toEqual(voiceFromCatalog(ELDRIN))
        expect(readCallVoicePick('user-a', 'char-1')).toEqual(voiceFromCatalog(ELDRIN))

        fireEvent.click(startButton())
        await waitFor(() => expect(controller.startCall).toHaveBeenCalledTimes(1))
    })

    it('“Back to call setup” and Escape return to the setup unchanged', async () => {
        const onSwitchToText = vi.fn()
        renderCall(ELEVEN, onSwitchToText)
        await waitFor(() => expect(startButton()).toBeEnabled())

        fireEvent.click(screen.getByRole('button', { name: 'Change voice' }))
        expect(screen.getByRole('dialog', { name: 'Voice for Lyra' })).toBeInTheDocument()
        fireEvent.click(screen.getByRole('button', { name: 'Back to call setup' }))
        expect(startDialog()).toBeInTheDocument()
        expect(screen.getByRole('button', { name: 'Change voice' })).toHaveFocus()

        fireEvent.click(screen.getByRole('button', { name: 'Change voice' }))
        fireEvent.keyDown(document, { key: 'Escape' })
        expect(screen.getAllByRole('dialog')).toHaveLength(1)
        expect(startDialog()).toBeInTheDocument()
        expect(screen.getByTestId('call-setup-voice')).toHaveTextContent('Maren')
        expect(screen.queryByText('Calls only')).not.toBeInTheDocument()
        // Escape left the step, not the call.
        expect(onSwitchToText).not.toHaveBeenCalled()
        expect(readCallVoicePick('user-a', 'char-1')).toBeNull()
    })

    it('a saved voice the server refuses for calls cannot be picked in the step, and says why', async () => {
        renderCall(ELEVEN)
        fireEvent.click(screen.getByRole('button', { name: 'Change voice' }))
        const step = screen.getByRole('dialog', { name: 'Voice for Lyra' })
        fireEvent.click(within(step).getByRole('button', { name: 'Saved' }))
        const lighthouse = (await within(step).findAllByTestId('saved-voice-row')).find(row => row.dataset.rowKey === 'saved-lighthouse')!
        expect(within(lighthouse).getByTestId('voice-row-reason')).toHaveTextContent('Not for calls · Plays as Maren')
        const use = within(lighthouse).getByRole('button', { name: 'Use Lighthouse keeper' })
        expect(use).toHaveAttribute('aria-disabled', 'true')
        fireEvent.click(use)
        // Still choosing.
        expect(screen.getByRole('dialog', { name: 'Voice for Lyra' })).toBeInTheDocument()
        expect(readCallVoicePick('user-a', 'char-1')).toBeNull()

        // A saved voice that can take calls is picked with its settings.
        fireEvent.click(within(step).getByRole('button', { name: 'Use Harbour master' }))
        expect(screen.getByTestId('call-setup-voice')).toHaveTextContent('Eldrin')
        expect(controller.options?.callVoice).toEqual(voiceFromPreset(SAVED_HARBOUR))
    })

    it('stops a sample when the step goes back to the setup', async () => {
        renderCall(ELEVEN)
        fireEvent.click(screen.getByRole('button', { name: 'Change voice' }))
        const step = screen.getByRole('dialog', { name: 'Voice for Lyra' })
        const rows = await within(step).findAllByTestId('voice-row')
        fireEvent.click(within(rows[0]).getByRole('button', { name: /Play sample of Eldrin/ }))
        expect(await screen.findByTestId('voice-clip-player')).toBeInTheDocument()

        fireEvent.click(screen.getByRole('button', { name: 'Back to call setup' }))
        expect(screen.queryByTestId('voice-clip-player')).not.toBeInTheDocument()
    })

    it('picking the character’s own voice goes back to following the chat; a saved voice on it stays a pick', async () => {
        const own = voiceFromCatalog(ELDRIN)
        renderCall(own)
        fireEvent.click(screen.getByRole('button', { name: 'Change voice' }))
        const step = screen.getByRole('dialog', { name: 'Voice for Lyra' })
        // A catalog voice in use opens all voices.
        expect(within(step).getByTestId('voice-list')).toHaveAttribute('data-side', 'all')
        fireEvent.click(within(step).getByRole('button', { name: 'Saved' }))
        fireEvent.click(await within(step).findByRole('button', { name: 'Use Harbour master' }))
        // The same voice with its saved settings is a different voice to call with.
        expect(screen.getByText('Calls only')).toBeInTheDocument()
        expect(controller.options?.callVoice).toEqual(voiceFromPreset(SAVED_HARBOUR))

        fireEvent.click(screen.getByRole('button', { name: 'Change voice' }))
        const again = screen.getByRole('dialog', { name: 'Voice for Lyra' })
        fireEvent.click(within(again).getByRole('button', { name: 'All voices' }))
        const eldrin = (await within(again).findAllByTestId('voice-row')).find(row => row.dataset.rowKey === LIST_KEYS.eldrin)!
        fireEvent.click(within(eldrin).getByRole('button', { name: /^(Use|Selected:) Eldrin$/ }))
        expect(screen.queryByText('Calls only')).not.toBeInTheDocument()
        expect(controller.options?.callVoice).toBeNull()
        expect(readCallVoicePick('user-a', 'char-1')).toBeNull()
    })

    it('names the voice a call starts with when the chat’s own voice cannot take calls', async () => {
        renderCall(voiceFromCatalog(ORRIN_NARRATION_ONLY))
        expect(await screen.findByTestId('call-setup-plays-as')).toHaveTextContent('Plays as Maren')
        expect(screen.queryByTestId('call-setup-voice-unavailable')).not.toBeInTheDocument()
        expect(startButton()).toBeEnabled()
    })

    it('starts the next call with the remembered pick', async () => {
        const first = renderCall(FISH)
        fireEvent.click(screen.getByRole('button', { name: 'Change voice' }))
        fireEvent.click(await screen.findByRole('button', { name: 'Use Maren' }))
        first.unmount()

        renderCall(FISH)
        expect(screen.getByTestId('call-setup-voice')).toHaveTextContent('Maren')
        expect(controller.options?.callVoice).toEqual(ELEVEN)
        await waitFor(() => expect(startButton()).toBeEnabled())
    })

    // The same personal preset was edited between two calls.
    // The chat itself had a different voice. The setup, saved list and controller must agree.
    it('follows a personal voice from Drama 3 to S3 Pro when returning from Voice Studio', async () => {
        const previous = voiceFromPreset(savedFish('drama-3'))
        saveCallVoicePick('user-a', 'char-1', previous)
        getVoiceContext.mockResolvedValue(callContext({ saved: [savedFish('drama-3')] }))
        renderCall(ELEVEN)
        await waitFor(() => expect(getVoiceContext).toHaveBeenCalled())
        expect(controller.options?.callVoice).toEqual(previous)

        getVoiceContext.mockResolvedValue(callContext({ saved: [savedFish('s3-pro')] }))
        // Voice Studio publishes only a refresh notification. Selection data comes from the API.
        fireEvent(window, new StorageEvent('storage', { key: 'magic_worlds:refresh:voice', newValue: '1' }))
        expect(startButton()).toBeDisabled()
        await waitFor(() => expect(controller.options?.callVoice).toEqual(voiceFromPreset(savedFish('s3-pro'))))
        expect(screen.getByTestId('call-setup-voice')).toHaveTextContent('Fish Audio · S3 Pro')
        fireEvent.click(screen.getByRole('button', { name: 'Change voice' }))
        expect(screen.getByTestId('voice-picker-current')).toHaveTextContent('Fish Audio · S3 Pro')
        expect(screen.getByTestId('saved-voice-row')).toHaveTextContent('S3 Pro')
        expect(screen.queryByText(/Drama 3/)).not.toBeInTheDocument()
        fireEvent.click(screen.getByRole('button', { name: 'Back to call setup' }))
        getVoiceContext.mockResolvedValue(callContext({ saved: [savedFish('drama-3')] }))
        fireEvent.focus(window)
        await waitFor(() => expect(controller.options?.callVoice).toEqual(previous))
    })

    it('keeps the confirmed Fish model visible while a draft becomes a chat and loads its voices', async () => {
        const fish = fishContract.capabilities.providers[0]
        const capabilities = toVoiceCapabilities({
            consent_version_required: 'voice-v3',
            status: { calls_available: true, narration_available: true, auto_narration_paused: false },
            providers: [{ ...fish, operations: [...fish.operations, 'call'], surfaces: { ...fish.surfaces, call: fish.surfaces.preview } }],
        })!
        vi.mocked(apiService.getVoiceCapabilities).mockResolvedValue(capabilities)
        const current = savedFish('s3-pro')
        // The browser remembers the same personal preset from before the edit in Studio.
        saveCallVoicePick('user-a', 'char-1', voiceFromPreset(savedFish('drama-3')))
        const context = callContext({ saved: [current], capabilities })
        getVoiceContext.mockResolvedValue(context)
        const view = renderCall(ELEVEN, vi.fn(), Number.NaN)
        await waitFor(() => expect(startButton()).toBeEnabled())
        expect(screen.getByTestId('call-setup-voice')).toHaveTextContent('S3 Pro')

        let finishStart!: (started: boolean) => void
        controller.startCall.mockImplementationOnce(() => new Promise(resolve => { finishStart = resolve }))
        fireEvent.click(startButton())
        let finishRead!: (value: VoiceContext) => void
        getVoiceContext.mockImplementationOnce(() => new Promise<VoiceContext>(resolve => { finishRead = resolve }))
        view.rerenderCall(7)
        await waitFor(() => expect(finishRead).toBeDefined())
        expect(screen.getByTestId('call-setup-voice')).toHaveTextContent('S3 Pro')
        expect(controller.options?.callVoice).toEqual(voiceFromPreset(current))
        await act(async () => { finishRead(context); finishStart(true) })
    })

    it('waits for a conversation model before the call can start', async () => {
        model.unassigned = true
        renderCall(ELEVEN)

        expect(await screen.findByText('No model')).toBeInTheDocument()
        await waitFor(() => expect(startButton()).toBeDisabled())
        expect(controller.startCall).not.toHaveBeenCalled()
    })

    it('keeps a platform model local to this call and sends it only on start', async () => {
        renderCall(ELEVEN)
        await waitFor(() => expect(startButton()).toBeEnabled())
        const save = vi.spyOn(apiService, 'pickAiModel')
        fireEvent.click(within(startDialog()).getByRole('button', { name: 'Haiku' }))
        expect(controller.startCall).not.toHaveBeenCalled()
        expect(save).not.toHaveBeenCalled()
        fireEvent.click(startButton())
        await waitFor(() => expect(controller.startCall).toHaveBeenCalledWith(undefined, { mode: 'profile', profile_id: 'other-builtin' }))
    })

    it('checks the chat language before starting, and keeps a global voice independent of the one-call model', async () => {
        const published = { ...SAVED_HARBOUR, is_global: true }
        const save = vi.spyOn(apiService, 'pickAiModel')
        let finish!: (value: VoiceContext) => void
        getVoiceContext.mockImplementationOnce(() => new Promise<VoiceContext>(resolve => { finish = resolve }))
        getVoiceContext.mockResolvedValue(callContext({ saved: [published] }))
        renderCall(ELEVEN)
        expect(await screen.findByText('Checking the voice for this chat…')).toBeInTheDocument()
        expect(startButton()).toBeDisabled()
        await waitFor(() => expect(finish).toBeDefined())
        await act(async () => finish(callContext({ saved: [published] })))
        fireEvent.click(screen.getByRole('button', { name: 'Change voice' }))
        fireEvent.click(screen.getByRole('button', { name: 'Saved' }))
        fireEvent.click(await screen.findByRole('button', { name: 'Use Harbour master' }))
        expect(controller.options?.callVoice).toEqual(voiceFromPreset(published))
        expect(controller.startCall).not.toHaveBeenCalled()
        fireEvent.click(within(startDialog()).getByRole('button', { name: 'Haiku' }))
        expect(controller.startCall).not.toHaveBeenCalled()
        expect(save).not.toHaveBeenCalled()
        await waitFor(() => expect(startButton()).toBeEnabled())
        fireEvent.click(startButton())
        await waitFor(() => expect(controller.startCall).toHaveBeenCalledWith(undefined, { mode: 'profile', profile_id: 'other-builtin' }))
        expect(controller.options?.callVoice).toEqual(voiceFromPreset(published))
    })

    it('locks profile changes while the call is starting', async () => {
        let finish!: (started: boolean) => void
        controller.startCall.mockImplementationOnce(() => new Promise<boolean>(resolve => { finish = resolve }))
        renderCall(ELEVEN)
        await waitFor(() => expect(startButton()).toBeEnabled())
        expect(model.disabled).toBe(false)
        fireEvent.click(startButton())
        await waitFor(() => expect(model.disabled).toBe(true))
        await act(async () => { finish(true) })
    })

    it('reopens the setup from the end panel after a refusal it can fix, and "Not now" stays on the call screen', async () => {
        const onSwitchToText = vi.fn()
        const view = renderCall(ELEVEN, onSwitchToText)
        await waitFor(() => expect(startButton()).toBeEnabled())
        fireEvent.click(startButton())
        await waitFor(() => expect(screen.queryByRole('dialog')).toBeNull())

        Object.assign(controller, { state: 'error', error: { category: 'provider_submission', code: 'call_model_unavailable', message: 'raw', fatal: true } })
        view.rerenderCall()
        expect(screen.queryByRole('button', { name: 'Call again' })).not.toBeInTheDocument()
        fireEvent.click(screen.getByRole('button', { name: 'Call settings' }))
        expect(within(startDialog()).getByTestId('call-setup')).toBeInTheDocument()
        expect(screen.queryByTestId('voice-list')).not.toBeInTheDocument()

        fireEvent.click(screen.getByRole('button', { name: 'Not now' }))
        await waitFor(() => expect(screen.queryByRole('dialog')).toBeNull())
        expect(onSwitchToText).not.toHaveBeenCalled()
    })
})
