/**
 * Reverie popover — a panel that hangs from the control that opened it.
 *
 * One implementation of what model, image and voice controls each wrote by
 * hand: a body portal, outside-click and Escape dismissal that respects the
 * layer stack (Escape closes the popover, not the dialog hosting it), focus
 * moved in and returned to the trigger, and a side (above or below) chosen
 * once and kept while open. Under 640px the same content is a bottom sheet.
 */
import { useEffect, useRef, type ReactNode, type RefObject } from 'react'
import { createPortal } from 'react-dom'
import { cx } from './cx'
import { useAnchoredPopup } from './useAnchoredPopup'
import { useDismissableLayer, useScrimDismiss } from './useDismissableLayer'
import { useMediaQuery } from './useMediaQuery'

interface PopoverProps {
    open: boolean
    onClose: () => void
    /** The control the panel hangs from. Focus returns to it when the panel closes. */
    anchorRef: RefObject<HTMLElement | null>
    /** Accessible name of the panel. */
    label: string
    /** Panel width on desktop, in px. */
    width?: number
    /** Re-measure when this changes while open (for example the number of rows). */
    contentKey?: unknown
    className?: string
    children: ReactNode
}

/** The panel's content scrolls inside it; the panel itself never grows past this. */
const PANEL = 'flex flex-col overflow-hidden border-line bg-ink-800 text-fg shadow-lg outline-none'

export function Popover({ open, onClose, anchorRef, label, width = 360, contentKey, className, children }: PopoverProps) {
    const panelRef = useRef<HTMLDivElement>(null)
    const sheet = useMediaQuery('(max-width: 639px)')
    const { position, clearPosition } = useAnchoredPopup(open && !sheet, anchorRef as RefObject<HTMLElement>,
        panelRef as RefObject<HTMLElement>, contentKey, 0, { lockSide: true, width })
    // Escape (frontmost layer only), the Tab trap, focus in and focus back. Only the sheet locks page scroll.
    useDismissableLayer({ open, onClose, panelRef, lockScroll: sheet, label: 'popover' })
    const scrim = useScrimDismiss(onClose)

    useEffect(() => {
        if (!open) clearPosition()
    }, [open, clearPosition])

    // The layer hook gives focus back to what had it before. Where a click does not focus a button
    // (Safari), that is the page itself, and the keyboard would start over from the top: hand focus
    // to the trigger instead. Focus that already went somewhere else (a press on another control) is left alone.
    const wasOpen = useRef(false)
    useEffect(() => {
        if (open) {
            wasOpen.current = true
            return
        }
        if (!wasOpen.current) return
        wasOpen.current = false
        const active = document.activeElement
        if (!active || active === document.body) anchorRef.current?.focus({ preventScroll: true })
    }, [open, anchorRef])

    useEffect(() => {
        if (!open || sheet) return
        const onPointer = (event: PointerEvent) => {
            const target = event.target as Node | null
            if (!target || panelRef.current?.contains(target) || anchorRef.current?.contains(target)) return
            onClose()
        }
        document.addEventListener('pointerdown', onPointer, true)
        return () => document.removeEventListener('pointerdown', onPointer, true)
    }, [open, sheet, anchorRef, onClose])

    if (!open || typeof document === 'undefined') return null

    if (sheet) {
        return createPortal(
            <div className="fixed inset-0 z-[100] flex items-end bg-ink-900/60 backdrop-blur-sm" {...scrim}>
                <div ref={panelRef} role="dialog" aria-modal="true" aria-label={label} tabIndex={-1}
                    className={cx(PANEL, 'max-h-[85vh] w-full rounded-t-xl border-t', className)}>
                    {children}
                </div>
            </div>,
            document.body,
        )
    }

    return createPortal(
        <div ref={panelRef} role="dialog" aria-label={label} tabIndex={-1}
            // Off-screen until measured, so it never paints at the wrong place first.
            style={{
                position: 'fixed', top: position?.top ?? -9999, left: position?.left ?? -9999, width: position?.width ?? width,
                // Never taller than the room on its side of the trigger; the content scrolls inside.
                maxHeight: position?.maxHeight === undefined ? undefined : `min(70vh, 30rem, ${position.maxHeight}px)`,
            }}
            className={cx(PANEL, 'z-[100] max-h-[min(70vh,30rem)] rounded-md border', className)}>
            {children}
        </div>,
        document.body,
    )
}
