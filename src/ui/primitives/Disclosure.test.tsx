import { fireEvent, render, screen } from '@testing-library/react'
import { describe, expect, it, vi } from 'vitest'
import { Disclosure } from './Disclosure'

describe('Disclosure', () => {
    it('opens and closes its panel from the header', () => {
        render(
            <Disclosure title="Ties" summary="Nothing yet">
                <label>
                    Allies
                    <input />
                </label>
            </Disclosure>,
        )

        const header = screen.getByRole('button', { name: 'Ties' })
        expect(header).toHaveAttribute('aria-expanded', 'false')
        expect(header).toHaveAccessibleDescription('Nothing yet')
        expect(screen.queryByRole('textbox', { name: 'Allies' })).toBeNull()

        fireEvent.click(header)
        expect(header).toHaveAttribute('aria-expanded', 'true')
        expect(screen.getByRole('region', { name: 'Ties' })).toBeVisible()
        expect(screen.getByRole('textbox', { name: 'Allies' })).toBeVisible()
        // The summary describes the closed row only.
        expect(screen.queryByText('Nothing yet')).toBeNull()

        fireEvent.click(header)
        expect(header).toHaveAttribute('aria-expanded', 'false')
    })

    it('keeps what was typed while the row is closed', () => {
        render(
            <Disclosure title="Ties" defaultOpen>
                <label>
                    Allies
                    <input />
                </label>
            </Disclosure>,
        )

        fireEvent.change(screen.getByRole('textbox', { name: 'Allies' }), { target: { value: 'Bren' } })
        const header = screen.getByRole('button', { name: 'Ties' })
        fireEvent.click(header)
        fireEvent.click(header)

        expect(screen.getByRole('textbox', { name: 'Allies' })).toHaveValue('Bren')
    })

    it('leaves the state to its owner when it is controlled', () => {
        const onOpenChange = vi.fn()
        render(
            <Disclosure title="Ties" open={false} onOpenChange={onOpenChange}>
                Content
            </Disclosure>,
        )

        const header = screen.getByRole('button', { name: 'Ties' })
        fireEvent.click(header)

        expect(onOpenChange).toHaveBeenCalledWith(true)
        expect(header).toHaveAttribute('aria-expanded', 'false')
    })

    it('keeps header actions out of the toggle', () => {
        const onOpenChange = vi.fn()
        const onHide = vi.fn()
        render(
            <Disclosure title="Ties" onOpenChange={onOpenChange} actions={<button type="button" onClick={onHide}>Hide</button>}>
                Content
            </Disclosure>,
        )

        fireEvent.click(screen.getByRole('button', { name: 'Hide' }))

        expect(onHide).toHaveBeenCalledTimes(1)
        expect(onOpenChange).not.toHaveBeenCalled()
    })
})
