import { Node, type Editor } from '@tiptap/core'
import { Fragment, Slice } from '@tiptap/pm/model'
import { closeHistory } from '@tiptap/pm/history'
import { TextSelection } from '@tiptap/pm/state'
import { ReactNodeViewRenderer } from '@tiptap/react'
import {
    BEAT_OPTIONAL_ATTRIBUTES,
    BEAT_TEXT_MAX,
    beatComment,
    identifyDocument,
    isStoryDocument,
    nodeText,
} from '@/shared/storyDocument'
import { generateUUID } from '@/utils/uuid'
import { BeatComposer } from '../components/BeatComposer'

export const AiBeat = Node.create({
    name: 'aiBeat',
    group: 'block',
    atom: true,
    selectable: false,
    draggable: false,
    addAttributes() {
        return {
            prompt: { default: '', rendered: false },
            ...Object.fromEntries(BEAT_OPTIONAL_ATTRIBUTES.map((key) => [key, { default: null, rendered: false }])),
        }
    },
    // Directions live in the canonical manuscript, outside its prose projection.
    // A clipboard paste from arbitrary HTML must never create a command.
    renderHTML: () => ['div', { 'data-writing-direction': '', contenteditable: 'false' }],
    renderText: () => '',
    renderMarkdown: (node) => beatComment(String(node.attrs?.prompt ?? '')),
    addNodeView() {
        return ReactNodeViewRenderer(BeatComposer, {
            stopEvent: () => true,
            ignoreMutation: () => true,
        })
    },
})

export function findBeat(editor: Editor, id: string) {
    let at: number | undefined
    editor.state.doc.descendants((node, pos) => {
        if (node.type.name === 'aiBeat' && node.attrs.nodeId === id) at = pos
        return at === undefined
    })
    return at
}

/** A beat is inserted at the caret. Never use an existing selection as its
 * replacement range. Selection rewrites have a separate explicit action. */
export function insertBeat(editor: Editor, prompt = '', slash?: { from: number; to: number }) {
    if (!editor.isEditable || editor.isDestroyed || prompt.length > BEAT_TEXT_MAX) return false
    const nodeId = generateUUID()
    const { state } = editor
    const tr = state.tr
    if (slash) tr.delete(slash.from, slash.to)
    else if (!state.selection.empty) tr.setSelection(TextSelection.near(state.doc.resolve(state.selection.to)))
    const beat = state.schema.nodes.aiBeat.create({ nodeId, prompt, length: 'medium' })
    tr.replaceSelectionWith(beat, false)
    if (!tr.docChanged) return false
    editor.view.dispatch(closeHistory(tr).scrollIntoView())
    requestAnimationFrame(() => {
        if (editor.isDestroyed) return
        const target = editor.view.dom.querySelector<HTMLElement>(`[data-direction-id="${nodeId}"]`)
        const input = target?.querySelector('textarea')
        input?.focus({ preventScroll: true })
        target?.scrollIntoView({ block: 'nearest' })
    })
    return true
}

/** Canonical plain text joins blocks with two LF even for an empty atom.
 * Measuring the prefix here also preserves UTF-16 positions after emoji. */
export function beatOffset(editor: Editor, pos: number) {
    const doc = editor.state.doc
    const $at = doc.resolve(pos)
    if (!$at.depth) {
        if (pos === 0) return 0
        return nodeText(doc.cut(0, pos).toJSON()).length + 2
    }
    // Older manuscripts may have an instruction under a quote or list.
    const token = generateUUID()
    const paragraph = editor.schema.nodes.paragraph.create(null, editor.schema.text(token))
    const withMarker = editor.state.tr.replaceWith(pos, pos + 1, paragraph).doc
    const marked = nodeText(withMarker.toJSON())
    return marked.replace(token, '') === nodeText(doc.toJSON()) ? marked.indexOf(token) : -1
}

export function focusBelow(editor: Editor, id: string, newLine = false) {
    if (editor.isDestroyed || !editor.isEditable) return
    const at = findBeat(editor, id)
    if (at === undefined) return
    const pos = at + 1
    const tr = editor.state.tr
    const next = tr.doc.nodeAt(pos)
    if (!next?.isTextblock || (newLine && next.content.size > 0)) {
        closeHistory(tr).insert(pos, editor.schema.nodes.paragraph.create({ nodeId: generateUUID() }))
    }
    tr.setSelection(TextSelection.create(tr.doc, pos + 1))
    editor.view.dispatch(tr.scrollIntoView())
    editor.view.focus()
}

/** Only one insert, after the instruction, regardless of the number or contents
 * of any earlier generations. There is no saved range or marker on the prose. */
export function insertAfterBeat(editor: Editor, id: string, output: string, generationId?: string) {
    const pos = findBeat(editor, id)
    if (pos === undefined || !editor.isEditable || !output.trim()) return false
    const node = editor.state.doc.nodeAt(pos)
    if (!node || node.type.name !== 'aiBeat') return false
    const tr = editor.state.tr
    if (generationId) tr.setNodeMarkup(pos, undefined, { ...node.attrs, generationId, target: 'cursor' })
    const passage = proseBlocks(editor, output)
    tr.insert(pos + node.nodeSize, passage)
    if (!tr.docChanged || !isStoryDocument(identifyDocument(tr.doc.toJSON()))) return false
    const end = pos + node.nodeSize + passage.size
    tr.setSelection(TextSelection.near(tr.doc.resolve(end), -1))
    editor.view.dispatch(closeHistory(tr))
    editor.view.dispatch(closeHistory(editor.state.tr).setMeta('addToHistory', false))
    return true
}

/** A history copy has no replacement target. Even with selected text the
 * original stays intact, with the copy inserted at the end of the selection. */
export function insertHistoryCopy(editor: Editor, text: string) {
    if (editor.isDestroyed || !editor.isEditable || !text.trim()) return false
    const { tr, selection } = editor.state
    tr.setSelection(TextSelection.near(tr.doc.resolve(selection.to), -1))
    tr.replaceSelection(new Slice(proseBlocks(editor, text), 0, 0))
    if (!tr.docChanged || !isStoryDocument(identifyDocument(tr.doc.toJSON()))) return false
    editor.view.dispatch(closeHistory(tr).scrollIntoView())
    editor.view.dispatch(closeHistory(editor.state.tr).setMeta('addToHistory', false))
    return true
}

/** Construct only narrative text and hard breaks. Neither raw HTML nor copied
 * direction syntax in a returned passage is interpreted as an editor command. */
export function proseBlocks(editor: Editor, text: string) {
    const { schema } = editor
    return Fragment.fromArray(
        text
            .replace(/\r\n?/g, '\n')
            .split('\n\n')
            .map((paragraph) => {
                const lines = paragraph.split('\n')
                return schema.nodes.paragraph.create(
                    { nodeId: generateUUID() },
                    lines.flatMap((line, i) => [
                        ...(i ? [schema.nodes.hardBreak.create()] : []),
                        ...(line ? [schema.text(line)] : []),
                    ]),
                )
            }),
    )
}
