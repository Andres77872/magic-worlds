import { afterEach, describe, expect, it } from 'vitest'
import { Editor, type JSONContent } from '@tiptap/core'
import { Markdown } from '@tiptap/markdown'
import { AiBeat, beatOffset, findBeat, insertAfterBeat, insertBeat, insertHistoryCopy } from './aiBeat'
import { AiSuggestion } from './aiSuggestion'
import { ManuscriptIdentity } from './manuscriptIdentity'
import { manuscriptStarterKit } from '../manuscriptStarterKit'
import { captureDocument } from '../manuscript'
import { documentMarkdown, documentSignature, documentText, isStoryDocument } from '@/shared/storyDocument'

const editors: Editor[] = []
afterEach(() => {
    editors.splice(0).forEach((editor) => editor.destroy())
    document.body.innerHTML = ''
})

const paragraph = (nodeId: string, text: string): JSONContent => ({
    type: 'paragraph',
    attrs: { nodeId },
    content: [{ type: 'text', text }],
})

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

const blocks = (editor: Editor) => captureDocument(editor).content.content!
const beats = (editor: Editor) => blocks(editor).filter((node) => node.type === 'aiBeat')
function atEnd(editor: Editor, prompt = 'La boya choca contra el muro.') {
    editor.commands.setTextSelection(editor.state.doc.content.size - 1)
    expect(insertBeat(editor, prompt)).toBe(true)
    return beats(editor)[0].attrs!.nodeId as string
}
function generateAtEnd(editor: Editor, text: string) {
    editor.commands.aiStartPending(editor.state.doc.content.size)
    return editor.commands.aiInsertGeneration(editor.markdown!.parse(text))
}

// ticket. In the live writer a direction exists before requesting any prose.
// An inserted version is a normal paragraph even after another insertion.
describe('AI Beat in the canonical scene', () => {
    it('preserves a single instruction across insert, author edits, copy, undo and reopen', () => {
        const editor = createEditor([paragraph('opening', 'La boya se acercaba.')])
        const id = atEnd(editor)
        const anchor = findBeat(editor, id)
        const original = beats(editor)[0]
        expect(blocks(editor).map((n) => n.type)).toEqual(['paragraph', 'aiBeat'])
        expect(insertAfterBeat(editor, id, 'Mara saltó al muelle.', 'generation-1')).toBe(true)
        expect(beats(editor)).toHaveLength(1)
        expect(beats(editor)[0].attrs).toMatchObject({ ...original.attrs, generationId: 'generation-1' })
        expect(blocks(editor)[2].attrs).toEqual({ nodeId: expect.any(String) })
        editor.commands.insertContentAt(anchor! + 2, 'Sin apartar los ojos del puerto, ')
        editor.commands.insertContentAt(anchor! + 1, paragraph('author', 'Esta vez, el agua olía a hierro.'))
        const edited = blocks(editor).slice(2)
        const afterEdit = captureDocument(editor)
        expect(insertAfterBeat(editor, id, 'Mara saltó al muelle.', 'generation-1')).toBe(true)
        expect(findBeat(editor, id)).toBe(anchor)
        expect(beats(editor)).toHaveLength(1)
        expect(blocks(editor).slice(3)).toEqual(edited)
        expect(editor.commands.undo()).toBe(true)
        expect(captureDocument(editor)).toEqual(afterEdit)
        expect(editor.commands.redo()).toBe(true)
        const saved = captureDocument(editor)
        expect(isStoryDocument(saved)).toBe(true)
        expect(blocks(createEditor(saved.content.content))).toEqual(blocks(editor))
        expect(documentText(saved)).not.toContain('choca contra')
    })
    it('counts the same UTF-16 prefix as the saved scene, including the wave', () => {
        const line = 'La costa amaneció cubierta de niebla. 🌊'
        const editor = createEditor([paragraph('opening', line)])
        const id = atEnd(editor)
        expect(beatOffset(editor, findBeat(editor, id)!)).toBe(line.length + 2)
    })
    it('inserts after a selection without deleting or substituting it', () => {
        const editor = createEditor([paragraph('opening', 'La boya se acercaba.')])
        editor.commands.setTextSelection({ from: 1, to: 8 })
        expect(insertBeat(editor, 'La boya choca contra el muro.')).toBe(true)
        expect(blocks(editor).map((n) => n.type)).toEqual(['paragraph', 'aiBeat', 'paragraph'])
        expect(blocks(editor)[0].content![0].text).toBe('La boya')
        expect(blocks(editor)[2].content![0].text).toBe(' se acercaba.')
    })
    it('inserts a history copy at the end of the selection and undoes it independently', () => {
        const editor = createEditor([paragraph('opening', 'La boya se acercaba.')])
        editor.commands.setTextSelection({ from: 1, to: 8 })
        const before = captureDocument(editor)
        expect(insertHistoryCopy(editor, 'Mara saltó al muelle.')).toBe(true)
        expect(blocks(editor).map((n) => n.content?.[0]?.text)).toEqual([
            'La boya',
            'Mara saltó al muelle.',
            ' se acercaba.',
        ])
        expect(editor.commands.undo()).toBe(true)
        expect(captureDocument(editor)).toEqual(before)
    })
    it('does nothing if the direction was removed or the scene is locked', () => {
        const editor = createEditor()
        const id = atEnd(editor)
        editor.setEditable(false)
        expect(insertAfterBeat(editor, id, 'La boya se acercaba.')).toBe(false)
        editor.setEditable(true)
        const at = findBeat(editor, id)!
        editor.commands.deleteRange({ from: at, to: at + 1 })
        const text = documentText(captureDocument(editor))
        expect(insertAfterBeat(editor, id, 'La boya se acercaba.')).toBe(false)
        expect(documentText(captureDocument(editor))).toBe(text)
    })
    it('preserves prose edits when an ordinary selection rewrite is accepted', () => {
        const editor = createEditor([paragraph('p1', 'The gate held fast.'), paragraph('p2', 'Night fell.')])
        atEnd(editor)
        const before = beats(editor)
        const from = 1 + 'The gate '.length,
            to = from + 'held fast'.length
        editor.commands.aiStartPending(to, { from, to })
        editor.commands.aiInsertGeneration(editor.markdown!.parse('buckled'), { inline: true })
        editor.commands.aiAccept()
        expect(beats(editor)).toEqual(before)
        expect(documentText(captureDocument(editor))).toContain('The gate buckled.')
    })

    it('keeps a beat saved before the details existed byte-identical on reopen', () => {
        const saved = [
            paragraph('p1', 'The gate held.'),
            { type: 'aiBeat', attrs: { nodeId: 'b1', prompt: 'Older beat' } },
            paragraph('p2', 'It broke.'),
        ]
        const editor = createEditor(saved)
        // Unset optional attributes must not appear as nulls, or every scene
        // with an old beat would turn dirty the moment it opens.
        expect(documentSignature(captureDocument(editor))).toBe(
            documentSignature({ schemaVersion: 1, content: { type: 'doc', content: saved } }),
        )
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
        atEnd(editor, 'stop --> here')
        const body = documentMarkdown(captureDocument(editor))
        expect(body).toContain('<!-- beat: stop —> here -->')
        // The comment can never close early and swallow the chapter.
        expect(body.match(/-->/g)).toHaveLength(1)
        expect(editor.getMarkdown()).toContain('<!-- beat: stop —> here -->')
    })
})
