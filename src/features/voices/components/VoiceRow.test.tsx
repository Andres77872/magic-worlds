import { fireEvent, render, screen, within } from '@testing-library/react'
import { describe, expect, it, vi } from 'vitest'
import type { CatalogVoice, SavedVoice, VoiceUsableSurface } from '@/shared'
import type { SamplePlayer } from '../useSamplePlayer'
import {
    ELDRIN,
    LIST_KEYS,
    ORRIN_NARRATION_ONLY,
    SAVED_FERRYMAN_GONE,
    SAVED_FIRESIDE,
    SAVED_HARBOUR,
    SAVED_STORM_FISH,
    TOBIAS_RESTRICTED,
    PROVISIONAL_LANGUAGE,
    STORED_ONLY,
    listVoice,
    refusedOn,
    sampleUrl,
    savedVoice,
} from '../voiceListFixtures'
import { SavedVoiceRow, VoiceRow } from './VoiceRow'

vi.mock('@/infrastructure/api', () => ({ apiService: {} }))

function fakePlayer(overrides: Partial<SamplePlayer> = {}): SamplePlayer {
    return {
        clip: null, loadingUrl: null, loadingKey: null, loading: false, error: null, errorUrl: null, errorKey: null,
        play: vi.fn(async () => undefined), stop: vi.fn(), ...overrides,
    }
}

function renderRow(voice: CatalogVoice, options: { surface?: VoiceUsableSurface; current?: boolean; player?: SamplePlayer; language?: string | null } = {}) {
    const onPick = vi.fn()
    const player = options.player ?? fakePlayer()
    render(
        <ul>
            <VoiceRow voice={voice} surface={options.surface ?? 'call'} current={options.current} language={options.language} player={player} onPick={onPick} />
        </ul>,
    )
    return { onPick, player, row: screen.getByTestId('voice-row') }
}

function renderSaved(saved: SavedVoice, options: { surface?: VoiceUsableSurface; current?: boolean; player?: SamplePlayer } = {}) {
    const onPick = vi.fn()
    const player = options.player ?? fakePlayer()
    render(
        <ul>
            <SavedVoiceRow saved={saved} surface={options.surface ?? 'call'} current={options.current} player={player} onPick={onPick} />
        </ul>,
    )
    return { onPick, player, row: screen.getByTestId('saved-voice-row') }
}

/** What a browser does with a key press on a button: Enter clicks on keydown, Space on keyup. */
function pressWithKeyboard(button: HTMLElement) {
    button.focus()
    fireEvent.keyDown(button, { key: 'Enter' })
    fireEvent.click(button)
    fireEvent.keyDown(button, { key: ' ' })
    fireEvent.keyUp(button, { key: ' ' })
    fireEvent.click(button)
}

describe('VoiceRow', () => {
    it('shows the voice, plays its sample and picks it', () => {
        const { onPick, player, row } = renderRow(ELDRIN, { language: 'es' })

        expect(within(row).getByText('Eldrin')).toBeInTheDocument()
        expect(within(row).getByText('A warm, unhurried storyteller.')).toBeInTheDocument()
        expect(within(row).getByTestId('voice-row-languages')).toHaveTextContent('English, Spanish')
        expect(within(row).queryByTestId('voice-row-reason')).not.toBeInTheDocument()
        expect(row).toHaveAttribute('data-usable', 'true')

        fireEvent.click(within(row).getByRole('button', { name: 'Play sample of Eldrin, Spanish' }))
        expect(player.play).toHaveBeenCalledWith(sampleUrl(LIST_KEYS.eldrin, 'es'), { title: 'Eldrin', key: `voice-row:${LIST_KEYS.eldrin}` })

        const use = within(row).getByRole('button', { name: 'Use Eldrin' })
        expect(use).toHaveTextContent('Use')
        expect(use).not.toHaveAttribute('aria-disabled')
        fireEvent.click(use)
        expect(onPick).toHaveBeenCalledWith(ELDRIN)
    })

    it('keeps both its controls in the tab order', () => {
        const { row } = renderRow(ORRIN_NARRATION_ONLY)
        for (const button of within(row).getAllByRole('button')) {
            expect(button).not.toBeDisabled()
            expect(button.tabIndex).toBe(0)
        }
        const use = within(row).getByRole('button', { name: 'Use Orrin' })
        use.focus()
        expect(use).toHaveFocus()
    })

    it('a row the server refuses for a call cannot be picked, by click or keyboard, and says why', () => {
        const { onPick, row } = renderRow(ORRIN_NARRATION_ONLY)

        const use = within(row).getByRole('button', { name: 'Use Orrin' })
        expect(use).toHaveAttribute('aria-disabled', 'true')
        expect(row).toHaveAttribute('data-usable', 'false')
        pressWithKeyboard(use)
        expect(onPick).not.toHaveBeenCalled()

        const reason = within(row).getByTestId('voice-row-reason')
        expect(reason).toHaveTextContent('Not for calls · Plays as Maren')
        expect(use).toHaveAccessibleDescription('Not for calls · Plays as Maren')
    })

    it.each([
        ['voice_removed', 'No longer available'],
        ['voice_not_eligible', 'No longer available'],
        ['provider_unavailable', 'Temporarily unavailable'],
        ['language_unsupported', 'Does not speak this chat’s language'],
    ])('says %s as “%s”', (code, text) => {
        const { onPick, row } = renderRow(listVoice({ usable: refusedOn(code) }))
        expect(within(row).getByTestId('voice-row-reason')).toHaveTextContent(new RegExp(`^${text}$`))
        fireEvent.click(within(row).getByRole('button', { name: 'Use Eldrin' }))
        expect(onPick).not.toHaveBeenCalled()
    })

    it('a restricted voice names the group once and offers no purchase link', () => {
        const { onPick, row } = renderRow(TOBIAS_RESTRICTED)
        expect(within(row).getByTestId('voice-row-reason')).toHaveTextContent(/^Only for group artists$/)
        expect(within(row).queryByRole('link')).not.toBeInTheDocument()
        expect(within(row).queryByText(/^artists$/)).not.toBeInTheDocument()
        fireEvent.click(within(row).getByRole('button', { name: 'Use Tobias' }))
        expect(onPick).not.toHaveBeenCalled()
    })

    it('keeps a provisional language pickable and describes the replacement to the keyboard', () => {
        const { onPick, row } = renderRow(PROVISIONAL_LANGUAGE, { surface: 'narration' })
        const use = within(row).getByRole('button', { name: 'Use Eldrin' })
        expect(use).toHaveAccessibleDescription(/The language may differ.*Plays as Maren/)
        fireEvent.click(use)
        expect(onPick).toHaveBeenCalledWith(PROVISIONAL_LANGUAGE)
    })

    it('distinguishes continued playback from a new pick, and keeps the catalog sample free', () => {
        const { onPick, player, row } = renderRow(STORED_ONLY, { surface: 'narration' })
        const use = within(row).getByRole('button', { name: 'Use Tobias' })
        expect(use).toHaveAccessibleDescription(/Only for group artists.*still play/)
        fireEvent.click(use)
        fireEvent.click(within(row).getByRole('button', { name: /Play sample of Tobias/ }))
        expect(player.play).toHaveBeenCalledOnce()
        expect(onPick).not.toHaveBeenCalled()
    })

    it('announces an absent verdict as pending without claiming execution', () => {
        const { row } = renderRow(listVoice({ usable: undefined }))
        expect(within(row).getByRole('button', { name: 'Use Eldrin' })).toHaveAccessibleDescription(/Availability will be checked/)
    })

    it('offers on narration what is refused only for calls', () => {
        const { onPick, row } = renderRow(ORRIN_NARRATION_ONLY, { surface: 'narration' })
        expect(within(row).queryByTestId('voice-row-reason')).not.toBeInTheDocument()
        fireEvent.click(within(row).getByRole('button', { name: 'Use Orrin' }))
        expect(onPick).toHaveBeenCalledWith(ORRIN_NARRATION_ONLY)
    })

    it('marks the voice in use as selected', () => {
        const { row } = renderRow(ELDRIN, { current: true })
        expect(row).toHaveAttribute('data-current', 'true')
        expect(within(row).getByRole('button', { name: 'Selected: Eldrin' })).toHaveTextContent('Selected')
    })

    it('shows its own sample as playing or loading, and stops it on a second press', () => {
        const key = `voice-row:${LIST_KEYS.eldrin}`
        const playing = fakePlayer({ clip: { src: 'blob:1', sampleUrl: sampleUrl(LIST_KEYS.eldrin), key, volume: 1, title: 'Eldrin' } })
        const { row, player } = renderRow(ELDRIN, { player: playing })
        const play = within(row).getByRole('button', { name: /Play sample of Eldrin/ })
        expect(play).toHaveAttribute('aria-pressed', 'true')
        fireEvent.click(play)
        expect(player.stop).toHaveBeenCalledTimes(1)
        expect(player.play).not.toHaveBeenCalled()
    })

    it('does not show another row’s play of the same sample as its own', () => {
        const other = fakePlayer({ clip: { src: 'blob:1', sampleUrl: sampleUrl(LIST_KEYS.eldrin), key: 'saved-voice-row:saved-harbour', volume: 1, title: 'Harbour master' } })
        const { row } = renderRow(ELDRIN, { player: other })
        expect(within(row).getByRole('button', { name: /Play sample of Eldrin/ })).toHaveAttribute('aria-pressed', 'false')
    })

    it('says on its row that its sample did not load', () => {
        const failed = fakePlayer({ error: 'Previews are unavailable right now.', errorUrl: sampleUrl(LIST_KEYS.eldrin), errorKey: `voice-row:${LIST_KEYS.eldrin}` })
        const { row } = renderRow(ELDRIN, { player: failed })
        expect(within(row).getByRole('alert')).toHaveTextContent('Previews are unavailable right now.')
    })

    it('cannot play a voice without a sample', () => {
        const { row } = renderRow(listVoice({ languages: [] }))
        expect(within(row).getByRole('button', { name: 'Play sample of Eldrin' })).toBeDisabled()
    })
})

describe('SavedVoiceRow', () => {
    it('names the saved voice, its voice and languages, and picks it', () => {
        const { onPick, row } = renderSaved(SAVED_HARBOUR)
        expect(within(row).getByText('Harbour master')).toBeInTheDocument()
        expect(within(row).getByTestId('saved-voice-row-voice')).toHaveTextContent('Saved voice · Eldrin · English, Spanish')
        fireEvent.click(within(row).getByRole('button', { name: 'Use Harbour master' }))
        expect(onPick).toHaveBeenCalledWith(SAVED_HARBOUR)
    })

    it('marks a voice saved for everyone as recommended', () => {
        const { row } = renderSaved(SAVED_FIRESIDE)
        expect(within(row).getByText('Recommended')).toBeInTheDocument()
    })

    it('plays its voice’s sample in its own language, as its own row', () => {
        const { row, player } = renderSaved(savedVoice({ language_code: 'es' }))
        fireEvent.click(within(row).getByRole('button', { name: 'Play sample of Harbour master, Spanish' }))
        expect(player.play).toHaveBeenCalledWith(sampleUrl(LIST_KEYS.eldrin, 'es'), { title: 'Harbour master', key: 'saved-voice-row:saved-harbour' })
    })

    it('a saved voice whose voice left the catalog says so and has nothing to play', () => {
        const { onPick, row } = renderSaved(SAVED_FERRYMAN_GONE, { surface: 'narration' })
        expect(within(row).getByTestId('saved-voice-row-voice')).toHaveTextContent('Saved voice · Wren')
        expect(within(row).getByTestId('voice-row-reason')).toHaveTextContent('No longer available')
        expect(within(row).getByRole('button', { name: 'Play sample of Old ferryman' })).toBeDisabled()
        pressWithKeyboard(within(row).getByRole('button', { name: 'Use Old ferryman' }))
        expect(onPick).not.toHaveBeenCalled()
    })

    it('a provider that is down reads as temporarily unavailable', () => {
        const { row } = renderSaved(SAVED_STORM_FISH)
        expect(within(row).getByTestId('voice-row-reason')).toHaveTextContent('Temporarily unavailable')
        expect(within(row).getByRole('button', { name: 'Use Storm-caller' })).toHaveAttribute('aria-disabled', 'true')
    })

    it('marks the saved voice in use', () => {
        const { row } = renderSaved(SAVED_HARBOUR, { current: true })
        expect(row).toHaveAttribute('data-current', 'true')
        expect(within(row).getByRole('button', { name: 'Selected: Harbour master' })).toBeInTheDocument()
    })
})
