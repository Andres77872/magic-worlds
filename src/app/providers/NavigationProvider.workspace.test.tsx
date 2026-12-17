import { beforeEach as beforeEachGrantedFeatures } from 'vitest'
import { setAllTestFeatureFlags as grantFixtureFeatures, setTestFeatureFlags } from '@/shared/hooks/testing/featureFlagTestUtils'
beforeEachGrantedFeatures(() => grantFixtureFeatures(true))
import { useContext, useEffect, useLayoutEffect, useState, type ReactNode } from 'react'
import { act, render, screen, waitFor } from '@testing-library/react'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import type { Workspace } from '@/shared/types'
import {
    createWorkspaceTestState,
    OTHER_WORKSPACE_ID,
    TEST_WORKSPACE_ID,
    testWorkspace,
} from '@/shared/hooks/testing/workspaceTestUtils'

const mocks = vi.hoisted(() => ({
    getWorkspace: vi.fn(),
    resolveContent: vi.fn(),
    hasActiveVoiceCall: vi.fn(() => false),
    endActiveVoiceCall: vi.fn(async () => undefined),
    commit: vi.fn(),
    order: [] as string[],
}))

vi.mock('@/infrastructure/api', async (importOriginal) => ({
    ...(await importOriginal<typeof import('@/infrastructure/api')>()),
    apiService: { getWorkspace: mocks.getWorkspace, resolveContent: mocks.resolveContent },
}))
vi.mock('@/features/call/activeVoiceCall', () => ({
    hasActiveVoiceCall: mocks.hasActiveVoiceCall,
    endActiveVoiceCall: mocks.endActiveVoiceCall,
}))

import { ApiError } from '@/infrastructure/api'
import { WorkspaceContext } from './workspaceContext'
import {
    NavigationCoordinatorContext,
    NavigationProvider,
    type NavigateOutcome,
    type NavigationCoordinatorValue,
} from './NavigationProvider'
import { useNavigation } from '../hooks/useNavigation'
import { buildOwnedCardsHash } from '@/features/gallery/galleryLinks'

const main = testWorkspace(TEST_WORKSPACE_ID, 'Main library')
const novel = testWorkspace(OTHER_WORKSPACE_ID, 'Novel A')
const MAIN_LIBRARY = `#/library?workspace=${TEST_WORKSPACE_ID}`
const NOVEL_LIBRARY = `#/library?workspace=${OTHER_WORKSPACE_ID}`

/** A workspace context whose commit really switches (like WorkspaceProvider). `loading` is the handshake still running. */
function WorkspaceHarness({ children, loading = false }: { children: ReactNode; loading?: boolean }) {
    const [selected, setSelected] = useState(TEST_WORKSPACE_ID)
    const [epoch, setEpoch] = useState(1)
    const base = createWorkspaceTestState({ workspaces: [main, novel], selectedWorkspaceId: loading ? null : TEST_WORKSPACE_ID }).value()
    if (loading) return <WorkspaceContext.Provider value={base}>{children}</WorkspaceContext.Provider>
    const value = {
        ...base,
        selectedWorkspaceId: selected,
        selectedWorkspace: [main, novel].find((workspace) => workspace.id === selected) ?? null,
        workspaceEpoch: epoch,
        commitWorkspace: (target: string | Workspace) => {
            const id = typeof target === 'string' ? target : target.id
            mocks.order.push(`commit:${id}`)
            mocks.commit(id)
            setSelected(id)
            setEpoch((current) => current + 1)
            return true
        },
    }
    return <WorkspaceContext.Provider value={value}>{children}</WorkspaceContext.Provider>
}

let coordinator: NavigationCoordinatorValue | null = null
let navigation: ReturnType<typeof useNavigation> | null = null

function Probe({ guard }: { guard?: 'cancel' | 'hold' }) {
    const nav = useNavigation()
    const coord = useContext(NavigationCoordinatorContext)
    const workspace = useContext(WorkspaceContext)
    // Hand the live values to the test body after each commit.
    useLayoutEffect(() => {
        navigation = nav
        coordinator = coord
    })
    const { registerNavigationInterceptor } = nav
    useEffect(() => {
        if (!guard) return
        return registerNavigationInterceptor((_proceed, cancel) => {
            if (guard === 'cancel') queueMicrotask(() => cancel?.())
            return true
        })
    }, [guard, registerNavigationInterceptor])
    return (
        <div>
            <span data-testid="page">{nav.currentPage}</span>
            <span data-testid="hash">{nav.currentHash}</span>
            <span data-testid="workspace">{workspace?.selectedWorkspaceId}</span>
            <span data-testid="failure">{coord?.switchFailure?.reason ?? 'none'}</span>
            <span data-testid="route-status">{coord?.routeStatus}</span>
        </div>
    )
}

function renderCoordinator(guard?: 'cancel' | 'hold', loading = false) {
    return render(
        <WorkspaceHarness loading={loading}>
            <NavigationProvider>
                <Probe guard={guard} />
            </NavigationProvider>
        </WorkspaceHarness>,
    )
}

function deferred<T>() {
    let resolve!: (value: T) => void
    const promise = new Promise<T>((res) => {
        resolve = res
    })
    return { promise, resolve }
}

describe('NavigationProvider workspace switch coordinator', () => {
    beforeEach(() => {

        window.history.replaceState(null, '', MAIN_LIBRARY)
        mocks.getWorkspace.mockReset()
        mocks.resolveContent.mockReset()
        mocks.hasActiveVoiceCall.mockReset().mockReturnValue(false)
        mocks.endActiveVoiceCall.mockReset().mockImplementation(async () => {
            mocks.order.push('end-call')
        })
        mocks.commit.mockReset()
        mocks.order.length = 0
        coordinator = null
        navigation = null
    })

    afterEach(() => {
        vi.unstubAllEnvs()
    })

    it('a cancelled guard keeps the source workspace and URL', async () => {
        renderCoordinator('cancel')
        let outcome: NavigateOutcome | undefined
        await act(async () => {
            outcome = await coordinator!.navigate({ page: 'library', workspace: novel })
        })
        expect(outcome).toBe('cancelled')
        expect(mocks.commit).not.toHaveBeenCalled()
        expect(mocks.getWorkspace).not.toHaveBeenCalled()
        expect(window.location.hash).toBe(MAIN_LIBRARY)
        expect(screen.getByTestId('workspace')).toHaveTextContent(TEST_WORKSPACE_ID)
        expect(screen.getByTestId('hash')).toHaveTextContent(MAIN_LIBRARY)
    })

    it('ends a live call, revalidates, then commits the workspace and route together', async () => {
        mocks.hasActiveVoiceCall.mockReturnValue(true)
        mocks.getWorkspace.mockImplementation(async (id: string) => {
            mocks.order.push(`revalidate:${id}`)
            return novel
        })
        renderCoordinator()
        act(() => navigation!.setPage('gallery-stories'))
        let outcome: NavigateOutcome | undefined
        await act(async () => {
            outcome = await coordinator!.navigate({ page: 'library', workspace: novel })
        })
        expect(outcome).toBe('navigated')
        expect(mocks.order).toEqual(['end-call', `revalidate:${OTHER_WORKSPACE_ID}`, `commit:${OTHER_WORKSPACE_ID}`])
        expect(window.location.hash).toBe(NOVEL_LIBRARY)
        expect(screen.getByTestId('page')).toHaveTextContent('library')
        expect(screen.getByTestId('workspace')).toHaveTextContent(OTHER_WORKSPACE_ID)
        // A switch clears the back stack: nothing of the source workspace is "back".
        expect(navigation!.previousPage).toBeUndefined()
    })

    it('keeps the source when the call does not end, and Try again reruns the switch', async () => {
        mocks.hasActiveVoiceCall.mockReturnValue(true)
        mocks.endActiveVoiceCall.mockRejectedValueOnce(new Error('end unconfirmed'))
        mocks.getWorkspace.mockResolvedValue(novel)
        renderCoordinator()
        let outcome: NavigateOutcome | undefined
        await act(async () => {
            outcome = await coordinator!.navigate({ page: 'library', workspace: novel })
        })
        expect(outcome).toBe('failed')
        expect(screen.getByTestId('failure')).toHaveTextContent('call')
        expect(mocks.commit).not.toHaveBeenCalled()
        expect(window.location.hash).toBe(MAIN_LIBRARY)

        await act(async () => {
            coordinator!.switchFailure!.retry()
        })
        await waitFor(() => expect(mocks.commit).toHaveBeenCalledWith(OTHER_WORKSPACE_ID))
        expect(window.location.hash).toBe(NOVEL_LIBRARY)
        expect(screen.getByTestId('failure')).toHaveTextContent('none')
    })

    it('does not enter a destination archived while the guards ran', async () => {
        mocks.getWorkspace.mockResolvedValue({ ...novel, archived_at: '2026-10-11T00:00:00Z' })
        renderCoordinator()
        let outcome: NavigateOutcome | undefined
        await act(async () => {
            outcome = await coordinator!.navigate({ page: 'library', workspace: novel })
        })
        expect(outcome).toBe('failed')
        expect(screen.getByTestId('failure')).toHaveTextContent('archived')
        expect(mocks.commit).not.toHaveBeenCalled()
        expect(window.location.hash).toBe(MAIN_LIBRARY)
    })

    it('ignores the late result of a superseded switch', async () => {
        const revalidation = deferred<Workspace>()
        mocks.getWorkspace.mockReturnValue(revalidation.promise)
        renderCoordinator()
        let first: Promise<NavigateOutcome> | undefined
        act(() => {
            first = coordinator!.navigate({ page: 'library', workspace: novel })
        })
        await waitFor(() => expect(mocks.getWorkspace).toHaveBeenCalledTimes(1))
        // A newer in-app navigation commits first.
        act(() => navigation!.setPage('gallery-media'))
        await act(async () => {
            revalidation.resolve(novel)
            await first
        })
        await expect(first).resolves.toBe('cancelled')
        expect(mocks.commit).not.toHaveBeenCalled()
        expect(screen.getByTestId('page')).toHaveTextContent('gallery-media')
        expect(screen.getByTestId('workspace')).toHaveTextContent(TEST_WORKSPACE_ID)
        expect(window.location.hash).toBe(`#/gallery/media?workspace=${TEST_WORKSPACE_ID}`)
    })

    it('restores the committed URL while a guarded external link waits, and keeps it on cancel', async () => {
        renderCoordinator('cancel')
        await act(async () => {
            window.history.replaceState(null, '', NOVEL_LIBRARY)
            window.dispatchEvent(new HashChangeEvent('hashchange'))
        })
        await waitFor(() => expect(window.location.hash).toBe(MAIN_LIBRARY))
        expect(mocks.commit).not.toHaveBeenCalled()
        expect(screen.getByTestId('workspace')).toHaveTextContent(TEST_WORKSPACE_ID)
        expect(screen.getByTestId('page')).toHaveTextContent('library')
    })

    it('opens an in-app link naming another workspace through the coordinator', async () => {
        mocks.getWorkspace.mockResolvedValue(novel)
        renderCoordinator()
        await act(async () => {
            navigation!.setPage('library', { hash: `${NOVEL_LIBRARY}&q=dragon` })
        })
        await waitFor(() => expect(mocks.commit).toHaveBeenCalledWith(OTHER_WORKSPACE_ID))
        expect(window.location.hash).toBe(`${NOVEL_LIBRARY}&q=dragon`)
    })

})

describe('NavigationProvider with globally available workspaces', () => {
    beforeEach(() => {

        window.history.replaceState(null, '', '#/gallery/media')
        mocks.getWorkspace.mockReset()
        mocks.commit.mockReset()
    })

    afterEach(() => {
        vi.unstubAllEnvs()
    })

    it('opens a non-default workspace without any workspace permission', async () => {
        mocks.getWorkspace.mockResolvedValue(novel)
        renderCoordinator()
        let outcome: NavigateOutcome | undefined
        await act(async () => {
            outcome = await coordinator!.navigate({ page: 'gallery-media', workspace: novel })
        })
        expect(outcome).toBe('navigated')
        expect(mocks.commit).toHaveBeenCalledWith(OTHER_WORKSPACE_ID)
        expect(mocks.getWorkspace).toHaveBeenCalled()
    })
})

/** Old `#/gallery/<type>` links and the Library, Community and Chatroom routes that replaced them. */
describe('NavigationProvider card browsing routes', () => {
    const LYRA = `card_type=character&character_role=character&reveal=character%3Ac99`

    function openAt(hash: string, guard?: 'cancel' | 'hold', loading = false) {
        window.history.replaceState(null, '', hash)
        return renderCoordinator(guard, loading)
    }

    /** A link followed from outside the app while it is open (typed, pasted, a bookmark). */
    async function follow(hash: string) {
        await act(async () => {
            window.location.hash = hash
            window.dispatchEvent(new HashChangeEvent('hashchange'))
        })
    }

    beforeEach(() => {
        mocks.getWorkspace.mockReset().mockResolvedValue(novel)
        mocks.resolveContent.mockReset()
        mocks.hasActiveVoiceCall.mockReset().mockReturnValue(false)
        mocks.commit.mockReset()
        mocks.order.length = 0
        coordinator = null
        navigation = null
    })

    it('opens an old type link as the Library filtered to that type, in the open workspace', async () => {
        openAt('#/gallery/worlds')
        expect(screen.getByTestId('page')).toHaveTextContent('library')
        await waitFor(() => expect(window.location.hash).toBe(`#/library?workspace=${TEST_WORKSPACE_ID}&card_type=world`))
        expect(screen.getByTestId('route-status')).toHaveTextContent('ready')
        expect(mocks.resolveContent).not.toHaveBeenCalled()
        expect(mocks.commit).not.toHaveBeenCalled()
    })

    it('finds the workspace that owns an old unstamped card link before the Library may load', async () => {
        const owner = deferred<{ workspace_id: string }>()
        mocks.resolveContent.mockReturnValue(owner.promise)
        openAt('#/gallery/characters?card=c99')

        await waitFor(() => expect(mocks.resolveContent).toHaveBeenCalledWith({ kind: 'card', id: 'c99', card_type: 'character' }))
        // Until the owner is known the route is held: the router shows a spinner, not the open workspace's Library.
        expect(screen.getByTestId('page')).toHaveTextContent('library')
        expect(screen.getByTestId('route-status')).toHaveTextContent('resolving')
        expect(screen.getByTestId('workspace')).toHaveTextContent(TEST_WORKSPACE_ID)
        expect(mocks.commit).not.toHaveBeenCalled()

        await act(async () => owner.resolve({ workspace_id: OTHER_WORKSPACE_ID }))
        await waitFor(() => expect(mocks.commit).toHaveBeenCalledWith(OTHER_WORKSPACE_ID))
        expect(window.location.hash).toBe(`#/library?workspace=${OTHER_WORKSPACE_ID}&${LYRA}`)
        expect(screen.getByTestId('workspace')).toHaveTextContent(OTHER_WORKSPACE_ID)
        await waitFor(() => expect(screen.getByTestId('route-status')).toHaveTextContent('ready'))
    })

    it('stays in the open workspace when it owns the linked card, or when the card is gone', async () => {
        mocks.resolveContent.mockResolvedValueOnce({ workspace_id: TEST_WORKSPACE_ID })
        const first = openAt('#/gallery/characters?card=c99')
        await waitFor(() => expect(window.location.hash).toBe(`#/library?workspace=${TEST_WORKSPACE_ID}&${LYRA}`))
        expect(screen.getByTestId('route-status')).toHaveTextContent('ready')
        first.unmount()

        // Missing or not this account's: the Library reports it where the user already is.
        mocks.resolveContent.mockRejectedValueOnce(new Error('not found'))
        openAt('#/gallery/characters?card=c99')
        await waitFor(() => expect(window.location.hash).toBe(`#/library?workspace=${TEST_WORKSPACE_ID}&${LYRA}`))
        await waitFor(() => expect(screen.getByTestId('route-status')).toHaveTextContent('ready'))
        expect(mocks.commit).not.toHaveBeenCalled()
    })

    it('keeps the workspace an old link already named, without looking the card up', async () => {
        openAt(`#/gallery/items?workspace=${OTHER_WORKSPACE_ID}&card=i1`)
        await waitFor(() => expect(mocks.commit).toHaveBeenCalledWith(OTHER_WORKSPACE_ID))
        expect(window.location.hash).toBe(`#/library?workspace=${OTHER_WORKSPACE_ID}&card_type=item&reveal=item%3Ai1`)
        expect(mocks.resolveContent).not.toHaveBeenCalled()
    })

    it('shows the unavailable state for an old link into a workspace this account cannot open', async () => {
        const stranger = '9f8e7d6c-5b4a-4321-8fed-cba987654321'
        mocks.getWorkspace.mockRejectedValue(new ApiError(404, 'Workspace not found'))
        openAt(`#/gallery/worlds?workspace=${stranger}&card=w1`)
        await waitFor(() => expect(mocks.getWorkspace).toHaveBeenCalledWith(stranger))
        await waitFor(() => expect(screen.getByTestId('route-status')).toHaveTextContent('unavailable'))
        expect(mocks.commit).not.toHaveBeenCalled()
        expect(screen.getByTestId('workspace')).toHaveTextContent(TEST_WORKSPACE_ID)
        // The link is kept as the Library route it names; nothing of the open workspace is shown for it.
        expect(window.location.hash).toBe(`#/library?workspace=${stranger}&card_type=world&reveal=world%3Aw1`)
    })

    it('opens an old public link in Community while the workspace handshake is still running', () => {
        openAt('#/gallery/worlds?view=public&card=w1', undefined, true)
        expect(screen.getByTestId('page')).toHaveTextContent('community')
        expect(window.location.hash).toBe('#/community?card_type=world&card=world%3Aw1')
        expect(screen.getByTestId('route-status')).toHaveTextContent('ready')
        expect(mocks.resolveContent).not.toHaveBeenCalled()
        expect(mocks.getWorkspace).not.toHaveBeenCalled()
    })

    it('never stamps a workspace on a public link, even one that carried it', () => {
        openAt(`#/gallery/characters?workspace=${OTHER_WORKSPACE_ID}&view=public&mode=group-chat`)
        // Public wins over the group mode, and public cards belong to no workspace.
        expect(screen.getByTestId('page')).toHaveTextContent('community')
        expect(window.location.hash).toBe('#/community?card_type=character&character_role=character')
        expect(mocks.commit).not.toHaveBeenCalled()
        expect(mocks.getWorkspace).not.toHaveBeenCalled()
    })

    it('opens the old group mode as the Chatroom chooser of the open workspace', async () => {
        openAt('#/gallery/characters?mode=group-chat')
        expect(screen.getByTestId('page')).toHaveTextContent('chatroom')
        await waitFor(() => expect(window.location.hash).toBe(`#/chatroom?workspace=${TEST_WORKSPACE_ID}&mode=group-chat`))
        expect(mocks.resolveContent).not.toHaveBeenCalled()
    })

    it('does not look up a card the account cannot open', async () => {
        setTestFeatureFlags({ adventures: false })
        openAt('#/gallery/adventures?card=t1')
        // The route is named (so the router can show its gate) and nothing is asked of the server.
        expect(screen.getByTestId('page')).toHaveTextContent('library')
        expect(screen.getByTestId('hash')).toHaveTextContent('reveal=adventure_template%3At1')
        await waitFor(() => expect(screen.getByTestId('route-status')).toHaveTextContent('ready'))
        expect(mocks.resolveContent).not.toHaveBeenCalled()
        expect(mocks.commit).not.toHaveBeenCalled()
    })

    it('resolves the owner of an in-app card link before leaving the current page', async () => {
        const owner = deferred<{ workspace_id: string }>()
        mocks.resolveContent.mockReturnValue(owner.promise)
        openAt(MAIN_LIBRARY)
        act(() => navigation!.setPage('library', { hash: buildOwnedCardsHash('character', { cardId: 'c99' }) }))

        await waitFor(() => expect(mocks.resolveContent).toHaveBeenCalledWith({ kind: 'card', id: 'c99', card_type: 'character' }))
        expect(window.location.hash).toBe(MAIN_LIBRARY)

        await act(async () => owner.resolve({ workspace_id: OTHER_WORKSPACE_ID }))
        await waitFor(() => expect(mocks.commit).toHaveBeenCalledWith(OTHER_WORKSPACE_ID))
        expect(window.location.hash).toBe(`#/library?workspace=${OTHER_WORKSPACE_ID}&${LYRA}`)
        // A switch clears the back stack: nothing of the source workspace is "back".
        expect(navigation!.previousPage).toBeUndefined()
    })

    it('reveals an in-app card link in place when the open workspace owns the card', async () => {
        mocks.resolveContent.mockResolvedValue({ workspace_id: TEST_WORKSPACE_ID })
        openAt('#/chatroom')
        await waitFor(() => expect(window.location.hash).toBe(`#/chatroom?workspace=${TEST_WORKSPACE_ID}`))
        act(() => navigation!.setPage('library', { hash: buildOwnedCardsHash('character', { cardId: 'c99' }) }))

        await waitFor(() => expect(window.location.hash).toBe(`#/library?workspace=${TEST_WORKSPACE_ID}&${LYRA}`))
        expect(mocks.commit).not.toHaveBeenCalled()
        expect(navigation!.previousPage).toBe('chatroom')
    })

    it('keeps the source workspace and URL when the switch an old link needs is declined', async () => {
        openAt(MAIN_LIBRARY, 'cancel')
        await follow(`#/gallery/characters?workspace=${OTHER_WORKSPACE_ID}&card=c99`)

        await waitFor(() => expect(window.location.hash).toBe(MAIN_LIBRARY))
        expect(mocks.commit).not.toHaveBeenCalled()
        expect(screen.getByTestId('workspace')).toHaveTextContent(TEST_WORKSPACE_ID)
        expect(screen.getByTestId('page')).toHaveTextContent('library')
        expect(screen.getByTestId('hash')).toHaveTextContent(MAIN_LIBRARY)
    })

    it('rewrites an old link in place, so Back and Forward never land on the retired hash', async () => {
        openAt(MAIN_LIBRARY)
        await follow('#/gallery/characters?mode=group-chat')
        const chooser = `#/chatroom?workspace=${TEST_WORKSPACE_ID}&mode=group-chat`
        await waitFor(() => expect(window.location.hash).toBe(chooser))
        expect(screen.getByTestId('page')).toHaveTextContent('chatroom')

        act(() => window.history.back())
        await waitFor(() => expect(screen.getByTestId('page')).toHaveTextContent('library'))
        expect(window.location.hash).toBe(MAIN_LIBRARY)

        act(() => window.history.forward())
        await waitFor(() => expect(screen.getByTestId('page')).toHaveTextContent('chatroom'))
        expect(window.location.hash).toBe(chooser)
    })
})
