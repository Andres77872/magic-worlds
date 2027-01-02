import { act, fireEvent, render, screen, waitFor, within } from '@testing-library/react'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import type { CatalogPage, CatalogQuery, StoredCharacterVoice } from '@/shared'
import { authSession } from '@/infrastructure/api/authSession'
import { voiceFromCatalog } from '../voiceFromCatalog'
import { voiceFromPreset } from '../voiceFromPreset'
import {
    ELDRIN,
    IDRIS_SPANISH,
    LIST_CATALOG,
    LIST_KEYS,
    LIST_SAVED,
    MAREN,
    SAVED_FIRESIDE,
    SAVED_HARBOUR,
    listContext,
    sampleUrl,
    savedVoice,
} from '../voiceListFixtures'
import { clearVoiceListMemory } from '../voiceListMemory'
import { VoiceList, type VoiceListProps } from './VoiceList'

const api = vi.hoisted(() => ({
    getVoiceContext: vi.fn(),
    listVoiceCatalog: vi.fn(),
    fetchProtectedMediaBlob: vi.fn(),
}))

vi.mock('@/infrastructure/api', () => ({
    apiService: {
        getVoiceContext: (...args: unknown[]) => api.getVoiceContext(...args),
        listVoiceCatalog: (...args: unknown[]) => api.listVoiceCatalog(...args),
        fetchProtectedMediaBlob: (...args: unknown[]) => api.fetchProtectedMediaBlob(...args),
        withWorkspace() { return this },
    },
}))

const page = (items = LIST_CATALOG, next: string | null = null): CatalogPage => ({ items, next_cursor: next, version: 'cat-1' })

let account = 0
beforeEach(() => {
    // A new account per test: the shared voice store, the clip cache and the list memory start empty.
    authSession.authenticate(`usr-voice-list-${++account}`, 'voice-list-token')
    clearVoiceListMemory()
    api.getVoiceContext.mockReset().mockResolvedValue(listContext())
    api.listVoiceCatalog.mockReset().mockResolvedValue(page())
    api.fetchProtectedMediaBlob.mockReset().mockResolvedValue(new Blob(['audio'], { type: 'audio/mpeg' }))
    Object.assign(URL, { createObjectURL: vi.fn(() => 'blob:sample'), revokeObjectURL: vi.fn() })
    vi.spyOn(window.HTMLMediaElement.prototype, 'pause').mockImplementation(() => undefined)
    vi.spyOn(window.HTMLMediaElement.prototype, 'load').mockImplementation(() => undefined)
})

afterEach(() => {
    vi.restoreAllMocks()
})

function renderList(props: Partial<VoiceListProps> = {}) {
    const onPick = props.onPick ?? vi.fn()
    const view = render(<VoiceList memoryKey="test" onPick={onPick} {...props} />)
    return { ...view, onPick, rerenderList: (next: Partial<VoiceListProps>) => view.rerender(<VoiceList memoryKey="test" onPick={onPick} {...props} {...next} />) }
}

const savedRows = () => screen.getAllByTestId('saved-voice-row')
const voiceRows = () => screen.getAllByTestId('voice-row')
const rowNamed = (testId: string, name: string) => screen.getAllByTestId(testId).find(row => within(row).queryByText(name, { selector: 'p' }))!
const sideChip = (name: 'Saved' | 'All voices') => within(screen.getByRole('group', { name: 'Which voices to show' })).getByRole('button', { name })

describe('VoiceList', () => {
    it('opens on the saved voices, read with the voice context alone', async () => {
        renderList()
        expect(screen.getByTestId('voice-list')).toHaveAttribute('data-side', 'saved')
        expect(screen.getByTestId('voice-list-skeleton')).toBeInTheDocument()

        await waitFor(() => expect(savedRows()).toHaveLength(2))
        expect(savedRows().map(row => within(row).getByText(/Harbour master|Fireside narrator/).textContent)).toEqual(['Harbour master', 'Fireside narrator'])
        expect(sideChip('Saved')).toHaveAttribute('aria-pressed', 'true')
        expect(api.getVoiceContext).toHaveBeenCalledTimes(1)
        expect(api.listVoiceCatalog).not.toHaveBeenCalled()
        expect(screen.getByRole('status')).toHaveTextContent('2 voices shown')
    })

    it('loads all voices only when that side shows, in the account’s language, and keeps them', async () => {
        renderList()
        await waitFor(() => expect(savedRows()).toHaveLength(2))

        fireEvent.click(sideChip('All voices'))
        expect(screen.getByTestId('voice-list')).toHaveAttribute('data-side', 'all')
        await waitFor(() => expect(voiceRows()).toHaveLength(LIST_CATALOG.length))
        expect(api.listVoiceCatalog).toHaveBeenCalledTimes(1)
        expect(api.listVoiceCatalog.mock.calls[0][0] as CatalogQuery).toMatchObject({ language: 'en', limit: 24 })
        expect(api.listVoiceCatalog.mock.calls[0][0]).not.toHaveProperty('works_in_calls')

        fireEvent.click(sideChip('Saved'))
        fireEvent.click(sideChip('All voices'))
        expect(voiceRows()).toHaveLength(LIST_CATALOG.length)
        expect(api.listVoiceCatalog).toHaveBeenCalledTimes(1)
        expect(api.getVoiceContext).toHaveBeenCalledTimes(1)
    })

    it('a call lists only voices that work in calls, in the scope of its chat', async () => {
        const scoped = { getVoiceContext: vi.fn().mockResolvedValue(listContext({ saved: LIST_SAVED })), listVoiceCatalog: vi.fn().mockResolvedValue(page([ELDRIN, MAREN])) }
        const withWorkspace = vi.fn(() => scoped)
        const { apiService } = await import('@/infrastructure/api')
        vi.spyOn(apiService, 'withWorkspace').mockImplementation(withWorkspace as never)
        renderList({ surface: 'call', scope: { callSessionId: 7, workspaceId: '11111111-2222-4333-8444-555555555555' } })
        await waitFor(() => expect(savedRows()).toHaveLength(LIST_SAVED.length))
        expect(scoped.getVoiceContext.mock.calls[0][1]).toMatchObject({ callSessionId: 7 })

        fireEvent.click(sideChip('All voices'))
        await waitFor(() => expect(voiceRows()).toHaveLength(2))
        expect(scoped.listVoiceCatalog.mock.calls[0][0]).toMatchObject({ works_in_calls: true })
        expect(scoped.listVoiceCatalog.mock.calls[0][2]).toMatchObject({ callSessionId: 7 })
    })

    it('a voice the server would refuse for a call cannot be picked, and says why', async () => {
        api.getVoiceContext.mockResolvedValue(listContext({ saved: LIST_SAVED }))
        const { onPick } = renderList({ surface: 'call' })
        await waitFor(() => expect(savedRows()).toHaveLength(LIST_SAVED.length))

        const reasons: Record<string, string> = {
            'Lighthouse keeper': 'Not for calls · Plays as Maren',
            'Tidewatch herald': 'Only for group artists',
            'Old ferryman': 'No longer available',
            'Storm-caller': 'Temporarily unavailable',
        }
        for (const [name, reason] of Object.entries(reasons)) {
            const row = rowNamed('saved-voice-row', name)
            expect(within(row).getByTestId('voice-row-reason')).toHaveTextContent(new RegExp(`^${reason}$`))
            const use = within(row).getByRole('button', { name: `Use ${name}` })
            expect(use).toHaveAttribute('aria-disabled', 'true')
            fireEvent.keyDown(use, { key: 'Enter' })
            fireEvent.click(use)
        }
        expect(onPick).not.toHaveBeenCalled()

        fireEvent.click(within(rowNamed('saved-voice-row', 'Harbour master')).getByRole('button', { name: 'Use Harbour master' }))
        expect(onPick).toHaveBeenCalledTimes(1)
    })

    it('hands back what was picked as the stored voice it writes', async () => {
        const { onPick } = renderList()
        await waitFor(() => expect(savedRows()).toHaveLength(2))
        fireEvent.click(within(rowNamed('saved-voice-row', 'Fireside narrator')).getByRole('button', { name: 'Use Fireside narrator' }))
        expect(onPick).toHaveBeenLastCalledWith({ kind: 'saved', voice: voiceFromPreset(SAVED_FIRESIDE), saved: SAVED_FIRESIDE })

        fireEvent.click(sideChip('All voices'))
        await waitFor(() => expect(voiceRows()).toHaveLength(LIST_CATALOG.length))
        fireEvent.click(within(rowNamed('voice-row', 'Maren')).getByRole('button', { name: 'Use Maren' }))
        expect(onPick).toHaveBeenLastCalledWith({ kind: 'voice', voice: voiceFromCatalog(MAREN), item: MAREN })
    })

    describe('the voice in use', () => {
        it('a catalog voice opens all voices with its row marked', async () => {
            const current = voiceFromCatalog(MAREN)
            renderList({ currentVoice: current })
            expect(screen.getByTestId('voice-list')).toHaveAttribute('data-side', 'all')
            await waitFor(() => expect(voiceRows()).toHaveLength(LIST_CATALOG.length))
            expect(voiceRows().filter(row => row.dataset.current).map(row => row.dataset.rowKey)).toEqual([LIST_KEYS.maren])
            expect(within(rowNamed('voice-row', 'Maren')).getByRole('button', { name: 'Selected: Maren' })).toBeInTheDocument()
            // The context named it with the saved voices, in the same read.
            expect(api.getVoiceContext.mock.calls[0][1].keys).toEqual([LIST_KEYS.maren])
        })

        it('a saved voice opens the saved side with its own row marked, not its voice’s', async () => {
            renderList({ currentVoice: voiceFromPreset(SAVED_HARBOUR) })
            await waitFor(() => expect(savedRows()).toHaveLength(2))
            expect(savedRows().filter(row => row.dataset.current).map(row => row.dataset.rowKey)).toEqual(['saved-harbour'])

            fireEvent.click(sideChip('All voices'))
            await waitFor(() => expect(voiceRows()).toHaveLength(LIST_CATALOG.length))
            expect(voiceRows().filter(row => row.dataset.current)).toHaveLength(0)
        })

        it('a plain catalog voice is not a saved voice with settings on it; one stored without its link but the same is', async () => {
            const view = renderList({ currentVoice: voiceFromCatalog(ELDRIN) })
            fireEvent.click(sideChip('Saved'))
            await waitFor(() => expect(savedRows()).toHaveLength(2))
            expect(savedRows().filter(row => row.dataset.current)).toHaveLength(0)
            expect(within(rowNamed('saved-voice-row', 'Harbour master')).getByRole('button', { name: 'Use Harbour master' })).toBeInTheDocument()

            // Written before saved voices were linked: the same voice with the same settings, no `preset_id`.
            view.rerenderList({ currentVoice: { ...voiceFromPreset(SAVED_HARBOUR), preset_id: null, preset_name: null } })
            expect(savedRows().filter(row => row.dataset.current).map(row => row.dataset.rowKey)).toEqual(['saved-harbour'])
        })

        it('a saved voice that is no longer saved is marked where its voice is', async () => {
            const gone: StoredCharacterVoice = { ...voiceFromPreset(SAVED_HARBOUR), preset_id: 'saved-deleted', preset_name: 'Deleted' }
            renderList({ currentVoice: gone })
            await waitFor(() => expect(savedRows()).toHaveLength(2))
            expect(savedRows().filter(row => row.dataset.current)).toHaveLength(0)
            fireEvent.click(sideChip('All voices'))
            await waitFor(() => expect(voiceRows()).toHaveLength(LIST_CATALOG.length))
            expect(voiceRows().filter(row => row.dataset.current).map(row => row.dataset.rowKey)).toEqual([LIST_KEYS.eldrin])
        })
    })

    it('reopens on the side, search and filters it was left on', async () => {
        const first = renderList({ memoryKey: 'character' })
        await waitFor(() => expect(savedRows()).toHaveLength(2))
        fireEvent.click(sideChip('All voices'))
        await waitFor(() => expect(voiceRows()).toHaveLength(LIST_CATALOG.length))
        fireEvent.change(screen.getByRole('searchbox', { name: 'Search voices' }), { target: { value: 'harbour' } })
        fireEvent.click(screen.getByRole('button', { name: /More filters/ }))
        fireEvent.click(within(screen.getByRole('group', { name: 'Gender' })).getByRole('button', { name: 'Female' }))
        first.unmount()

        renderList({ memoryKey: 'character' })
        expect(screen.getByTestId('voice-list')).toHaveAttribute('data-side', 'all')
        expect(screen.getByRole('searchbox', { name: 'Search voices' })).toHaveValue('harbour')
        expect(within(screen.getByRole('group', { name: 'Gender' })).getByRole('button', { name: 'Female' })).toHaveAttribute('aria-pressed', 'true')
    })

    it('filters the saved voices as they stand, without a read', async () => {
        renderList()
        await waitFor(() => expect(savedRows()).toHaveLength(2))
        fireEvent.change(screen.getByRole('searchbox', { name: 'Search voices' }), { target: { value: 'fireside' } })
        expect(savedRows()).toHaveLength(1)
        fireEvent.change(screen.getByRole('searchbox', { name: 'Search voices' }), { target: { value: 'nobody by that name' } })
        expect(screen.getByText('No saved voice matches. Try all voices.')).toBeInTheDocument()
        expect(api.getVoiceContext).toHaveBeenCalledTimes(1)
        expect(api.listVoiceCatalog).not.toHaveBeenCalled()
    })

    it('the language it opens on does not narrow the saved voices; one the person picks does, that same one included', async () => {
        const tideSinger = savedVoice({ preset_id: 'saved-tide', name: 'Tide singer', description: null, voice: IDRIS_SPANISH })
        api.getVoiceContext.mockResolvedValue(listContext({ saved: [SAVED_FIRESIDE, tideSinger] }))
        renderList()
        // English is the account's language: the Spanish-only saved voice is listed all the same.
        await waitFor(() => expect(savedRows()).toHaveLength(2))
        const language = within(screen.getByRole('group', { name: 'Language' }))
        expect(language.getByRole('button', { name: 'Any' })).toHaveAttribute('aria-pressed', 'true')
        expect(language.getByRole('button', { name: 'English' })).toHaveAttribute('aria-pressed', 'false')

        fireEvent.click(language.getByRole('button', { name: 'Spanish' }))
        expect(savedRows().map(row => within(row).getByText(/Fireside narrator|Tide singer/).textContent)).toEqual(['Tide singer'])
        // Picked on purpose, English narrows too, although it is the language the list opened on.
        fireEvent.click(language.getByRole('button', { name: 'English' }))
        expect(savedRows().map(row => within(row).getByText(/Fireside narrator|Tide singer/).textContent)).toEqual(['Fireside narrator'])
        fireEvent.click(language.getByRole('button', { name: 'Any' }))
        expect(savedRows()).toHaveLength(2)
        expect(api.listVoiceCatalog).not.toHaveBeenCalled()
    })

    it('with no saved voices, offers all voices', async () => {
        api.getVoiceContext.mockResolvedValue(listContext({ saved: [] }))
        renderList()
        expect(await screen.findByText('No saved voices yet')).toBeInTheDocument()
        fireEvent.click(screen.getByRole('button', { name: 'Browse all voices' }))
        expect(screen.getByTestId('voice-list')).toHaveAttribute('data-side', 'all')
        await waitFor(() => expect(voiceRows()).toHaveLength(LIST_CATALOG.length))
    })

    it('says when the saved voices could not be read, and reads again on retry', async () => {
        api.getVoiceContext.mockReset().mockRejectedValueOnce(new Error('offline')).mockResolvedValueOnce(listContext())
        renderList()
        const alert = await screen.findByRole('alert')
        expect(alert).toHaveTextContent('Your saved voices could not be loaded.')
        fireEvent.click(within(alert).getByRole('button', { name: 'Try again' }))
        await waitFor(() => expect(savedRows()).toHaveLength(2))
        expect(api.getVoiceContext).toHaveBeenCalledTimes(2)
    })

    it('says when all voices could not be read, are unavailable, or none match', async () => {
        api.listVoiceCatalog.mockRejectedValueOnce(Object.assign(new Error('Bad gateway'), { status: 502 })).mockResolvedValueOnce(page())
        const failed = renderList({ sides: 'voices' })
        const alert = await screen.findByRole('alert')
        expect(alert).toHaveTextContent('The voice catalog is unavailable right now.')
        fireEvent.click(within(alert).getByRole('button', { name: 'Try again' }))
        await waitFor(() => expect(voiceRows()).toHaveLength(LIST_CATALOG.length))
        failed.unmount()

        authSession.authenticate(`usr-voice-list-${++account}`, 'voice-list-token')
        api.listVoiceCatalog.mockReset().mockResolvedValueOnce(page([]))
        renderList({ sides: 'voices' })
        expect(await screen.findByText(/No voices match/)).toBeInTheDocument()
        // The catalog alone has no saved side to switch to.
        expect(screen.queryByRole('group', { name: 'Which voices to show' })).not.toBeInTheDocument()
    })

    it('every row’s play and “Use” buttons can be reached with the keyboard', async () => {
        api.getVoiceContext.mockResolvedValue(listContext({ saved: LIST_SAVED }))
        renderList({ surface: 'call' })
        await waitFor(() => expect(savedRows()).toHaveLength(LIST_SAVED.length))
        for (const row of savedRows()) {
            const [play, ...rest] = within(row).getAllByRole('button')
            const use = rest[rest.length - 1]
            expect(use).toHaveAccessibleName(/^(Use|Selected:) /)
            expect(use).not.toBeDisabled()
            expect(use.tabIndex).toBe(0)
            // A voice with nothing to play has nothing to reach; every other row's sample is a stop.
            if (row.dataset.rowKey !== 'saved-ferryman') expect(play).not.toBeDisabled()
            expect(row.closest('[hidden], [aria-hidden="true"], [inert]')).toBeNull()
        }
    })

    describe('the player slot', () => {
        it('is there before any sample, keeps its size when one starts, and plays from the row', async () => {
            renderList()
            await waitFor(() => expect(savedRows()).toHaveLength(2))
            const slot = screen.getByTestId('voice-list-player')
            const stage = within(slot).getByTestId('voice-list-player-stage')
            const before = { slot: slot.className, stage: stage.className }
            expect(within(slot).getByText(/Press play on a voice/)).toBeInTheDocument()

            fireEvent.click(within(rowNamed('saved-voice-row', 'Harbour master')).getByRole('button', { name: /Play sample of Harbour master/ }))
            expect(await within(slot).findByTestId('voice-clip-player')).toBeInTheDocument()
            expect(api.fetchProtectedMediaBlob).toHaveBeenCalledWith(sampleUrl(LIST_KEYS.eldrin, 'en'), 'audio/mpeg')
            expect(within(slot).getByTestId('voice-list-playing')).toHaveTextContent('Harbour master')
            // The same slot and stage, with the same classes: nothing above or below it moves.
            expect(screen.getByTestId('voice-list-player')).toBe(slot)
            expect(within(slot).getByTestId('voice-list-player-stage')).toBe(stage)
            expect({ slot: slot.className, stage: stage.className }).toEqual(before)
            expect(within(rowNamed('saved-voice-row', 'Harbour master')).getByRole('button', { name: /Play sample of Harbour master/ })).toHaveAttribute('aria-pressed', 'true')
            // The other saved voice on another voice is not playing.
            expect(within(rowNamed('saved-voice-row', 'Fireside narrator')).getByRole('button', { name: /Play sample of Fireside narrator/ })).toHaveAttribute('aria-pressed', 'false')
        })

        it('stops the sample when the list stops showing, and when a voice is picked', async () => {
            const view = renderList()
            await waitFor(() => expect(savedRows()).toHaveLength(2))
            const play = () => fireEvent.click(within(rowNamed('saved-voice-row', 'Harbour master')).getByRole('button', { name: /Play sample of Harbour master/ }))

            play()
            expect(await screen.findByTestId('voice-clip-player')).toBeInTheDocument()
            view.rerenderList({ active: false })
            expect(screen.queryByTestId('voice-clip-player')).not.toBeInTheDocument()

            view.rerenderList({ active: true })
            play()
            expect(await screen.findByTestId('voice-clip-player')).toBeInTheDocument()
            fireEvent.click(within(rowNamed('saved-voice-row', 'Fireside narrator')).getByRole('button', { name: 'Use Fireside narrator' }))
            expect(screen.queryByTestId('voice-clip-player')).not.toBeInTheDocument()
        })

        it('links to where saved voices are managed, in a new tab', async () => {
            renderList({ manageHref: '#voice-studio?view=saved' })
            const link = within(screen.getByTestId('voice-list-player')).getByRole('link', { name: 'Manage voices (opens in a new tab)' })
            expect(link).toHaveAttribute('href', '#voice-studio?view=saved')
            expect(link).toHaveAttribute('target', '_blank')
            await act(async () => {})
        })
    })

    it('reads nothing while it is not showing', async () => {
        renderList({ active: false })
        await act(async () => {})
        expect(api.getVoiceContext).not.toHaveBeenCalled()
    })
})
