import { setTestFeatureFlags } from '@/shared/hooks/testing/featureFlagTestUtils'
import { fireEvent, render, screen, waitFor } from '@testing-library/react'
import { afterEach, describe, expect, it, vi } from 'vitest'
import { formatApiTime } from '@/utils/time'
import { I18nextProvider } from 'react-i18next'
import { i18n } from '@/app/i18n'
import type { ChatImageGeneration } from '../../../shared'
import type { ChatTurnImagesView } from '../hooks/useChatImages'
import { ChatTurn } from './ChatTurn'

// Pass-through spy: ChatTurn calls formatApiTime during render, so its call
// count doubles as a render counter for the memoization test below.
vi.mock('@/utils/time', async (importOriginal) => {
    const actual = await importOriginal<typeof import('@/utils/time')>()
    return { ...actual, formatApiTime: vi.fn(actual.formatApiTime) }
})

vi.mock('../../../infrastructure/api/useAuthenticatedMediaUrl', () => ({
  useAuthenticatedMediaUrl: (url?: string | null) => ({ src: url ?? undefined, loading: false, error: null }),
}))

const PRIVATE_SENTINEL = 'https://fal.media.example/private.png?signature=secret'
const originalClipboard = navigator.clipboard

function imagesView(generations: ChatImageGeneration[], extra: Partial<ChatTurnImagesView> = {}): ChatTurnImagesView {
  return { messageId: 101, generations, selectedJobId: generations[generations.length - 1]?.job_id ?? null, scheduled: false, stalled: false, ...extra }
}

const baseProps = {
  onForwardOptionClick: vi.fn(),
  onRegenerateClick: vi.fn(),
  onDeleteClick: vi.fn(),
  onEditClick: vi.fn(),
}

describe('ChatTurn generated image rendering', () => {
  afterEach(() => {
    Object.defineProperty(navigator, 'clipboard', {
      configurable: true,
      value: originalClipboard,
    })
  })

  it('copies only the stored raw message content', async () => {
    const writeText = vi.fn().mockResolvedValue(undefined)
    const rawContent = `Lyra: **The door listens.**

Choose carefully.`
    Object.defineProperty(navigator, 'clipboard', {
      configurable: true,
      value: { writeText },
    })

    render(
      <ChatTurn
        {...baseProps}
        showForwardOptions
        turn={{
          id: 'ai-copy',
          type: 'ai',
          content: rawContent,
          timestamp: new Date().toISOString(),
          forwardOptions: [
            { label: 'Open the door', message: 'Open the door now.' },
            { label: 'Step back', message: 'Step away from the door.' },
          ],
          assistantMessageId: 101,
        }}
        images={imagesView([{ job_id: 'img-1', status: 'completed', assets: [{ asset_id: 'asset-1', url: '/generated-images/img-1.png', content_type: 'image/png' }] }])}
      />,
    )

    fireEvent.click(screen.getByRole('button', { name: 'Copy message' }))

    await waitFor(() => expect(writeText).toHaveBeenCalledWith(rawContent))
    expect(writeText).toHaveBeenCalledTimes(1)
    expect(screen.getByRole('button', { name: 'Message copied' })).toBeInTheDocument()
  })

  it('copies and edits localized readable segments without exposing JSON or changing an untouched reply', async () => {
    const writeText = vi.fn().mockResolvedValue(undefined)
    const onEditClick = vi.fn()
    Object.defineProperty(navigator, 'clipboard', { configurable: true, value: { writeText } })
    const localized = i18n.cloneInstance({ lng: 'es' })
    const segments = [{ kind: 'narrator' as const, content: 'Uno.\n\nDos.' },
      { kind: 'thought' as const, speaker_id: 'lyra', speaker_name: 'Lyra', content: '**Otra vez.**' }]
    const expected = 'Uno.\n\nDos.\n\nLyra piensa: **Otra vez.**'
    render(<I18nextProvider i18n={localized}><ChatTurn {...baseProps} onEditClick={onEditClick}
      turn={{ id: 'localized', type: 'ai', timestamp: '', content: JSON.stringify({ segments }), segments }}
    /></I18nextProvider>)
    fireEvent.click(screen.getByRole('button', { name: localized.t('common.copyMessage') }))
    await waitFor(() => expect(writeText).toHaveBeenCalledWith(expected))
    fireEvent.click(screen.getByRole('button', { name: localized.t('interaction.actions.editMessage') }))
    const editor = screen.getByRole('textbox')
    expect(editor).toHaveValue(expected)
    fireEvent.click(screen.getByRole('button', { name: localized.t('common.save') }))
    expect(screen.queryByRole('textbox')).toBeNull()
    expect(onEditClick).not.toHaveBeenCalled()
    expect(document.body).not.toHaveTextContent('"segments"')
  })

  it('keeps the editor open for IME and returns focus to the same turn after cancel or save', async () => {
    const onEditClick = vi.fn()
    render(<ChatTurn {...baseProps} onEditClick={onEditClick}
      turn={{ id: 'edited', type: 'user', timestamp: '', content: 'Hello Lyra' }}
    />)
    const edit = () => screen.getByRole('button', { name: 'Edit message' })
    expect(screen.getByRole('article', { name: 'You' })).toHaveTextContent('Hello Lyra')
    fireEvent.click(edit())
    const editor = screen.getByRole('textbox', { name: 'Edit message' })
    expect(editor).toHaveFocus()
    fireEvent.change(editor, { target: { value: 'Where is my sister?' } })
    fireEvent.keyDown(editor, { key: 'Escape', isComposing: true })
    fireEvent.keyDown(editor, { key: 'Enter', ctrlKey: true, keyCode: 229 })
    expect(editor).toHaveFocus()
    fireEvent.keyDown(editor, { key: 'Escape' })
    await waitFor(() => expect(edit()).toHaveFocus())
    expect(onEditClick).not.toHaveBeenCalled()
    fireEvent.click(edit())
    const reopened = screen.getByRole('textbox')
    expect(reopened).toHaveValue('Hello Lyra')
    fireEvent.change(reopened, { target: { value: 'Where is my sister?' } })
    fireEvent.keyDown(reopened, { key: 'Enter', ctrlKey: true })
    await waitFor(() => expect(edit()).toHaveFocus())
    expect(onEditClick).toHaveBeenCalledExactlyOnceWith('edited', 'Where is my sister?')
  })

  it('keeps copy available when only mutating actions are disabled', async () => {
    const writeText = vi.fn().mockResolvedValue(undefined)
    Object.defineProperty(navigator, 'clipboard', {
      configurable: true,
      value: { writeText },
    })

    render(
      <ChatTurn
        {...baseProps}
        actionsDisabled
        turn={{
          id: 'user-copy',
          type: 'user',
          content: 'I keep my hand on the latch.',
          timestamp: new Date().toISOString(),
        }}
      />,
    )

    fireEvent.click(screen.getByRole('button', { name: 'Copy message' }))

    await waitFor(() => expect(writeText).toHaveBeenCalledWith('I keep my hand on the latch.'))
    expect(screen.queryByRole('button', { name: 'Edit message' })).not.toBeInTheDocument()
    expect(screen.queryByRole('button', { name: 'Delete message' })).not.toBeInTheDocument()
  })

  it('renders structured narrator, speech, and thought segments', () => {
    render(
      <ChatTurn
        {...baseProps}
        turn={{
          id: 'ai-structured',
          type: 'ai',
          content: 'Lyra: The door listens.',
          timestamp: new Date().toISOString(),
          segments: [
            { kind: 'narrator', content: 'The lantern gutters.' },
            { kind: 'speech', speaker_id: 'lyra', speaker_name: 'Lyra', content: 'The door listens.' },
            { kind: 'thought', speaker_id: 'morrow', speaker_name: 'Morrow', content: 'It remembers my hands.' },
          ],
        }}
      />,
    )

    expect(screen.getByText('The lantern gutters.')).toBeInTheDocument()
    expect(screen.getByText('Lyra')).toBeInTheDocument()
    expect(screen.getByText('The door listens.')).toBeInTheDocument()
    expect(screen.getByText('Morrow thinks')).toBeInTheDocument()
    expect(screen.getByText('It remembers my hands.')).toBeInTheDocument()
  })

  it('paints a live "is speaking" status and portrait for a streaming segment', () => {
    render(
      <ChatTurn
        {...baseProps}
        aiLabel="Game Master"
        turn={{
          id: 'ai-streaming',
          type: 'ai',
          content: 'Aria: Who',
          timestamp: new Date().toISOString(),
          isStreaming: true,
          narratorIdentity: { name: 'Game Master', image_url: null, kind: 'narrator' },
          segments: [
            { kind: 'speech', speaker_id: 'aria', speaker_name: 'Aria', image_url: '/portraits/aria.png', streaming: true, content: 'Who' },
          ],
        }}
      />,
    )

    expect(screen.getByText('Aria is speaking…')).toBeInTheDocument()
    const portrait = screen.getByRole('img', { name: 'Aria' })
    expect(portrait).toHaveAttribute('src', '/portraits/aria.png')
  })

  it('shows the narrator name in the eyebrow when narratorIdentity is set', () => {
    render(
      <ChatTurn
        {...baseProps}
        aiLabel="Game Master"
        turn={{
          id: 'ai-narrator',
          type: 'ai',
          content: 'The hall falls silent.',
          timestamp: new Date().toISOString(),
          isStreaming: true,
          narratorIdentity: { name: 'Game Master', image_url: null, kind: 'narrator' },
          segments: [{ kind: 'narrator', content: 'The hall falls silent.', streaming: true }],
        }}
      />,
    )

    expect(screen.getByText('Game Master is writing…')).toBeInTheDocument()
  })

  it('renders pending image state under assistant narrative', () => {
    render(
      <ChatTurn
        {...baseProps}
        turn={{ id: 'ai-1', type: 'ai', content: 'The gate opens.', timestamp: new Date().toISOString(), assistantMessageId: 101 }}
        images={imagesView([{ job_id: 'img-1', status: 'in_progress', assets: [] }])}
      />,
    )

    expect(screen.getByText('The gate opens.')).toBeInTheDocument()
    expect(screen.getByRole('status')).toHaveTextContent('Generating image…')
  })

  it('renders completed mirrored asset and not provider sentinel URLs', () => {
    render(
      <ChatTurn
        {...baseProps}
        turn={{
          id: 'ai-1',
          type: 'ai',
          content: 'The gate opens.',
          timestamp: new Date().toISOString(),
          assistantMessageId: 101,
        }}
        images={imagesView([{ job_id: 'img-1', status: 'completed', assets: [
          { asset_id: 'asset-private', url: PRIVATE_SENTINEL, content_type: 'image/png' },
          { asset_id: 'asset-1', url: '/generated-images/img-1.png', content_type: 'image/png' },
        ] }])}
      />,
    )

    const image = screen.getByRole('img', { name: /generated scene/i })
    expect(image).toHaveAttribute('src', '/generated-images/img-1.png')
    expect(document.body).not.toHaveTextContent(PRIVATE_SENTINEL)
  })

  it('renders sanitized failed image feedback', () => {
    render(
      <ChatTurn
        {...baseProps}
        turn={{
          id: 'ai-1',
          type: 'ai',
          content: 'The gate opens.',
          timestamp: new Date().toISOString(),
          assistantMessageId: 101,
        }}
        images={imagesView([{ job_id: 'img-1', status: 'failed', assets: [], error: { category: 'provider_completion', detail: 'Image generation failed.' } }])}
      />,
    )

    expect(screen.getByText(/image generation failed/i)).toBeInTheDocument()
    expect(screen.getByText('The gate opens.')).toBeInTheDocument()
  })
})

describe('ChatTurn memoization', () => {
  it('bails out of re-renders while its props are unchanged (streaming siblings)', () => {
    const turn = {
      id: 'ai-memo',
      type: 'ai' as const,
      content: 'The gate holds.',
      timestamp: '2026-06-04T00:00:00',
    }
    const { rerender } = render(<ChatTurn {...baseProps} turn={turn} />)

    // Unchanged props (same turn identity) — memo must skip the render.
    vi.mocked(formatApiTime).mockClear()
    rerender(<ChatTurn {...baseProps} turn={turn} />)
    expect(formatApiTime).not.toHaveBeenCalled()

    // A mutated turn (new identity) still re-renders.
    rerender(<ChatTurn {...baseProps} turn={{ ...turn, content: 'The gate breaks.' }} />)
    expect(formatApiTime).toHaveBeenCalled()
    expect(screen.getByText('The gate breaks.')).toBeInTheDocument()
  })
})


it('hides playback for stored narration with voices disabled and calls enabled', () => {
    setTestFeatureFlags({ voices: false })
    setTestFeatureFlags({ calls: true })
    try {
        render(<ChatTurn {...baseProps} turn={{ id: 'narrated', type: 'ai', content: 'A readable reply.',
            timestamp: '2026-10-15T00:00:00Z', ttsStatus: 'completed', ttsUrl: '/tts/assets/stored.mp3',
            assistantMessageId: 1, turnId: 'turn-1' }} onRequestNarration={vi.fn()} />)
        expect(screen.getByText('A readable reply.')).toBeInTheDocument()
        expect(screen.queryByRole('button', { name: /narrat/i })).not.toBeInTheDocument()
        expect(document.querySelector('audio')).toBeNull()
    } finally { vi.unstubAllEnvs() }
})
