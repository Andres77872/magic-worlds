import { beforeEach, describe, expect, it, vi } from 'vitest'
import type { StoredConversationMessage } from '../../shared'
import type { ApiService } from '../../infrastructure/api'
import { setTestAccessToken } from '@/test-utils/authSession'
import { chatModels } from '@/shared/ai/chatModels'
import { adventureChatConfig, characterChatConfig, storedMessagesToTurns } from './chatSessionConfig'

function message(overrides: Partial<StoredConversationMessage>): StoredConversationMessage {
    return {
        message_id: 1,
        turn_id: 'turn-1',
        sequence_no: 1,
        role: 'user',
        status: 'completed',
        content: 'Open the gate.',
        metadata: {},
        created_at: '2026-07-12T00:00:00Z',
        updated_at: '2026-07-12T00:00:01Z',
        completed_at: '2026-07-12T00:00:01Z',
        ...overrides,
    }
}

describe('storedMessagesToTurns', () => {
    it('orders stored rows and projects assistant metadata', () => {
        const turns = storedMessagesToTurns([
            message({
                message_id: 2,
                sequence_no: 2,
                role: 'assistant',
                content: JSON.stringify({ segments: [{ kind: 'narrator', content: 'The gate opens.' }] }),
                metadata: {
                    response_format: 'mw_json_segments_v1',
                    response_display_text: 'The gate opens.',
                    response_segments: [{ kind: 'narrator', content: 'The gate opens.' }],
                    turn_metadata: {
                        forwardOptions: [{ label: 'Enter', message: 'I enter.' }],
                        imagePrompt: 'An ancient gate opening at dusk.',
                    },
                    image_job: {
                        job_id: 'image-1',
                        status_url: '/images/jobs/image-1',
                        result_url: '/images/jobs/image-1/result',
                    },
                    image_job_status: 'completed',
                    image_assets: [{ asset_id: 'asset-1', url: '/images/assets/asset-1.webp', content_type: 'image/webp' }],
                    tts_segments: {
                        '0': { segment_index: 0, status: 'completed', url: '/tts/assets/asset-1.mp3' },
                    },
                },
            }),
            message({ message_id: 1, sequence_no: 1 }),
        ])

        expect(turns.map((turn) => turn.id)).toEqual(['1', '2'])
        expect(turns[1]).toMatchObject({
            type: 'ai',
            content: 'The gate opens.',
            assistantMessageId: 2,
            turnId: 'turn-1',
            imagePrompt: 'An ancient gate opening at dusk.',
        })
        // A row from an older server: its one metadata slot becomes one generation.
        expect(turns[1].imageGenerations).toEqual([expect.objectContaining({
            job_id: 'image-1',
            status: 'completed',
            assistant_message_id: 2,
            trigger: 'auto',
            prompt: 'An ancient gate opening at dusk.',
            assets: [{ asset_id: 'asset-1', url: '/images/assets/asset-1.webp', content_type: 'image/webp' }],
        })])
        expect(turns[1].segments).toEqual([{ kind: 'narrator', content: 'The gate opens.' }])
        expect(turns[1].ttsSegments).toEqual([
            { segment_index: 0, status: 'completed', url: '/tts/assets/asset-1.mp3' },
        ])
    })

    it('maps every image job of a reply from image_generations, oldest first, over the legacy slot', () => {
        const [turn] = storedMessagesToTurns([message({
            message_id: 5,
            role: 'assistant',
            content: 'The lantern flares.',
            metadata: {
                image_job: { job_id: 'legacy-job' },
                image_job_status: 'completed',
                image_assets: [{ asset_id: 'legacy', url: '/images/assets/legacy.webp', content_type: 'image/webp' }],
            },
            image_generations: [
                { job_id: 'job-2', status: 'in_progress', assets: [], trigger: 'regenerate', created_at: '2026-07-12T00:02:00Z',
                    prompt: 'A lantern flaring in a secret archive.', model_display_name: 'Flux schnell', credit_cost: 1 },
                { job_id: 'job-1', status: 'completed', trigger: 'auto', created_at: '2026-07-12T00:01:00Z',
                    assets: [
                        { asset_id: 'a1', url: '/images/assets/a1.webp', content_type: 'image/webp' },
                        { asset_id: 'leak', url: 'https://v3.fal.media/files/raw.png', content_type: 'image/png' },
                    ] },
                { status: 'completed', assets: [] },
            ] as never,
        })])

        expect(turn.imageGenerations?.map((generation) => generation.job_id)).toEqual(['job-1', 'job-2'])
        expect(turn.imageGenerations?.[0].assets).toEqual([{ asset_id: 'a1', url: '/images/assets/a1.webp', content_type: 'image/webp' }])
        // Prompts are shown as written; the error-text filter never touches them.
        expect(turn.imageGenerations?.[1]).toMatchObject({ prompt: 'A lantern flaring in a secret archive.', model_display_name: 'Flux schnell', credit_cost: 1, assistant_message_id: 5 })
    })

    it('leaves a reply without image jobs without generations', () => {
        const [turn] = storedMessagesToTurns([message({ role: 'assistant', content: 'Quiet.', image_generations: [] })])
        expect(turn.imageGenerations).toBeUndefined()
        const [legacy] = storedMessagesToTurns([message({ role: 'assistant', content: 'Quiet.', metadata: { image_job_status: 'quota_exceeded' } })])
        expect(legacy.imageGenerations).toBeUndefined()
    })

    it('falls back to the legacy slot when the server sends an empty image list', () => {
        // The server sends empty lists when it cannot read the image jobs; the automatic image is still in the metadata.
        const [turn] = storedMessagesToTurns([message({
            message_id: 5,
            role: 'assistant',
            content: 'The lantern flares.',
            metadata: { image_job: { job_id: 'legacy-job' }, image_job_status: 'in_progress' },
            image_generations: [],
        })])
        expect(turn.imageGenerations).toEqual([expect.objectContaining({ job_id: 'legacy-job', status: 'in_progress', trigger: 'auto' })])
    })

    it('marks only pending and streaming rows as streaming', () => {
        const turns = storedMessagesToTurns([
            message({ message_id: 1, sequence_no: 1, status: 'pending' }),
            message({ message_id: 2, sequence_no: 2, status: 'interrupted' }),
        ])

        expect(turns[0].isStreaming).toBe(true)
        expect(turns[1].isStreaming).toBe(false)
    })
})


it('keeps a stopped JSON generation unsaved and never exposes its prefix', () => {
    const [turn] = storedMessagesToTurns([message({ role: 'assistant', status: 'interrupted',
        content: '', metadata: { partial: false, interrupted: true } })])
    expect(turn.content).toBe('')
    expect(turn.isStreaming).toBe(false)
    expect(turn.metadata?.interrupted).toBe(true)
    expect(turn.segments).toBeUndefined()
})

it('reloads edited free text and clears derived structure', () => {
    const [turn] = storedMessagesToTurns([message({ role: 'assistant', content: 'An edited reply.\n\nStill readable.', metadata: { edited: true } })])
    expect(turn.content).toBe('An edited reply.\n\nStill readable.')
    expect(turn.segments).toBeUndefined()
})

it('never renders stored JSON as prose if its structured sidecar is missing', () => {
    const [turn] = storedMessagesToTurns([message({ role: 'assistant', content: '{"segments":[', metadata: { response_format: 'mw_json_segments_v1' } })])
    expect(turn.content).toBe('')
})

describe('the models a chat keeps for itself', () => {
    const TEXT = '11111111-1111-4111-8111-111111111111'
    const IMAGE = '22222222-2222-4222-8222-222222222222'
    const WORKSPACE = '0f1e2d3c-4b5a-4978-8a6b-5c4d3e2f1a0b'
    const adventure = { basePath: 'adventure-sessions' as const, sessionId: 7 }
    const character = { basePath: 'character-chats' as const, sessionId: 7 }
    /** A client that answers every write and serves `history` for the chat's messages. */
    function client(history: () => Promise<Record<string, unknown>>) {
        const read = vi.fn(history)
        const done = vi.fn(async () => undefined)
        const api = {
            getAdventureSessionMessages: read, getCharacterChatMessages: read,
            updateAdventureSessionMessage: done, deleteAdventureSessionMessage: done, activateAdventureSessionMessage: done, clearAdventureSessionMessages: done,
            updateCharacterChatMessage: done, deleteCharacterChatMessage: done, activateCharacterChatMessage: done, clearCharacterChatMessages: done,
        }
        return { api: api as unknown as ApiService, read }
    }

    beforeEach(() => { setTestAccessToken('chat-history-token'); chatModels.clear() })

    it('are handed to the shared store by every read of its messages', async () => {
        const { api } = client(async () => ({ adventure_id: 7, version: 1, messages: [], model_choices: { llm_profile_id: TEXT, image_profile_id: IMAGE } }))
        const config = adventureChatConfig({ workspaceId: WORKSPACE, api })
        await config.loadTurns(7)
        expect(chatModels.read(adventure)).toMatchObject({ status: 'known', llmProfileId: TEXT, imageProfileId: IMAGE })
        // The same id in the other kind of chat is another chat.
        expect(chatModels.read(character).status).toBe('unknown')
    })

    it('follow what the server says after an edit, a delete, a switch of reply and a reset', async () => {
        let kept: string | null = TEXT
        const { api, read } = client(async () => ({ chat_id: 7, version: 1, messages: [], model_choices: { llm_profile_id: kept, image_profile_id: null } }))
        const config = characterChatConfig({ workspaceId: WORKSPACE, api }, 'Lyra')
        await config.loadTurns(7)
        expect(chatModels.read(character).llmProfileId).toBe(TEXT)
        kept = null
        await config.updateMessage(7, 1, 'Edited')
        expect(chatModels.read(character).llmProfileId).toBeNull()
        kept = TEXT
        await config.deleteMessage(7, 1)
        await config.selectReply(7, 1)
        await config.clearMessages(7)
        expect(read).toHaveBeenCalledTimes(5)
        expect(chatModels.read(character)).toMatchObject({ status: 'known', llmProfileId: TEXT })
    })

    it('stay as they are held when the server sends no block or the read fails', async () => {
        chatModels.reading(adventure)({ llm_profile_id: TEXT, image_profile_id: null })
        const silent = client(async () => ({ adventure_id: 7, version: 1, messages: [] }))
        await adventureChatConfig({ workspaceId: WORKSPACE, api: silent.api }).loadTurns(7)
        expect(chatModels.read(adventure)).toMatchObject({ status: 'known', llmProfileId: TEXT })

        const failing = client(async () => { throw new Error('offline') })
        await expect(adventureChatConfig({ workspaceId: WORKSPACE, api: failing.api }).loadTurns(7)).rejects.toThrow('offline')
        expect(chatModels.read(adventure)).toMatchObject({ status: 'known', llmProfileId: TEXT })
    })

    it('read as being loaded only until the first answer', async () => {
        let answer!: (value: Record<string, unknown>) => void
        const { api } = client(() => new Promise(resolve => { answer = resolve }))
        const loading = adventureChatConfig({ workspaceId: WORKSPACE, api }).loadTurns(7)
        expect(chatModels.read(adventure).status).toBe('loading')
        answer({ adventure_id: 7, version: 1, messages: [] })
        await loading
        // The server did not say: the chat reads as keeping none, and later reads do not show a loading state.
        expect(chatModels.read(adventure).status).toBe('unknown')
    })
})
