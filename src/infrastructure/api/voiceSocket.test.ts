import { setTestAccessToken } from '@/test-utils/authSession'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { VoiceSocket, configureVoiceSocketAuthRefresh } from './voiceSocket'
import type { VoiceSocketClientFrame } from '@/shared/types/voice.types'

const WORKSPACE_ID = '0f1e2d3c-4b5a-4978-8a6b-5c4d3e2f1a0b'

type Protocols = string | string[] | undefined

class MockWebSocket {
    static readonly CONNECTING = 0
    static readonly OPEN = 1
    static readonly CLOSING = 2
    static readonly CLOSED = 3
    static instances: MockWebSocket[] = []

    readonly url: string
    readonly protocols: Protocols
    readyState = MockWebSocket.CONNECTING
    onopen: ((event: Event) => void) | null = null
    onmessage: ((event: MessageEvent) => void) | null = null
    onclose: ((event: CloseEvent) => void) | null = null
    onerror: ((event: Event) => void) | null = null
    send = vi.fn()
    close = vi.fn((code?: number) => {
        this.readyState = MockWebSocket.CLOSED
        return code
    })

    constructor(url: string, protocols?: Protocols) {
        this.url = url
        this.protocols = protocols
        MockWebSocket.instances.push(this)
    }

    emitOpen(): void {
        this.readyState = MockWebSocket.OPEN
        this.onopen?.(new Event('open'))
    }

    emitMessage(message: unknown): void {
        this.onmessage?.({ data: JSON.stringify(message) } as MessageEvent)
    }

    emitClose(code: number): void {
        this.readyState = MockWebSocket.CLOSED
        this.onclose?.({ code } as CloseEvent)
    }
}

function protocolsOf(socket: MockWebSocket): string[] {
    return Array.isArray(socket.protocols) ? socket.protocols : [socket.protocols ?? '']
}

async function flushPromises(): Promise<void> {
    await Promise.resolve()
    await Promise.resolve()
}

function startFrame(): Extract<VoiceSocketClientFrame, { type: 'voice_start' }> {
    return {
        type: 'voice_start',
        client_call_id: 'call-1',
        audio: {
            preferred_encoding: 'audio/wav;codec=pcm_s16le',
            sample_rate: 16000,
            channels: 1,
            vad: { source: 'audio_worklet', aggressiveness: 'balanced' },
        },
        capabilities: { media_source_mp3: true, audio_worklet: true, media_recorder: false },
    }
}

const READY_FRAME = {
    type: 'voice_ready',
    voice_session_id: 'voice-1',
    server_time_ms: 1,
    limits: { max_call_seconds: 600, idle_timeout_seconds: 30, remaining_daily_seconds: 60 },
    upload_url: '/character-chats/7/voice-segments',
}

describe('VoiceSocket', () => {
    beforeEach(() => {
        vi.useRealTimers()
        vi.clearAllMocks()
        localStorage.clear()
        setTestAccessToken('old-token')

        MockWebSocket.instances = []
        vi.stubGlobal('WebSocket', MockWebSocket)
        vi.spyOn(console, 'error').mockImplementation(() => undefined)
        vi.spyOn(console, 'warn').mockImplementation(() => undefined)
        vi.spyOn(console, 'log').mockImplementation(() => undefined)
    })

    afterEach(() => {
        configureVoiceSocketAuthRefresh(null)
        vi.unstubAllGlobals()
        vi.restoreAllMocks()
        vi.useRealTimers()
    })

    it('opens the sibling ws-voice endpoint with the bearer subprotocol and sends voice_start', () => {
        const onMessage = vi.fn()
        const onStatusChange = vi.fn()
        const socket = new VoiceSocket(7, WORKSPACE_ID, { onMessage, onStatusChange })

        socket.connect(startFrame())
        expect(MockWebSocket.instances[0].url).toContain('/character-chats/7/ws-voice')
        expect(new URL(MockWebSocket.instances[0].url).searchParams.get('workspace_id')).toBe(WORKSPACE_ID)
        expect(protocolsOf(MockWebSocket.instances[0])).toEqual(['mw.bearer.v1', 'old-token'])

        MockWebSocket.instances[0].emitOpen()

        expect(onStatusChange).toHaveBeenLastCalledWith('open')
        expect(MockWebSocket.instances[0].send).toHaveBeenCalledWith(JSON.stringify(startFrame()))
    })

    it('admits microphone bytes only on the acknowledged generation and ignores old captions after reconnect', async () => {
        vi.useFakeTimers()
        const onMessage = vi.fn()
        const socket = new VoiceSocket(7, WORKSPACE_ID, { onMessage })
        const start = startFrame()
        start.capabilities.input_pcm_v1 = true
        start.audio.preferred_encoding = 'audio/pcm;codec=pcm_s16le'
        start.audio.vad = { source: 'silero' }
        const input = { mode: 'pcm_v1', provider: 'fish', model: 'transcribe-stream-2',
            sample_rate: 16000, channels: 1, frame_ms: 40, generation: 1 }
        const block = new ArrayBuffer(1288)
        new DataView(block).setUint32(0, 1)
        new DataView(block).setUint32(4, 1)
        socket.connect(start)
        const wire = MockWebSocket.instances[0]
        wire.emitOpen()
        expect(socket.sendInput(block)).toBe(false)
        wire.emitMessage({ ...READY_FRAME, input })
        expect(socket.sendInput(block.slice(0, 8))).toBe(false)
        expect(socket.sendInput(block)).toBe(true)
        expect(wire.send).toHaveBeenLastCalledWith(block)
        wire.emitClose(1006)
        expect(socket.sendInput(block)).toBe(false)
        await vi.advanceTimersByTimeAsync(1000)
        const next = MockWebSocket.instances[1]
        next.emitOpen()
        next.emitMessage({ type: 'voice_state_snapshot', voice_session_id: 'voice-1', status: 'active',
            state: 'listening', last_segment_seq: 0, last_audio_seq: 0, input: { ...input, generation: 2 } })
        expect(socket.sendInput(block)).toBe(false)
        const text = { type: 'voice_input_text', generation: 1, turn_seq: 1, revision: 1, state: 'draft', text: 'Hola.' }
        onMessage.mockClear()
        next.emitMessage(text)
        next.emitMessage({ ...text, generation: 2 })
        expect(onMessage).toHaveBeenCalledOnce()
        expect(onMessage).toHaveBeenCalledWith({ ...text, generation: 2 })
        socket.close()
    })

    it('refuses a different input route before sending any buffered microphone data', () => {
        const onMessage = vi.fn()
        const socket = new VoiceSocket(7, WORKSPACE_ID, { onMessage })
        const start = startFrame()
        start.capabilities.input_pcm_v1 = true
        socket.connect(start)
        const wire = MockWebSocket.instances[0]
        wire.emitOpen()
        wire.emitMessage({ ...READY_FRAME, input: { mode: 'segment_v1', provider: 'groq', model: 'whisper-large-v3' } })
        expect(onMessage).toHaveBeenCalledWith(expect.objectContaining({
            type: 'voice_error', code: 'asr_config_mismatch', fatal: true,
        }))
        expect(socket.sendInput(new ArrayBuffer(1288))).toBe(false)
        expect(wire.close).toHaveBeenCalledOnce()
    })

    it('sends heartbeat voice_ping every 25 seconds after voice_ready', async () => {
        vi.useFakeTimers()
        const socket = new VoiceSocket(7, WORKSPACE_ID, { onMessage: vi.fn() })
        socket.connect(startFrame())
        MockWebSocket.instances[0].emitOpen()
        MockWebSocket.instances[0].emitMessage({
            type: 'voice_ready',
            voice_session_id: 'voice-1',
            server_time_ms: 1,
            limits: { max_call_seconds: 600, idle_timeout_seconds: 30, remaining_daily_seconds: 60 },
            upload_url: '/character-chats/7/voice-segments',
        })

        MockWebSocket.instances[0].send.mockClear()
        await vi.advanceTimersByTimeAsync(25_000)

        expect(MockWebSocket.instances[0].send).toHaveBeenCalledWith(JSON.stringify({ type: 'voice_ping', voice_session_id: 'voice-1' }))
    })

    it('resumes an established call after two missed heartbeat windows', async () => {
        vi.useFakeTimers()
        const onMessage = vi.fn()
        const onStatusChange = vi.fn()
        const socket = new VoiceSocket(7, WORKSPACE_ID, { onMessage, onStatusChange })
        socket.connect(startFrame())
        MockWebSocket.instances[0].emitOpen()
        MockWebSocket.instances[0].emitMessage(READY_FRAME)
        socket.noteSegmentSeq(4)

        await vi.advanceTimersByTimeAsync(50_000)
        expect(MockWebSocket.instances[0].close).toHaveBeenCalledTimes(1)
        expect(onStatusChange).toHaveBeenLastCalledWith('connecting')

        await vi.advanceTimersByTimeAsync(500)
        expect(MockWebSocket.instances).toHaveLength(2)
        MockWebSocket.instances[1].emitOpen()
        expect(MockWebSocket.instances[1].send).toHaveBeenCalledWith(JSON.stringify({ type: 'voice_resume', voice_session_id: 'voice-1', last_segment_seq: 4 }))
        expect(onMessage).not.toHaveBeenCalledWith(expect.objectContaining({ type: 'voice_error' }))
    })

    it('resets the liveness deadline on every valid inbound frame', async () => {
        vi.useFakeTimers()
        const socket = new VoiceSocket(7, WORKSPACE_ID, { onMessage: vi.fn() })
        socket.connect(startFrame())
        MockWebSocket.instances[0].emitOpen()
        MockWebSocket.instances[0].emitMessage({
            type: 'voice_ready',
            voice_session_id: 'voice-1',
            server_time_ms: 1,
            limits: { max_call_seconds: 600, idle_timeout_seconds: 30, remaining_daily_seconds: 60 },
            upload_url: '/character-chats/7/voice-segments',
        })

        await vi.advanceTimersByTimeAsync(49_000)
        MockWebSocket.instances[0].emitMessage({
            type: 'voice_pong',
            voice_session_id: 'voice-1',
            server_time_ms: 49_000,
        })
        await vi.advanceTimersByTimeAsync(49_000)
        expect(MockWebSocket.instances[0].close).not.toHaveBeenCalled()

        await vi.advanceTimersByTimeAsync(2_000)
        expect(MockWebSocket.instances[0].close).toHaveBeenCalledTimes(1)
    })

    it('fails visibly on 4401 after ready instead of resuming an ended backend session', async () => {
        const refresh = vi.fn().mockImplementation(async () => {
            setTestAccessToken('new-token')
            return 'new-token'
        })
        configureVoiceSocketAuthRefresh(refresh)
        const onMessage = vi.fn()
        const socket = new VoiceSocket(7, WORKSPACE_ID, { onMessage })
        socket.connect(startFrame())
        MockWebSocket.instances[0].emitOpen()
        MockWebSocket.instances[0].emitMessage({
            type: 'voice_ready',
            voice_session_id: 'voice-1',
            server_time_ms: 1,
            limits: { max_call_seconds: 600, idle_timeout_seconds: 30, remaining_daily_seconds: 60 },
            upload_url: '/character-chats/7/voice-segments',
        })
        MockWebSocket.instances[0].emitClose(4401)
        await flushPromises()

        expect(refresh).not.toHaveBeenCalled()
        expect(MockWebSocket.instances).toHaveLength(1)
        expect(onMessage).toHaveBeenCalledWith(expect.objectContaining({
            type: 'voice_error',
            category: 'auth',
            fatal: true,
        }))
    })

    it('accepts resume state snapshots without replaying raw audio', () => {
        const onMessage = vi.fn()
        const socket = new VoiceSocket(7, WORKSPACE_ID, { onMessage })
        socket.connect(startFrame())
        MockWebSocket.instances[0].emitOpen()

        MockWebSocket.instances[0].emitMessage({
            type: 'voice_state_snapshot',
            voice_session_id: 'voice-1',
            state: 'listening',
            status: 'active',
            last_segment_seq: 2,
            last_audio_seq: 4,
            server_time_ms: 1,
        })

        expect(onMessage).toHaveBeenCalledWith(expect.objectContaining({ type: 'voice_state_snapshot', voice_session_id: 'voice-1' }))
        expect(MockWebSocket.instances[0].send.mock.calls.map(([payload]) => String(payload))).not.toEqual(
            expect.arrayContaining([expect.stringContaining('raw_audio')]),
        )
    })

    it('does not reconnect after terminal origin rejection', async () => {
        vi.useFakeTimers()
        const onMessage = vi.fn()
        const socket = new VoiceSocket(7, WORKSPACE_ID, { onMessage })
        socket.connect(startFrame())

        MockWebSocket.instances[0].emitClose(4403)
        await vi.advanceTimersByTimeAsync(30_000)

        expect(MockWebSocket.instances).toHaveLength(1)
        expect(onMessage).toHaveBeenCalledWith(expect.objectContaining({ type: 'voice_error', category: 'auth', fatal: true }))
    })

    it('ends the call once on a 4404 close (chat not in this workspace), even mid-call', async () => {
        vi.useFakeTimers()
        const onMessage = vi.fn()
        const required = vi.fn()
        window.addEventListener('workspace:required', required)
        const socket = new VoiceSocket(7, WORKSPACE_ID, { onMessage })
        socket.connect(startFrame())
        MockWebSocket.instances[0].emitOpen()
        MockWebSocket.instances[0].emitMessage(READY_FRAME)

        MockWebSocket.instances[0].emitClose(4404)
        await vi.advanceTimersByTimeAsync(30_000)
        window.removeEventListener('workspace:required', required)

        expect(MockWebSocket.instances).toHaveLength(1)
        expect(socket.isResuming).toBe(false)
        expect(required).not.toHaveBeenCalled()
        expect(onMessage).toHaveBeenCalledWith(expect.objectContaining({ type: 'voice_error', category: 'not_found', code: 'CHAT_SESSION_NOT_FOUND', fatal: true }))
        expect(console.warn).toHaveBeenCalledWith(expect.stringContaining('CLOSE_CHAT_SESSION_NOT_FOUND_4404'), expect.anything())
    })

    it('treats a 4422 close as a stale build: no reconnect, workspace:required fired', async () => {
        vi.useFakeTimers()
        const onMessage = vi.fn()
        const required = vi.fn()
        window.addEventListener('workspace:required', required)
        const socket = new VoiceSocket(7, WORKSPACE_ID, { onMessage })
        socket.connect(startFrame())

        MockWebSocket.instances[0].emitClose(4422)
        await vi.advanceTimersByTimeAsync(30_000)
        window.removeEventListener('workspace:required', required)

        expect(MockWebSocket.instances).toHaveLength(1)
        expect(required).toHaveBeenCalledOnce()
        expect(onMessage).toHaveBeenCalledTimes(1)
        expect(onMessage).toHaveBeenCalledWith(expect.objectContaining({ type: 'voice_error', code: 'WORKSPACE_REQUIRED', fatal: true }))
        expect(console.warn).toHaveBeenCalledWith(expect.stringContaining('CLOSE_WORKSPACE_REQUIRED_4422'), expect.anything())
    })

    it('ends the call when the server closes cleanly without voice_ended (S-3)', async () => {
        vi.useFakeTimers()
        const onMessage = vi.fn()
        const socket = new VoiceSocket(7, WORKSPACE_ID, { onMessage })
        socket.connect(startFrame())
        MockWebSocket.instances[0].emitOpen()
        MockWebSocket.instances[0].emitMessage(READY_FRAME)

        MockWebSocket.instances[0].emitClose(1000)
        await vi.advanceTimersByTimeAsync(30_000)

        expect(MockWebSocket.instances).toHaveLength(1)
        expect(socket.isResuming).toBe(false)
        expect(onMessage).toHaveBeenCalledWith(expect.objectContaining({ type: 'voice_error', category: 'internal', code: 'VOICE_CONNECTION_LOST', fatal: true }))
    })

    it('stays quiet on the clean close that follows its own voice_end', async () => {
        vi.useFakeTimers()
        const onMessage = vi.fn()
        const socket = new VoiceSocket(7, WORKSPACE_ID, { onMessage })
        socket.connect(startFrame())
        MockWebSocket.instances[0].emitOpen()
        MockWebSocket.instances[0].emitMessage(READY_FRAME)
        onMessage.mockClear()

        expect(socket.end()).toBe(true)
        MockWebSocket.instances[0].emitClose(1000)
        await vi.advanceTimersByTimeAsync(30_000)

        expect(MockWebSocket.instances).toHaveLength(1)
        expect(onMessage).not.toHaveBeenCalled()
    })

    it('reconnects transient closes with backoff', async () => {
        vi.useFakeTimers()
        const socket = new VoiceSocket(7, WORKSPACE_ID, { onMessage: vi.fn() })
        socket.connect(startFrame())

        MockWebSocket.instances[0].emitClose(1006)
        await vi.advanceTimersByTimeAsync(999)
        expect(MockWebSocket.instances).toHaveLength(1)

        await vi.advanceTimersByTimeAsync(1)
        expect(MockWebSocket.instances).toHaveLength(2)
    })

    it('resumes the call with voice_resume after a transient close', async () => {
        vi.useFakeTimers()
        const onMessage = vi.fn()
        const socket = new VoiceSocket(7, WORKSPACE_ID, { onMessage })
        socket.connect(startFrame())
        MockWebSocket.instances[0].emitOpen()
        MockWebSocket.instances[0].emitMessage(READY_FRAME)
        socket.noteSegmentSeq(2)

        MockWebSocket.instances[0].emitClose(1006)
        expect(socket.isResuming).toBe(true)
        await vi.advanceTimersByTimeAsync(500)
        expect(MockWebSocket.instances).toHaveLength(2)
        MockWebSocket.instances[1].emitOpen()
        expect(MockWebSocket.instances[1].send).toHaveBeenCalledWith(JSON.stringify({ type: 'voice_resume', voice_session_id: 'voice-1', last_segment_seq: 2 }))

        MockWebSocket.instances[1].emitMessage({
            type: 'voice_state_snapshot',
            voice_session_id: 'voice-1',
            state: 'listening',
            status: 'active',
            last_segment_seq: 2,
            last_audio_seq: 0,
            server_time_ms: 2,
        })
        expect(socket.isResuming).toBe(false)
        expect(onMessage).not.toHaveBeenCalledWith(expect.objectContaining({ type: 'voice_error' }))
    })

    it.each(['opening', 'waiting for a snapshot', 'refreshing'])('ends once at the original deadline even while %s', async (phase) => {
        vi.useFakeTimers()
        let resolveRefresh!: (value: string) => void
        configureVoiceSocketAuthRefresh(() => new Promise((resolve) => { resolveRefresh = resolve }))
        const onMessage = vi.fn()
        const socket = new VoiceSocket(7, WORKSPACE_ID, { onMessage })
        socket.connect(startFrame())
        const first = MockWebSocket.instances[0]
        first.emitOpen()
        first.emitMessage(READY_FRAME)
        first.emitClose(1006)
        await vi.advanceTimersByTimeAsync(500)
        const retry = MockWebSocket.instances[1]
        if (phase !== 'opening') retry.emitOpen()
        if (phase === 'refreshing') retry.emitClose(4401)
        await vi.advanceTimersByTimeAsync(14_499)
        expect(socket.isResuming).toBe(true)
        await vi.advanceTimersByTimeAsync(1)
        expect(socket.isResuming).toBe(false)
        if (phase === 'refreshing') resolveRefresh('late-token')
        retry.emitOpen()
        retry.emitMessage(READY_FRAME)
        await vi.advanceTimersByTimeAsync(30_000)
        expect(MockWebSocket.instances).toHaveLength(2)
        expect(onMessage).toHaveBeenCalledTimes(2)
        expect(onMessage).toHaveBeenLastCalledWith(expect.objectContaining({ code: 'VOICE_CONNECTION_LOST', fatal: true }))
    })

    it('keeps the same call on a transient refresh failure and waits for its matching snapshot', async () => {
        vi.useFakeTimers()
        configureVoiceSocketAuthRefresh(vi.fn().mockRejectedValueOnce({ status: 503 }))
        const onMessage = vi.fn()
        const socket = new VoiceSocket(7, WORKSPACE_ID, {
            onMessage, getAudioCursor: () => ({ turn_id: 'turn-2', last_received_audio_seq: 1 }),
        })
        socket.connect(startFrame())
        const first = MockWebSocket.instances[0]
        first.emitOpen()
        first.emitMessage(READY_FRAME)
        first.emitClose(1006)
        await vi.advanceTimersByTimeAsync(500)
        MockWebSocket.instances[1].emitOpen()
        MockWebSocket.instances[1].emitClose(4401)
        await vi.advanceTimersByTimeAsync(1_000)
        const next = MockWebSocket.instances[2]
        next.emitOpen()
        expect(JSON.parse(next.send.mock.calls[0][0])).toEqual({
            type: 'voice_resume', voice_session_id: 'voice-1', last_segment_seq: 0, turn_id: 'turn-2', last_received_audio_seq: 1,
        })
        const snapshot = { type: 'voice_state_snapshot', state: 'assistant_speaking', status: 'active',
            voice_session_id: 'voice-1', last_segment_seq: 0, last_audio_seq: 1, server_time_ms: 4 }
        next.emitMessage({ ...snapshot, voice_session_id: 'voice-2' })
        next.emitMessage({ ...snapshot, voice_session_id: undefined, confirmed_segment_seq: 1 })
        next.emitMessage({ ...snapshot, turn_id: 2, confirmed_segment_seq: 1 })
        next.emitMessage({ ...snapshot, audio_interrupted: 'true', confirmed_segment_seq: 1 })
        next.emitMessage({ ...snapshot, last_audio_seq: -1 })
        for (const receipt of [-1, 0.5, '1', null, true, Number.MAX_SAFE_INTEGER + 1]) {
            next.emitMessage({ ...snapshot, confirmed_segment_seq: receipt })
        }
        next.emitMessage({ type: 'voice_audio_chunk', voice_session_id: 'voice-1', turn_id: 'turn-2', seq: 3 })
        expect(socket.isResuming).toBe(true)
        expect(socket.sendBargeIn('turn-2')).toBe(false)
        next.emitMessage({ ...snapshot, confirmed_segment_seq: 0 })
        expect(socket.isResuming).toBe(false)
        const ack = { type: 'voice_segment_ack', voice_session_id: 'voice-1', status: 'received', seq: 1 }
        next.emitMessage({ ...ack, voice_session_id: undefined })
        next.emitMessage({ ...ack, status: 'unknown' })
        next.emitMessage({ ...ack, seq: 1.1 })
        await vi.advanceTimersByTimeAsync(16_000)
        expect(onMessage.mock.calls.map(([message]) => message.type)).toEqual(['voice_ready', 'voice_state_snapshot'])
        for (const seq of [3, 2]) next.emitMessage({ type: 'voice_audio_chunk', voice_session_id: 'voice-1', turn_id: 'turn-2', seq })
        expect(onMessage.mock.calls.slice(-2).map(([message]) => message.seq)).toEqual([3, 2])
        socket.close()
    })

    it('does not reopen a call ended manually during auth recovery', async () => {
        vi.useFakeTimers()
        let finish!: (value: string) => void
        configureVoiceSocketAuthRefresh(() => new Promise((resolve) => { finish = resolve }))
        const onMessage = vi.fn()
        const socket = new VoiceSocket(7, WORKSPACE_ID, { onMessage })
        socket.connect(startFrame())
        MockWebSocket.instances[0].emitOpen()
        MockWebSocket.instances[0].emitMessage(READY_FRAME)
        MockWebSocket.instances[0].emitClose(1006)
        await vi.advanceTimersByTimeAsync(500)
        MockWebSocket.instances[1].emitClose(4401)
        socket.close()
        finish('token')
        await vi.advanceTimersByTimeAsync(20_000)
        expect(MockWebSocket.instances).toHaveLength(2)
        expect(onMessage).toHaveBeenCalledTimes(1)
    })

    it('gives up once the resume window passes', async () => {
        vi.useFakeTimers()
        const onMessage = vi.fn()
        const socket = new VoiceSocket(7, WORKSPACE_ID, { onMessage })
        socket.connect(startFrame())
        MockWebSocket.instances[0].emitOpen()
        MockWebSocket.instances[0].emitMessage(READY_FRAME)

        MockWebSocket.instances[0].emitClose(1006)
        // Every resume attempt fails at the network level.
        for (let elapsed = 0; elapsed < 20_000; elapsed += 250) {
            await vi.advanceTimersByTimeAsync(250)
            const latest = MockWebSocket.instances[MockWebSocket.instances.length - 1]
            if (latest.readyState === MockWebSocket.CONNECTING) latest.emitClose(1006)
        }

        expect(onMessage).toHaveBeenCalledWith(expect.objectContaining({
            type: 'voice_error',
            category: 'internal',
            code: 'VOICE_CONNECTION_LOST',
            fatal: true,
        }))
        const attempts = MockWebSocket.instances.length
        await vi.advanceTimersByTimeAsync(30_000)
        expect(MockWebSocket.instances).toHaveLength(attempts)
    })

    it('refreshes the token once when the handshake fails before any frame', async () => {
        const refresh = vi.fn().mockImplementation(async () => {
            setTestAccessToken('new-token')
            return 'new-token'
        })
        configureVoiceSocketAuthRefresh(refresh)
        const socket = new VoiceSocket(7, WORKSPACE_ID, { onMessage: vi.fn() })
        socket.connect(startFrame())

        MockWebSocket.instances[0].emitClose(1006)
        await flushPromises()

        expect(refresh).toHaveBeenCalledTimes(1)
        expect(MockWebSocket.instances).toHaveLength(2)
        expect(protocolsOf(MockWebSocket.instances[1])).toEqual(['mw.bearer.v1', 'new-token'])
        MockWebSocket.instances[1].emitOpen()
        expect(MockWebSocket.instances[1].send).toHaveBeenCalledWith(JSON.stringify(startFrame()))
    })

    it('lets the 4401 close recover a rejected token instead of surfacing the typed auth frame', async () => {
        const refresh = vi.fn().mockImplementation(async () => {
            setTestAccessToken('new-token')
            return 'new-token'
        })
        configureVoiceSocketAuthRefresh(refresh)
        const onMessage = vi.fn()
        const socket = new VoiceSocket(7, WORKSPACE_ID, { onMessage })
        socket.connect(startFrame())

        // Server contract C3: accept, typed voice_error, then close 4401.
        MockWebSocket.instances[0].emitOpen()
        MockWebSocket.instances[0].emitMessage({ type: 'voice_error', category: 'auth', code: 'auth_required', message: 'Authentication required.', fatal: true })
        MockWebSocket.instances[0].emitClose(4401)
        await flushPromises()

        expect(onMessage).not.toHaveBeenCalled()
        expect(refresh).toHaveBeenCalledTimes(1)
        MockWebSocket.instances[1].emitOpen()
        expect(MockWebSocket.instances[1].send).toHaveBeenCalledWith(JSON.stringify(startFrame()))
    })

    it('refreshes and resumes when the token expired during a network drop', async () => {
        vi.useFakeTimers()
        configureVoiceSocketAuthRefresh(vi.fn().mockImplementation(async () => {
            setTestAccessToken('new-token')
            return 'new-token'
        }))
        const onMessage = vi.fn()
        const socket = new VoiceSocket(7, WORKSPACE_ID, { onMessage })
        socket.connect(startFrame())
        MockWebSocket.instances[0].emitOpen()
        MockWebSocket.instances[0].emitMessage(READY_FRAME)
        onMessage.mockClear()

        MockWebSocket.instances[0].emitClose(1006)
        await vi.advanceTimersByTimeAsync(500)
        MockWebSocket.instances[1].emitOpen()
        MockWebSocket.instances[1].emitMessage({ type: 'voice_error', category: 'auth', code: 'auth_required', message: 'Authentication required.', fatal: true })
        MockWebSocket.instances[1].emitClose(4401)
        await vi.advanceTimersByTimeAsync(0)

        expect(MockWebSocket.instances).toHaveLength(3)
        MockWebSocket.instances[2].emitOpen()
        expect(MockWebSocket.instances[2].send).toHaveBeenCalledWith(JSON.stringify({ type: 'voice_resume', voice_session_id: 'voice-1', last_segment_seq: 0 }))
        expect(onMessage).not.toHaveBeenCalledWith(expect.objectContaining({ type: 'voice_error' }))
    })

    it('still reports a rejected origin as a terminal auth error', () => {
        const onMessage = vi.fn()
        const socket = new VoiceSocket(7, WORKSPACE_ID, { onMessage })
        socket.connect(startFrame())
        MockWebSocket.instances[0].emitOpen()
        MockWebSocket.instances[0].emitMessage({ type: 'voice_error', category: 'auth', code: 'origin_forbidden', message: 'Origin not allowed.', fatal: true })

        expect(onMessage).toHaveBeenCalledWith(expect.objectContaining({ type: 'voice_error', code: 'origin_forbidden', fatal: true }))
    })

    it('starts a fresh call with voice_start after a previous call ended', () => {
        const socket = new VoiceSocket(7, WORKSPACE_ID, { onMessage: vi.fn() })
        socket.connect(startFrame())
        MockWebSocket.instances[0].emitOpen()
        MockWebSocket.instances[0].emitMessage(READY_FRAME)
        socket.close()

        socket.connect({ ...startFrame(), client_call_id: 'call-2' })
        MockWebSocket.instances[1].emitOpen()
        expect(MockWebSocket.instances[1].send).toHaveBeenCalledWith(JSON.stringify({ ...startFrame(), client_call_id: 'call-2' }))
    })

    it('refuses raw-audio JSON control payloads', () => {
        const onMessage = vi.fn()
        const socket = new VoiceSocket(7, WORKSPACE_ID, { onMessage })
        socket.connect(startFrame())
        MockWebSocket.instances[0].emitOpen()
        MockWebSocket.instances[0].send.mockClear()

        const sent = socket.sendFrame({ type: 'voice_segment_meta', data_b64: 'raw-audio' } as unknown as VoiceSocketClientFrame)

        expect(sent).toBe(false)
        expect(MockWebSocket.instances[0].send).not.toHaveBeenCalled()
        expect(onMessage).toHaveBeenCalledWith(expect.objectContaining({ type: 'voice_error', category: 'unsupported_media' }))
    })

    it.each(['xi_api_key', 'xi-api-key', 'XI-API-KEY', 'single_use_token'])('refuses a provider credential key (%s), even nested', (key) => {
        const onMessage = vi.fn()
        const socket = new VoiceSocket(7, WORKSPACE_ID, { onMessage })
        socket.connect(startFrame())
        MockWebSocket.instances[0].emitOpen()
        MockWebSocket.instances[0].send.mockClear()

        const frame = { ...startFrame(), capabilities: { media_source_mp3: true, [key]: 'secret' } }
        const sent = socket.sendFrame(frame as unknown as VoiceSocketClientFrame)

        expect(sent).toBe(false)
        expect(MockWebSocket.instances[0].send).not.toHaveBeenCalled()
        expect(onMessage).toHaveBeenCalledWith(expect.objectContaining({ type: 'voice_error', category: 'unsupported_media' }))
    })

    it('drops assistant text from canceled turns and other voice sessions', () => {
        const onMessage = vi.fn()
        const socket = new VoiceSocket(7, WORKSPACE_ID, { onMessage })
        socket.connect(startFrame())
        MockWebSocket.instances[0].emitOpen()
        MockWebSocket.instances[0].emitMessage({ type: 'voice_state_snapshot', voice_session_id: 'voice-1' })
        MockWebSocket.instances[0].emitMessage({ type: 'voice_cancelled', voice_session_id: 'voice-1', turn_id: 'turn-1', reason: 'barge_in' })
        onMessage.mockClear()
        MockWebSocket.instances[0].emitMessage({ type: 'voice_assistant_delta', voice_session_id: 'voice-1', turn_id: 'turn-1', delta: 'late' })
        MockWebSocket.instances[0].emitMessage({ type: 'voice_assistant_delta', voice_session_id: 'older-session', turn_id: 'turn-2', delta: 'wrong session' })
        expect(onMessage).not.toHaveBeenCalled()
        MockWebSocket.instances[0].emitMessage({ type: 'voice_assistant_delta', voice_session_id: 'voice-1', turn_id: 'turn-2', delta: 'current' })
        expect(onMessage).toHaveBeenCalledOnce()
        socket.close()
    })

    it('drops stale audio chunks after cancellation', () => {
        const onMessage = vi.fn()
        const socket = new VoiceSocket(7, WORKSPACE_ID, { onMessage })
        socket.connect(startFrame())
        MockWebSocket.instances[0].emitOpen()

        MockWebSocket.instances[0].emitMessage({ type: 'voice_audio_chunk', voice_session_id: 'voice-1', turn_id: 'turn-1', seq: 1, content_type: 'audio/mpeg', sample_rate: 44100, channels: 1, data_b64: 'AA==', is_final: false })
        MockWebSocket.instances[0].emitMessage({ type: 'voice_cancelled', voice_session_id: 'voice-1', turn_id: 'turn-1', reason: 'barge_in' })
        MockWebSocket.instances[0].emitMessage({ type: 'voice_audio_chunk', voice_session_id: 'voice-1', turn_id: 'turn-1', seq: 2, content_type: 'audio/mpeg', sample_rate: 44100, channels: 1, data_b64: 'AQ==', is_final: false })

        expect(onMessage.mock.calls.filter(([frame]) => frame.type === 'voice_audio_chunk')).toHaveLength(1)
        expect(onMessage).toHaveBeenCalledWith(expect.objectContaining({ type: 'voice_cancelled' }))
    })

    it('does not log raw access tokens during auth recovery', async () => {
        configureVoiceSocketAuthRefresh(vi.fn().mockImplementation(async () => {
            setTestAccessToken('new-token')
            return 'new-token'
        }))
        const socket = new VoiceSocket(7, WORKSPACE_ID, { onMessage: vi.fn() })
        socket.connect(startFrame())

        MockWebSocket.instances[0].emitClose(4401)
        await flushPromises()

        expect(console.error).not.toHaveBeenCalledWith(expect.stringContaining('old-token'), expect.anything())
        expect(console.warn).not.toHaveBeenCalledWith(expect.stringContaining('old-token'), expect.anything())
        expect(console.log).not.toHaveBeenCalledWith(expect.stringContaining('old-token'), expect.anything())
    })
})

describe('VoiceSocket R1 client frames (WS-C1, WS-C2)', () => {
    beforeEach(() => {
        localStorage.clear()
        setTestAccessToken('old-token')
        MockWebSocket.instances = []
        vi.stubGlobal('WebSocket', MockWebSocket)
    })

    afterEach(() => {
        vi.unstubAllGlobals()
        vi.restoreAllMocks()
    })

    function openSocket() {
        const socket = new VoiceSocket(7, WORKSPACE_ID, { onMessage: vi.fn() })
        socket.connect(startFrame())
        MockWebSocket.instances[0].emitOpen()
        MockWebSocket.instances[0].send.mockClear()
        return { socket, sent: () => MockWebSocket.instances[0].send.mock.calls.map(([raw]) => JSON.parse(raw as string)) }
    }

    it('sends playback progress with whole milliseconds', () => {
        const { socket, sent } = openSocket()
        expect(socket.sendPlayback('turn-1', 1499.6)).toBe(true)
        expect(sent()).toEqual([{ type: 'voice_playback', turn_id: 'turn-1', played_ms: 1500 }])
    })

    it.each([['', 10], ['turn-1', -1], ['turn-1', Number.NaN], ['turn-1', Number.POSITIVE_INFINITY]])('refuses playback progress %j / %j', (turnId, played) => {
        const { socket, sent } = openSocket()
        expect(socket.sendPlayback(turnId as string, played as number)).toBe(false)
        expect(sent()).toEqual([])
    })

    it('sends the R0 barge-in unchanged, and the turn fields only when given', () => {
        const { socket, sent } = openSocket()
        socket.sendBargeIn()
        socket.sendBargeIn({ type: 'voice_barge_in', reason: 'barge_in' })
        socket.sendBargeIn('turn-2', 640.2)
        socket.sendBargeIn('turn-3')
        expect(sent()).toEqual([
            { type: 'voice_barge_in', reason: 'barge_in' },
            { type: 'voice_barge_in', reason: 'barge_in' },
            { type: 'voice_barge_in', reason: 'barge_in', turn_id: 'turn-2', played_ms: 640 },
            { type: 'voice_barge_in', reason: 'barge_in', turn_id: 'turn-3' },
        ])
    })

    it('sends nothing while closed', () => {
        const socket = new VoiceSocket(7, WORKSPACE_ID, { onMessage: vi.fn() })
        expect(socket.sendPlayback('turn-1', 10)).toBe(false)
    })
})

describe('VoiceSocket voice_end', () => {
    beforeEach(() => {
        vi.useRealTimers()
        localStorage.clear()
        setTestAccessToken('old-token')
        MockWebSocket.instances = []
        vi.stubGlobal('WebSocket', MockWebSocket)
        vi.spyOn(console, 'warn').mockImplementation(() => undefined)
    })

    afterEach(() => {
        vi.unstubAllGlobals()
        vi.restoreAllMocks()
        vi.useRealTimers()
    })

    it('ends with the reason it is given once the call exists', () => {
        const socket = new VoiceSocket(7, WORKSPACE_ID, { onMessage: vi.fn() })
        socket.connect(startFrame())
        MockWebSocket.instances[0].emitOpen()
        expect(socket.end('navigation')).toBe(false) // no call yet
        MockWebSocket.instances[0].emitMessage(READY_FRAME)
        expect(socket.end('navigation')).toBe(true)
        expect(MockWebSocket.instances[0].send).toHaveBeenLastCalledWith(JSON.stringify({ type: 'voice_end', reason: 'navigation' }))
        expect(socket.end()).toBe(true)
        expect(MockWebSocket.instances[0].send).toHaveBeenLastCalledWith(JSON.stringify({ type: 'voice_end', reason: 'user' }))
        socket.close()
    })
})
