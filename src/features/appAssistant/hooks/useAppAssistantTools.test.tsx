import { act, renderHook, waitFor } from '@testing-library/react'
import { describe, expect, it, vi } from 'vitest'
import type { ApiService } from '@/infrastructure/api'
import { useAppAssistantTools } from './useAppAssistantTools'
import { allSourceTools, toolCapabilities } from '../appAssistantTools.fixtures'

const saved = allSourceTools.toolsets
const withConversations = { ...saved, conversations_read: true }

function client() {
    return {
        getAppAssistantTools: vi.fn().mockResolvedValue(toolCapabilities),
        getAppToolPreferences: vi.fn().mockResolvedValue({ version: 1, toolsets: saved }),
        saveAppToolPreferences: vi.fn().mockResolvedValue({ version: 2, toolsets: withConversations }),
    }
}
describe('workspace tool preferences', () => {
    it('captures the version and saves a changed tool group before becoming ready', async () => {
        const api = client()
        const { result } = renderHook(() => useAppAssistantTools(api as unknown as ApiService, 'alice:workspace-1'))
        await waitFor(() => expect(result.current.busy).toBe(false))
        act(() => result.current.change({ ...result.current.policy, toolsets: withConversations }))
        expect(result.current.busy).toBe(true)
        await waitFor(() => expect(result.current.busy).toBe(false))
        expect(api.saveAppToolPreferences).toHaveBeenCalledExactlyOnceWith({ toolsets: withConversations, version: 1 })
    })
    it('keeps the novel reading scope local to the current chat', async () => {
        const api = client()
        const { result } = renderHook(() => useAppAssistantTools(api as unknown as ApiService, 'alice:workspace-1'))
        await waitFor(() => expect(result.current.busy).toBe(false))
        const scope = { story_id: 'story', anchor_scene_id: 'scene', reveal_policy: 'through_anchor' as const }
        act(() => result.current.change({ ...result.current.policy, novel_scope: scope }))
        expect(result.current.busy).toBe(false)
        expect(result.current.policy.novel_scope).toEqual(scope)
        expect(api.saveAppToolPreferences).not.toHaveBeenCalled()
    })
    it('resets permissions immediately on a workspace switch and ignores the old response', async () => {
        const old = client(), next = client()
        let resolveOld!: (value: unknown) => void
        old.getAppToolPreferences.mockReturnValue(new Promise(resolve => { resolveOld = resolve }))
        const { result, rerender } = renderHook(({ api, owner }) => useAppAssistantTools(api as unknown as ApiService, owner), {
            initialProps: { api: old, owner: 'alice:workspace-1' },
        })
        rerender({ api: next, owner: 'alice:workspace-2' })
        expect(result.current.policy.toolsets).toEqual(saved)
        await waitFor(() => expect(result.current.busy).toBe(false))
        await act(async () => { resolveOld({ version: 99, toolsets: withConversations }) })
        expect(result.current.policy.toolsets.conversations_read).toBe(false)
        expect(old.getAppToolPreferences.mock.calls[0][0].aborted).toBe(true)
    })
    it('refreshes a conflicting preference version so the next save can succeed', async () => {
        const api = client()
        const { result } = renderHook(() => useAppAssistantTools(api as unknown as ApiService, 'alice:workspace-1'))
        await waitFor(() => expect(result.current.busy).toBe(false))
        api.saveAppToolPreferences.mockRejectedValueOnce(new Error('Preference conflict'))
        api.getAppToolPreferences.mockResolvedValue({ version: 3, toolsets: saved })
        await act(async () => result.current.change({ ...result.current.policy, toolsets: withConversations }))
        await waitFor(() => expect(result.current.failed).toBe(true))
        // The refused change is put back to what is saved.
        expect(result.current.policy.toolsets.conversations_read).toBe(false)
        act(() => result.current.change({ ...result.current.policy, toolsets: withConversations }))
        await waitFor(() => expect(result.current.busy).toBe(false))
        expect(api.saveAppToolPreferences.mock.calls[1][0].version).toBe(3)
    })
    it('reads the saved preferences again on request', async () => {
        // A turn was refused because a tool group changed in another tab or on another device.
        const api = client()
        const { result } = renderHook(() => useAppAssistantTools(api as unknown as ApiService, 'alice:workspace-1'))
        await waitFor(() => expect(result.current.busy).toBe(false))
        expect(result.current.policy.toolsets.conversations_read).toBe(false)
        api.getAppToolPreferences.mockResolvedValue({ version: 4, toolsets: withConversations })
        act(() => result.current.refresh())
        await waitFor(() => expect(result.current.policy.toolsets.conversations_read).toBe(true))
        expect(api.getAppToolPreferences).toHaveBeenCalledTimes(2)
    })
})
