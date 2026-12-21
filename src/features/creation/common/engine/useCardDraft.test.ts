import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { act, renderHook, waitFor } from '@testing-library/react'
import { ApiError, apiService, type ApiService } from '@/infrastructure/api'
import {
    createWorkspaceTestState,
    OTHER_WORKSPACE_ID,
    TEST_WORKSPACE_ID,
    type WorkspaceTestState,
} from '@/shared/hooks/testing/workspaceTestUtils'
import { setTestFeatureFlags } from '@/shared/hooks/testing/featureFlagTestUtils'
import { useCardDraft } from './useCardDraft'

// Workspace R1: the committed workspace's scoped client inherits the singleton spies below.
const workspaceMock = vi.hoisted(() => ({ state: null as WorkspaceTestState | null }))
vi.mock('@/app/hooks/useWorkspace', () => ({ useWorkspace: () => workspaceMock.state!.value() }))

beforeEach(() => {
    workspaceMock.state = createWorkspaceTestState({ api: apiService.withWorkspace(TEST_WORKSPACE_ID) })
})

afterEach(() => {
    vi.restoreAllMocks()
})

/** The workspace a spied call was made through (its scoped client's frozen scope). */
function calledInWorkspace(spy: { mock: { contexts: unknown[] } }, index = 0): string | null {
    return (spy.mock.contexts[index] as ApiService | undefined)?.workspaceScope?.workspaceId ?? null
}

describe('useCardDraft', () => {
    it('stays idle (no fetch) until a card has been created', () => {
        const spy = vi.spyOn(apiService, 'getCardDraft')
        const { result } = renderHook(() => useCardDraft({ cardType: 'character', cardId: null }))
        expect(result.current.draftState).toBeNull()
        expect(result.current.hasDraft).toBe(false)
        expect(spy).not.toHaveBeenCalled()
    })

    it('re-hydrates the form once when a pending draft exists on open', async () => {
        vi.spyOn(apiService, 'getCardDraft').mockResolvedValue({
            id: 'c1',
            name: 'Draft Nyra',
            is_draft: true,
            based_on_version_number: 2,
            latest_version_number: 2,
        })
        const onDraftLoaded = vi.fn()
        const { result } = renderHook(() =>
            useCardDraft({ cardType: 'character', cardId: 'c1', onDraftLoaded }),
        )

        await waitFor(() => expect(result.current.hasDraft).toBe(true))
        expect(result.current.draftState?.basedOnVersionNumber).toBe(2)
        expect(onDraftLoaded).toHaveBeenCalledTimes(1)
        expect(onDraftLoaded).toHaveBeenCalledWith(expect.objectContaining({ name: 'Draft Nyra' }))
    })

    it('does not re-hydrate when the published body is returned (no draft)', async () => {
        vi.spyOn(apiService, 'getCardDraft').mockResolvedValue({
            id: 'c2',
            is_draft: false,
            latest_version_number: 0,
        })
        const onDraftLoaded = vi.fn()
        const { result } = renderHook(() =>
            useCardDraft({ cardType: 'world', cardId: 'c2', onDraftLoaded }),
        )

        await waitFor(() => expect(result.current.draftState).not.toBeNull())
        expect(result.current.hasDraft).toBe(false)
        expect(onDraftLoaded).not.toHaveBeenCalled()
    })

    it('saveDraft writes the payload to the draft and flips hasDraft', async () => {
        vi.spyOn(apiService, 'getCardDraft').mockResolvedValue({ id: 'c3', is_draft: false, latest_version_number: 1 })
        const save = vi
            .spyOn(apiService, 'saveCardDraft')
            .mockResolvedValue({ id: 'c3', is_draft: true, based_on_version_number: 1, latest_version_number: 1 })
        const { result } = renderHook(() => useCardDraft({ cardType: 'item', cardId: 'c3' }))
        // Let the on-open draft fetch settle first (else it could clobber the save result).
        await waitFor(() => expect(result.current.draftState).not.toBeNull())

        let ok = false
        await act(async () => {
            ok = await result.current.saveDraft({ name: 'Edited' })
        })
        expect(ok).toBe(true)
        expect(save).toHaveBeenCalledWith('item', 'c3', { name: 'Edited' }, undefined)
        await waitFor(() => expect(result.current.hasDraft).toBe(true))
    })

    it('shows an adventure template’s published body for `latest`, never its pending draft', async () => {
        setTestFeatureFlags({ adventures: true })
        vi.spyOn(apiService, 'getCardDraft').mockResolvedValue({
            id: 't1', description: 'Draft premise', is_draft: true, based_on_version_number: 2, latest_version_number: 2,
        })
        const read = vi.spyOn(apiService, 'getAdventureTemplate').mockResolvedValue({ id: 't1', description: 'Published premise', latest_version_number: 2 })
        const onDraftLoaded = vi.fn()
        const { result } = renderHook(() =>
            useCardDraft({ cardType: 'adventure_template', cardId: 't1', version: 'latest', onDraftLoaded }),
        )

        await waitFor(() => expect(onDraftLoaded).toHaveBeenCalledExactlyOnceWith(expect.objectContaining({ description: 'Published premise' })))
        expect(read).toHaveBeenCalledWith('t1')
        expect(calledInWorkspace(read)).toBe(TEST_WORKSPACE_ID)
        // The pending draft still drives the draft badge.
        expect(result.current.hasDraft).toBe(true)
        expect(result.current.isHistorical).toBe(false)
    })

    it('publish promotes the draft and clears hasDraft', async () => {
        vi.spyOn(apiService, 'getCardDraft').mockResolvedValue({ id: 'c4', is_draft: true, based_on_version_number: 2, latest_version_number: 2 })
        const publish = vi
            .spyOn(apiService, 'publishCardDraft')
            .mockResolvedValue({ version_id: 'v3', version_number: 3, label: 'cut', card: { id: 'c4' } })
        const { result } = renderHook(() => useCardDraft({ cardType: 'character', cardId: 'c4' }))
        await waitFor(() => expect(result.current.hasDraft).toBe(true))

        let publishedVersion = 0
        await act(async () => {
            const res = await result.current.publish('cut')
            publishedVersion = res?.version_number ?? 0
        })
        expect(publish).toHaveBeenCalledWith('character', 'c4', 'cut', undefined)
        expect(publishedVersion).toBe(3)
        await waitFor(() => expect(result.current.hasDraft).toBe(false))
        expect(result.current.draftState?.latestVersionNumber).toBe(3)
    })

    it('surfaces an i18n error key when a save fails', async () => {
        vi.spyOn(apiService, 'getCardDraft').mockResolvedValue({ id: 'c5', is_draft: false, latest_version_number: 0 })
        vi.spyOn(apiService, 'saveCardDraft').mockRejectedValue(new Error('boom'))
        const { result } = renderHook(() => useCardDraft({ cardType: 'character', cardId: 'c5' }))
        await waitFor(() => expect(result.current.draftState).not.toBeNull())

        let ok = true
        await act(async () => {
            ok = await result.current.saveDraft({ name: 'x' })
        })
        expect(ok).toBe(false)
        await waitFor(() => expect(result.current.error).toBe('cardVersions.errors.draftSave'))
    })

    it('maps a voice write refusal to its copy key and hands the failure to onError', async () => {
        vi.spyOn(apiService, 'getCardDraft').mockResolvedValue({ id: 'c5', is_draft: false, latest_version_number: 0 })
        const refusal = new ApiError(422, 'Plan locked', { code: 'voice_group_locked' })
        vi.spyOn(apiService, 'saveCardDraft').mockRejectedValue(refusal)
        const onError = vi.fn()
        const { result } = renderHook(() => useCardDraft({ cardType: 'character', cardId: 'c5' }))
        await waitFor(() => expect(result.current.draftState).not.toBeNull())

        let ok = true
        await act(async () => {
            ok = await result.current.saveDraft({ name: 'x' }, { onError })
        })
        expect(ok).toBe(false)
        expect(onError).toHaveBeenCalledExactlyOnceWith(refusal)
        await waitFor(() => expect(result.current.error).toBe('voices.errors.groupLocked'))
    })

    it('keeps the generic draftSave key for a non-voice failure and still reports it', async () => {
        vi.spyOn(apiService, 'getCardDraft').mockResolvedValue({ id: 'c5', is_draft: false, latest_version_number: 0 })
        const failure = new ApiError(500, 'Server error')
        vi.spyOn(apiService, 'saveCardDraft').mockRejectedValue(failure)
        const onError = vi.fn()
        const { result } = renderHook(() => useCardDraft({ cardType: 'character', cardId: 'c5' }))
        await waitFor(() => expect(result.current.draftState).not.toBeNull())

        await act(async () => {
            await result.current.saveDraft({ name: 'x' }, { onError })
        })
        expect(onError).toHaveBeenCalledExactlyOnceWith(failure)
        await waitFor(() => expect(result.current.error).toBe('cardVersions.errors.draftSave'))
    })

    it('sends the loaded stamp with each write and keeps a write refused over a changed draft as a conflict', async () => {
        const loaded = 'a'.repeat(64), staged = 'b'.repeat(64), mine = 'c'.repeat(64)
        const get = vi.spyOn(apiService, 'getCardDraft')
            .mockResolvedValueOnce({ id: 'c10', is_draft: true, based_on_version_number: 2, latest_version_number: 2, draft_stamp: loaded })
            .mockResolvedValue({ id: 'c10', name: 'Staged by a novel', is_draft: true, based_on_version_number: 2, latest_version_number: 2, draft_stamp: staged })
        const save = vi.spyOn(apiService, 'saveCardDraft')
            .mockRejectedValueOnce(new ApiError(409, 'changed', { code: 'CARD_DRAFT_CHANGED' }))
            .mockResolvedValue({ id: 'c10', is_draft: true, latest_version_number: 2, draft_stamp: mine })
        const publish = vi.spyOn(apiService, 'publishCardDraft').mockRejectedValue(new ApiError(409, 'changed', { code: 'CARD_DRAFT_CHANGED' }))
        const onError = vi.fn()
        const { result } = renderHook(() => useCardDraft({ cardType: 'character', cardId: 'c10' }))
        await waitFor(() => expect(result.current.hasDraft).toBe(true))

        let ok = true
        await act(async () => { ok = await result.current.saveDraft({ name: 'Mine' }, { onError }) })
        expect(ok).toBe(false)
        expect(save).toHaveBeenLastCalledWith('character', 'c10', { name: 'Mine' }, loaded)
        expect(onError).toHaveBeenCalledOnce()
        expect(result.current.conflict).toEqual({ action: 'save', body: { name: 'Mine' } })
        expect(result.current.error).toBe('cardVersions.errors.draftChanged')

        // Loading the newer draft holds its stamp; the next write names it.
        let newer: unknown = null
        await act(async () => { newer = await result.current.loadLatest() })
        expect(newer).toEqual(expect.objectContaining({ name: 'Staged by a novel' }))
        expect(result.current.conflict).toBeNull()
        await act(async () => { ok = await result.current.saveDraft({ name: 'Reviewed' }) })
        expect(save).toHaveBeenLastCalledWith('character', 'c10', { name: 'Reviewed' }, staged)

        // A publish over a draft changed since is a conflict too; the stamp after a save is the saved body's.
        await act(async () => { await result.current.publish('cut') })
        expect(publish).toHaveBeenCalledWith('character', 'c10', 'cut', mine)
        expect(result.current.conflict).toEqual({ action: 'publish' })
        expect(get).toHaveBeenCalledTimes(2)
    })

    it('adopts the stored stamp without loading it, so the next write replaces the newer draft on purpose', async () => {
        vi.spyOn(apiService, 'getCardDraft')
            .mockResolvedValueOnce({ id: 'c11', is_draft: false, latest_version_number: 1, draft_stamp: 'a'.repeat(64) })
            .mockResolvedValue({ id: 'c11', is_draft: true, latest_version_number: 1, draft_stamp: 'b'.repeat(64) })
        const discard = vi.spyOn(apiService, 'discardCardDraft').mockResolvedValue({ card_id: 'c11', discarded: true, has_draft: false })
        const onDraftLoaded = vi.fn()
        const { result } = renderHook(() => useCardDraft({ cardType: 'world', cardId: 'c11', onDraftLoaded }))
        await waitFor(() => expect(result.current.draftState).not.toBeNull())

        let adopted = false
        await act(async () => { adopted = await result.current.adoptLatest() })
        expect(adopted).toBe(true)
        expect(onDraftLoaded).not.toHaveBeenCalled()
        await act(async () => { await result.current.discard() })
        expect(discard).toHaveBeenCalledWith('world', 'c11', 'b'.repeat(64))
    })

    it('holds the new stamp after its own cover write, so the next save is not refused as a foreign change', async () => {
        const loaded = 'a'.repeat(64), withCover = 'b'.repeat(64)
        const body = { id: 'c12', name: 'Mara', image_url: null, theme_song_url: null, is_draft: true, based_on_version_number: 1, latest_version_number: 1 }
        vi.spyOn(apiService, 'getCardDraft')
            .mockResolvedValueOnce({ ...body, draft_updated_at: '2026-12-20T10:00:00', draft_stamp: loaded })
            .mockResolvedValue({ ...body, image_url: '/images/assets/cover', draft_updated_at: '2026-12-20T10:05:00', draft_stamp: withCover })
        const save = vi.spyOn(apiService, 'saveCardDraft').mockResolvedValue({ ...body, draft_stamp: 'c'.repeat(64) })
        const { result } = renderHook(() => useCardDraft({ cardType: 'character', cardId: 'c12' }))
        await waitFor(() => expect(result.current.hasDraft).toBe(true))

        // The save waits for a cover write still on its way and names the body that write left.
        let finishCover!: () => void
        const cover = new Promise<void>(resolve => { finishCover = resolve })
        void result.current.trackMediaWrite(cover, ['image_url'])
        let saved!: Promise<boolean>
        act(() => { saved = result.current.saveDraft({ name: 'Mara' }) })
        expect(save).not.toHaveBeenCalled()
        await act(async () => { finishCover(); await saved })
        expect(save).toHaveBeenCalledWith('character', 'c12', { name: 'Mara' }, withCover)
    })

    it('keeps the loaded stamp when the card also changed elsewhere, or when the cover write failed', async () => {
        const loaded = 'a'.repeat(64)
        const body = { id: 'c13', name: 'Mara', image_url: null, theme_song_url: null, is_draft: true, based_on_version_number: 1, latest_version_number: 1 }
        vi.spyOn(apiService, 'getCardDraft')
            .mockResolvedValueOnce({ ...body, draft_stamp: loaded })
            // An app's approved change renamed the card before the cover was saved.
            .mockResolvedValue({ ...body, name: 'Mara of the tides', image_url: '/images/assets/cover', draft_stamp: 'b'.repeat(64) })
        const save = vi.spyOn(apiService, 'saveCardDraft').mockRejectedValue(new ApiError(409, 'changed', { code: 'CARD_DRAFT_CHANGED' }))
        const { result } = renderHook(() => useCardDraft({ cardType: 'character', cardId: 'c13' }))
        await waitFor(() => expect(result.current.hasDraft).toBe(true))

        await act(async () => { await result.current.trackMediaWrite(Promise.resolve(), ['image_url']) })
        await act(async () => { await result.current.saveDraft({ name: 'Mine' }) })
        expect(save).toHaveBeenLastCalledWith('character', 'c13', { name: 'Mine' }, loaded)
        expect(result.current.conflict).toEqual({ action: 'save', body: { name: 'Mine' } })

        const failed = result.current.trackMediaWrite(Promise.reject(new Error('offline')), ['theme_song_url'])
        await expect(failed).rejects.toThrow('offline')
        await act(async () => { await result.current.saveDraft({ name: 'Mine' }) })
        expect(save).toHaveBeenLastCalledWith('character', 'c13', { name: 'Mine' }, loaded)
    })

    it('version=<n> loads a read-only historical body without touching the draft', async () => {
        vi.spyOn(apiService, 'getCardDraft').mockResolvedValue({ id: 'c6', is_draft: true, based_on_version_number: 3, latest_version_number: 3 })
        const getVersion = vi
            .spyOn(apiService, 'getCardVersion')
            .mockResolvedValue({ id: 'c6', name: 'Nyra v2', is_historical: true, viewing_version_number: 2 })
        const restore = vi.spyOn(apiService, 'restoreVersionIntoDraft')
        const onDraftLoaded = vi.fn()
        const { result } = renderHook(() =>
            useCardDraft({ cardType: 'character', cardId: 'c6', version: 2, onDraftLoaded }),
        )

        await waitFor(() => expect(result.current.isHistorical).toBe(true))
        expect(getVersion).toHaveBeenCalledWith('character', 'c6', 2)
        expect(result.current.viewingVersionNumber).toBe(2)
        expect(onDraftLoaded).toHaveBeenCalledWith(expect.objectContaining({ name: 'Nyra v2' }))
        // Read-only view: the draft endpoint must never be written.
        expect(restore).not.toHaveBeenCalled()
    })

    it('version=latest hydrates the published body and ignores the draft', async () => {
        vi.spyOn(apiService, 'getCardDraft').mockResolvedValue({ id: 'c7', is_draft: true, based_on_version_number: 1, latest_version_number: 1 })
        const getPublished = vi
            .spyOn(apiService, 'getPublishedBody')
            .mockResolvedValue({ id: 'c7', name: 'Published Nyra', is_draft: false })
        const onDraftLoaded = vi.fn()
        const { result } = renderHook(() =>
            useCardDraft({ cardType: 'character', cardId: 'c7', version: 'latest', onDraftLoaded }),
        )

        await waitFor(() => expect(getPublished).toHaveBeenCalledWith('character', 'c7'))
        expect(result.current.isHistorical).toBe(false)
        expect(onDraftLoaded).toHaveBeenCalledWith(expect.objectContaining({ name: 'Published Nyra' }))
    })

    it.each([2, 'latest'] as const)('retries an interrupted version %s when returning to the same card', async (version) => {
        vi.spyOn(apiService, 'getCardDraft').mockResolvedValue({ id: 'c1', is_draft: false })
        let resolveBody!: (body: { id: string; name: string }) => void
        const pending = new Promise<{ id: string; name: string }>(resolve => { resolveBody = resolve })
        const getBody = version === 'latest'
            ? vi.spyOn(apiService, 'getPublishedBody').mockReturnValue(pending)
            : vi.spyOn(apiService, 'getCardVersion').mockReturnValue(pending)
        const onDraftLoaded = vi.fn()
        const { result, rerender } = renderHook(
            ({ cardId }: { cardId: string | null }) => useCardDraft({ cardType: 'character', cardId, version, onDraftLoaded }),
            { initialProps: { cardId: 'c1' as string | null }, reactStrictMode: true },
        )
        await waitFor(() => expect(getBody).toHaveBeenCalled())

        rerender({ cardId: null })
        expect(result.current.loading).toBe(false)
        rerender({ cardId: 'c1' })
        await act(async () => resolveBody({ id: 'c1', name: 'Requested version' }))

        expect(onDraftLoaded).toHaveBeenCalledExactlyOnceWith({ id: 'c1', name: 'Requested version' })
        expect(result.current.loading).toBe(false)
        expect(result.current.isHistorical).toBe(typeof version === 'number')
    })

    it('reads and writes drafts through the committed workspace by default', async () => {
        const get = vi.spyOn(apiService, 'getCardDraft').mockResolvedValue({ id: 'c8', is_draft: false, latest_version_number: 1 })
        const save = vi.spyOn(apiService, 'saveCardDraft').mockResolvedValue({ id: 'c8', is_draft: true, latest_version_number: 1 })
        const { result } = renderHook(() => useCardDraft({ cardType: 'character', cardId: 'c8' }))
        await waitFor(() => expect(result.current.draftState).not.toBeNull())
        await act(async () => {
            await result.current.saveDraft({ name: 'Edited' })
        })

        expect(calledInWorkspace(get)).toBe(TEST_WORKSPACE_ID)
        expect(calledInWorkspace(save)).toBe(TEST_WORKSPACE_ID)
        expect((save.mock.contexts[0] as ApiService).workspaceScope?.initialCollectionIds).toEqual([])
    })

    it("keeps an existing card's draft in the card's own workspace", async () => {
        const get = vi.spyOn(apiService, 'getCardDraft').mockResolvedValue({ id: 'c9', is_draft: false, latest_version_number: 1 })
        const publish = vi.spyOn(apiService, 'publishCardDraft')
            .mockResolvedValue({ version_id: 'v2', version_number: 2, label: null, card: { id: 'c9' } })
        const { result } = renderHook(() =>
            useCardDraft({ cardType: 'world', cardId: 'c9', workspaceId: OTHER_WORKSPACE_ID }),
        )
        await waitFor(() => expect(result.current.draftState).not.toBeNull())
        await act(async () => {
            await result.current.publish()
        })

        expect(calledInWorkspace(get)).toBe(OTHER_WORKSPACE_ID)
        expect(calledInWorkspace(publish)).toBe(OTHER_WORKSPACE_ID)
    })
})
