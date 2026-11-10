/**
 * AiBeat — the record of a beat, kept in the manuscript where it was used.
 *
 * A beat is a prompt AND its prose. Keeping only the prose throws half of it
 * away the moment the text is accepted: the instruction that produced the
 * paragraph then exists nowhere the writer can reach. So the instruction lands
 * in the document as its own block, immediately above the prose it asked for
 * (above the paragraph, for a beat on a selection), and it survives accept
 * exactly as the prose does.
 *
 * The block keeps what was used, not only what was typed: the writer's words,
 * the exact instruction the model received (the length sentence included), the
 * length, whether it continued from the cursor or reworked a selection, and the
 * generation it produced. Collapsed it is one quiet line; expanded it shows all
 * of that. Whether it is expanded is view state — toggling it is not an edit.
 *
 * It is part of the generated run, so declining or regenerating takes it away
 * with the text — a beat that did not happen leaves no record.
 *
 * Canonical storage is the scene's TipTap JSON (see `@/shared/storyDocument`).
 * Markdown is a one-way projection, so this node renders to markdown but is
 * never parsed from it: generated prose is markdown, and a model that writes
 * `<!-- beat: … -->` must not be able to put words in the writer's mouth.
 */

import { Node, mergeAttributes } from '@tiptap/core'
import { beatComment, BEAT_LENGTHS, BEAT_TARGETS } from '@/shared/storyDocument'
import type { BeatLength } from '../types'

export const AI_BEAT_NODE_NAME = 'aiBeat'

export type BeatTarget = (typeof BEAT_TARGETS)[number]

/** What a beat block records. Everything but `prompt` is absent on older beats. */
export interface BeatRecord {
    /** The writer's own words. */
    prompt: string
    /** The instruction exactly as the model received it. */
    instruction?: string
    length?: BeatLength
    target?: BeatTarget
    /** The saved generation this beat produced. */
    generationId?: string
}

export interface AiBeatLabels {
    /** The block's own label, e.g. "Beat". */
    beat: string
    /** Accessible name for the remove control, e.g. "Remove this beat note". */
    remove: string
    /** Accessible names for the disclosure. */
    expand: string
    collapse: string
    /** Detail rows. */
    length: string
    lengths: Record<BeatLength, string>
    target: string
    targets: Record<BeatTarget, string>
    sent: string
}

export interface AiBeatOptions {
    /** Read live so a language change reaches nodes already on screen. */
    getLabels: () => AiBeatLabels
}

export interface AiBeatStorage {
    /** nodeIds of the beats the writer has expanded in this editor. */
    expanded: Set<string>
}

declare module '@tiptap/core' {
    interface Storage {
        aiBeat: AiBeatStorage
    }
}

const DEFAULT_LABELS: AiBeatLabels = {
    beat: 'Beat',
    remove: 'Remove',
    expand: 'Show beat details',
    collapse: 'Hide beat details',
    length: 'Length',
    lengths: { short: 'Short', medium: 'Medium', long: 'Long' },
    target: 'Applied to',
    targets: { cursor: 'The cursor', selection: 'A selection' },
    sent: 'Sent to the AI',
}

/** Build the node's attributes from a record, dropping what it does not carry. */
export function beatAttributes(record: BeatRecord): Record<string, string> {
    const attrs: Record<string, string> = { prompt: record.prompt }
    if (record.instruction) attrs.instruction = record.instruction
    if (record.length && (BEAT_LENGTHS as readonly string[]).includes(record.length)) attrs.length = record.length
    if (record.target && (BEAT_TARGETS as readonly string[]).includes(record.target)) attrs.target = record.target
    if (record.generationId) attrs.generationId = record.generationId
    return attrs
}

/** An optional attribute: absent from the HTML and from the saved JSON when unset. */
const optional = (key: string, html: string) => ({
    default: null,
    parseHTML: (element: HTMLElement) => element.getAttribute(`data-beat-${html}`),
    renderHTML: (attributes: Record<string, unknown>) =>
        attributes[key] == null ? {} : { [`data-beat-${html}`]: String(attributes[key]) },
})

let detailsCounter = 0

/** A chevron that points right; CSS turns it down when the beat is expanded. */
function chevron(): SVGSVGElement {
    const ns = 'http://www.w3.org/2000/svg'
    const svg = document.createElementNS(ns, 'svg')
    svg.setAttribute('viewBox', '0 0 24 24')
    svg.setAttribute('width', '12')
    svg.setAttribute('height', '12')
    svg.setAttribute('fill', 'none')
    svg.setAttribute('stroke', 'currentColor')
    svg.setAttribute('stroke-width', '2')
    svg.setAttribute('stroke-linecap', 'round')
    svg.setAttribute('stroke-linejoin', 'round')
    svg.setAttribute('aria-hidden', 'true')
    svg.setAttribute('class', 'ai-beat-chevron')
    const path = document.createElementNS(ns, 'path')
    path.setAttribute('d', 'm9 18 6-6-6-6')
    svg.append(path)
    return svg
}

export const AiBeat = Node.create<AiBeatOptions, AiBeatStorage>({
    name: AI_BEAT_NODE_NAME,
    group: 'block',
    atom: true,
    selectable: true,
    draggable: false,

    addOptions() {
        return { getLabels: () => DEFAULT_LABELS }
    },

    addStorage() {
        return { expanded: new Set<string>() }
    },

    addAttributes() {
        return {
            prompt: {
                default: '',
                // `prompt` is the attribute name older clipboard HTML used.
                parseHTML: (element: HTMLElement) => element.getAttribute('data-beat-prompt') ?? element.getAttribute('prompt') ?? '',
                renderHTML: (attributes: Record<string, unknown>) => ({ 'data-beat-prompt': String(attributes.prompt ?? '') }),
            },
            instruction: optional('instruction', 'instruction'),
            length: optional('length', 'length'),
            target: optional('target', 'target'),
            generationId: optional('generationId', 'generation-id'),
        }
    },

    parseHTML() {
        return [{ tag: 'div[data-ai-beat]' }]
    },

    renderHTML({ HTMLAttributes, node }) {
        return [
            'div',
            mergeAttributes(HTMLAttributes, { 'data-ai-beat': '', class: 'ai-beat' }),
            String(node.attrs.prompt ?? ''),
        ]
    },

    // Rendered, never parsed — see the file comment.
    renderMarkdown(node) {
        const prompt = (node.attrs?.prompt as string | undefined) ?? ''
        return prompt.trim() ? beatComment(prompt) : ''
    },

    addNodeView() {
        return ({ node, getPos, editor }) => {
            const labels = { ...DEFAULT_LABELS, ...this.options.getLabels() }
            const storage = this.storage
            const nodeId = typeof node.attrs.nodeId === 'string' && node.attrs.nodeId ? node.attrs.nodeId : null
            // A beat that has no identity yet still toggles; it just will not
            // remember across a re-render.
            let expanded = nodeId ? storage.expanded.has(nodeId) : false

            const prompt = String(node.attrs.prompt ?? '')
            const instruction = typeof node.attrs.instruction === 'string' ? node.attrs.instruction : ''
            const length = node.attrs.length as BeatLength | null
            const target = node.attrs.target as BeatTarget | null

            const dom = document.createElement('div')
            dom.className = 'ai-beat'
            dom.setAttribute('data-ai-beat', '')
            dom.setAttribute('data-testid', 'ai-beat')
            // An atom inside a contenteditable: the browser must not put a caret
            // in it, and ProseMirror must not treat its DOM as content.
            dom.contentEditable = 'false'

            const head = document.createElement('div')
            head.className = 'ai-beat-head'

            const toggle = document.createElement('button')
            toggle.type = 'button'
            toggle.className = 'ai-beat-toggle'
            toggle.setAttribute('data-testid', 'ai-beat-toggle')
            const label = document.createElement('span')
            label.className = 'ai-beat-label'
            label.textContent = labels.beat
            toggle.append(chevron(), label)

            const text = document.createElement('span')
            text.className = 'ai-beat-prompt'
            text.setAttribute('data-testid', 'ai-beat-prompt')
            text.textContent = prompt
            text.title = prompt

            const remove = document.createElement('button')
            remove.type = 'button'
            remove.className = 'ai-beat-remove'
            remove.setAttribute('aria-label', labels.remove)
            remove.setAttribute('title', labels.remove)
            remove.setAttribute('data-testid', 'ai-beat-remove')
            remove.textContent = '×'

            head.append(toggle, text, remove)
            dom.append(head)

            // What was used, shown when expanded. Older beats recorded only the
            // prompt; for them expanding just shows it in full.
            const details = document.createElement('div')
            details.className = 'ai-beat-details'
            details.id = `ai-beat-details-${(detailsCounter += 1)}`
            details.setAttribute('data-testid', 'ai-beat-details')
            const rows: Array<[string, string]> = []
            if (length && labels.lengths[length]) rows.push([labels.length, labels.lengths[length]])
            if (target && labels.targets[target]) rows.push([labels.target, labels.targets[target]])
            if (rows.length) {
                const list = document.createElement('dl')
                list.className = 'ai-beat-meta'
                for (const [term, value] of rows) {
                    const row = document.createElement('div')
                    const dt = document.createElement('dt')
                    dt.textContent = term
                    const dd = document.createElement('dd')
                    dd.textContent = value
                    row.append(dt, dd)
                    list.append(row)
                }
                details.append(list)
            }
            if (instruction) {
                const sent = document.createElement('div')
                sent.className = 'ai-beat-sent'
                const sentLabel = document.createElement('span')
                sentLabel.className = 'ai-beat-sent-label'
                sentLabel.textContent = labels.sent
                // Not a <p>: the manuscript's paragraph styles must not reach it.
                const sentText = document.createElement('div')
                sentText.className = 'ai-beat-sent-text'
                sentText.setAttribute('data-testid', 'ai-beat-instruction')
                sentText.textContent = instruction
                sent.append(sentLabel, sentText)
                details.append(sent)
            }
            const hasDetails = details.childElementCount > 0
            if (hasDetails) {
                dom.append(details)
                toggle.setAttribute('aria-controls', details.id)
            }

            const render = () => {
                dom.setAttribute('data-expanded', expanded ? 'true' : 'false')
                toggle.setAttribute('aria-expanded', expanded ? 'true' : 'false')
                const name = expanded ? labels.collapse : labels.expand
                toggle.setAttribute('aria-label', `${labels.beat}: ${name}`)
                toggle.title = name
                details.hidden = !expanded
            }
            render()

            const keepSelection = (event: Event) => event.preventDefault()
            toggle.addEventListener('mousedown', keepSelection)
            toggle.addEventListener('click', (event) => {
                event.preventDefault()
                // View state, so a read-only manuscript can be read in full too.
                expanded = !expanded
                if (nodeId) {
                    if (expanded) storage.expanded.add(nodeId)
                    else storage.expanded.delete(nodeId)
                }
                render()
            })

            remove.addEventListener('mousedown', keepSelection)
            remove.addEventListener('click', (event) => {
                event.preventDefault()
                // Commands run even on a read-only editor; removing a note is an edit.
                if (!editor.isEditable) return
                const pos = typeof getPos === 'function' ? getPos() : null
                if (pos == null) return
                if (nodeId) storage.expanded.delete(nodeId)
                editor.commands.deleteRange({ from: pos, to: pos + node.nodeSize })
            })

            return {
                dom,
                // The controls are the node view's own; ProseMirror must not turn
                // a click on them into a node selection or a caret move.
                stopEvent: (event: Event) => event.target instanceof Element && event.target.closest('button') !== null,
                // Toggling rewrites this DOM; none of it is document content.
                ignoreMutation: () => true,
            }
        }
    },
})
