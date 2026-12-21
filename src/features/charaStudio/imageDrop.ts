import { createContext, useContext, useEffect, useState, type DragEvent as ReactDragEvent } from 'react'
import { useTranslation } from 'react-i18next'
import type { VisualResource } from '@/shared'
import { IMAGE_UPLOAD_MAX_BYTES, IMAGE_UPLOAD_TYPES } from '@/shared/imageAssets'
import { slotKey } from './editorDraft'
import { belongsTo, readsFaces, type Template } from './studioModel'

/** A saved Studio image dragged inside the page. It carries the asset id only. */
export const STUDIO_IMAGE_MIME = 'application/x-magic-worlds-studio-image'

/** `source` opens the image as the template's own picture. `reference` draws a new one from it. */
export type DropRole = 'source' | 'reference'
export type DropProblem = 'type' | 'size' | 'one' | 'failed'
export type Dropped = { assetId: string } | { file: File } | { problem: DropProblem }
export interface ImageDrag { kind: 'file' | 'studio'; assetId?: string }

const isSheet = (slot: Template) => slot.columns * slot.rows > 1

/** A single picture is the template's own image. A sheet of several figures is drawn from it.
 * A saved sheet keeps its positions, so it only opens in its own template. The cover can show
 * any saved single image. */
export function dropRole(slot: Template, saved?: VisualResource, savedSlot?: Template): DropRole | undefined {
    if (!saved) return isSheet(slot) ? 'reference' : 'source'
    if (belongsTo(saved, slot)) return 'source'
    if (saved.cells?.length || savedSlot && isSheet(savedSlot)) return undefined
    return slot.kind === 'portrait' && !slot.id ? 'source' : 'reference'
}

// The browser hides the transfer's data until the drop, so the dragged id is kept here meanwhile.
let dragged: string | undefined

export function startImageDrag(event: ReactDragEvent, assetId: string) {
    dragged = assetId
    try {
        event.dataTransfer.effectAllowed = 'copy'
        event.dataTransfer.setData(STUDIO_IMAGE_MIME, assetId)
    } catch { /* A restricted transfer still resolves through the id kept above. */ }
}

function dragKind(transfer: DataTransfer | null): ImageDrag['kind'] | undefined {
    const types = Array.from(transfer?.types ?? [])
    return types.includes(STUDIO_IMAGE_MIME) ? 'studio' : types.includes('Files') ? 'file' : undefined
}

/** Refuse a file the upload would refuse, before any byte leaves the browser. */
export function readDrop(transfer: DataTransfer): Dropped | undefined {
    if (dragKind(transfer) === 'studio') {
        let assetId: string | undefined
        try { assetId = transfer.getData(STUDIO_IMAGE_MIME) } catch { /* Use the id kept at drag start. */ }
        assetId ||= dragged
        return assetId ? { assetId } : undefined
    }
    const files = Array.from(transfer.files ?? [])
    if (!files.length) return
    if (files.length > 1) return { problem: 'one' }
    const [file] = files
    if (!IMAGE_UPLOAD_TYPES.has(file.type)) return { problem: 'type' }
    if (file.size > IMAGE_UPLOAD_MAX_BYTES) return { problem: 'size' }
    return { file }
}

/** Follow one image drag across the window. A file that misses every target is refused here,
 * so the browser never replaces the studio with the picture. */
export function useImageDrag() {
    const [drag, setDrag] = useState<ImageDrag>()
    const [over, hover] = useState<string>()
    useEffect(() => {
        // A picture picked up from this page is not a new upload.
        let local = false
        const kindOf = (event: DragEvent) => {
            const kind = dragKind(event.dataTransfer)
            return kind === 'file' && local ? undefined : kind
        }
        const end = () => {
            local = false
            dragged = undefined
            setDrag(undefined)
            hover(undefined)
        }
        const start = () => { local = true }
        const follow = (event: DragEvent) => {
            const kind = kindOf(event)
            if (!kind) return
            setDrag(current => current ?? { kind, assetId: kind === 'studio' ? dragged : undefined })
            if (event.type !== 'dragover' || event.defaultPrevented) return
            event.preventDefault()
            if (event.dataTransfer) event.dataTransfer.dropEffect = 'none'
        }
        const leave = (event: DragEvent) => {
            // Moving between elements also fires this event. Only the edge of the window ends the drag.
            const { clientX: x, clientY: y } = event
            if (x > 0 && y > 0 && x < window.innerWidth && y < window.innerHeight) return
            setDrag(undefined)
            hover(undefined)
        }
        const drop = (event: DragEvent) => {
            if (kindOf(event) === 'file') event.preventDefault()
            end()
        }
        const listeners = [['dragstart', start], ['dragenter', follow], ['dragover', follow],
            ['dragleave', leave], ['drop', drop], ['dragend', end]] as const
        for (const [name, listener] of listeners) window.addEventListener(name, listener as EventListener)
        return () => {
            for (const [name, listener] of listeners) window.removeEventListener(name, listener as EventListener)
        }
    }, [])
    return { drag, over, hover }
}

export interface StudioDrop {
    drag?: ImageDrag
    over?: string
    hover: (key?: string) => void
    uploading?: { key: string; preview?: string }
    /** Undefined while nothing this template accepts is being dragged, or the studio is busy. */
    role: (slot: Template) => DropRole | undefined
    drop: (slot: Template, transfer: DataTransfer) => void
}
export const StudioDropContext = createContext<StudioDrop | null>(null)

/** One template as a drop target. Spread `handlers` on the element that covers it. */
export function useDropZone(slot: Template) {
    const studio = useContext(StudioDropContext)
    const key = slotKey(slot)
    const role = studio?.role(slot)
    const allow = (event: ReactDragEvent) => {
        if (!studio || !role) return
        event.preventDefault()
        event.dataTransfer.dropEffect = 'copy'
        if (studio.over !== key) studio.hover(key)
    }
    return {
        role, saved: studio?.drag?.kind === 'studio', over: !!role && studio?.over === key,
        uploading: studio?.uploading?.key === key ? studio.uploading : undefined,
        handlers: {
            onDragEnter: allow,
            onDragOver: allow,
            onDragLeave: (event: ReactDragEvent) => {
                if (studio?.over !== key) return
                const box = event.currentTarget.getBoundingClientRect()
                const { clientX: x, clientY: y } = event
                if (x <= box.left || x >= box.right || y <= box.top || y >= box.bottom) studio.hover(undefined)
            },
            onDrop: (event: ReactDragEvent) => {
                if (!studio || !role) return
                event.preventDefault()
                studio.hover(undefined)
                studio.drop(slot, event.dataTransfer)
            },
        },
    }
}
export type DropZone = ReturnType<typeof useDropZone>

/** Says what the drop does before it happens. A new file on the facial sheet is read first. */
export function useDropHint(slot: Template, zone: DropZone) {
    const { t } = useTranslation()
    if (zone.uploading) return t('charaStudio.drop.uploading')
    if (!zone.role) return
    return t(zone.role === 'source' ? 'charaStudio.drop.open'
        : readsFaces(slot) && !zone.saved ? 'charaStudio.drop.face' : 'charaStudio.drop.reference', { label: slot.label })
}
