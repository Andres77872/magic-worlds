/**
 * useAnchoredPopup — fixed-position coordinates for a body-portal popup
 * anchored to a trigger element. Flips above the trigger when the viewport
 * runs out of room below, and tracks scroll/resize while open. Shared by
 * Select and SuggestInput so both popups position identically.
 */
import { useCallback, useEffect, useLayoutEffect, useRef, useState, type RefObject } from 'react'

export interface PopupPosition {
    top: number
    left: number
    width: number
    /** With `lockSide`: the room on the side the popup opened on. The popup scrolls inside it instead of leaving the viewport. */
    maxHeight?: number
}

export interface AnchoredPopupOptions {
    /**
     * Choose above or below once, when the popup is first measured, and keep
     * that side until it closes: a list that grows or shrinks while open (a
     * filter, a late load) must not jump across its trigger.
     */
    lockSide?: boolean
    /** A fixed width in px instead of the trigger's. Still clamped to the viewport. */
    width?: number
}

const VIEWPORT_MARGIN = 8
const POPUP_GAP = 4

export function useAnchoredPopup(
    open: boolean,
    triggerRef: RefObject<HTMLElement>,
    popupRef: RefObject<HTMLElement>,
    /** Re-measure when this changes while open (e.g. the option list). */
    contentKey?: unknown,
    /** Optional comfortable width for search popups with a compact trigger. */
    minimumWidth = 0,
    { lockSide = false, width: fixedWidth }: AnchoredPopupOptions = {},
): { position: PopupPosition | null; clearPosition: () => void } {
    const [position, setPosition] = useState<PopupPosition | null>(null)
    const lockedSide = useRef<'above' | 'below' | null>(null)

    const updatePosition = useCallback(() => {
        const trigger = triggerRef.current
        if (!trigger) return
        // The anchor rect and viewport are in screen CSS pixels. A body portal's offsets, gap and
        // size are local to its effective CSS zoom, which can differ from the trigger's.
        const zoom = popupRef.current?.currentCSSZoom || 1
        const viewportWidth = window.innerWidth / zoom
        const viewportHeight = window.innerHeight / zoom
        const box = trigger.getBoundingClientRect()
        const rect = { top: box.top / zoom, bottom: box.bottom / zoom, left: box.left / zoom, width: box.width / zoom }
        const height = popupRef.current?.offsetHeight ?? 0
        const spaceBelow = viewportHeight - rect.bottom - VIEWPORT_MARGIN
        let openAbove = height > 0 && spaceBelow < height && rect.top - VIEWPORT_MARGIN > spaceBelow
        if (lockSide) {
            if (lockedSide.current === null && height > 0) lockedSide.current = openAbove ? 'above' : 'below'
            openAbove = lockedSide.current === 'above'
        }
        // A locked popup never leaves the viewport or covers its trigger: it is as tall as its side allows.
        const maxHeight = lockSide
            ? Math.max(0, (openAbove ? rect.top : viewportHeight - rect.bottom) - POPUP_GAP - VIEWPORT_MARGIN)
            : undefined
        const top = openAbove
            ? Math.max(VIEWPORT_MARGIN, rect.top - POPUP_GAP - Math.min(height, maxHeight ?? height))
            : rect.bottom + POPUP_GAP
        const width = Math.min(fixedWidth ?? Math.max(rect.width, minimumWidth), Math.max(0, viewportWidth - VIEWPORT_MARGIN * 2))
        const left = Math.max(VIEWPORT_MARGIN, Math.min(rect.left, viewportWidth - width - VIEWPORT_MARGIN))
        setPosition(maxHeight === undefined ? { top, left, width } : { top, left, width, maxHeight })
    }, [popupRef, triggerRef, minimumWidth, lockSide, fixedWidth])

    useLayoutEffect(() => {
        if (open) updatePosition()
    }, [open, contentKey, updatePosition])

    useEffect(() => {
        if (!open) return
        window.addEventListener('scroll', updatePosition, true)
        window.addEventListener('resize', updatePosition)
        return () => {
            window.removeEventListener('scroll', updatePosition, true)
            window.removeEventListener('resize', updatePosition)
        }
    }, [open, updatePosition])

    // A popup held above its trigger is placed from its height, so it is placed again whenever that changes.
    useEffect(() => {
        if (!open) {
            lockedSide.current = null
            return
        }
        const popup = popupRef.current
        if (!lockSide || !popup || typeof ResizeObserver === 'undefined') return
        const observer = new ResizeObserver(updatePosition)
        observer.observe(popup)
        return () => observer.disconnect()
    }, [open, lockSide, popupRef, updatePosition])

    const clearPosition = useCallback(() => setPosition(null), [])

    return { position, clearPosition }
}
