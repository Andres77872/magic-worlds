import { act, fireEvent, render, screen } from '@testing-library/react'
import { afterEach, describe, expect, it, vi } from 'vitest'
import { TypeToConfirmDialog } from './TypeToConfirmDialog'
import { confirmationPhrase, matchesConfirmationPhrase } from './common/confirmationPhrase'

function renderDialog(overrides: Partial<Parameters<typeof TypeToConfirmDialog>[0]> = {}) {
    const onConfirm = vi.fn()
    const onCancel = vi.fn()
    const view = render(
        <TypeToConfirmDialog
            open
            title="Delete Winter Court?"
            phrase="Winter Court"
            confirmLabel="Delete"
            onConfirm={onConfirm}
            onCancel={onCancel}
            {...overrides}
        >
            Everything in it is deleted.
        </TypeToConfirmDialog>,
    )
    return { ...view, onConfirm, onCancel }
}

describe('confirmationPhrase', () => {
    it('is the whole name when it is short', () => {
        expect(confirmationPhrase('Novel A')).toBe('Novel A')
    })

    it('is the first 30 characters of a long name, without a trailing space', () => {
        const phrase = confirmationPhrase('The Long Road to the Northern Citadel and Back')
        expect(phrase).toBe('The Long Road to the Northern')
        expect(confirmationPhrase('abcdefghijklmnopqrstuvwxyz0123456789')).toBe('abcdefghijklmnopqrstuvwxyz0123')
    })

    it('never cuts an emoji in half and reads line breaks as spaces', () => {
        const name = `${'🧙‍♀️'.repeat(29)}🐉🐉`
        expect(confirmationPhrase(name)).toBe(`${'🧙‍♀️'.repeat(29)}🐉`)
        expect(confirmationPhrase('Two\n  lines')).toBe('Two lines')
    })

    it('matches whatever the letter case and the surrounding space', () => {
        expect(matchesConfirmationPhrase('  winter   court ', 'Winter Court')).toBe(true)
        expect(matchesConfirmationPhrase('Winter Cour', 'Winter Court')).toBe(false)
    })
})

describe('TypeToConfirmDialog', () => {
    afterEach(() => vi.unstubAllGlobals())

    it('enables the destructive button only once the text matches', () => {
        const { onConfirm } = renderDialog()
        const submit = screen.getByRole('button', { name: 'Delete' })
        const field = screen.getByLabelText('Confirmation text')
        expect(submit).toBeDisabled()

        fireEvent.change(field, { target: { value: 'Winter' } })
        expect(submit).toBeDisabled()
        expect(screen.getByText('That doesn’t match yet.')).toBeInTheDocument()
        fireEvent.click(submit)
        expect(onConfirm).not.toHaveBeenCalled()

        fireEvent.change(field, { target: { value: 'winter court ' } })
        expect(submit).toBeEnabled()
        fireEvent.click(submit)
        expect(onConfirm).toHaveBeenCalledTimes(1)
    })

    it('lets the text be copied with the button and pasted into the field', async () => {
        const writeText = vi.fn(async () => undefined)
        vi.stubGlobal('navigator', { ...navigator, clipboard: { writeText } })
        renderDialog()

        await act(async () => {
            fireEvent.click(screen.getByRole('button', { name: 'Copy the text' }))
        })
        expect(writeText).toHaveBeenCalledWith('Winter Court')
        expect(screen.getByRole('button', { name: 'Text copied' })).toBeInTheDocument()

        // Neither copying the shown text nor pasting into the field is cancelled.
        expect(fireEvent.copy(screen.getByTestId('confirmation-phrase'))).toBe(true)
        const field = screen.getByLabelText('Confirmation text')
        expect(fireEvent.paste(field)).toBe(true)
        fireEvent.change(field, { target: { value: 'Winter Court' } })
        expect(screen.getByRole('button', { name: 'Delete' })).toBeEnabled()
    })

    it('confirms with Enter once the text matches', () => {
        const { onConfirm } = renderDialog()
        const field = screen.getByLabelText('Confirmation text')
        fireEvent.submit(field.closest('form')!)
        expect(onConfirm).not.toHaveBeenCalled()
        fireEvent.change(field, { target: { value: 'Winter Court' } })
        fireEvent.submit(field.closest('form')!)
        expect(onConfirm).toHaveBeenCalledTimes(1)
    })

    it('shows why the last attempt failed and cannot be dismissed while working', () => {
        const { onCancel, onConfirm } = renderDialog({ isProcessing: true, processingLabel: 'Deleting…', error: 'End the call first.' })
        expect(screen.getByRole('alert')).toHaveTextContent('End the call first.')
        expect(screen.getByRole('button', { name: 'Deleting…' })).toBeDisabled()
        fireEvent.click(screen.getByRole('button', { name: 'Cancel' }))
        expect(onCancel).not.toHaveBeenCalled()
        expect(onConfirm).not.toHaveBeenCalled()
    })

    it('starts empty again when it is reopened', () => {
        const { rerender, onConfirm, onCancel } = renderDialog()
        fireEvent.change(screen.getByLabelText('Confirmation text'), { target: { value: 'Winter Court' } })
        const dialog = (open: boolean) => (
            <TypeToConfirmDialog open={open} title="Delete Winter Court?" phrase="Winter Court" confirmLabel="Delete" onConfirm={onConfirm} onCancel={onCancel}>
                Everything in it is deleted.
            </TypeToConfirmDialog>
        )
        rerender(dialog(false))
        rerender(dialog(true))
        expect(screen.getByLabelText('Confirmation text')).toHaveValue('')
        expect(screen.getByRole('button', { name: 'Delete' })).toBeDisabled()
    })
})
