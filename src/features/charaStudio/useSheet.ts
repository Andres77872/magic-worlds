import { useState } from 'react'
import type { SheetCell, SheetMarker, VisualResource } from '@/shared'
import { grid, type Template } from './studioModel'

export type EditingNote = { index: number; marker: SheetMarker }

/** The UI keeps only the unsaved note and the grid under review. Annotations on
 * a confirmed version always come from that version's private media record. */
export function useSheet(slot: Template, source: VisualResource | undefined, initialPosition: number | undefined, implicit?: number) {
    const [selected, setSelected] = useState<number | undefined>(initialPosition)
    const [adjusting, setAdjusting] = useState<SheetCell[]>()
    const [guides, showGuides] = useState(true)
    const [zoom, setZoom] = useState(false)
    const [draft, setDraft] = useState<EditingNote>()
    const savedGrid = source?.cells
    const cells = adjusting ?? savedGrid ?? grid(slot.columns, slot.rows)
    const position = selected ?? implicit ?? 1
    const cell = cells[position - 1]
    const markers = source?.markers ?? []
    const choose = (n: number, explicit = true) => {
        if (!cells[n - 1] || draft) return
        setSelected(explicit ? n : undefined)
        showGuides(true)
    }
    const edit = (index: number) => {
        if (!cell) return
        const marker = markers[index] ?? { position, intent: 'change', x: 0.5, y: 0.5, note: '' }
        showGuides(true)
        setSelected(marker.position)
        setDraft({ marker, index })
    }
    const update = (patch: Partial<SheetMarker>) => {
        if (draft) setDraft({ ...draft, marker: { ...draft.marker, ...patch } })
    }
    const move = (dx: number, dy: number) => {
        if (!draft) return
        const clamp = (n: number) => Math.min(1, Math.max(0, n))
        update({ x: clamp(draft.marker.x + dx), y: clamp(draft.marker.y + dy) })
    }
    const reset = () => { setSelected(undefined); setZoom(false); showGuides(true) }
    return { cells, cell, position, selected, choose, reset, markers, edit, update, draft, setDraft, move,
        adjusting, setAdjusting, guides, showGuides, zoom, setZoom }
}
export type Sheet = ReturnType<typeof useSheet>
