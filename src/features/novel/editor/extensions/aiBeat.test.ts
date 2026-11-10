import { afterEach, describe, expect, it } from 'vitest'
import { fireEvent } from '@testing-library/react'
import { Editor, type JSONContent } from '@tiptap/core'
import { Markdown } from '@tiptap/markdown'
import { AiBeat, type BeatRecord } from './aiBeat'
import { AiSuggestion } from './aiSuggestion'
import { ManuscriptIdentity } from './manuscriptIdentity'
import { manuscriptStarterKit } from '../manuscriptStarterKit'
import { captureDocument } from '../manuscript'
import { documentMarkdown, documentSignature, documentText, isStoryDocument } from '@/shared/storyDocument'

const editors: Editor[] = []
afterEach(() => { editors.splice(0).forEach((editor) => editor.destroy()); document.body.innerHTML = '' })

const paragraph = (nodeId: string, text: string): JSONContent => ({ type: 'paragraph', attrs: { nodeId }, content: [{ type: 'text', text }] })

function createEditor(content: JSONContent[] = [paragraph('p1', 'The gate held.')], editable = true) {
    const element = document.createElement('div')
    document.body.append(element)
    const editor = new Editor({
        element,
        editable,
        extensions: [manuscriptStarterKit(), Markdown, AiBeat, AiSuggestion.configure({}), ManuscriptIdentity],
        content: { type: 'doc', content },
    })
    editors.push(editor)
    return editor
}

const BEAT: BeatRecord = {
    prompt: 'make the gate fail',
    instruction: 'make the gate fail\n\nWrite two or three paragraphs.',
    length: 'medium',
    target: 'cursor',
    generationId: 'gen-1',
}

function generateAtEnd(editor: Editor, output: string, beat?: BeatRecord) {
    editor.commands.aiStartPending(editor.state.doc.content.size)
    return editor.commands.aiInsertGeneration(editor.markdown!.parse(output), { beat })
}

const beats = (editor: Editor) => (captureDocument(editor).content.content ?? []).filter((node) => node.type === 'aiBeat')

describe('AiBeat in the saved document', () => {
    it('keeps the whole beat that was used — words, exact instruction, length, target, generation — through accept', () => {
        const editor = createEditor()
        generateAtEnd(editor, 'Then it broke.', BEAT)
        editor.commands.aiAccept()

        const saved = captureDocument(editor)
        expect(isStoryDocument(saved)).toBe(true)
        const types = saved.content.content?.map((node) => node.type)
        // The beat leads the prose it produced.
        expect(types).toEqual(['paragraph', 'aiBeat', 'paragraph'])
        const [beat] = beats(editor)
        expect(beat.attrs).toEqual({ ...BEAT, nodeId: expect.any(String) })
        // It is a record for the writer, not manuscript text.
        expect(documentText(saved)).not.toContain('make the gate fail')
    })

    it('keeps a beat saved before the details existed byte-identical on reopen', () => {
        const saved = [paragraph('p1', 'The gate held.'), { type: 'aiBeat', attrs: { nodeId: 'b1', prompt: 'Older beat' } }, paragraph('p2', 'It broke.')]
        const editor = createEditor(saved)
        // Unset optional attributes must not appear as nulls, or every scene
        // with an old beat would turn dirty the moment it opens.
        expect(documentSignature(captureDocument(editor))).toBe(documentSignature({ schemaVersion: 1, content: { type: 'doc', content: saved } }))
    })

    it('records a beat on a selection above the paragraph it reworked', () => {
        const editor = createEditor([paragraph('p1', 'The gate held fast.'), paragraph('p2', 'Night fell.')])
        // "held fast" inside the first paragraph.
        const from = 1 + 'The gate '.length, to = from + 'held fast'.length
        editor.commands.aiStartPending(to, { from, to })
        editor.commands.aiInsertGeneration(editor.markdown!.parse('buckled'), { inline: true, beat: { ...BEAT, target: 'selection' } })
        editor.commands.aiAccept()

        const content = captureDocument(editor).content.content ?? []
        expect(content.map((node) => node.type)).toEqual(['aiBeat', 'paragraph', 'paragraph'])
        expect(content[0].attrs?.target).toBe('selection')
        expect(documentText(captureDocument(editor))).toContain('The gate buckled.')
    })

    it('is taken away with the prose when the beat is declined', () => {
        const editor = createEditor()
        generateAtEnd(editor, 'Then it broke.', BEAT)
        expect(beats(editor)).toHaveLength(0)
        editor.commands.aiReject()
        expect(beats(editor)).toHaveLength(0)
        expect(documentText(captureDocument(editor))).toBe('The gate held.')
    })

    it('is taken away by a regenerate, so only the surviving take leaves a note', () => {
        const editor = createEditor()
        generateAtEnd(editor, 'Then it broke.', BEAT)
        editor.commands.aiRegenerate()
        expect(beats(editor)).toHaveLength(0)
        expect(documentText(captureDocument(editor))).toBe('The gate held.')
    })

    it('adds no note for a command that had no prompt', () => {
        const editor = createEditor()
        generateAtEnd(editor, 'Then it broke.')
        editor.commands.aiAccept()
        expect(beats(editor)).toHaveLength(0)
    })

    it('never turns a beat comment in generated prose into a beat the writer did not ask for', () => {
        const editor = createEditor()
        generateAtEnd(editor, '<!-- beat: the model wrote this -->\n\nThen it broke.')
        editor.commands.aiAccept()
        expect(beats(editor)).toHaveLength(0)
        expect(documentText(captureDocument(editor))).not.toContain('the model wrote this')
        expect(documentText(captureDocument(editor))).toContain('Then it broke.')
    })

    it('projects to markdown one way, the same through the editor and the shared projection', () => {
        const editor = createEditor()
        generateAtEnd(editor, 'Then it broke.', { prompt: 'stop --> here' })
        editor.commands.aiAccept()
        const body = documentMarkdown(captureDocument(editor))
        expect(body).toContain('<!-- beat: stop —> here -->')
        // The comment can never close early and swallow the chapter.
        expect(body.match(/-->/g)).toHaveLength(1)
        expect(editor.getMarkdown()).toContain('<!-- beat: stop —> here -->')
    })
})

describe('AiBeat collapse', () => {
    function acceptedBeat(editable = true) {
        const editor = createEditor()
        generateAtEnd(editor, 'Then it broke.', BEAT)
        editor.commands.aiAccept()
        if (!editable) editor.setEditable(false)
        return editor
    }
    const view = (editor: Editor) => editor.view.dom.querySelector<HTMLElement>('[data-testid="ai-beat"]')!

    it('starts collapsed and expands to show exactly what was sent', () => {
        const editor = acceptedBeat()
        const beat = view(editor)
        const toggle = beat.querySelector<HTMLButtonElement>('[data-testid="ai-beat-toggle"]')!
        const details = beat.querySelector<HTMLElement>('[data-testid="ai-beat-details"]')!
        expect(toggle).toHaveAttribute('aria-expanded', 'false')
        expect(details.hidden).toBe(true)

        fireEvent.click(toggle)

        expect(toggle).toHaveAttribute('aria-expanded', 'true')
        expect(details.hidden).toBe(false)
        expect(beat.querySelector('[data-testid="ai-beat-instruction"]')).toHaveTextContent('Write two or three paragraphs.')
        expect(details).toHaveTextContent('Medium')
    })

    it('is view state: toggling is not an edit, and works on a read-only manuscript', () => {
        const editor = acceptedBeat(false)
        const before = documentSignature(captureDocument(editor))
        fireEvent.click(view(editor).querySelector('[data-testid="ai-beat-toggle"]')!)
        expect(view(editor).getAttribute('data-expanded')).toBe('true')
        expect(documentSignature(captureDocument(editor))).toBe(before)
    })

    it('stays expanded when the node view is rebuilt', () => {
        const editor = acceptedBeat()
        fireEvent.click(view(editor).querySelector('[data-testid="ai-beat-toggle"]')!)
        // Re-setting the same document recreates every node view.
        editor.commands.setContent(captureDocument(editor).content)
        expect(view(editor).getAttribute('data-expanded')).toBe('true')
    })

    it('expands an older beat to its full prompt even with no details to show', () => {
        const editor = createEditor([{ type: 'aiBeat', attrs: { nodeId: 'b1', prompt: 'Older beat' } }, paragraph('p1', 'It broke.')])
        const beat = view(editor)
        expect(beat.querySelector('[data-testid="ai-beat-details"]')).toBeNull()
        fireEvent.click(beat.querySelector('[data-testid="ai-beat-toggle"]')!)
        expect(beat.getAttribute('data-expanded')).toBe('true')
    })
})
