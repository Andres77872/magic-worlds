import { useState } from 'react'
import { act, fireEvent, render, screen } from '@testing-library/react'
import { describe, expect, it, vi } from 'vitest'
import { AssistantComposer } from './AssistantComposer'

describe('shared assistant composer', () => {
    it('keeps a controlled draft through preparation and clears only when the owner asks', () => {
        const send = vi.fn()
        function Draft() {
            const [value, setValue] = useState('  Keep the original question  ')
            return <AssistantComposer streaming={false} value={value} onValueChange={setValue} clearOnSubmit={false} submitLabel="Review prompt" onSend={send} onStop={() => {}} />
        }
        render(<Draft />)
        fireEvent.click(screen.getByRole('button', { name: 'Review prompt' }))
        expect(send).toHaveBeenCalledExactlyOnceWith('Keep the original question')
        expect(screen.getByRole('textbox')).toHaveValue('  Keep the original question  ')
        fireEvent.change(screen.getByRole('textbox'), { target: { value: 'A revised question' } })
        expect(screen.getByRole('textbox')).toHaveValue('A revised question')
    })

    it('preserves default send behavior, multiline input, and composition input', () => {
        const send = vi.fn()
        render(<AssistantComposer streaming={false} onSend={send} onStop={() => {}} />)
        const input = screen.getByRole('textbox')
        fireEvent.change(input, { target: { value: 'A question' } })
        fireEvent.keyDown(input, { key: 'Enter', isComposing: true })
        fireEvent.keyDown(input, { key: 'Enter', keyCode: 229 })
        fireEvent.keyDown(input, { key: 'Enter', repeat: true })
        fireEvent.keyDown(input, { key: 'Enter', shiftKey: true })
        expect(send).not.toHaveBeenCalled()
        fireEvent.keyDown(input, { key: 'Enter' })
        expect(send).toHaveBeenCalledExactlyOnceWith('A question')
        expect(input).toHaveValue('')
    })

    it('keeps the follow-up editable through Stop, then sends it once and returns focus to the field', () => {
        const send = vi.fn()
        const stop = vi.fn()
        const { rerender } = render(<AssistantComposer streaming onSend={send} onStop={stop} />)
        const input = screen.getByRole('textbox')
        const draft = 'Where did she go?\nWho followed?'
        fireEvent.change(input, { target: { value: draft } })
        fireEvent.keyDown(input, { key: 'Enter' })
        fireEvent.click(screen.getByRole('button', { name: 'Stop response' }))
        expect(stop).toHaveBeenCalledOnce()
        expect(send).not.toHaveBeenCalled()
        rerender(<AssistantComposer streaming={false} onSend={send} onStop={stop} />)
        expect(input).toHaveValue(draft)
        fireEvent.click(screen.getByRole('button', { name: 'Send message' }))
        expect(send).toHaveBeenCalledExactlyOnceWith(draft)
        expect(input).toHaveFocus()
        expect(input).toHaveValue('')
        expect(screen.getByRole('button', { name: 'Send message' })).toBeDisabled()
    })

    it('does not send a draft from a closed composer when a pending key check finishes', async () => {
        const send = vi.fn()
        let decide!: (ready: boolean) => void
        const { unmount } = render(<AssistantComposer streaming={false} onSend={send} onStop={() => {}}
            gate={() => new Promise<boolean>(resolve => { decide = resolve })} />)
        fireEvent.change(screen.getByRole('textbox'), { target: { value: 'Look up Mira' } })
        fireEvent.click(screen.getByRole('button', { name: 'Send message' }))
        unmount()
        await act(async () => decide(true))
        expect(send).not.toHaveBeenCalled()
    })

    it('keeps the message typed while a gate decides, then sends what is typed when it says yes', async () => {
        const send = vi.fn()
        let decide!: (go: boolean) => void
        const gate = vi.fn(() => new Promise<boolean>(resolve => { decide = resolve }))
        render(<AssistantComposer streaming={false} onSend={send} onStop={() => {}} gate={gate} notice={<p>Key needed</p>} />)
        const input = screen.getByRole('textbox')
        fireEvent.change(input, { target: { value: 'First wording' } })
        fireEvent.keyDown(input, { key: 'Enter' })
        expect(screen.getByText('Key needed')).toBeInTheDocument()
        expect(send).not.toHaveBeenCalled()
        expect(input).toHaveValue('First wording')
        // A second Enter while it waits does not ask twice.
        fireEvent.keyDown(input, { key: 'Enter' })
        expect(gate).toHaveBeenCalledTimes(1)

        fireEvent.change(input, { target: { value: 'Reworded while waiting' } })
        await act(async () => { decide(true) })
        expect(send).toHaveBeenCalledExactlyOnceWith('Reworded while waiting')
        expect(input).toHaveValue('')
    })

    it('sends nothing and keeps the message when the gate says no', async () => {
        const send = vi.fn()
        let decide!: (go: boolean) => void
        render(<AssistantComposer streaming={false} onSend={send} onStop={() => {}} gate={() => new Promise<boolean>(resolve => { decide = resolve })} />)
        const input = screen.getByRole('textbox')
        fireEvent.change(input, { target: { value: 'Still mine' } })
        fireEvent.keyDown(input, { key: 'Enter' })
        await act(async () => { decide(false) })
        expect(send).not.toHaveBeenCalled()
        expect(input).toHaveValue('Still mine')
        // It can be sent again afterwards.
        fireEvent.keyDown(input, { key: 'Enter' })
        await act(async () => { decide(true) })
        expect(send).toHaveBeenCalledExactlyOnceWith('Still mine')
    })

    it('sends at once when the gate has nothing to ask', () => {
        const send = vi.fn()
        render(<AssistantComposer streaming={false} onSend={send} onStop={() => {}} gate={() => true} />)
        fireEvent.change(screen.getByRole('textbox'), { target: { value: 'Go' } })
        fireEvent.keyDown(screen.getByRole('textbox'), { key: 'Enter' })
        expect(send).toHaveBeenCalledExactlyOnceWith('Go')
    })
})
