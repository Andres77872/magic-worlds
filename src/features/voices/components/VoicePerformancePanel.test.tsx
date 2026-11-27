import { useState, type ReactNode } from 'react'
import { fireEvent, render, screen, waitFor } from '@testing-library/react'
import { beforeEach, expect, it, vi } from 'vitest'
import type { VoicePerformance } from '@/shared'
import { PERFORMANCE_CAPABILITIES, PRONUNCIATION_FIXTURE } from '../performanceFixtures'
import { playSignature } from '../previewControllerContext'
import type { PanelPreview, PanelPreviewClip } from '../usePreview'
import type { VoicePreviewInput } from '../useVoicePreview'
import { PERFORMANCE_PREVIEW_KEY, VoicePerformancePanel } from './VoicePerformancePanel'

const api = vi.hoisted(() => ({ getVoicePerformanceCapabilities: vi.fn(), listPronunciationDictionaries: vi.fn(), savePronunciationDictionary: vi.fn(), archivePronunciationDictionary: vi.fn() }))
// The panel's view of the page's preview controller.
const preview = vi.hoisted(() => ({ play: vi.fn(), stop: vi.fn(), reset: vi.fn(), refreshAllowance: vi.fn(), previewsLeft: 10, freePreviewsLeft: 3, nextCostsCredit: false,
    loading: false, limitReached: false, problem: null, sampleError: null, usage: null, clip: null as PanelPreviewClip | null }))
const keys = vi.hoisted(() => [] as string[])
vi.mock('@/infrastructure/api', () => ({ apiService: api }))
vi.mock('../usePreview', () => ({ usePreview: (key: string): PanelPreview => { keys.push(key); return preview } }))
vi.mock('../PreviewControllerProvider', () => ({ EnsurePreviewController: ({ children }: { children: ReactNode }) => <>{children}</> }))

beforeEach(() => {
    vi.clearAllMocks()
    preview.clip = null
    keys.length = 0
    api.getVoicePerformanceCapabilities.mockResolvedValue(PERFORMANCE_CAPABILITIES)
    api.listPronunciationDictionaries.mockResolvedValue({ items: [] })
})

function Scene() {
    const [value, setValue] = useState<VoicePerformance | null>(null)
    return <><VoicePerformancePanel voiceKey={`vk_${'a'.repeat(32)}`} language="en" emotion={null} value={value} onChange={setValue} /><output data-testid="saved">{JSON.stringify(value)}</output></>
}

it('keeps selected delivery separate from text and compares against a neutral take', async () => {
    render(<Scene />)
    fireEvent.click(await screen.findByText('Advanced performance'))
    const field = screen.getByRole('textbox', { name: 'Comparison text' }) as HTMLTextAreaElement
    fireEvent.change(field, { target: { value: 'Hi 👩‍🚀 Nora.' } })
    const start = field.value.indexOf('Nora')
    field.setSelectionRange(start, start + 4); fireEvent.select(field)
    fireEvent.click(screen.getByRole('button', { name: 'Apply to selection' }))
    fireEvent.change(screen.getByRole('textbox', { name: 'Voice direction' }), { target: { value: 'quietly reassuring' } })
    fireEvent.click(screen.getByRole('button', { name: 'Preview directed' }))
    expect(keys.every(key => key === PERFORMANCE_PREVIEW_KEY)).toBe(true)
    expect(preview.play).toHaveBeenLastCalledWith(expect.objectContaining({ authoredText: 'Hi 👩‍🚀 Nora.', performance: expect.objectContaining({ direction: 'quietly reassuring', spans: [{ start: 7, end: 11, delivery: 'whisper' }] }) }))
    expect(field.value).toBe('Hi 👩‍🚀 Nora.')
    expect(screen.getByTestId('saved').textContent).not.toContain('spans')
    fireEvent.click(screen.getByRole('button', { name: 'Preview neutral' }))
    expect(preview.play).toHaveBeenLastCalledWith(expect.objectContaining({ performance: expect.objectContaining({ spans: [], events: [], dictionary_refs: [] }) }))
    fireEvent.change(field, { target: { value: 'Nora returned.' } })
    expect(screen.queryByRole('button', { name: 'Remove Whisper' })).not.toBeInTheDocument()
})

it('keeps a pinned version when a dictionary is edited and requires explicit latest selection', async () => {
    api.listPronunciationDictionaries.mockResolvedValue({ items: [PRONUNCIATION_FIXTURE] })
    api.savePronunciationDictionary.mockResolvedValue({ ...PRONUNCIATION_FIXTURE, version_id: `pv_${'d'.repeat(32)}` })
    render(<Scene />)
    fireEvent.click(await screen.findByText('Advanced performance'))
    fireEvent.click(await screen.findByRole('button', { name: 'Use Harbour names' }))
    fireEvent.click(screen.getByRole('button', { name: 'Edit Harbour names' }))
    fireEvent.change(screen.getByRole('textbox', { name: 'Spoken reading 1' }), { target: { value: 'Ay LOR yah' } })
    fireEvent.click(screen.getByRole('button', { name: 'Save new version' }))
    await waitFor(() => expect(api.savePronunciationDictionary).toHaveBeenCalledWith(expect.objectContaining({ expected_version_id: PRONUNCIATION_FIXTURE.version_id }), PRONUNCIATION_FIXTURE.dictionary_id))
    await screen.findByText('Saved version kept')
    expect(screen.getByTestId('saved').textContent).toContain(PRONUNCIATION_FIXTURE.version_id)
    fireEvent.click(screen.getByRole('button', { name: 'Use latest version of Harbour names' }))
    expect(screen.getByTestId('saved').textContent).toContain(`pv_${'d'.repeat(32)}`)
})

it('retains a saved recipe while the feature is disabled', async () => {
    api.getVoicePerformanceCapabilities.mockResolvedValue({ ...PERFORMANCE_CAPABILITIES, available: false })
    render(<VoicePerformancePanel voiceKey={`vk_${'a'.repeat(32)}`} language="en" emotion={null} value={{ version: 1, direction: 'calm', dictionary_refs: [] }} onChange={vi.fn()} />)
    await screen.findByText('Advanced performance is unavailable. Your saved direction and pronunciation versions are kept.')
    expect(api.listPronunciationDictionaries).not.toHaveBeenCalled()
    expect(preview.play).not.toHaveBeenCalled()
})

it('keeps the comparison on screen after a change, and says it was made before the change', async () => {
    const { rerender } = render(<Scene />)
    fireEvent.click(await screen.findByText('Advanced performance'))
    fireEvent.click(screen.getByRole('button', { name: 'Preview neutral' }))
    const asked = preview.play.mock.lastCall![0] as Omit<VoicePreviewInput, 'key'>
    preview.clip = { kind: 'render', src: 'blob:take', volume: 1, language: 'en', textId: 'narration', text: null, signature: playSignature(asked) }
    rerender(<Scene />)
    // The transcript under the clip (the field holds the same line).
    expect(screen.getByText(asked.authoredText!, { selector: 'blockquote' })).toBeInTheDocument()
    expect(screen.queryByTestId('preview-changed')).not.toBeInTheDocument()

    // Another line: the clip and its transcript stay, marked as of the line before.
    fireEvent.change(screen.getByRole('textbox', { name: 'Comparison text' }), { target: { value: 'Nora returned at dusk.' } })
    expect(screen.getByTestId('preview-changed')).toHaveTextContent('Changed since this preview. Play it again to hear the change.')
    expect(screen.getByText(asked.authoredText!, { selector: 'blockquote' })).toBeInTheDocument()
    expect(preview.reset).not.toHaveBeenCalled()
})
