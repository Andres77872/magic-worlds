import { useRef, useState } from 'react'
import { act, fireEvent, render, screen } from '@testing-library/react'
import { afterEach, describe, expect, it, vi } from 'vitest'
import { Modal } from './Modal'
import { Popover } from './Popover'
import { openLayerCount } from './layerStack'

function Demo({ onClose = () => {} }: { onClose?: () => void }) {
    const anchor = useRef<HTMLButtonElement>(null)
    const [open, setOpen] = useState(false)
    return <>
        <button ref={anchor} type="button" onClick={() => setOpen(value => !value)}>Model</button>
        <button type="button">Elsewhere</button>
        <Popover open={open} onClose={() => { setOpen(false); onClose() }} anchorRef={anchor} label="Model for character chat">
            <button type="button">Close</button>
            <input aria-label="Search models" data-autofocus />
            <button type="button">Last</button>
        </Popover>
    </>
}

afterEach(() => { vi.unstubAllGlobals() })

describe('Popover', () => {
    it('opens as a named dialog and moves focus to the marked control', () => {
        render(<Demo />)
        expect(screen.queryByRole('dialog')).toBeNull()
        fireEvent.click(screen.getByRole('button', { name: 'Model' }))
        const panel = screen.getByRole('dialog', { name: 'Model for character chat' })
        expect(panel).not.toHaveAttribute('aria-modal')
        // The search field, not the close button that comes first.
        expect(screen.getByRole('textbox', { name: 'Search models' })).toHaveFocus()
        // Tab is held by the shared layer hook (jsdom has no layout, so the wrap itself is not observable here).
        screen.getByRole('button', { name: 'Last' }).focus()
        fireEvent.keyDown(document, { key: 'Tab' })
        expect(panel.contains(document.activeElement)).toBe(true)
    })

    it('closes on Escape and on a press outside, and gives focus back to its trigger', () => {
        const onClose = vi.fn()
        render(<Demo onClose={onClose} />)
        const trigger = screen.getByRole('button', { name: 'Model' })
        trigger.focus()
        fireEvent.click(trigger)
        fireEvent.keyDown(document, { key: 'Escape' })
        expect(screen.queryByRole('dialog')).toBeNull()
        expect(trigger).toHaveFocus()
        expect(onClose).toHaveBeenCalledTimes(1)

        fireEvent.click(trigger)
        // A press inside the panel or on the trigger is not "outside".
        fireEvent.pointerDown(screen.getByRole('button', { name: 'Last' }))
        expect(screen.getByRole('dialog')).toBeInTheDocument()
        fireEvent.pointerDown(screen.getByRole('button', { name: 'Elsewhere' }))
        expect(screen.queryByRole('dialog')).toBeNull()
        expect(openLayerCount()).toBe(0)
    })

    it('gives focus to its trigger when the click that opened it focused nothing', () => {
        render(<Demo />)
        const trigger = screen.getByRole('button', { name: 'Model' })
        // Safari: a click on a button leaves focus on the page.
        fireEvent.click(trigger)
        expect(trigger).not.toHaveFocus()
        fireEvent.keyDown(document, { key: 'Escape' })
        expect(trigger).toHaveFocus()

        // Focus that went to another control while it closed stays there.
        trigger.blur()
        fireEvent.click(trigger)
        const elsewhere = screen.getByRole('button', { name: 'Elsewhere' })
        elsewhere.focus()
        fireEvent.pointerDown(elsewhere)
        expect(screen.queryByRole('dialog')).toBeNull()
        expect(elsewhere).toHaveFocus()
    })

    it('inside a dialog, Escape closes the popover and leaves the dialog open', () => {
        const closeModal = vi.fn()
        render(<Modal open onClose={closeModal} title="Call setup"><Demo /></Modal>)
        fireEvent.click(screen.getByRole('button', { name: 'Model' }))
        expect(screen.getAllByRole('dialog')).toHaveLength(2)
        fireEvent.keyDown(document, { key: 'Escape' })
        expect(screen.getAllByRole('dialog')).toHaveLength(1)
        expect(closeModal).not.toHaveBeenCalled()
        fireEvent.keyDown(document, { key: 'Escape' })
        expect(closeModal).toHaveBeenCalledTimes(1)
    })

    it('is a bottom sheet under 640px: modal, with a scrim that closes it', () => {
        vi.stubGlobal('matchMedia', (query: string) => ({ matches: query === '(max-width: 639px)', media: query,
            addEventListener: () => {}, removeEventListener: () => {} }))
        render(<Demo />)
        fireEvent.click(screen.getByRole('button', { name: 'Model' }))
        const sheet = screen.getByRole('dialog', { name: 'Model for character chat' })
        expect(sheet).toHaveAttribute('aria-modal', 'true')
        expect(sheet.style.position).toBe('')
        const scrim = sheet.parentElement!
        // A drag that starts inside the sheet and ends on the scrim is not a dismissal.
        fireEvent.pointerDown(sheet); fireEvent.click(scrim)
        expect(screen.getByRole('dialog')).toBeInTheDocument()
        fireEvent.pointerDown(scrim); fireEvent.click(scrim)
        expect(screen.queryByRole('dialog')).toBeNull()
    })

    it('keeps a model panel within the viewport when the portal content is enlarged', () => {
        vi.stubGlobal('innerHeight', 960)
        vi.stubGlobal('innerWidth', 1200)
        render(<Demo />)
        const trigger = screen.getByRole('button', { name: 'Model' })
        trigger.getBoundingClientRect = () => new DOMRect(920, 100, 212, 64)
        fireEvent.click(trigger)
        const panel = screen.getByRole('dialog')
        Object.defineProperty(panel, 'currentCSSZoom', { value: 2, configurable: true })
        act(() => { window.dispatchEvent(new Event('resize')) })
        expect(panel.style.left).toBe('232px')
        expect(panel.style.top).toBe('86px')
        expect(panel.style.maxHeight).toContain('386px')
        expect(2 * (parseFloat(panel.style.left) + parseFloat(panel.style.width))).toBeLessThan(window.innerWidth)
    })

    it('keeps the side it opened on when its content grows', () => {
        // A trigger near the bottom: a short panel fits below, a tall one would flip above without the lock.
        const rect = { top: 560, bottom: 592, left: 40, right: 184, width: 144, height: 32, x: 40, y: 560, toJSON: () => ({}) }
        vi.stubGlobal('innerHeight', 768); vi.stubGlobal('innerWidth', 1024)
        let height = 120
        const original = Object.getOwnPropertyDescriptor(HTMLElement.prototype, 'offsetHeight')
        Object.defineProperty(HTMLElement.prototype, 'offsetHeight', { configurable: true, get() { return (this as HTMLElement).getAttribute('role') === 'dialog' ? height : 0 } })
        try {
            render(<Demo />)
            const trigger = screen.getByRole('button', { name: 'Model' })
            trigger.getBoundingClientRect = () => rect as DOMRect
            fireEvent.click(trigger)
            const panel = screen.getByRole('dialog')
            expect(panel.style.top).toBe('596px')
            expect(panel.style.width).toBe('360px')
            height = 420
            act(() => { window.dispatchEvent(new Event('resize')) })
            expect(panel.style.top).toBe('596px')
        } finally {
            if (original) Object.defineProperty(HTMLElement.prototype, 'offsetHeight', original)
        }
    })
})
