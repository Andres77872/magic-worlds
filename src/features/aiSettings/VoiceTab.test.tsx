import { act, fireEvent, render, screen, waitFor } from '@testing-library/react'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { i18n } from '@/app/i18n'
import wire from '@/test/fixtures/builtinMedia.json'
import type { ThemeSongModelList } from '@/shared/types/media.types'
import { musicModelList, sketchModel, songModel, withMusicChoice } from '@/features/musicModels/musicModelFixtures'
import { apiService } from '@/infrastructure/api'
import { authSession } from '@/infrastructure/api/authSession'
import { setAllTestFeatureFlags, setTestFeatureFlags } from '@/shared/hooks/testing/featureFlagTestUtils'
import type { SavedVoice, VoiceContext } from '@/shared/types'
import { musicModels } from '@/shared/ai/musicModels'
import { VoiceTab } from './VoiceTab'

const token = `header.${btoa(JSON.stringify({ project_hash: 'project-one' }))}.signature`
const KEY = `vk_${'a'.repeat(32)}`

const savedVoice = (presetId: string, extra: Partial<SavedVoice> = {}): SavedVoice => ({
    preset_id: presetId, name: `Voice ${presetId}`, voice_key: KEY, voice_name: 'Marcus', provider: 'elevenlabs', schema_version: 2, voice: null, ...extra,
} as SavedVoice)

const context = (saved: SavedVoice[]): VoiceContext => ({
    version: 'vctx-1', capabilities: null, saved, voices: [], previewTexts: {}, allowance: null, preferredLanguage: null,
})

beforeEach(async () => {
    await i18n.changeLanguage('en')
    // A new session each time: the shared voice data and the music list belong to the account.
    authSession.continueSignedOut()
    authSession.authenticate('alice', token)
    setAllTestFeatureFlags(true)
    vi.spyOn(apiService, 'getThemeSongModels').mockResolvedValue(musicModelList)
    vi.spyOn(apiService, 'getVoiceContext').mockResolvedValue(context([savedVoice('p1'), savedVoice('p2'), savedVoice('app', { is_global: true })]))
})
afterEach(() => { authSession.continueSignedOut(); vi.restoreAllMocks() })

function catalog(pick: string | null, revision: string): ThemeSongModelList {
    const base = wire.music as ThemeSongModelList
    const models = base.models.map(row => row.alias !== 'ace_step' ? row : {
        ...row, unavailable_reason: undefined, offer: { ...row.offer!, uses: {
            theme_song_generation: { selectable: true, executable: true },
        } },
    })
    return { ...base, models, selected_alias: pick ?? base.default_alias,
        selection: { preference_version: revision.repeat(64), origin: pick ? 'user_default' : 'system_default',
            pick: pick ? { kind: 'model', alias: pick } : { kind: 'inherit' } } }
}

describe('the Voice tab of AI settings', () => {
    it('counts the caller’s own saved voices from the shared voice data, and leads to Voice Studio', async () => {
        render(<VoiceTab />)
        // The app's recommended voice is not the caller's to count.
        expect(await screen.findByText('2 saved voices')).toBeInTheDocument()
        expect(screen.getByRole('link', { name: 'Open Voice Studio' })).toHaveAttribute('href', '#/voices?view=saved')
        expect(screen.getByText(/A character keeps the settings it was given/)).toBeInTheDocument()
        // One read: no list of saved voices, no capabilities, no preferences of its own.
        expect(apiService.getVoiceContext).toHaveBeenCalledTimes(1)
    })

    it('says so when there are none, and when they could not be read', async () => {
        vi.mocked(apiService.getVoiceContext).mockResolvedValue(context([]))
        const { unmount } = render(<VoiceTab />)
        expect(await screen.findByText('No saved voices yet')).toBeInTheDocument()
        unmount()

        authSession.continueSignedOut()
        authSession.authenticate('bob', token)
        setAllTestFeatureFlags(true)
        vi.mocked(apiService.getVoiceContext).mockRejectedValue(new Error('offline'))
        render(<VoiceTab />)
        expect(await screen.findByText('Your saved voices couldn\'t be loaded.')).toBeInTheDocument()
        vi.mocked(apiService.getVoiceContext).mockResolvedValue(context([savedVoice('p1')]))
        fireEvent.click(screen.getByRole('button', { name: 'Retry' }))
        expect(await screen.findByText('1 saved voice')).toBeInTheDocument()
    })

    it('reads no voices for an account without the feature', async () => {
        setTestFeatureFlags({ voices: false })
        render(<VoiceTab />)
        expect(screen.getByText('Voice access is disabled for this account.')).toBeInTheDocument()
        expect(screen.queryByRole('link', { name: 'Open Voice Studio' })).toBeNull()
        await screen.findByRole('button', { name: new RegExp(`^Music model: ${songModel.name}`) })
        expect(apiService.getVoiceContext).not.toHaveBeenCalled()
    })

    it('saves on a legacy server without guessing whether the old model was inherited', async () => {
        const preference = vi.spyOn(apiService, 'setThemeSongPreference').mockResolvedValue(withMusicChoice(sketchModel.alias))
        render(<VoiceTab />)
        fireEvent.click(await screen.findByRole('button', { name: new RegExp(`^Music model: ${songModel.name}`) }))
        fireEvent.click(await screen.findByRole('option', { name: new RegExp(sketchModel.name) }))
        await waitFor(() => expect(preference).toHaveBeenCalledWith(sketchModel.alias))
        expect(await screen.findByText(`Theme songs now use "${sketchModel.name}".`)).toBeInTheDocument()
        expect(screen.queryByRole('button', { name: /^Save/ })).toBeNull()

        // A v1 list exposes only the effective model. Undo must never guess whether it was pinned.
        expect(screen.queryByRole('button', { name: 'Undo' })).toBeNull()
    })

    it('undo restores inheritance even when pinning the very same music model', async () => {
        const initial = wire.music as ThemeSongModelList
        vi.mocked(apiService.getThemeSongModels).mockResolvedValue(initial)
        const pinned = { ...initial, selection: { ...initial.selection!, origin: 'user_default' as const,
            pick: { kind: 'model' as const, alias: initial.default_alias }, preference_version: 'f'.repeat(64) } }
        const save = vi.spyOn(apiService, 'setThemeSongPreference').mockResolvedValueOnce(pinned).mockResolvedValueOnce(initial)
        render(<VoiceTab />)
        fireEvent.click(await screen.findByRole('button', { name: /Music model: Google Lyria 4 · 60 s, following/ }))
        expect(screen.getByRole('option', { name: /Follow the app/ })).toHaveAttribute('aria-selected', 'true')
        fireEvent.click(screen.getByRole('option', { name: /^Google Lyria 4/ }))
        fireEvent.click(await screen.findByRole('button', { name: 'Undo' }))
        await waitFor(() => expect(save).toHaveBeenNthCalledWith(2, null, pinned.selection.preference_version))
        expect(save).toHaveBeenNthCalledWith(1, 'lyria_4', wire.music.selection.preference_version)
        expect(await screen.findByRole('button', { name: /Music model: Google Lyria 4 · 60 s, following/ })).toBeEnabled()
    })

    it.each([null, 'lyria_4'])('restores the actual previous choice %s after switching to ACE-Step', async previous => {
        const before = catalog(previous, 'a')
        const after = catalog('ace_step', 'b')
        // The application changes its recommendation while ACE-Step is pinned.
        const restored = { ...before, default_alias: 'demo_song', selected_alias: previous ?? 'demo_song' }
        vi.mocked(apiService.getThemeSongModels).mockResolvedValueOnce(before).mockResolvedValue(restored)
        const save = vi.spyOn(apiService, 'setThemeSongPreference').mockResolvedValueOnce(after).mockResolvedValueOnce(restored)
        render(<VoiceTab />)
        const trigger = await screen.findByRole('button', { name: /^Music model: Google Lyria 4/ })
        fireEvent.click(trigger)
        fireEvent.click(screen.getByRole('option', { name: /ACE-Step.*60 s/ }))
        const undo = await screen.findByRole('button', { name: 'Undo' })
        expect(trigger).toHaveFocus()
        expect(screen.getAllByText(/Theme songs now use/)).toHaveLength(1)
        fireEvent.click(undo)
        expect(save.mock.calls).toEqual([['ace_step', 'a'.repeat(64)], [previous, 'b'.repeat(64)]])
        await waitFor(() => expect(musicModels.getSnapshot().confirmed).toEqual(restored))
        await act(async () => { await musicModels.refresh() })
        expect(trigger).toHaveAccessibleName(previous ? /^Music model: Google Lyria 4 · 60 s$/ : /^Music model: Demo Song · 60 s, following/)
        expect(trigger).toHaveFocus()
        expect(screen.queryByRole('button', { name: 'Undo' })).toBeNull()
    })

    it('reapplies only after showing the competing choice and getting an explicit click', async () => {
        const external = catalog('song_test_2', 'b')
        vi.mocked(apiService.getThemeSongModels).mockResolvedValueOnce(catalog(null, 'a')).mockResolvedValue(external)
        const save = vi.spyOn(apiService, 'setThemeSongPreference')
            .mockRejectedValueOnce(Object.assign(new Error('conflict'), { status: 409, code: 'PREFERENCE_CHANGED' }))
            .mockResolvedValueOnce(catalog('ace_step', 'c'))
        render(<VoiceTab />)
        fireEvent.click(await screen.findByRole('button', { name: /^Music model: Google Lyria 4/ }))
        fireEvent.click(screen.getByRole('option', { name: /ACE-Step/ }))
        const apply = await screen.findByRole('button', { name: 'Apply “ACE-Step”' })
        expect(screen.getByRole('alert')).toHaveTextContent('This preference changed elsewhere.')
        expect(screen.getByRole('button', { name: /^Music model: Song Test 2/ })).toBeEnabled()
        expect(save).toHaveBeenCalledOnce()
        expect(screen.queryByText(/Theme songs now use/)).toBeNull()
        fireEvent.click(apply)
        expect(await screen.findByText('Theme songs now use "ACE-Step".')).toBeInTheDocument()
        expect(save).toHaveBeenNthCalledWith(2, 'ace_step', 'b'.repeat(64))
    })

    it('withdraws undo when the previous offering changes without changing the preference', async () => {
        const after = catalog('ace_step', 'b')
        vi.mocked(apiService.getThemeSongModels).mockResolvedValueOnce(catalog('lyria_4', 'a'))
            .mockResolvedValue({ ...after, models: after.models.filter(row => row.alias !== 'lyria_4'),
                default_alias: 'ace_step' })
        const save = vi.spyOn(apiService, 'setThemeSongPreference').mockResolvedValue(after)
        render(<VoiceTab />)
        fireEvent.click(await screen.findByRole('button', { name: /^Music model: Google Lyria 4/ }))
        fireEvent.click(screen.getByRole('option', { name: /ACE-Step/ }))
        const undo = await screen.findByRole('button', { name: 'Undo' })
        await act(async () => { await musicModels.refresh() })
        expect(undo).not.toBeInTheDocument()
        expect(save).toHaveBeenCalledOnce()
    })

    it('says so when the music model could not be saved', async () => {
        vi.spyOn(apiService, 'setThemeSongPreference').mockRejectedValue(new Error('offline'))
        render(<VoiceTab />)
        fireEvent.click(await screen.findByRole('button', { name: new RegExp(`^Music model: ${songModel.name}`) }))
        fireEvent.click(await screen.findByRole('option', { name: new RegExp(sketchModel.name) }))
        expect(await screen.findByText('The music model couldn\'t be changed.')).toBeInTheDocument()
        expect(screen.queryByRole('button', { name: 'Undo' })).toBeNull()
    })
})
