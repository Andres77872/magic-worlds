import { fireEvent, render, screen, within } from '@testing-library/react'
import { afterEach, describe, expect, it, vi } from 'vitest'
import { ChatComposer } from './ChatComposer'

function setup() {
    return {
        value: 'Did you hear that?',
        onValueChange: vi.fn(), onSubmit: vi.fn(), onStop: vi.fn(), onReset: vi.fn(),
        isLoading: false, isMutating: false, canReset: true, autoNarrate: false,
        onToggleAutoNarrate: vi.fn(), placeholder: 'Write to Lyra',
    }
}

afterEach(() => vi.unstubAllGlobals())

describe('Writing a chat message', () => {
    it('sends once on Enter and lets the keyboard finish a composition or insert a line first', () => {
        const props = setup()
        render(<ChatComposer {...props} />)
        const field = screen.getByRole('textbox', { name: 'Message' })
        expect(field).toHaveAccessibleDescription(/Shift \+ Enter/)
        expect(fireEvent.keyDown(field, { key: 'Enter', shiftKey: true })).toBe(true)
        expect(fireEvent.keyDown(field, { key: 'Enter', isComposing: true })).toBe(true)
        expect(fireEvent.keyDown(field, { key: 'Enter', keyCode: 229 })).toBe(true)
        fireEvent.keyDown(field, { key: 'Enter', repeat: true })
        expect(props.onSubmit).not.toHaveBeenCalled()
        fireEvent.keyDown(field, { key: 'Enter' })
        expect(props.onSubmit).toHaveBeenCalledOnce()
        expect(field).toHaveFocus()
    })

    it('keeps Return for new lines on touch and sends the draft only on explicit submission', () => {
        vi.stubGlobal('matchMedia', () => ({ matches: true, addEventListener: vi.fn(), removeEventListener: vi.fn() }))
        const props = setup()
        render(<ChatComposer {...props} />)
        const field = screen.getByRole('textbox')
        expect(field).toHaveAccessibleDescription(/Tap Send/)
        expect(field).toHaveAttribute('enterkeyhint', 'enter')
        expect(fireEvent.keyDown(field, { key: 'Enter' })).toBe(true)
        expect(props.onSubmit).not.toHaveBeenCalled()
        fireEvent.click(screen.getByRole('button', { name: 'Send message' }))
        expect(props.onSubmit).toHaveBeenCalledOnce()
        expect(field).toHaveFocus()
    })

    it('preserves the next draft while stopping a reply or waiting for a change', () => {
        const props = setup()
        const { rerender } = render(<ChatComposer {...props} isLoading />)
        const field = screen.getByRole('textbox')
        expect(fireEvent.keyDown(field, { key: 'Enter' })).toBe(true)
        expect(field).not.toBeDisabled()
        fireEvent.click(screen.getByRole('button', { name: 'Stop response' }))
        expect(props.onStop).toHaveBeenCalledOnce()
        rerender(<ChatComposer {...props} isMutating />)
        fireEvent.keyDown(field, { key: 'Enter' })
        expect(screen.getByRole('button', { name: 'Send message' })).toBeDisabled()
        expect(field).toHaveValue(props.value)
        expect(props.onSubmit).not.toHaveBeenCalled()
    })

    it('identifies the active image option and closes the settings with Escape, leaving the draft intact', () => {
        const props = setup()
        render(<ChatComposer {...props} imageStatus="on" imageControl={<button>Image settings</button>} />)
        const trigger = screen.getByRole('button', { name: /Chat settings.*Generated images on/ })
        expect(trigger).toHaveAttribute('aria-expanded', 'false')
        fireEvent.click(trigger)
        expect(trigger).toHaveAttribute('aria-expanded', 'true')
        const settings = screen.getByRole('group', { name: 'Chat settings' })
        expect(trigger).toHaveAttribute('aria-controls', settings.id)
        const child = within(settings).getByRole('button', { name: 'Image settings' })
        child.focus()
        fireEvent.keyDown(child, { key: 'Escape' })
        expect(trigger).toHaveFocus()
        expect(trigger).toHaveAttribute('aria-expanded', 'false')
        expect(screen.getByRole('textbox')).toHaveValue(props.value)
        expect(props.onReset).not.toHaveBeenCalled()
        expect(props.onSubmit).not.toHaveBeenCalled()
    })
})
