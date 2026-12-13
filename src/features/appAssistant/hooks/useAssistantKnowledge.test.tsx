import { setTestFeatureFlags } from '@/shared/hooks/testing/featureFlagTestUtils'
import type { ReactNode } from 'react'
import { act, renderHook, waitFor } from '@testing-library/react'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import {
    createWorkspaceTestState,
    OTHER_WORKSPACE_ID,
    WorkspaceTestProvider,
    type WorkspaceTestState,
} from '@/shared/hooks/testing/workspaceTestUtils'
import { useAssistantKnowledge } from './useAssistantKnowledge'
import { DEFAULT_ASSISTANT_TOOLS } from '@/shared/types/appAssistantTools.types'

const tools = { ...DEFAULT_ASSISTANT_TOOLS.toolsets, resources_read: true }
const sources = ['resources', 'library'] as const

const auth = vi.hoisted(() => ({ isAuthenticated: true, accountKey: 'account-a', userHash: 'user-a' }))
const library = vi.hoisted(() => ({ characters: [], worlds: [] as { id: string; name: string }[], items: [], templateAdventures: [], lorebooks: [], stories: [] }))

vi.mock('@/app/hooks', () => ({
    useAuth: () => auth,
    useData: () => library,
}))
vi.mock('@/app/hooks/useAuth', () => ({
    useAuth: () => auth,
}))

const api = { getLorebookResources: vi.fn() }
const resource = (id: string) => ({ id, title: `Resource ${id}`, fileName: `${id}.md`, content: 'Lore.' })

let workspace: WorkspaceTestState
const wrapper = ({ children }: { children: ReactNode }) => <WorkspaceTestProvider state={workspace}>{children}</WorkspaceTestProvider>

describe('useAssistantKnowledge (Workspace R1)', () => {
    beforeEach(() => {
        setTestFeatureFlags({ lorebooks: true })
        setTestFeatureFlags({ lorebookResources: true })
        api.getLorebookResources.mockResolvedValue([resource('res-a')])
        workspace = createWorkspaceTestState({ api })
    })

    afterEach(() => {
        library.worlds = []
        localStorage.clear()
        vi.clearAllMocks()
        vi.unstubAllEnvs()
    })

    it('filters pins, chips and picker choices using the same switch, reading permission and capability', async () => {
        library.worlds = [{ id: 'island', name: 'Island' }]
        const { result, rerender } = renderHook(({ read, offered }) => useAssistantKnowledge(
            { ...tools, cards_read: read }, offered ? sources : ['resources']),
        { wrapper, initialProps: { read: true, offered: true } })
        await waitFor(() => expect(result.current.library.resources).toHaveLength(1))
        const world = { kind: 'world' as const, id: 'island' }
        const note = { kind: 'resource' as const, id: 'res-a' }
        act(() => result.current.setFocus([world, note]))
        expect(result.current.focus).toEqual([world, note])
        const onlyNote = () => {
            expect(result.current.focus).toEqual([note])
            expect(result.current.focusChips.map(item => item.id)).toEqual([note.id])
            expect(result.current.candidates.map(item => item.id)).toEqual([note.id])
            expect(result.current.canFocus(world)).toBe(false)
        }
        act(() => result.current.toggleSource('library', false))
        onlyNote()
        act(() => result.current.toggleSource('library', true))
        expect(result.current.focus).toEqual([world, note])
        rerender({ read: false, offered: true })
        onlyNote()
        rerender({ read: true, offered: false })
        onlyNote()
    })

    it('does not fetch resource metadata without the saved reading permission', () => {
        renderHook(() => useAssistantKnowledge(DEFAULT_ASSISTANT_TOOLS.toolsets, sources), { wrapper })
        expect(api.getLorebookResources).not.toHaveBeenCalled()
    })

    it('reads lorebook resources from the committed workspace', async () => {
        const { result } = renderHook(() => useAssistantKnowledge(tools, sources), { wrapper })

        await waitFor(() => expect(result.current.library.resources).toHaveLength(1))
        expect(api.getLorebookResources).toHaveBeenCalledWith(0, 100)
        expect(result.current.resourcesLoading).toBe(false)
    })

    it('never offers the previous workspace resources after a switch', async () => {
        const { result, rerender } = renderHook(() => useAssistantKnowledge(tools, sources), { wrapper })
        await waitFor(() => expect(result.current.library.resources).toHaveLength(1))

        api.getLorebookResources.mockReturnValue(new Promise(() => {}))
        workspace.switchTo(OTHER_WORKSPACE_ID)
        rerender()

        expect(result.current.library.resources).toHaveLength(0)
        expect(result.current.resourcesLoading).toBe(true)
        expect(api.getLorebookResources).toHaveBeenCalledTimes(2)
    })

    it('counts what each source holds for the switches beside it', async () => {
        const { result } = renderHook(() => useAssistantKnowledge(tools, sources), { wrapper })
        await waitFor(() => expect(result.current.counts.resources).toBe(1))
        expect(result.current.counts).toMatchObject({ library: 0, lorebooks: 0, novels: 0 })
        expect(result.current.counts.guide).toBeGreaterThan(0)
    })

    it('waits for a committed workspace before reading', () => {
        workspace = createWorkspaceTestState({ api, selectedWorkspaceId: null })
        const { result } = renderHook(() => useAssistantKnowledge(tools, sources), { wrapper })

        expect(api.getLorebookResources).not.toHaveBeenCalled()
        expect(result.current.library.resources).toHaveLength(0)
    })
})
