import { fireEvent, render, screen, waitFor, within } from '@testing-library/react'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import type { CatalogPage, EffectiveVoice, StoredCharacterVoice } from '@/shared'
import { authSession } from '@/infrastructure/api/authSession'
import { VOICE_DATA_FRESH_MS } from '@/shared/voice/voiceStore'
import { voiceFromCatalog } from '../voiceFromCatalog'
import { voiceFromPreset } from '../voiceFromPreset'
import { ELDRIN, LIST_CATALOG, LIST_KEYS, SAVED_HARBOUR, listContext } from '../voiceListFixtures'
import { clearVoiceListMemory } from '../voiceListMemory'
import { VoicePicker, type VoicePickerProps } from './VoicePicker'

const api = vi.hoisted(() => ({
    getVoiceContext: vi.fn(),
    listVoiceCatalog: vi.fn(),
    fetchProtectedMediaBlob: vi.fn(),
    // Reads the picker must never make: the context answers all of them.
    getUserPreferences: vi.fn(),
    getVoiceCapabilities: vi.fn(),
    getEffectiveVoice: vi.fn(),
}))

vi.mock('@/infrastructure/api', () => ({
    apiService: {
        getVoiceContext: (...args: unknown[]) => api.getVoiceContext(...args),
        listVoiceCatalog: (...args: unknown[]) => api.listVoiceCatalog(...args),
        fetchProtectedMediaBlob: (...args: unknown[]) => api.fetchProtectedMediaBlob(...args),
        getUserPreferences: (...args: unknown[]) => api.getUserPreferences(...args),
        getVoiceCapabilities: (...args: unknown[]) => api.getVoiceCapabilities(...args),
        getEffectiveVoice: (...args: unknown[]) => api.getEffectiveVoice(...args),
        withWorkspace() { return this },
    },
}))

const page = (): CatalogPage => ({ items: LIST_CATALOG, next_cursor: null, version: 'cat-1' })

let account = 0
let now = 1_000_000

beforeEach(() => {
    authSession.authenticate(`usr-voice-picker-${++account}`, 'voice-picker-token')
    clearVoiceListMemory()
    now = 1_000_000
    vi.spyOn(Date, 'now').mockImplementation(() => now)
    for (const mock of Object.values(api)) mock.mockReset()
    api.getVoiceContext.mockResolvedValue(listContext({ voices: [ELDRIN] }))
    api.listVoiceCatalog.mockResolvedValue(page())
    api.fetchProtectedMediaBlob.mockResolvedValue(new Blob(['audio'], { type: 'audio/mpeg' }))
    Object.assign(URL, { createObjectURL: vi.fn(() => 'blob:sample'), revokeObjectURL: vi.fn() })
    vi.spyOn(window.HTMLMediaElement.prototype, 'pause').mockImplementation(() => undefined)
    vi.spyOn(window.HTMLMediaElement.prototype, 'load').mockImplementation(() => undefined)
})

afterEach(() => {
    vi.restoreAllMocks()
    Reflect.deleteProperty(window, 'matchMedia')
})

function renderPicker(props: Partial<VoicePickerProps> = {}) {
    const onSelect = vi.fn()
    const onClose = vi.fn()
    const element = (next: Partial<VoicePickerProps>) => (
        <VoicePicker open memoryKey="character" onSelect={onSelect} onClose={onClose} {...props} {...next} />
    )
    const view = render(element({}))
    return { ...view, onSelect, onClose, setOpen: (open: boolean) => view.rerender(element({ open })) }
}

const savedRows = () => screen.getAllByTestId('saved-voice-row')
const closed = () => waitFor(() => expect(screen.queryByRole('dialog')).not.toBeInTheDocument())

describe('VoicePicker', () => {
    it('opening makes one request, none when warm, and one conditional request once it is not', async () => {
        const view = renderPicker()
        await waitFor(() => expect(savedRows()).toHaveLength(2))
        expect(screen.getByTestId('voice-list')).toHaveAttribute('data-side', 'saved')

        // One read of the voice context, and nothing else: no preferences, capabilities, saved-voice or catalog read.
        expect(api.getVoiceContext).toHaveBeenCalledTimes(1)
        for (const read of [api.getUserPreferences, api.getVoiceCapabilities, api.listVoiceCatalog, api.getEffectiveVoice]) {
            expect(read).not.toHaveBeenCalled()
        }

        // Closed and opened again while fresh: the rows are there at once, and nothing is read.
        view.setOpen(false)
        await closed()
        now += VOICE_DATA_FRESH_MS - 1_000
        view.setOpen(true)
        expect(savedRows()).toHaveLength(2)
        await new Promise(resolve => setTimeout(resolve, 0))
        expect(api.getVoiceContext).toHaveBeenCalledTimes(1)

        // Past the freshness window: one request, conditional on the version held.
        view.setOpen(false)
        await closed()
        now += 2_000
        view.setOpen(true)
        await waitFor(() => expect(api.getVoiceContext).toHaveBeenCalledTimes(2))
        expect(api.getVoiceContext.mock.calls[1][0]).toMatchObject({ version: 'ctx-1' })
        expect(savedRows()).toHaveLength(2)
    })

    it('is a drawer titled for whose voice it is, and a bottom sheet on a phone', async () => {
        renderPicker({ title: 'Voice for Lyra' })
        const dialog = screen.getByRole('dialog', { name: 'Voice for Lyra' })
        expect(dialog).toHaveAttribute('data-presentation', 'side')
        await waitFor(() => expect(savedRows()).toHaveLength(2))
    })

    it('rises from the bottom on a phone', async () => {
        Object.defineProperty(window, 'matchMedia', {
            configurable: true,
            value: (query: string) => ({ matches: query === '(max-width: 639px)', media: query, addEventListener: vi.fn(), removeEventListener: vi.fn() }),
        })
        renderPicker()
        expect(screen.getByRole('dialog', { name: 'Choose a voice' })).toHaveAttribute('data-presentation', 'sheet')
        await waitFor(() => expect(savedRows()).toHaveLength(2))
    })

    it('a pick writes the stored voice and closes; “Clear voice” writes none', async () => {
        const { onSelect, onClose } = renderPicker()
        await waitFor(() => expect(savedRows()).toHaveLength(2))
        fireEvent.click(screen.getByRole('button', { name: 'Use Harbour master' }))
        expect(onSelect).toHaveBeenLastCalledWith(voiceFromPreset(SAVED_HARBOUR))
        expect(onClose).toHaveBeenCalledTimes(1)

        fireEvent.click(screen.getByRole('button', { name: 'Clear voice' }))
        expect(onSelect).toHaveBeenLastCalledWith(null)
        expect(onClose).toHaveBeenCalledTimes(2)
    })

    it('closes on Escape', async () => {
        const { onClose } = renderPicker()
        await waitFor(() => expect(savedRows()).toHaveLength(2))
        fireEvent.keyDown(document, { key: 'Escape' })
        expect(onClose).toHaveBeenCalledTimes(1)
    })

    it('stops the sample the moment it closes', async () => {
        const view = renderPicker()
        await waitFor(() => expect(savedRows()).toHaveLength(2))
        fireEvent.click(screen.getByRole('button', { name: /Play sample of Harbour master/ }))
        expect(await screen.findByTestId('voice-clip-player')).toBeInTheDocument()

        view.setOpen(false)
        // Still sliding out, already silent.
        expect(screen.getByRole('dialog')).toBeInTheDocument()
        expect(screen.queryByTestId('voice-clip-player')).not.toBeInTheDocument()
        await closed()
    })

    it('reopens on the side and filters it was left on', async () => {
        const view = renderPicker()
        await waitFor(() => expect(savedRows()).toHaveLength(2))
        fireEvent.click(screen.getByRole('button', { name: 'All voices' }))
        await waitFor(() => expect(screen.getAllByTestId('voice-row')).toHaveLength(LIST_CATALOG.length))
        fireEvent.change(screen.getByRole('searchbox', { name: 'Search voices' }), { target: { value: 'tide' } })
        view.setOpen(false)
        await closed()

        view.setOpen(true)
        expect(screen.getByTestId('voice-list')).toHaveAttribute('data-side', 'all')
        expect(screen.getByRole('searchbox', { name: 'Search voices' })).toHaveValue('tide')
        expect(screen.getByRole('button', { name: 'All voices' })).toHaveAttribute('aria-pressed', 'true')
    })

    describe('the voice in use', () => {
        it('is shown above the list, with its own sample and its row marked', async () => {
            const current = voiceFromCatalog(ELDRIN)
            renderPicker({ currentVoice: current })
            const header = screen.getByTestId('voice-picker-current')
            expect(within(header).getByText('Currently using')).toBeInTheDocument()
            expect(within(header).getByText('Eldrin')).toBeInTheDocument()

            // Its catalog entry came with the same read as the saved voices.
            const play = await within(header).findByRole('button', { name: 'Play sample of the current voice, Eldrin, English' })
            expect(api.getVoiceContext).toHaveBeenCalledTimes(1)
            expect(api.getVoiceContext.mock.calls[0][1].keys).toEqual([LIST_KEYS.eldrin])

            await waitFor(() => expect(screen.getAllByTestId('voice-row')).toHaveLength(LIST_CATALOG.length))
            const row = screen.getAllByTestId('voice-row').find(item => item.dataset.rowKey === LIST_KEYS.eldrin)!
            expect(row).toHaveAttribute('data-current', 'true')

            fireEvent.click(play)
            await screen.findByTestId('voice-clip-player')
            expect(play).toHaveAttribute('aria-pressed', 'true')
            // The same sample, but not pressed on the row.
            expect(within(row).getByRole('button', { name: /Play sample of Eldrin/ })).toHaveAttribute('aria-pressed', 'false')
        })

        it('“Choose a voice” opens all voices with the focus on the search', async () => {
            const stored: StoredCharacterVoice = voiceFromCatalog(ELDRIN)
            const effective: EffectiveVoice = { voice_key: LIST_KEYS.eldrin, display_name: 'Eldrin', provider_route: 'elevenlabs', substitution_reason: null, badges: ['needs_reselect'] }
            api.getVoiceContext.mockResolvedValue(listContext({ voices: [ELDRIN] }))
            renderPicker({ currentVoice: stored, currentEffectiveVoice: effective, memoryKey: 'narrator' })
            // A voice in use from the catalog opens on all voices; leave it on the saved side first.
            fireEvent.click(screen.getByRole('button', { name: 'Saved' }))
            await waitFor(() => expect(savedRows()).toHaveLength(2))

            fireEvent.click(screen.getByRole('button', { name: 'Choose a voice' }))
            expect(screen.getByTestId('voice-list')).toHaveAttribute('data-side', 'all')
            await waitFor(() => expect(screen.getByRole('searchbox', { name: 'Search voices' })).toHaveFocus())
        })
    })
})
