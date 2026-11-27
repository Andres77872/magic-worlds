import { createRef } from 'react'
import { act, fireEvent, render, screen } from '@testing-library/react'
import { afterEach, describe, expect, it, vi } from 'vitest'
import { Drawer } from './Drawer'

/** A viewport the test can resize: `matchMedia` answers for its width, and tells listeners when it changes. */
function viewport(width: number) {
    const listeners = new Set<() => void>()
    let current = width
    Object.defineProperty(window, 'matchMedia', {
        configurable: true,
        value: (query: string) => ({
            get matches() {
                const max = /max-width:\s*(\d+)px/.exec(query)
                const min = /min-width:\s*(\d+)px/.exec(query)
                return (!max || current <= Number(max[1])) && (!min || current >= Number(min[1]))
            },
            media: query,
            addEventListener: (_: string, listener: () => void) => listeners.add(listener),
            removeEventListener: (_: string, listener: () => void) => listeners.delete(listener),
        }),
    })
    return {
        resize(next: number) {
            current = next
            act(() => { for (const listener of listeners) listener() })
        },
    }
}

afterEach(() => {
    Reflect.deleteProperty(window, 'matchMedia')
})

function renderDrawer(props: Partial<Parameters<typeof Drawer>[0]> = {}) {
    const onClose = vi.fn()
    const bodyRef = createRef<HTMLDivElement>()
    render(
        <Drawer open onClose={onClose} title="Choose a voice" bodyRef={bodyRef} footer={<button type="button">Clear voice</button>} {...props}>
            <p>The lanterns along the harbour flickered.</p>
        </Drawer>,
    )
    return { onClose, bodyRef, dialog: screen.getByRole('dialog', { name: 'Choose a voice' }) }
}

describe('Drawer', () => {
    it('is a side panel by default, even on a phone', () => {
        viewport(375)
        const { dialog } = renderDrawer()
        expect(dialog).toHaveAttribute('data-presentation', 'side')
        expect(dialog).toHaveAttribute('aria-modal', 'true')
        expect(dialog).toHaveClass('h-full', 'max-w-md')
    })

    it('with `phoneSheet`, is a bottom sheet under 640px and a side panel above', () => {
        const screenSize = viewport(375)
        const { dialog } = renderDrawer({ phoneSheet: true, size: 'lg' })
        expect(dialog).toHaveAttribute('data-presentation', 'sheet')
        // At most 85% of the viewport, rising from the bottom edge; no side-panel width.
        expect(dialog).toHaveClass('max-h-[85vh]', 'rounded-t-xl')
        expect(dialog).not.toHaveClass('h-full')
        expect(dialog.parentElement).toHaveClass('items-end')

        screenSize.resize(1024)
        expect(dialog).toHaveAttribute('data-presentation', 'side')
        expect(dialog).toHaveClass('h-full', 'max-w-lg')

        screenSize.resize(639)
        expect(dialog).toHaveAttribute('data-presentation', 'sheet')
    })

    it('is a side panel where the media query cannot be asked', () => {
        const { dialog } = renderDrawer({ phoneSheet: true })
        expect(dialog).toHaveAttribute('data-presentation', 'side')
    })

    it('keeps its header, scrolling body and footer as a sheet', () => {
        viewport(375)
        const { bodyRef, onClose } = renderDrawer({ phoneSheet: true })
        expect(bodyRef.current).toHaveTextContent('The lanterns along the harbour flickered.')
        expect(bodyRef.current).toHaveClass('overflow-y-auto')
        expect(screen.getByRole('button', { name: 'Clear voice' })).toBeInTheDocument()

        fireEvent.click(screen.getByRole('button', { name: 'Close' }))
        expect(onClose).toHaveBeenCalledTimes(1)
        fireEvent.keyDown(document, { key: 'Escape' })
        expect(onClose).toHaveBeenCalledTimes(2)
    })

    it('moves focus into the panel and returns it to the opener', async () => {
        viewport(375)
        const opener = document.createElement('button')
        document.body.appendChild(opener)
        opener.focus()
        const onClose = vi.fn()
        const view = render(<Drawer open phoneSheet onClose={onClose} title="Choose a voice"><button type="button">Use Eldrin</button></Drawer>)
        expect(screen.getByRole('button', { name: 'Close' })).toHaveFocus()

        view.rerender(<Drawer open={false} phoneSheet onClose={onClose} title="Choose a voice"><button type="button">Use Eldrin</button></Drawer>)
        expect(opener).toHaveFocus()
        opener.remove()
    })
})
