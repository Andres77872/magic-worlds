import { AccountCredits } from '@/features/credits/CreditsProvider'
import { voiceBalance } from '@/features/credits/credit.fixtures'
import type { ReactElement } from 'react'

function render(ui: ReactElement) {
    return mount(ui, { wrapper: ({ children }) => <AccountCredits signedIn>{children}</AccountCredits> })
}

import { fireEvent, render as mount, screen, waitFor, within } from '@testing-library/react'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { authSession } from '@/infrastructure/api/authSession'
import { audioClips } from '@/shared/voice/audioClipCache'
import { voiceContext } from './fixtures'
import { EnsurePreviewController, PreviewControllerProvider } from './PreviewControllerProvider'
import type { PreviewPlan } from './previewPlan'
import { usePreview } from './usePreview'
import { resetPreviewCreditConfirmation } from './usePreviewCreditConfirm'
import type { VoicePreviewInput } from './useVoicePreview'

const api = vi.hoisted(() => ({ getCredits: vi.fn(), previewVoice: vi.fn(), fetchProtectedMediaBlob: vi.fn(), getVoiceContext: vi.fn() }))
vi.mock('@/infrastructure/api', () => ({ apiService: api, isProtectedMediaUrl: () => false }))

const VOICE_KEY = 'vk_3f0c2a9e5b7d4c1a8e6f0b2d4a6c8e1f'
const SAMPLE_URL = '/voices/catalog/eldrin/en.mp3'
const input: Omit<VoicePreviewInput, 'key'> = { voiceKey: VOICE_KEY, settings: { stability: 0.4 }, emotion: null, textId: 'narration', language: 'en' }
const FREE_SAMPLE: PreviewPlan = { language: 'en', sample: { url: SAMPLE_URL, language: 'en' }, free: true }
const token = `header.${btoa(JSON.stringify({ project_hash: 'project-one' }))}.signature`

let urls = 0

/** One panel of a page: its own key, its own clip. */
function Panel({ name, plan = null }: { name: string; plan?: PreviewPlan | null }) {
    const preview = usePreview(name)
    return (
        <section aria-label={name}>
            <button type="button" onClick={() => preview.play({ ...input, textId: name === 'b' ? 'dialogue' : 'narration' }, plan)}>
                {`Play ${name}`}{preview.nextCostsCredit && !plan?.free ? ' · 1 credit' : ''}
            </button>
            <button type="button" onClick={preview.stop}>{`Stop ${name}`}</button>
            {preview.loading && <span>{`${name} loading`}</span>}
            {preview.clip && <output data-testid={`clip-${name}`} data-kind={preview.clip.kind}>{preview.clip.src}</output>}
        </section>
    )
}

const clipOf = (name: string) => screen.queryByTestId(`clip-${name}`)

beforeEach(() => {
    vi.clearAllMocks()
    resetPreviewCreditConfirmation()
    authSession.continueSignedOut()
    authSession.authenticate('user-a', token)
    audioClips.forget()
    urls = 0
    vi.stubGlobal('URL', { ...URL, createObjectURL: vi.fn(() => `blob:clip-${++urls}`), revokeObjectURL: vi.fn() })
    api.getCredits.mockResolvedValue(voiceBalance(5, 5))
    api.getVoiceContext.mockResolvedValue(voiceContext({ allowance: { previewsLeft: 5, freePreviewsLeft: 3 } }))
    api.fetchProtectedMediaBlob.mockImplementation(async (url: string) => new Blob([url], { type: 'audio/mpeg' }))
    api.previewVoice.mockImplementation(async (body: { text_id: string }) => ({ cache_key: `clip-${body.text_id}`, previews_left: 4, source: 'render' }))
})

afterEach(() => {
    vi.unstubAllGlobals()
    authSession.continueSignedOut()
})

describe('the page’s one preview controller (06 §6.3, VO-08)', () => {
    it('plays one clip at a time: a preview that starts takes the clip from the panel that played before', async () => {
        render(<PreviewControllerProvider userHash="user-a"><Panel name="a" /><Panel name="b" /></PreviewControllerProvider>)
        fireEvent.click(screen.getByRole('button', { name: 'Play a' }))
        await waitFor(() => expect(clipOf('a')).toHaveAttribute('data-kind', 'render'))
        expect(clipOf('b')).toBeNull()

        fireEvent.click(screen.getByRole('button', { name: 'Play b' }))
        await waitFor(() => expect(clipOf('b')).toHaveAttribute('data-kind', 'render'))
        expect(clipOf('a')).toBeNull()
        expect(api.previewVoice).toHaveBeenCalledTimes(2)
        // Stopping a panel that does not play stops nothing.
        fireEvent.click(screen.getByRole('button', { name: 'Stop a' }))
        expect(clipOf('b')).not.toBeNull()
    })

    it('plays a free sample from the shared clip cache with no request, and a render elsewhere takes over', async () => {
        render(<PreviewControllerProvider userHash="user-a"><Panel name="a" plan={FREE_SAMPLE} /><Panel name="b" /></PreviewControllerProvider>)
        fireEvent.click(screen.getByRole('button', { name: 'Play a' }))
        await waitFor(() => expect(clipOf('a')).toHaveAttribute('data-kind', 'sample'))
        expect(api.previewVoice).not.toHaveBeenCalled()
        expect(api.fetchProtectedMediaBlob).toHaveBeenCalledWith(SAMPLE_URL, 'audio/mpeg')

        fireEvent.click(screen.getByRole('button', { name: 'Play b' }))
        await waitFor(() => expect(clipOf('b')).toHaveAttribute('data-kind', 'render'))
        expect(clipOf('a')).toBeNull()

        // Again: the sample is held, nothing is downloaded twice.
        fireEvent.click(screen.getByRole('button', { name: 'Play a' }))
        await waitFor(() => expect(clipOf('a')).toHaveAttribute('data-kind', 'sample'))
        expect(api.fetchProtectedMediaBlob.mock.calls.filter(([url]) => url === SAMPLE_URL)).toHaveLength(1)
    })

    it('asks for credits in one dialog for every panel, a nested panel included', async () => {
        // Five left of ten: the three free ones are spent.
        api.getCredits.mockResolvedValue(voiceBalance(5, 10))
        api.previewVoice.mockRejectedValue(Object.assign(new Error('confirm'), {
            status: 409, code: 'preview_credit_confirmation_required', details: { previews_left: 5, free_previews_left: 0, required_credit_cost: 1 },
        }))
        render(
            <PreviewControllerProvider userHash="user-a">
                <Panel name="a" />
                {/* A panel that brings its own controller when used alone shares the page's here. */}
                <EnsurePreviewController userHash="user-a"><Panel name="b" /></EnsurePreviewController>
            </PreviewControllerProvider>,
        )
        fireEvent.click(await screen.findByRole('button', { name: 'Play a · 1 credit' }))
        await screen.findByRole('dialog', { name: 'Generate a new preview?' })
        fireEvent.click(within(screen.getByRole('dialog')).getByRole('button', { name: 'Cancel' }))
        await waitFor(() => expect(screen.queryByRole('dialog')).not.toBeInTheDocument())

        fireEvent.click(screen.getByRole('button', { name: 'Play b · 1 credit' }))
        await screen.findByRole('dialog', { name: 'Generate a new preview?' })
        expect(screen.getAllByRole('dialog')).toHaveLength(1)
    })

    it('shows the allowance the voice context carried before the account’s own read answers', async () => {
        api.getCredits.mockReturnValue(new Promise(() => {}))
        api.getVoiceContext.mockResolvedValue(voiceContext({ allowance: { previewsLeft: 2, freePreviewsLeft: 0 } }))
        render(<PreviewControllerProvider userHash="user-a"><Panel name="a" /></PreviewControllerProvider>)
        expect(await screen.findByRole('button', { name: 'Play a · 1 credit' })).toBeInTheDocument()
    })

    it('gives a panel used on its own a controller of its own', async () => {
        render(<EnsurePreviewController userHash="user-a"><Panel name="alone" /></EnsurePreviewController>)
        fireEvent.click(screen.getByRole('button', { name: 'Play alone' }))
        await waitFor(() => expect(clipOf('alone')).toHaveAttribute('data-kind', 'render'))
    })
})
