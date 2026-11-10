import { useEffect, useRef, useState } from 'react'
import type { ApiService } from '@/infrastructure/api'
import { DEFAULT_ASSISTANT_TOOLS, type AppAssistantTools, type AppToolCapabilities, type AppToolPreferences } from '@/shared/types/appAssistantTools.types'

/** Server preferences are scoped to the captured account/workspace; targets never carry over. */
export function useAppAssistantTools(api: ApiService | null, owner: string) {
    const [state, setState] = useState<{ owner: string; policy: AppAssistantTools; capabilities: AppToolCapabilities | null; version: number; busy: boolean; failed: boolean }>({
        owner: '', policy: structuredClone(DEFAULT_ASSISTANT_TOOLS), capabilities: null, version: 0, busy: false, failed: false,
    })
    const current = useRef(owner)
    useEffect(() => { current.current = owner }, [owner])
    // Bumped to read the saved preferences again (they changed somewhere else).
    const [revision, setRevision] = useState(0)
    useEffect(() => {
        if (!api) return
        const controller = new AbortController()
        void Promise.all([api.getAppAssistantTools(controller.signal), api.getAppToolPreferences(controller.signal)]).then(([capabilities, preferences]) => {
            if (!controller.signal.aborted && current.current === owner)
                setState({ owner, capabilities, version: preferences.version, policy: { ...structuredClone(DEFAULT_ASSISTANT_TOOLS), enabled: preferences.enabled, toolsets: preferences.toolsets }, busy: false, failed: false })
        }).catch(() => {
            if (!controller.signal.aborted && current.current === owner)
                setState({ owner, capabilities: null, version: 0, policy: structuredClone(DEFAULT_ASSISTANT_TOOLS), busy: false, failed: true })
        })
        return () => controller.abort()
    }, [api, owner, revision])
    const visible = state.owner === owner ? state : null
    const policy = visible?.policy ?? DEFAULT_ASSISTANT_TOOLS
    function change(next: AppAssistantTools) {
        if (!api || !visible || visible.busy) return
        const changed = next.enabled !== policy.enabled || JSON.stringify(next.toolsets) !== JSON.stringify(policy.toolsets)
        setState({ ...visible, policy: next, busy: changed, failed: false })
        if (!changed) return
        const preferences: AppToolPreferences = { enabled: next.enabled, toolsets: next.toolsets, version: visible.version }
        void api.saveAppToolPreferences(preferences).then(saved => {
            if (current.current === owner) setState(before => ({ ...before, version: saved.version, busy: false }))
        }).catch(async () => {
            try {
                const saved = await api.getAppToolPreferences()
                if (current.current === owner) setState({ ...visible, version: saved.version,
                    policy: { ...visible.policy, enabled: saved.enabled, toolsets: saved.toolsets, mode: 'ask', target: null }, failed: true, busy: false })
            } catch {
                if (current.current === owner) setState({ ...visible, failed: true, busy: false })
            }
        })
    }
    return { policy, change, refresh: () => setRevision(value => value + 1), capabilities: visible?.capabilities ?? null, busy: visible?.busy ?? Boolean(api && !visible), failed: visible?.failed ?? false }
}
