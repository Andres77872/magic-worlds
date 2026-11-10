import { act, renderHook, waitFor } from '@testing-library/react'
import { describe, expect, it, vi } from 'vitest'
import type { ApiService } from '@/infrastructure/api'
import { useAppAssistantTools } from './useAppAssistantTools'
import { enabledTools, toolCapabilities } from '../appAssistantTools.fixtures'

function client() {
    return {
        getAppAssistantTools: vi.fn().mockResolvedValue(toolCapabilities),
        getAppToolPreferences: vi.fn().mockResolvedValue({ version: 1, enabled: false, toolsets: enabledTools.toolsets }),
        saveAppToolPreferences: vi.fn().mockResolvedValue({ version: 2, enabled: true, toolsets: enabledTools.toolsets }),
    }
}
describe('workspace tool preferences', () => {
    it('captures the version and saves explicit tool changes before becoming ready', async () => {
        const api = client()
        const { result } = renderHook(() => useAppAssistantTools(api as unknown as ApiService, 'alice:workspace-1'))
        await waitFor(() => expect(result.current.busy).toBe(false))
        act(() => result.current.change({ ...result.current.policy, enabled: true }))
        expect(result.current.busy).toBe(true)
        await waitFor(() => expect(result.current.busy).toBe(false))
        expect(api.saveAppToolPreferences).toHaveBeenCalledWith({ enabled: true, toolsets: enabledTools.toolsets, version: 1 })
    })
    it('clears local targets immediately on a workspace switch and ignores the old response', async () => {
        const old = client(), next = client()
        let resolveOld!: (value: unknown) => void
        old.getAppToolPreferences.mockReturnValue(new Promise(resolve => { resolveOld = resolve }))
        const { result, rerender } = renderHook(({ api, owner }) => useAppAssistantTools(api as unknown as ApiService, owner), {
            initialProps: { api: old, owner: 'alice:workspace-1' },
        })
        rerender({ api: next, owner: 'alice:workspace-2' })
        expect(result.current.policy.target).toBeNull()
        await waitFor(() => expect(result.current.busy).toBe(false))
        await act(async () => { resolveOld({ version: 99, enabled: true, toolsets: enabledTools.toolsets }) })
        expect(result.current.policy.enabled).toBe(false)
        expect(old.getAppToolPreferences.mock.calls[0][0].aborted).toBe(true)
    })
    it('refreshes a conflicting preference version so the next save can succeed', async () => {
        const api = client()
        const { result } = renderHook(() => useAppAssistantTools(api as unknown as ApiService, 'alice:workspace-1'))
        await waitFor(() => expect(result.current.busy).toBe(false))
        api.saveAppToolPreferences.mockRejectedValueOnce(new Error('Preference conflict'))
        api.getAppToolPreferences.mockResolvedValue({ version: 3, enabled: false, toolsets: enabledTools.toolsets })
        await act(async () => result.current.change({ ...result.current.policy, enabled: true }))
        await waitFor(() => expect(result.current.failed).toBe(true))
        act(() => result.current.change({ ...result.current.policy, enabled: true }))
        await waitFor(() => expect(result.current.busy).toBe(false))
        expect(api.saveAppToolPreferences.mock.calls[1][0].version).toBe(3)
    })
    it('reads the saved preferences again on request', async () => {
        // A turn was refused because library access changed in another tab or on another device.
        const api = client()
        const { result } = renderHook(() => useAppAssistantTools(api as unknown as ApiService, 'alice:workspace-1'))
        await waitFor(() => expect(result.current.busy).toBe(false))
        expect(result.current.policy.enabled).toBe(false)
        api.getAppToolPreferences.mockResolvedValue({ version: 4, enabled: true, toolsets: enabledTools.toolsets })
        act(() => result.current.refresh())
        await waitFor(() => expect(result.current.policy.enabled).toBe(true))
        expect(api.getAppToolPreferences).toHaveBeenCalledTimes(2)
    })
})
