import { useCallback, useLayoutEffect, useMemo, useRef, useState } from 'react'

export interface StudioPanels {
    focusMode: boolean
    /** The docked outline rail; older records were written before it could be collapsed. */
    outlineOpen: boolean
    codexOpen: boolean
    typewriter: boolean
    narrowPanel: 'outline' | 'codex' | null
    codexScope: 'novel' | 'chapter' | 'scene'
}
export const DEFAULT_STUDIO_PANELS: Readonly<StudioPanels> = Object.freeze({
    focusMode: false, outlineOpen: true, codexOpen: true, typewriter: false, narrowPanel: null, codexScope: 'novel',
})
interface View {
    selectedUnit: string | null
    panels: Readonly<StudioPanels>
    selectionUnavailable: boolean
    panelsUnavailable: boolean
}
function validId(value: unknown): value is string {
    return typeof value === 'string' && value.length > 0 && value.length <= 64
}
function validPanels(value: unknown): value is StudioPanels {
    if (!value || typeof value !== 'object' || Array.isArray(value)) return false
    const p = value as Record<string, unknown>
    return Object.keys(p).length === 6 && typeof p.focusMode === 'boolean' && typeof p.outlineOpen === 'boolean' && typeof p.codexOpen === 'boolean' && typeof p.typewriter === 'boolean'
        && (p.narrowPanel === null || p.narrowPanel === 'outline' || p.narrowPanel === 'codex')
        && ['novel', 'chapter', 'scene'].includes(p.codexScope as string)
}
function read(key: string | null): View {
    const result: View = { selectedUnit: null, panels: DEFAULT_STUDIO_PANELS, selectionUnavailable: false, panelsUnavailable: false }
    if (!key) return result
    try {
        const raw = localStorage.getItem(key)
        const value = raw && raw.length <= 1024 ? JSON.parse(raw) : null
        if (value && Object.keys(value).length === 1 && validId(value.sceneId)) result.selectedUnit = value.sceneId
    } catch { result.selectionUnavailable = true }
    try {
        const raw = localStorage.getItem(key + ':panels')
        const stored = raw && raw.length <= 2048 ? JSON.parse(raw) : null
        if (stored?.schemaVersion === 1) {
            const value = { ...stored }
            delete value.schemaVersion
            // A record saved before the outline could be collapsed keeps its other choices.
            if (!('outlineOpen' in value)) value.outlineOpen = true
            if (validPanels(value)) result.panels = value
        }
    } catch { result.panelsUnavailable = true }
    return result
}
export function readStudioSelection(key:string|null):string|null {return read(key).selectedUnit}

/** Optional device view state; never owns writing, author metadata or review. */
export function useStudioView(key: string | null) {
    const seed = useMemo(() => read(key), [key])
    const [state, setState] = useState({ key, value: seed })
    const value = state.key === key ? state.value : seed
    const live = useRef<{ key: string | null; value: View } | undefined>({ key, value })
    useLayoutEffect(() => { live.current = { key, value } })
    useLayoutEffect(() => () => { live.current = undefined }, [key])
    const update = useCallback((area: 'selection' | 'panels', change: (view: View) => View) => {
        if (!live.current || live.current.key !== key) return
        const next = change(live.current.value)
        if ((next.selectedUnit !== null && !validId(next.selectedUnit)) || !validPanels(next.panels)) return
        let unavailable = !key
        if (key) {
            try {
                localStorage.setItem(key + (area === 'panels' ? ':panels' : ''), JSON.stringify(area === 'selection'
                    ? { sceneId: next.selectedUnit } : { schemaVersion: 1, ...next.panels }))
            } catch { unavailable = true }
        }
        next[area === 'selection' ? 'selectionUnavailable' : 'panelsUnavailable'] = unavailable
        live.current = { key, value: next }
        setState({ key, value: next })
    }, [key])
    const selectUnit = useCallback((id: string) => update('selection', (view) => ({ ...view, selectedUnit: id })), [update])
    const panels = useCallback((change: (value: Readonly<StudioPanels>) => StudioPanels) => update('panels', (view) => ({ ...view, panels: change(view.panels) })), [update])
    return {
        selectedUnit: value.selectedUnit, ...value.panels,
        viewStorageUnavailable: value.selectionUnavailable || value.panelsUnavailable,
        selectUnit,
        // Focus hides even the single reference area without changing its saved selection.
        toggleFocusMode: () => panels((p) => ({ ...p, focusMode: !p.focusMode })),
        toggleTypewriter: () => panels((p) => ({ ...p, typewriter: !p.typewriter })),
        setOutlineOpen: (outlineOpen: boolean) => panels((p) => ({ ...p, outlineOpen, narrowPanel: !outlineOpen && p.narrowPanel === 'outline' ? null : p.narrowPanel })),
        setCodexOpen: (codexOpen: boolean) => panels((p) => ({ ...p, codexOpen, narrowPanel: !codexOpen && p.narrowPanel === 'codex' ? null : p.narrowPanel })),
        setNarrowPanel: (narrowPanel: StudioPanels['narrowPanel']) => panels((p) => ({ ...p, narrowPanel })),
        setCodexScope: (codexScope: StudioPanels['codexScope']) => panels((p) => ({ ...p, codexScope })),
    }
}

/** Use the space left by the app sidebar. Switching widths never rewrites the
 * author's desktop choices. All sizes share the same mounted manuscript. */
export function useWritingPanels(view: ReturnType<typeof useStudioView>, bookId?: string) {
    const workspace = useRef<HTMLDivElement>(null)
    const [compact, setCompact] = useState(false)
    useLayoutEffect(() => {
        const node = workspace.current
        if (!node) return
        const measure = () => {
            const width = node.clientWidth
            // Two 16rem shelves and a 30rem editing column.
            if (width) setCompact(width < 62 * parseFloat(getComputedStyle(document.documentElement).fontSize))
        }
        measure()
        const observer = new ResizeObserver(measure)
        observer.observe(node)
        return () => observer.disconnect()
    }, [bookId])
    const outline = !view.focusMode && (compact ? view.narrowPanel === 'outline' : view.outlineOpen)
    const codex = !view.focusMode && (compact ? view.narrowPanel === 'codex' : view.codexOpen)
    function setPanel(side: 'outline' | 'codex', visible: boolean) {
        if (visible && view.focusMode) view.toggleFocusMode()
        if (compact) view.setNarrowPanel(visible ? side : null)
        else if (side === 'outline') view.setOutlineOpen(visible)
        else view.setCodexOpen(visible)
        if (!visible) {
            const room = workspace.current?.closest('.writing-room')
            // A keyboard user closing a shelf from within it needs a visible
            // return point. A writer toggling from the page keeps the caret.
            if (room?.querySelector('#writing-' + side)?.contains(document.activeElement)) {
                room.querySelector<HTMLElement>('[aria-controls="writing-' + side + '"]')?.focus({ preventScroll: true })
            }
        }
    }
    return { workspace, outline, codex, setPanel }
}
