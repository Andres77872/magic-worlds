import type { SheetCell, SheetMarker, VisualResource } from '@/shared'
import type { FaceLayout } from './faceLayout'
import type { EditingNote, EditorDraft, PatchDraft } from './editorDraft'
import { grid } from './studioModel'

/** The active template owns its note and grid edits. Confirmed annotations
 * always come from the latest private media revision of the source. */
export function useSheet(editor: EditorDraft, patch: PatchDraft, source?: VisualResource, implicit?: number) {
    const { slot, selected, adjusting, guides = true, zoom = false, draft } = editor
    const savedGrid = source?.cells?.length ? source.cells : undefined
    const inspect = slot.kind === 'expressions' && slot.columns === 4 && slot.rows === 2 &&
        !!source && !savedGrid?.length && !adjusting && editor.suggestedCells === undefined
    const suggested = savedGrid?.length ? undefined : editor.suggestedCells
    const cells = adjusting ?? savedGrid ?? suggested?.cells ?? grid(slot.columns, slot.rows)
    const position = selected ?? implicit ?? 1
    const cell = cells[position - 1]
    const markers = source?.markers ?? []
    const choose = (n: number, explicit = true) => {
        if (!cells[n - 1] || draft) return
        patch({ selected: explicit ? n : undefined, guides: true })
    }
    const edit = (index: number) => {
        if (!cell) return
        const marker = markers[index] ?? { position, intent: 'change', x: 0.5, y: 0.5, note: '' }
        patch({ guides: true, selected: marker.position, draft: { marker, index } })
    }
    const update = (changes: Partial<SheetMarker>) => {
        if (draft) patch({ draft: { ...draft, marker: { ...draft.marker, ...changes } } })
    }
    const move = (dx: number, dy: number) => {
        if (!draft) return
        const clamp = (n: number) => Math.min(1, Math.max(0, n))
        update({ x: clamp(draft.marker.x + dx), y: clamp(draft.marker.y + dy) })
    }
    return {
        cells, cell, position, selected, choose, markers, edit, update, draft, move, adjusting, guides, zoom,
        inspect, suggested,
        propose: (next?: FaceLayout) => patch({ suggestedCells: next ?? null }),
        setDraft: (next?: EditingNote) => patch({ draft: next }),
        setAdjusting: (next?: SheetCell[]) => patch({ adjusting: next }),
        showGuides: (visible: boolean) => patch({ guides: visible }),
        setZoom: (enabled: boolean) => patch({ zoom: enabled }),
    }
}
export type Sheet = ReturnType<typeof useSheet>
