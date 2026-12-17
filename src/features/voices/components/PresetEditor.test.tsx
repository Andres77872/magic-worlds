import { AccountCredits } from '@/features/credits/CreditsProvider'
import { voiceBalance } from '@/features/credits/credit.fixtures'
import type { ReactElement } from 'react'

function render(ui: ReactElement) {
    return mount(ui, { wrapper: ({ children }) => <AccountCredits signedIn>{children}</AccountCredits> })
}

import { useState } from 'react'
import { act, fireEvent, render as mount, screen, waitFor, within } from '@testing-library/react'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { authSession } from '@/infrastructure/api/authSession'
import type { CatalogVoice, VoiceCapabilities, VoicePresetV2, VoicePreset } from '@/shared'
import { setAllTestFeatureFlags } from '@/shared/hooks/testing/featureFlagTestUtils'
import { audioClips } from '@/shared/voice/audioClipCache'
import { paidPreviewResponse } from '@/test-utils/previewBilling'
import { CAPABILITIES_FISH, CATALOG_FISH, PRESET_FISH } from '../fishFixtures'
import {
    ELEVENLABS_CAPABILITIES,
    CATALOG_ELDRIN,
    CATALOG_IDRIS_ES_UNACCEPTED,
    CATALOG_MAREN_HOUSE,
    CATALOG_ORRIN_UNTESTED,
    CATALOG_PAGE,
    PRESET_V2_GLOBAL,
    PRESET_V2_USER,
    VOICE_KEY_ELDRIN,
    VOICE_KEY_IDRIS,
    VOICE_KEY_MAREN,
    VOICE_KEY_ORRIN,
    VOICE_KEY_SELA,
    catalogVoice,
    voiceContext,
} from '../fixtures'
import type { PresetEditorMode } from '../presetRows'
import { BUILT_IN_PREVIEW_TEXTS } from '../previewTexts'
import { resetPreviewCreditConfirmation } from '../usePreviewCreditConfirm'
import { PresetEditor } from './PresetEditor'

const api = {
    listVoiceCatalog: vi.fn(),
    getVoiceContext: vi.fn(),
    createVoicePreset: vi.fn(),
    updateVoicePreset: vi.fn(),
    previewVoice: vi.fn(),
    getCredits: vi.fn(),
    fetchProtectedMediaBlob: vi.fn(),
    getVoicePerformanceCapabilities: vi.fn(),
}

vi.mock('@/app/hooks/usePlaylist', () => ({ usePlaylist: () => ({}) }))
vi.mock('@/infrastructure/api', () => ({
    apiService: new Proxy({}, { get: (_target, key: string) => (...args: unknown[]) => (api as Record<string, (...a: unknown[]) => unknown>)[key](...args) }),
    isProtectedMediaUrl: () => false,
}))

const token = `header.${btoa(JSON.stringify({ project_hash: 'project-one' }))}.signature`

/** A Fish voice whose model the capabilities list (the contract fixture lists none). */
const FISH_VOICE: CatalogVoice = { ...CATALOG_FISH, languages: CATALOG_FISH.languages.map((language) => ({ ...language, model_ids: ['drama-3'] })) }
const FISH_CAPABILITIES: VoiceCapabilities = {
    ...CAPABILITIES_FISH,
    providers: CAPABILITIES_FISH.providers?.map((provider) => ({ ...provider, models: [{ model_id: 'drama-3' as const, label: 'Drama 3', settings: [],
        surfaces: ['preview', 'narration'], supports_emotion: true, supports_direction: false, supports_pronunciation: false, supports_scoped_delivery: false }] })),
}

interface Props {
    mode?: PresetEditorMode
    source?: VoicePreset | null
    capabilities?: VoiceCapabilities | null
    capabilitiesLoading?: boolean
    pickVoiceOnOpen?: boolean
    userHash?: string | null
}

function renderEditor({ mode = 'create', source = null, capabilities = ELEVENLABS_CAPABILITIES, capabilitiesLoading, pickVoiceOnOpen, userHash = 'user-a' }: Props = {}) {
    const onSaved = vi.fn()
    const onClose = vi.fn()
    const notify = vi.fn()
    render(<PresetEditor open mode={mode} source={source} capabilities={capabilities} capabilitiesLoading={capabilitiesLoading} pickVoiceOnOpen={pickVoiceOnOpen}
        userHash={userHash} onSaved={onSaved} onClose={onClose} notify={notify} />)
    return { onSaved, onClose, notify }
}

let catalog: CatalogVoice[] = CATALOG_PAGE
let preferred: string | null = 'en'

/** The shared voice data describes every fixture voice, plus `extra` overrides by key. */
function lookupAnswers(...extra: CatalogVoice[]) {
    const byKey = new Map([...CATALOG_PAGE, ...extra].map((item) => [item.voice_key, item]))
    catalog = [...byKey.values()]
}

const save = () => fireEvent.click(screen.getByRole('button', { name: 'Save voice' }))
const rowOf = async (voiceKey: string) => {
    const rows = await screen.findAllByTestId('voice-row')
    return rows.find((row) => row.getAttribute('data-row-key') === voiceKey) as HTMLElement
}

describe('PresetEditor: the saved-voice editor (R1-FE-02, EP-3)', () => {
    beforeEach(() => {
        // A fresh account each time: the shared voice data, the clips and the confirmation are its own.
        authSession.continueSignedOut()
        authSession.authenticate('user-a', token)
        setAllTestFeatureFlags(true)
        audioClips.forget()
        resetPreviewCreditConfirmation()
        catalog = CATALOG_PAGE
        preferred = 'en'
        vi.stubGlobal('URL', { ...URL, createObjectURL: vi.fn(() => 'blob:clip'), revokeObjectURL: vi.fn() })
        api.getVoiceContext.mockReset().mockImplementation(async (_held: unknown, query: { keys?: string[] } = {}) => voiceContext({
            catalog, voices: catalog.filter((item) => (query.keys ?? []).includes(item.voice_key)), preferredLanguage: preferred, previewTexts: {},
        }))
        api.listVoiceCatalog.mockReset().mockResolvedValue({ items: [CATALOG_ELDRIN, CATALOG_MAREN_HOUSE], next_cursor: null })
        api.createVoicePreset.mockReset().mockResolvedValue({ ...PRESET_V2_USER, preset_id: 'new-1' })
        api.updateVoicePreset.mockReset().mockResolvedValue(PRESET_V2_USER)
        api.previewVoice.mockReset().mockResolvedValue({ cache_key: 'k', previews_left: 4, source: 'render' })
        api.getCredits.mockReset().mockResolvedValue(voiceBalance(6))
        api.fetchProtectedMediaBlob.mockReset().mockResolvedValue(new Blob(['mp3'], { type: 'audio/mpeg' }))
        api.getVoicePerformanceCapabilities.mockReset().mockRejectedValue(new Error('not here'))
    })

    afterEach(() => {
        vi.unstubAllGlobals()
        authSession.continueSignedOut()
    })

    it('reopens a Fish saved voice without ElevenLabs sliders and saves its versioned identity', async () => {
        lookupAnswers(FISH_VOICE)
        api.updateVoicePreset.mockResolvedValue(PRESET_FISH)
        renderEditor({ mode: 'edit', source: PRESET_FISH, capabilities: FISH_CAPABILITIES })
        expect(await screen.findByText('Fish Audio · Available for supported speech models')).toBeInTheDocument()
        expect(screen.queryByRole('slider')).not.toBeInTheDocument()
        save()
        await waitFor(() => expect(api.updateVoicePreset).toHaveBeenCalledWith(PRESET_FISH.preset_id, {
            name: PRESET_FISH.name, description: null, voice_key: PRESET_FISH.voice_key,
            schema_version: 3, provider: 'fish_audio', model_id: 'drama-3', settings: null, emotion: 'calm',
        }))
    })

    it('keeps a Fish voice read-only while its capabilities are missing', async () => {
        lookupAnswers(FISH_VOICE)
        renderEditor({ mode: 'edit', source: PRESET_FISH, capabilities: ELEVENLABS_CAPABILITIES })
        expect(await screen.findByText('This voice can’t be used right now. Try again later or choose another voice.')).toBeInTheDocument()
        expect(screen.getByRole('button', { name: 'Save voice' })).toBeDisabled()
        expect(api.updateVoicePreset).not.toHaveBeenCalled()
    })

    it('switches a Fish draft to an ElevenLabs voice chosen in the voice list', async () => {
        lookupAnswers(FISH_VOICE)
        renderEditor({ mode: 'edit', source: PRESET_FISH, capabilities: FISH_CAPABILITIES })
        fireEvent.click(await screen.findByRole('button', { name: 'Change voice' }))
        fireEvent.click(within(await rowOf(VOICE_KEY_ELDRIN)).getByRole('button', { name: 'Use Eldrin' }))
        await waitFor(() => expect(screen.getAllByRole('slider').length).toBeGreaterThan(0))
        save()
        await waitFor(() => expect(api.updateVoicePreset).toHaveBeenCalledWith(PRESET_FISH.preset_id, {
            name: PRESET_FISH.name, description: null, voice_key: VOICE_KEY_ELDRIN, settings: null, emotion: 'calm',
        }))
    })

    it('labels the emotion, and notes how thoughts are spoken (05 §5.1-§5.4)', () => {
        renderEditor({ mode: 'edit', source: PRESET_V2_USER })
        expect(screen.getByRole('combobox')).toHaveTextContent(/^Calm$/)
        expect(screen.getByTestId('thought-note')).toHaveTextContent('Thoughts are whispered and a little quieter.')
        // One narration level: nothing to switch between.
        expect(screen.queryByRole('radio', { name: /Expressive|Standard/ })).not.toBeInTheDocument()
    })

    it('badges a base voice not tested in the saved voice’s language: its own, else the preferred one (05 §5.5)', async () => {
        preferred = 'es'
        const orrin: VoicePresetV2 = { ...PRESET_V2_USER, voice_key: VOICE_KEY_ORRIN, voice_name: 'Orrin' }
        const { unmount } = render(<PresetEditor open mode="edit" source={orrin} capabilities={ELEVENLABS_CAPABILITIES} onSaved={vi.fn()} onClose={vi.fn()} notify={vi.fn()} />)
        expect(await within(screen.getByTestId('preset-base-voice')).findByText(/^Not tested in Spanish/)).toBeInTheDocument()
        unmount()

        render(<PresetEditor open mode="edit" source={{ ...orrin, language_code: 'en' }} capabilities={ELEVENLABS_CAPABILITIES} onSaved={vi.fn()} onClose={vi.fn()} notify={vi.fn()} />)
        // The language line renders only once the catalog entry is in, so the absence below is checked against it.
        expect(await within(screen.getByTestId('preset-base-voice')).findByText(/^Primary language:/)).toBeInTheDocument()
        expect(within(screen.getByTestId('preset-base-voice')).queryByText(/^Not tested in/)).not.toBeInTheDocument()
        expect(CATALOG_ORRIN_UNTESTED.languages.map((entry) => entry.language)).toEqual(['en'])
    })

    it('"Switch to {replacement}" swaps a leaving voice and keeps the settings (05 §7.8)', async () => {
        renderEditor({ mode: 'edit', source: { ...PRESET_V2_USER, voice_key: VOICE_KEY_SELA, voice_name: 'Sela' } })
        const base = screen.getByTestId('preset-base-voice')
        expect(await within(base).findByText(/^Leaving on /)).toBeInTheDocument()
        fireEvent.click(within(base).getByRole('button', { name: 'Switch to Maren' }))
        await waitFor(() => expect(within(screen.getByTestId('preset-base-voice')).getByText('Maren')).toBeInTheDocument())
        save()
        await waitFor(() => expect(api.updateVoicePreset).toHaveBeenCalledTimes(1))
        expect(api.updateVoicePreset).toHaveBeenCalledWith('user-v2', expect.objectContaining({ voice_key: VOICE_KEY_MAREN, emotion: PRESET_V2_USER.emotion }))
    })

    it('"Choose a voice" opens the list for a voice that needs re-selection; "Keep for now" closes the prompt', async () => {
        lookupAnswers(catalogVoice({ status: 'blocked' }))
        const { unmount } = render(<PresetEditor open mode="edit" source={PRESET_V2_USER} capabilities={ELEVENLABS_CAPABILITIES} onSaved={vi.fn()} onClose={vi.fn()} notify={vi.fn()} />)
        const base = screen.getByTestId('preset-base-voice')
        fireEvent.click(await within(base).findByRole('button', { name: 'Keep for now' }))
        expect(within(base).queryByRole('button', { name: 'Choose a voice' })).not.toBeInTheDocument()
        expect(within(base).getByText('Voice needs re-selection')).toBeInTheDocument()
        unmount()

        renderEditor({ mode: 'edit', source: PRESET_V2_USER })
        fireEvent.click(await within(screen.getByTestId('preset-base-voice')).findByRole('button', { name: 'Choose a voice' }))
        expect(await screen.findAllByTestId('voice-row')).not.toHaveLength(0)
    })

    it('badges and offers no chip for a language listed without an acceptance pass (05 §5.5)', async () => {
        preferred = 'es'
        lookupAnswers(CATALOG_IDRIS_ES_UNACCEPTED)
        renderEditor({ mode: 'edit', source: { ...PRESET_V2_USER, voice_key: VOICE_KEY_IDRIS, voice_name: 'Idris' } })
        const base = screen.getByTestId('preset-base-voice')
        expect(await within(base).findByText(/^Not tested in Spanish/)).toBeInTheDocument()
        expect(screen.queryByRole('group', { name: 'Preview language' })).not.toBeInTheDocument()
        fireEvent.click(screen.getByRole('button', { name: 'Preview voice' }))
        await waitFor(() => expect(api.previewVoice).toHaveBeenCalledTimes(1))
        expect(api.previewVoice.mock.calls[0][0]).toMatchObject({ voice_key: VOICE_KEY_IDRIS, language: 'en' })
    })

    it('defaults the preview to the saved voice’s language, else the voice’s primary one, never the interface’s (D17)', async () => {
        preferred = 'es'
        const { unmount } = render(
            <PresetEditor open mode="edit" source={{ ...PRESET_V2_USER, language_code: 'es' }} capabilities={ELEVENLABS_CAPABILITIES} onSaved={vi.fn()} onClose={vi.fn()} notify={vi.fn()} />,
        )
        let chips = await screen.findByRole('group', { name: 'Preview language' })
        expect(within(chips).getByRole('button', { name: 'Spanish' })).toHaveAttribute('aria-pressed', 'true')
        unmount()

        // No language_code: Eldrin's primary language (English) comes before the preferred Spanish.
        renderEditor({ mode: 'edit', source: PRESET_V2_USER })
        chips = await screen.findByRole('group', { name: 'Preview language' })
        expect(within(chips).getByRole('button', { name: 'English' })).toHaveAttribute('aria-pressed', 'true')
    })

    it('opens on the voice list when the Studio asks (an owner prompt)', async () => {
        renderEditor({ mode: 'edit', source: PRESET_V2_USER, pickVoiceOnOpen: true })
        expect(screen.queryByTestId('preset-base-voice')).not.toBeInTheDocument()
        expect(await screen.findAllByTestId('voice-row')).not.toHaveLength(0)
    })

    it('offers the voice’s other accepted language on the preview panel (05 §5.5)', async () => {
        renderEditor({ mode: 'edit', source: PRESET_V2_USER })
        const chips = await screen.findByRole('group', { name: 'Preview language' })
        expect(within(chips).getByRole('button', { name: 'English' })).toHaveAttribute('aria-pressed', 'true')
        fireEvent.click(within(chips).getByRole('button', { name: 'Spanish' }))
        expect(within(chips).getByRole('button', { name: 'Spanish' })).toHaveAttribute('aria-pressed', 'true')
        fireEvent.click(screen.getByRole('button', { name: 'Preview voice' }))
        await waitFor(() => expect(api.previewVoice).toHaveBeenCalledTimes(1))
        expect(api.previewVoice.mock.calls[0][0]).toMatchObject({ voice_key: VOICE_KEY_ELDRIN, language: 'es' })
    })

    it('creates a saved voice from a voice chosen in the one voice list, with voice defaults, and marks the voice data stale', async () => {
        const { onSaved, onClose, notify } = renderEditor()
        fireEvent.change(screen.getByLabelText('Name for this voice'), { target: { value: '  Tavern keeper ' } })
        fireEvent.click(within(await rowOf(VOICE_KEY_MAREN)).getByRole('button', { name: 'Use Maren' }))
        expect(within(screen.getByTestId('preset-base-voice')).getByText('Maren')).toBeInTheDocument()
        expect(screen.getByText(/Your story’s language is used/)).toBeInTheDocument()
        await waitFor(() => expect(api.getVoiceContext).toHaveBeenCalled())
        const reads = api.getVoiceContext.mock.calls.length

        save()
        await waitFor(() => expect(api.createVoicePreset).toHaveBeenCalledTimes(1))
        expect(api.createVoicePreset).toHaveBeenCalledWith({ name: 'Tavern keeper', description: null, voice_key: VOICE_KEY_MAREN, settings: null, emotion: null })
        expect(api.updateVoicePreset).not.toHaveBeenCalled()
        await waitFor(() => expect(onClose).toHaveBeenCalled())
        expect(onSaved).toHaveBeenCalledWith(expect.objectContaining({ preset_id: 'new-1' }))
        expect(notify).toHaveBeenCalledWith(expect.objectContaining({ tone: 'success', title: 'Voice saved' }))
        // Every list of saved voices reads again.
        await waitFor(() => expect(api.getVoiceContext.mock.calls.length).toBeGreaterThan(reads))
    })

    it('edits a saved voice in place, writing the 0.05 grid only', async () => {
        renderEditor({ mode: 'edit', source: PRESET_V2_USER })
        expect(screen.getByLabelText('Name for this voice')).toHaveValue('Harbour master')
        fireEvent.change(screen.getByLabelText('Stability'), { target: { value: '0.62' } })
        save()
        await waitFor(() => expect(api.updateVoicePreset).toHaveBeenCalledTimes(1))
        expect(api.updateVoicePreset).toHaveBeenCalledWith('user-v2', expect.objectContaining({
            name: 'Harbour master',
            description: 'Gruff but kind.',
            voice_key: VOICE_KEY_ELDRIN,
            settings: expect.objectContaining({ stability: 0.6, similarity_boost: 0.8 }),
            emotion: 'calm',
        }))
    })

    it('copies a recommended voice as a new one', async () => {
        renderEditor({ mode: 'duplicate', source: PRESET_V2_GLOBAL })
        expect(screen.getByLabelText('Name for this voice')).toHaveValue('Fireside narrator (copy)')
        save()
        await waitFor(() => expect(api.createVoicePreset).toHaveBeenCalledWith(expect.objectContaining({ name: 'Fireside narrator (copy)', voice_key: VOICE_KEY_MAREN })))
        expect(api.updateVoicePreset).not.toHaveBeenCalled()
    })

    it('keeps the draft and explains a refused voice (422)', async () => {
        api.updateVoicePreset.mockRejectedValue(Object.assign(new Error('Unprocessable'), { status: 422, code: 'voice_group_locked' }))
        const { onClose } = renderEditor({ mode: 'edit', source: PRESET_V2_USER })
        fireEvent.change(screen.getByLabelText('Name for this voice'), { target: { value: 'Renamed' } })
        save()
        const alert = await screen.findByRole('alert')
        expect(alert).toHaveTextContent('Your account does not have access to this voice.')
        expect(screen.getByLabelText('Name for this voice')).toHaveValue('Renamed')
        expect(onClose).not.toHaveBeenCalled()
    })

    describe('a refused voice at the base-voice field (AC-E6, 05 §7.4)', () => {
        it.each([
            ['voice_not_eligible', 'This voice can’t be picked right now. Choose another.'],
            ['voice_group_locked', 'Your account does not have access to this voice.'],
        ])('a 422 %s shows inline at the field, described on its control, until another voice is chosen', async (code, copy) => {
            api.updateVoicePreset.mockRejectedValue(Object.assign(new Error('Unprocessable'), { status: 422, code }))
            renderEditor({ mode: 'edit', source: PRESET_V2_USER })
            save()
            const fieldError = await screen.findByTestId('voice-field-error')
            expect(fieldError).toHaveTextContent(copy)
            // The form's save error says it too (the character editor's rule); only that one is announced.
            expect(screen.getByRole('alert')).toHaveTextContent(copy)
            const base = screen.getByRole('region', { name: 'Base voice' })
            expect(base).toContainElement(fieldError)
            expect(base).toHaveAttribute('aria-describedby', fieldError.id)
            expect(within(base).getByRole('button', { name: 'Change voice' })).toHaveAccessibleDescription(copy)

            fireEvent.click(within(base).getByRole('button', { name: 'Change voice' }))
            // Still the refused voice while the list is open.
            expect(screen.getByTestId('voice-field-error')).toBeInTheDocument()
            fireEvent.click(within(await rowOf(VOICE_KEY_MAREN)).getByRole('button', { name: 'Use Maren' }))
            expect(screen.queryByTestId('voice-field-error')).not.toBeInTheDocument()
            expect(within(screen.getByRole('region', { name: 'Base voice' })).getByRole('button', { name: 'Change voice' })).not.toHaveAttribute('aria-describedby')
        })

        it('keeps other refusals on the form only', async () => {
            api.updateVoicePreset.mockRejectedValue(Object.assign(new Error('Unprocessable'), { status: 422, code: 'voice_invalid' }))
            renderEditor({ mode: 'edit', source: PRESET_V2_USER })
            save()
            expect(await screen.findByRole('alert')).toBeInTheDocument()
            expect(screen.queryByTestId('voice-field-error')).not.toBeInTheDocument()
            expect(screen.getByRole('region', { name: 'Base voice' })).not.toHaveAttribute('aria-describedby')
        })

        it('a new save clears the field error first', async () => {
            let rejectSecond: (reason: unknown) => void = () => undefined
            api.updateVoicePreset
                .mockRejectedValueOnce(Object.assign(new Error('Unprocessable'), { status: 422, code: 'voice_not_eligible' }))
                .mockImplementationOnce(() => new Promise((_resolve, reject) => { rejectSecond = reject }))
            const { onClose } = renderEditor({ mode: 'edit', source: PRESET_V2_USER })
            save()
            expect(await screen.findByTestId('voice-field-error')).toBeInTheDocument()
            save()
            await waitFor(() => expect(api.updateVoicePreset).toHaveBeenCalledTimes(2))
            expect(screen.queryByTestId('voice-field-error')).not.toBeInTheDocument()
            await act(async () => rejectSecond(Object.assign(new Error('Unprocessable'), { status: 422, code: 'voice_invalid' })))
            expect(await screen.findByRole('alert')).toBeInTheDocument()
            expect(screen.queryByTestId('voice-field-error')).not.toBeInTheDocument()
            expect(onClose).not.toHaveBeenCalled()
        })
    })

    describe('preview errors with their action (05 §6.4)', () => {
        it('"Not enough credits" links to the credits page in a new tab, keeping the draft', async () => {
            api.previewVoice.mockRejectedValue(Object.assign(new Error('Payment Required'), { status: 402, code: 'CREDIT_SOURCE_INSUFFICIENT' }))
            renderEditor({ mode: 'edit', source: PRESET_V2_USER })
            fireEvent.click(screen.getByRole('button', { name: 'Preview voice' }))
            expect(await screen.findByRole('alert')).toHaveTextContent('Not enough credits for another preview.')
            const link = within(screen.getByTestId('preview-problem')).getByRole('link', { name: /View credits/ })
            expect(link).toHaveAttribute('href', '#/profile')
            expect(link).toHaveAttribute('target', '_blank')
            expect(link).toHaveAttribute('rel', 'noopener noreferrer')
        })

        it('a 409 voice_unavailable offers "Pick another voice", which opens the list', async () => {
            api.previewVoice.mockRejectedValue(Object.assign(new Error('Conflict'), { status: 409, code: 'voice_unavailable' }))
            renderEditor({ mode: 'edit', source: PRESET_V2_USER })
            fireEvent.click(screen.getByRole('button', { name: 'Preview voice' }))
            expect(await screen.findByRole('alert')).toHaveTextContent('This voice is not available right now.')
            fireEvent.click(screen.getByRole('button', { name: 'Pick another voice' }))
            expect(screen.queryByTestId('preset-base-voice')).not.toBeInTheDocument()
            expect(await screen.findAllByTestId('voice-row')).not.toHaveLength(0)
            expect(screen.getByRole('region', { name: 'Base voice' })).toHaveFocus()
        })

        it('other preview errors carry no action', async () => {
            api.previewVoice.mockRejectedValue(Object.assign(new Error('Unavailable'), { status: 503, code: 'moderation_unavailable' }))
            renderEditor({ mode: 'edit', source: PRESET_V2_USER })
            fireEvent.click(screen.getByRole('button', { name: 'Preview voice' }))
            expect(await screen.findByRole('alert')).toHaveTextContent('Preview is temporarily unavailable.')
            expect(within(screen.getByTestId('preview-problem')).queryByRole('link')).not.toBeInTheDocument()
            expect(screen.queryByRole('button', { name: 'Pick another voice' })).not.toBeInTheDocument()
        })
    })

    it('names a blank draft after the voice it picks, and keeps a typed name', async () => {
        renderEditor()
        fireEvent.click(within(await rowOf(VOICE_KEY_MAREN)).getByRole('button', { name: 'Use Maren' }))
        expect(screen.getByLabelText('Name for this voice')).toHaveValue('Maren')
        expect(screen.getByRole('button', { name: 'Save voice' })).toBeEnabled()
        fireEvent.change(screen.getByLabelText('Name for this voice'), { target: { value: 'Tavern keeper' } })
        fireEvent.click(screen.getByRole('button', { name: 'Change voice' }))
        fireEvent.click(within(await rowOf(VOICE_KEY_ELDRIN)).getByRole('button', { name: 'Use Eldrin' }))
        expect(screen.getByLabelText('Name for this voice')).toHaveValue('Tavern keeper')
        // The sections read in the order of the job: the voice, its delivery, a listen, then its name.
        expect(screen.getAllByRole('heading', { level: 3 }).map((heading) => heading.textContent)).toEqual(['Base voice', 'Delivery', 'Listen', 'Name and notes'])
    })

    it('needs a name and a voice', () => {
        renderEditor()
        expect(screen.getByRole('button', { name: 'Save voice' })).toBeDisabled()
        fireEvent.change(screen.getByLabelText('Name for this voice'), { target: { value: 'Named' } })
        expect(screen.getByRole('button', { name: 'Save voice' })).toBeDisabled()
    })

    it('"Use voice defaults" stores no settings', async () => {
        renderEditor({ mode: 'edit', source: PRESET_V2_USER })
        fireEvent.click(screen.getByRole('button', { name: 'Use voice defaults' }))
        save()
        await waitFor(() => expect(api.updateVoicePreset).toHaveBeenCalledWith('user-v2', expect.objectContaining({ settings: null })))
    })

    it('plays an untuned voice’s free sample from the clip cache, with no preview request', async () => {
        renderEditor({ mode: 'duplicate', source: PRESET_V2_GLOBAL })
        expect(await screen.findByText('Free: voice sample')).toBeInTheDocument()
        fireEvent.click(screen.getByRole('button', { name: 'Preview voice' }))
        await waitFor(() => expect(api.fetchProtectedMediaBlob).toHaveBeenCalledWith(CATALOG_MAREN_HOUSE.languages[0].sample_url, 'audio/mpeg'))
        expect(await screen.findByTestId('voice-clip-player')).toBeInTheDocument()
        expect(api.previewVoice).not.toHaveBeenCalled()
    })

    it('renders a metered preview of the settings, with no narration level in the request', async () => {
        renderEditor({ mode: 'edit', source: PRESET_V2_USER })
        fireEvent.click(screen.getByRole('button', { name: 'Preview voice' }))
        await waitFor(() => expect(api.previewVoice).toHaveBeenCalledTimes(1))
        const body = api.previewVoice.mock.calls[0][0] as Record<string, unknown>
        expect(body).toMatchObject({ voice_key: VOICE_KEY_ELDRIN, emotion: 'calm', text_id: 'narration', language: 'en' })
        expect(body).not.toHaveProperty('tier')
    })

    it('keeps the clip after a change and says it was made before it ("changed — play again")', async () => {
        renderEditor({ mode: 'edit', source: PRESET_V2_USER })
        fireEvent.click(screen.getByRole('button', { name: 'Preview voice' }))
        expect(await screen.findByTestId('voice-clip-player')).toBeInTheDocument()
        expect(screen.queryByTestId('preview-changed')).not.toBeInTheDocument()

        fireEvent.change(screen.getByLabelText('Stability'), { target: { value: '0.7' } })
        expect(screen.getByTestId('preview-changed')).toHaveTextContent('Changed since this preview. Play it again to hear the change.')
        expect(screen.getByTestId('voice-clip-player')).toBeInTheDocument()

        // Played again: the clip is of what is shown.
        fireEvent.click(screen.getByRole('button', { name: 'Preview voice' }))
        await waitFor(() => expect(api.previewVoice).toHaveBeenCalledTimes(2))
        await waitFor(() => expect(screen.queryByTestId('preview-changed')).not.toBeInTheDocument())
    })

    it('shows the emotion select, and hides it where emotion is unsupported', () => {
        const { unmount } = render(<PresetEditor open mode="edit" source={PRESET_V2_USER} capabilities={ELEVENLABS_CAPABILITIES} onSaved={vi.fn()} onClose={vi.fn()} notify={vi.fn()} />)
        expect(screen.getByRole('combobox')).toHaveTextContent('Calm')
        unmount()

        const noEmotion: VoiceCapabilities = {
            ...ELEVENLABS_CAPABILITIES,
            providers: ELEVENLABS_CAPABILITIES.providers.map((provider) => ({
                ...provider,
                surfaces: provider.surfaces.map((surface) => ({ ...surface, supports_emotion: false })),
            })),
        }
        render(<PresetEditor open mode="edit" source={PRESET_V2_USER} capabilities={noEmotion} onSaved={vi.fn()} onClose={vi.fn()} notify={vi.fn()} />)
        expect(screen.queryByRole('combobox')).not.toBeInTheDocument()
    })

    it('shows a stored value outside the range flagged, and clamps it only on save (AC-E2)', async () => {
        const outside: VoicePresetV2 = { ...PRESET_V2_USER, settings: { stability: 1.4, similarity_boost: 0.8 } }
        renderEditor({ mode: 'edit', source: outside })
        expect(screen.getByRole('note')).toHaveTextContent(/^Stability was saved as .*outside the supported range.*Saving this voice stores/)
        // Nothing was written while the flag was on screen.
        expect(api.updateVoicePreset).not.toHaveBeenCalled()
        save()
        await waitFor(() => expect(api.updateVoicePreset).toHaveBeenCalledTimes(1))
        expect(api.updateVoicePreset).toHaveBeenCalledWith('user-v2', expect.objectContaining({ settings: expect.objectContaining({ stability: 1 }) }))
    })

    it('flags nothing for settings inside the range', () => {
        renderEditor({ mode: 'edit', source: PRESET_V2_USER })
        expect(screen.queryByTestId('recipe-out-of-range')).not.toBeInTheDocument()
    })

    it('shows the settings read-only when the capabilities failed, and a placeholder while they are read', () => {
        const { unmount } = render(<PresetEditor open mode="edit" source={PRESET_V2_USER} capabilities={null} onSaved={vi.fn()} onClose={vi.fn()} notify={vi.fn()} />)
        expect(screen.getByTestId('recipe-controls-readonly')).toBeInTheDocument()
        unmount()
        renderEditor({ mode: 'edit', source: PRESET_V2_USER, capabilities: null, capabilitiesLoading: true })
        expect(screen.getByTestId('recipe-controls-loading')).toBeInTheDocument()
        expect(screen.queryByTestId('recipe-controls-readonly')).not.toBeInTheDocument()
        // The rest of the editor is there already.
        expect(screen.getByLabelText('Name for this voice')).toHaveValue('Harbour master')
    })

    describe('credit previews (AC-P5, 05 §6.3)', () => {
        /** An account (hard limit 10) with `left` renders left today: 3 free, then 1 credit each. */

        it('past the free renders the button says "1 credit" and the first paid render asks once', async () => {
            api.getCredits.mockResolvedValue(voiceBalance(6, 10))
            api.previewVoice.mockImplementation(paidPreviewResponse({ cache_key: 'k', previews_left: 5, free_previews_left: 0, source: 'render' }, 6))
            renderEditor({ mode: 'edit', source: PRESET_V2_USER })
            const button = await screen.findByRole('button', { name: 'Preview voice · 1 credit' })
            expect(screen.getByText('6 previews left today')).toBeInTheDocument()

            fireEvent.click(button)
            let dialog = await screen.findByRole('dialog', { name: 'Preview with credits?' })
            expect(dialog).toHaveTextContent('Previews now cost 1 credit each. Continue?')
            fireEvent.click(within(dialog).getByRole('button', { name: 'Cancel' }))
            expect(api.previewVoice.mock.calls.map(([body]) => body.max_credit_cost)).toEqual([0])

            fireEvent.click(screen.getByRole('button', { name: 'Preview voice · 1 credit' }))
            dialog = await screen.findByRole('dialog', { name: 'Preview with credits?' })
            fireEvent.click(within(dialog).getByRole('button', { name: 'Continue' }))
            await waitFor(() => expect(api.previewVoice).toHaveBeenCalledTimes(3))
            expect(await screen.findByText('5 previews left today')).toBeInTheDocument()

            // Confirmed once for the session: the next paid render goes straight through.
            fireEvent.click(screen.getByRole('button', { name: 'Preview voice · 1 credit' }))
            await waitFor(() => expect(api.previewVoice).toHaveBeenCalledTimes(4))
            expect(screen.queryByRole('dialog', { name: 'Preview with credits?' })).not.toBeInTheDocument()
        })

        it('free renders left: a plain Preview with no confirmation; the answer moves it to credits', async () => {
            api.getCredits.mockResolvedValue(voiceBalance(8, 10))
            api.previewVoice.mockResolvedValue({ cache_key: 'k', previews_left: 7, free_previews_left: 0, source: 'render' })
            renderEditor({ mode: 'edit', source: PRESET_V2_USER })
            await screen.findByText('8 previews left today')
            fireEvent.click(screen.getByRole('button', { name: 'Preview voice' }))
            await waitFor(() => expect(api.previewVoice).toHaveBeenCalledTimes(1))
            expect(screen.queryByRole('dialog', { name: 'Preview with credits?' })).toBeNull()
            expect(await screen.findByRole('button', { name: 'Preview voice · 1 credit' })).toBeEnabled()
        })

        it('a free voice sample never costs a credit', async () => {
            api.getCredits.mockResolvedValue(voiceBalance(6, 10))
            renderEditor({ mode: 'duplicate', source: PRESET_V2_GLOBAL })
            expect(await screen.findByText('Free: voice sample')).toBeInTheDocument()
            expect(screen.getByRole('button', { name: 'Preview voice' })).toBeEnabled()
            expect(screen.queryByRole('button', { name: /1 credit/ })).not.toBeInTheDocument()
        })

        it('stored empty settings are the defaults: the free sample, no credit', async () => {
            api.getCredits.mockResolvedValue(voiceBalance(6, 10))
            renderEditor({ mode: 'edit', source: { ...PRESET_V2_GLOBAL, is_global: false, settings: {} } })
            expect(await screen.findByText('Free: voice sample')).toBeInTheDocument()
            fireEvent.click(screen.getByRole('button', { name: 'Preview voice' }))
            expect(screen.queryByRole('dialog', { name: 'Preview with credits?' })).not.toBeInTheDocument()
            expect(api.previewVoice).not.toHaveBeenCalled()
        })

        it('an untuned voice without a sample renders: "1 credit" and the confirmation', async () => {
            api.getCredits.mockResolvedValue(voiceBalance(6, 10))
            api.previewVoice.mockImplementation(paidPreviewResponse({ cache_key: 'k', previews_left: 5 }, 6))
            // The BFF sends `sample_url: null` for a language without a sample (CatalogLanguage, `str | None`).
            lookupAnswers(catalogVoice({ voice_key: VOICE_KEY_MAREN, display_name: 'Maren', languages: [{ language: 'en', native: true, accent: null, accepted_models: ['standard'], sample_url: null as unknown as string }] }))
            renderEditor({ mode: 'duplicate', source: PRESET_V2_GLOBAL })
            fireEvent.click(await screen.findByRole('button', { name: 'Preview voice · 1 credit' }))
            expect(await screen.findByRole('dialog', { name: 'Preview with credits?' })).toBeInTheDocument()
            expect(api.previewVoice.mock.calls.map(([body]) => body.max_credit_cost)).toEqual([0])
            expect(screen.queryByText('Free: voice sample')).not.toBeInTheDocument()
        })

        it('remembers the confirmation per account: another user is asked again', async () => {
            api.getCredits.mockResolvedValue(voiceBalance(6, 10))
            api.previewVoice.mockImplementation(paidPreviewResponse({ cache_key: 'k', previews_left: 5, free_previews_left: 0, source: 'render' }, 6))
            const props = { open: true, mode: 'edit' as const, source: PRESET_V2_USER, capabilities: ELEVENLABS_CAPABILITIES, onSaved: vi.fn(), onClose: vi.fn(), notify: vi.fn() }
            const { rerender } = render(<PresetEditor {...props} userHash="user-a" />)
            fireEvent.click(await screen.findByRole('button', { name: 'Preview voice · 1 credit' }))
            fireEvent.click(within(await screen.findByRole('dialog', { name: 'Preview with credits?' })).getByRole('button', { name: 'Continue' }))
            await waitFor(() => expect(api.previewVoice).toHaveBeenCalledTimes(2))

            rerender(<PresetEditor {...props} userHash="user-b" />)
            fireEvent.click(await screen.findByRole('button', { name: 'Preview voice · 1 credit' }))
            expect(await screen.findByRole('dialog', { name: 'Preview with credits?' })).toBeInTheDocument()
            expect(api.previewVoice).toHaveBeenCalledTimes(3)
        })

        it('at the hard limit the button can still probe for a free cached render', async () => {
            api.getCredits.mockResolvedValue(voiceBalance(0, 10))
            renderEditor({ mode: 'edit', source: PRESET_V2_USER })
            expect(await screen.findByText('Daily preview limit reached. Previews reset tomorrow.')).toBeInTheDocument()
            expect(screen.getByRole('button', { name: 'Preview voice' })).toBeEnabled()
        })
    })

    describe('drawer (05 §10 Modals)', () => {
        it('names the saved voice in the title', () => {
            const { unmount } = render(<PresetEditor open mode="edit" source={PRESET_V2_USER} capabilities={ELEVENLABS_CAPABILITIES} onSaved={vi.fn()} onClose={vi.fn()} notify={vi.fn()} />)
            expect(screen.getByRole('dialog', { name: 'Edit “Harbour master”' })).toBeInTheDocument()
            unmount()
            const second = render(<PresetEditor open mode="duplicate" source={PRESET_V2_GLOBAL} capabilities={ELEVENLABS_CAPABILITIES} onSaved={vi.fn()} onClose={vi.fn()} notify={vi.fn()} />)
            expect(screen.getByRole('heading', { name: 'Duplicate “Fireside narrator”' })).toBeInTheDocument()
            second.unmount()
            renderEditor()
            expect(screen.getByRole('heading', { name: 'Save a voice' })).toBeInTheDocument()
        })

        it('closes at once without changes', () => {
            const { onClose } = renderEditor({ mode: 'edit', source: PRESET_V2_USER })
            fireEvent.click(screen.getByRole('button', { name: 'Cancel' }))
            expect(onClose).toHaveBeenCalledTimes(1)
            expect(screen.queryByRole('dialog', { name: 'Discard unsaved changes?' })).not.toBeInTheDocument()
        })

        it('asks before discarding unsaved changes, from Cancel and from Escape', async () => {
            const { onClose } = renderEditor({ mode: 'edit', source: PRESET_V2_USER })
            fireEvent.change(screen.getByLabelText('Name for this voice'), { target: { value: 'Harbour mistress' } })
            fireEvent.click(screen.getByRole('button', { name: 'Cancel' }))
            let dialog = await screen.findByRole('dialog', { name: 'Discard unsaved changes?' })
            expect(dialog).toHaveTextContent('Your changes to “Harbour master” haven’t been saved.')
            fireEvent.click(within(dialog).getByRole('button', { name: 'Keep editing' }))
            expect(onClose).not.toHaveBeenCalled()
            expect(screen.getByLabelText('Name for this voice')).toHaveValue('Harbour mistress')

            fireEvent.keyDown(document, { key: 'Escape' })
            dialog = await screen.findByRole('dialog', { name: 'Discard unsaved changes?' })
            fireEvent.click(within(dialog).getByRole('button', { name: 'Discard changes' }))
            expect(onClose).toHaveBeenCalledTimes(1)
        })

        it('after discarding, focus returns to what opened the editor', async () => {
            function Host() {
                const [open, setOpen] = useState(false)
                return (
                    <>
                        <button type="button" onClick={() => setOpen(true)}>Open editor</button>
                        <PresetEditor open={open} mode="edit" source={PRESET_V2_USER} capabilities={ELEVENLABS_CAPABILITIES} onSaved={vi.fn()} onClose={() => setOpen(false)} notify={vi.fn()} />
                    </>
                )
            }
            render(<Host />)
            const trigger = screen.getByRole('button', { name: 'Open editor' })
            trigger.focus()
            fireEvent.click(trigger)
            fireEvent.change(await screen.findByLabelText('Name for this voice'), { target: { value: 'Harbour mistress' } })
            fireEvent.click(screen.getByRole('button', { name: 'Cancel' }))
            fireEvent.click(within(await screen.findByRole('dialog', { name: 'Discard unsaved changes?' })).getByRole('button', { name: 'Discard changes' }))
            await waitFor(() => expect(screen.queryByLabelText('Name for this voice')).not.toBeInTheDocument())
            expect(document.activeElement).toBe(trigger)
        })

        it('settings moved back to where they were are not a change; a saved one closes without asking', async () => {
            const { onClose } = renderEditor({ mode: 'edit', source: PRESET_V2_USER })
            fireEvent.change(screen.getByLabelText('Stability'), { target: { value: '0.6' } })
            fireEvent.change(screen.getByLabelText('Stability'), { target: { value: '0.4' } })
            fireEvent.click(screen.getByRole('button', { name: 'Cancel' }))
            expect(onClose).toHaveBeenCalledTimes(1)

            fireEvent.change(screen.getByLabelText('Stability'), { target: { value: '0.6' } })
            save()
            await waitFor(() => expect(onClose).toHaveBeenCalledTimes(2))
            expect(screen.queryByRole('dialog', { name: 'Discard unsaved changes?' })).not.toBeInTheDocument()
        })
    })

    describe('language (AC-E4, 05 §5.5, §10)', () => {
        it('shows the primary language and accent by label, with the language-scope note', async () => {
            renderEditor({ mode: 'edit', source: PRESET_V2_USER })
            const base = screen.getByTestId('preset-base-voice')
            expect(await within(base).findByTestId('preset-voice-language')).toHaveTextContent('Primary language: English · British accent')
            expect(within(base).getByText('Voices are tuned for English and Spanish; other languages may sound less natural.')).toBeInTheDocument()
            expect(within(base).getByText('Your story’s language is used when it’s known.')).toBeInTheDocument()
            // Read-only: no language select anywhere.
            expect(screen.queryByRole('combobox', { name: /language/i })).not.toBeInTheDocument()
        })

        it('leaves out an accent with no label instead of showing its slug', async () => {
            lookupAnswers(catalogVoice({ accent: 'trans_atlantic', languages: [{ ...CATALOG_ELDRIN.languages[0], accent: null }] }))
            renderEditor({ mode: 'edit', source: PRESET_V2_USER })
            const line = await within(screen.getByTestId('preset-base-voice')).findByTestId('preset-voice-language')
            expect(line).toHaveTextContent(/^Primary language: English$/)
            expect(screen.queryByText(/trans_atlantic/)).not.toBeInTheDocument()
        })

        it('marks the preview text with its language', async () => {
            renderEditor({ mode: 'edit', source: PRESET_V2_USER })
            const chips = await screen.findByRole('group', { name: 'Preview language' })
            expect(screen.getByText(BUILT_IN_PREVIEW_TEXTS.en.narration).closest('blockquote')).toHaveAttribute('lang', 'en')
            fireEvent.click(within(chips).getByRole('button', { name: 'Spanish' }))
            expect(screen.getByText(BUILT_IN_PREVIEW_TEXTS.es.narration).closest('blockquote')).toHaveAttribute('lang', 'es')
            fireEvent.click(screen.getByRole('button', { name: 'Preview voice' }))
            await waitFor(() => expect(api.previewVoice).toHaveBeenCalledTimes(1))
            // The played clip's transcript keeps the clip's language.
            await waitFor(() => expect(screen.getByText(BUILT_IN_PREVIEW_TEXTS.es.narration).closest('blockquote')).toHaveAttribute('lang', 'es'))
        })
    })
})
