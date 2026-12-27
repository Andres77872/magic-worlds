import { act, fireEvent, render, screen, waitFor } from '@testing-library/react'
import { createRef, useState } from 'react'
import { afterAll, beforeAll, expect, it, vi } from 'vitest'
import { EditorView } from '@tiptap/pm/view'
import type { Editor } from '@tiptap/core'
import { documentText } from '@/shared/storyDocument'
import { manuscript, storyGeneration } from '@/test/fixtures/story'
import { NovelEditor } from '../NovelEditor'
import { insertBeat } from '../extensions/aiBeat'
import { WritingContext } from '../WritingContext'
import type { WritingSession, NovelEditorHandle } from '../types'

vi.mock('@/app/hooks', () => ({ useFloatingWindows: () => ({ openWindow: vi.fn() }) }))

// Component tests only. Real TipTap, the same scene operations observed in
// ticket. The in-process draft and generation callbacks do not contact the API.
const originalElementFromPoint = document.elementFromPoint
const originalScroll = Object.getOwnPropertyDescriptor(Element.prototype, 'scrollIntoView')
beforeAll(() => {
    // jsdom has no scrolling. Positions and focus are checked in the browser.
    Object.defineProperty(Element.prototype, 'scrollIntoView', { value: vi.fn(), configurable: true })
    document.elementFromPoint = vi.fn(() => document.body)
    vi.spyOn(EditorView.prototype, 'coordsAtPos').mockReturnValue({ left: 40, right: 42, top: 80, bottom: 98 })
})
afterAll(() => {
    if (originalScroll) Object.defineProperty(Element.prototype, 'scrollIntoView', originalScroll)
    else Reflect.deleteProperty(Element.prototype, 'scrollIntoView')
    document.elementFromPoint = originalElementFromPoint
    vi.restoreAllMocks()
})
const before = 'La boya se acercaba.'
const prompt = 'Mara cubre la linterna. Alguien contesta desde la orilla.'
const phrase = 'Mara saltó al muelle.'
const first = manuscript(before, 'opening')
const response = storyGeneration({
    command: 'custom',
    instruction: prompt + '\n\nWrite one paragraph.',
    output: phrase,
})
function setup(plannedBeats?: string[]) {
    const ref = createRef<NovelEditorHandle>()
    const flush = vi.fn(async () => true)
    const acceptGeneration = vi.fn(async () => true)
    const generate = vi.fn<WritingSession['generate']>(async () => response)
    const discard = vi.fn(async () => {})
    const openHistory = vi.fn<WritingSession['openHistory']>()
    const revision = vi.fn(async () => 1)
    function Writer({ online = true, readOnly = false }: { online?: boolean; readOnly?: boolean }) {
        const [document, setDocument] = useState(first)
        const [working, setWorking] = useState<string | null>(null)
        const session: WritingSession = {
            story: { id: response.storyId },
            studio: { readOnly, workspace: { isCurrent: () => true } },
            draft: {
                document,
                online,
                sceneId: response.sceneId,
                getRevision: () => 1,
                flush,
                getSettledSceneRevision: revision,
                acceptGeneration,
            },
            plannedBeats,
            working,
            setWorking,
            generate,
            discard,
            accepted: vi.fn(),
            rejected: vi.fn(),
            openHistory,
            openCodex: vi.fn(),
            insertBeat,
        }
        return (
            <WritingContext.Provider value={session}>
                <NovelEditor
                    ref={ref}
                    heading={<h1>La boya</h1>}
                    readOnly={readOnly}
                    initialDocument={first}
                    aiDisabled={!online}
                    codexEntries={[]}
                    onDocumentChange={setDocument}
                    onRequestSaveFlush={flush}
                    onInsertDirection={insertBeat}
                    onGenerate={generate}
                    onAcceptGeneration={vi.fn()}
                    onDiscardGeneration={discard}
                    onCritiqueResult={vi.fn()}
                />
            </WritingContext.Provider>
        )
    }
    const view = render(<Writer />)
    const open = async () => {
        const prose = await screen.findByRole('textbox', { name: 'Scene manuscript' })
        fireEvent.keyDown(prose, { key: 'End', ctrlKey: true })
        fireEvent.keyDown(prose, { key: 'Enter', code: 'Enter', keyCode: 13, ctrlKey: true })
        const field = await screen.findByRole('textbox', { name: 'Beat instruction' })
        await waitFor(() => expect(field).toHaveFocus())
        fireEvent.change(field, { target: { value: prompt } })
        return field
    }
    const session = (online: boolean, readOnly = false) => view.rerender(<Writer online={online} readOnly={readOnly} />)
    return { open, session, ref, generate, acceptGeneration, discard, openHistory, revision, flush }
}
const button = (name: string | RegExp) => screen.getByRole('button', { name })
const content = (ref: ReturnType<typeof setup>['ref']) => ref.current!.getDocument()!
const field = () => screen.getByRole('textbox', { name: 'Beat instruction' })
it('keeps one live field from Ctrl+Enter through accepting and generating again', async () => {
    const { open, generate, acceptGeneration, ref } = setup()
    const original = await open()
    expect(field()).toBe(original)
    expect(documentText(content(ref))).not.toContain(prompt)
    fireEvent.click(button(/Beat options/))
    fireEvent.click(await screen.findByRole('button', { name: 'One paragraph' }))
    fireEvent.click(button('Generate'))
    await screen.findByRole('button', { name: 'Insert' })
    expect(generate).toHaveBeenCalledExactlyOnceWith(
        expect.objectContaining({ prompt, command: 'custom', instruction: response.instruction }),
        expect.anything(),
    )
    expect(field()).toBe(original)
    expect(documentText(content(ref))).not.toContain(phrase)
    fireEvent.click(button('Insert'))
    await waitFor(() => expect(acceptGeneration).toHaveBeenCalledExactlyOnceWith(response.id))
    expect(field()).toBe(original)
    expect(button('Regenerate')).toBeEnabled()
    const accepted = content(ref)
    expect(documentText(accepted)).toContain(phrase)
    expect(accepted.content.content!.filter((n) => n.type === 'aiBeat')).toHaveLength(1)
    fireEvent.click(button('Regenerate'))
    await screen.findByRole('button', { name: 'Insert' })
    expect(field()).toBe(original)
    expect(content(ref)).toEqual(accepted)
    fireEvent.click(button('Dismiss suggestion'))
    expect(content(ref)).toEqual(accepted)
})
it('shows a saved generation without writing or applying it again', async () => {
    const { open, openHistory, ref, acceptGeneration, generate, discard } = setup()
    const original = await open()
    const initial = content(ref)
    fireEvent.click(button('Generation history'))
    const target = openHistory.mock.calls[0][0]!
    act(() => target.insert({ ...response, status: 'accepted' }))
    expect(content(ref)).toEqual(initial)
    fireEvent.click(button('Close preview'))
    expect(field()).toBe(original)
    expect(content(ref)).toEqual(initial)
    act(() => target.insert({ ...response, status: 'accepted' }))
    fireEvent.click(button('Insert a copy'))
    await waitFor(() => expect(documentText(content(ref))).toContain(phrase))
    expect(field()).toBe(original)
    expect(generate).not.toHaveBeenCalled()
    expect(acceptGeneration).not.toHaveBeenCalled()
    expect(discard).not.toHaveBeenCalled()
})
it('keeps author edits and asks for an explicit copy after the scene revision advances', async () => {
    const { open, revision, acceptGeneration, ref } = setup()
    await open()
    fireEvent.click(button('Generate'))
    await screen.findByRole('button', { name: 'Insert' })
    const manuscript = content(ref)
    revision.mockResolvedValue(2)
    fireEvent.click(button('Insert'))
    expect(await screen.findByRole('button', { name: 'Insert a copy' })).toBeEnabled()
    expect(content(ref)).toEqual(manuscript)
    expect(acceptGeneration).not.toHaveBeenCalled()
})
it('retains the instruction offline and prevents requesting prose from either control', async () => {
    const { open, session, generate } = setup()
    await open()
    session(false)
    expect(field()).toHaveValue(prompt)
    expect(button('Generate')).toBeDisabled()
    fireEvent.keyDown(field(), { key: 'Enter', ctrlKey: true })
    expect(generate).not.toHaveBeenCalled()
    session(true)
    expect(field()).toHaveValue(prompt)
    expect(button('Generate')).toBeEnabled()
})
it('does not duplicate the beat, open Find or lose text from keystrokes inside it', async () => {
    const { open, ref, generate } = setup()
    const original = await open()
    fireEvent.keyDown(button(/Beat options/), { key: 'Enter', ctrlKey: true })
    fireEvent.keyDown(field(), { key: 'f', ctrlKey: true })
    expect(screen.queryByTestId('find-input')).toBeNull()
    expect(field()).toBe(original)
    expect(field()).toHaveValue(prompt)
    expect(content(ref).content.content!.filter((node) => node.type === 'aiBeat')).toHaveLength(1)
    expect(generate).not.toHaveBeenCalled()
})
it('lets the author collapse, reopen, write below and remove only the instruction', async () => {
    const { open, ref } = setup()
    await open()
    const initial = content(ref)
    fireEvent.keyDown(field(), { key: 'Escape' })
    expect(screen.queryByRole('textbox', { name: 'Beat instruction' })).toBeNull()
    expect(content(ref)).toEqual(initial)
    fireEvent.click(button('Expand beat'))
    expect(field()).toHaveValue(prompt)
    fireEvent.click(button(/Beat options/))
    fireEvent.click(await screen.findByRole('button', { name: 'Write below' }))
    act(() => {
        ref.current!.insertText!(phrase)
    })
    const values = () => content(ref).content.content!.filter((node) => node.type === 'paragraph')
    const paragraphs = values()
    expect(documentText(content(ref))).toContain(before)
    expect(documentText(content(ref))).toContain(phrase)
    fireEvent.click(button(/Beat options/))
    fireEvent.click(await screen.findByRole('button', { name: 'Remove beat' }))
    expect(values()).toEqual(paragraphs)
    expect(screen.queryByRole('textbox', { name: 'Beat instruction' })).toBeNull()
})

it('copies a planned step into the current direction without changing the plan or the prose', async () => {
    const step = 'Desde la orilla responden dos destellos.'
    const plan = [step]
    const { open, ref, generate } = setup(plan)
    const original = await open()
    const proseBefore = documentText(content(ref))
    fireEvent.click(button(/Beat options/))
    fireEvent.click(await screen.findByRole('button', { name: /Desde la orilla responden dos destellos/ }))
    expect(field()).toBe(original)
    expect(field()).toHaveValue(prompt + '\n' + step)
    expect(plan).toEqual([step])
    expect(documentText(content(ref))).toBe(proseBefore)
    expect(generate).not.toHaveBeenCalled()
})
it('creates a writing line only when the author clicks below the final beat', async () => {
    const { ref, generate } = setup()
    const prose = await screen.findByRole('textbox', { name: 'Scene manuscript' })
    const editor = ref.current!.getInstanceToken() as Editor
    act(() => {
        editor.commands.setTextSelection(editor.state.doc.content.size - 1)
    })
    fireEvent.keyDown(prose, { key: 'Enter', code: 'Enter', keyCode: 13, ctrlKey: true })
    await screen.findByRole('textbox', { name: 'Beat instruction' })
    expect(button('Continue')).toBeEnabled()
    expect(content(ref).content.content!.map((n) => n.type)).toEqual(['paragraph', 'aiBeat'])
    // ticket in Brave at 1360 × 850. Click below the last block, in blank paper.
    vi.spyOn(prose, 'getBoundingClientRect').mockReturnValue(new DOMRect(360, 280, 704, 255))
    vi.spyOn(prose.lastElementChild!, 'getBoundingClientRect').mockReturnValue(new DOMRect(360, 470, 704, 54))
    fireEvent.mouseDown(screen.getByTestId('novel-editor'), { clientX: 383, clientY: 560, button: 0 })
    expect(prose).toHaveFocus()
    act(() => {
        editor.commands.insertContent('Después, silencio.')
    })
    expect(content(ref).content.content!.map((n) => n.type)).toEqual(['paragraph', 'aiBeat', 'paragraph'])
    expect(documentText(content(ref))).toContain('Después, silencio.')
    expect(generate).not.toHaveBeenCalled()
})
