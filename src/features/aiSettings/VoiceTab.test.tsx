import { fireEvent, render, screen, waitFor } from '@testing-library/react'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { i18n } from '@/app/i18n'
import { musicModelList, sketchModel, songModel, withMusicChoice } from '@/features/musicModels/musicModelFixtures'
import { apiService } from '@/infrastructure/api'
import { authSession } from '@/infrastructure/api/authSession'
import { setAllTestFeatureFlags, setTestFeatureFlags } from '@/shared/hooks/testing/featureFlagTestUtils'
import type { SavedVoice, VoiceContext } from '@/shared/types'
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

    it('saves the music model as it is picked, and offers the way back', async () => {
        const preference = vi.spyOn(apiService, 'setThemeSongPreference').mockResolvedValue(withMusicChoice(sketchModel.alias))
        render(<VoiceTab />)
        fireEvent.click(await screen.findByRole('button', { name: new RegExp(`^Music model: ${songModel.name}`) }))
        fireEvent.click(await screen.findByRole('option', { name: new RegExp(sketchModel.name) }))
        await waitFor(() => expect(preference).toHaveBeenCalledWith(sketchModel.alias))
        expect(await screen.findByText(`Theme songs now use "${sketchModel.name}".`)).toBeInTheDocument()
        expect(screen.queryByRole('button', { name: /^Save/ })).toBeNull()

        preference.mockResolvedValue(musicModelList)
        fireEvent.click(screen.getByRole('button', { name: 'Undo' }))
        await waitFor(() => expect(preference).toHaveBeenLastCalledWith(songModel.alias))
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
