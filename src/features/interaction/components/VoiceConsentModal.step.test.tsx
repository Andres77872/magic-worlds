import { useState } from 'react'
import { fireEvent, render, screen, within } from '@testing-library/react'
import { describe, expect, it, vi } from 'vitest'
import { VoiceConsentModal, type VoiceConsentStep } from './VoiceConsentModal'

/** A setup with a control that opens the step (`data-step-return`, as the call setup's "Change voice") and a field. */
function Harness({ onAccept = vi.fn(), onDecline = vi.fn(), onBack }: { onAccept?: () => void; onDecline?: () => void; onBack?: () => void }) {
    const [choosing, setChoosing] = useState(false)
    const [note, setNote] = useState('')
    const back = () => {
        onBack?.()
        setChoosing(false)
    }
    const step: VoiceConsentStep | null = choosing ? {
        title: 'Voice for Lyra',
        onBack: back,
        body: (
            <ul>
                <li><button type="button" onClick={back}>Use Maren</button></li>
            </ul>
        ),
    } : null
    return (
        <VoiceConsentModal
            open
            onAccept={onAccept}
            onDecline={onDecline}
            step={step}
            setup={(
                <section aria-label="Call setup">
                    <input aria-label="A note for the call" value={note} onChange={event => setNote(event.target.value)} />
                    <button type="button" data-step-return onClick={() => setChoosing(true)}>Change voice</button>
                </section>
            )}
        />
    )
}

describe('VoiceConsentModal step', () => {
    it('shows the step in the same dialog, in place of the setup', () => {
        render(<Harness />)
        fireEvent.click(screen.getByRole('button', { name: 'Change voice' }))

        expect(screen.getAllByRole('dialog')).toHaveLength(1)
        const dialog = screen.getByRole('dialog', { name: 'Voice for Lyra' })
        expect(within(dialog).getByRole('button', { name: 'Use Maren' })).toBeInTheDocument()
        expect(screen.getByTestId('voice-consent-setup')).not.toBeVisible()
        expect(within(dialog).queryByRole('button', { name: 'Change voice' })).not.toBeInTheDocument()
        // The footer is the way back, not the start.
        expect(within(dialog).getByRole('button', { name: 'Back to call setup' })).toBeInTheDocument()
        expect(within(dialog).queryByRole('button', { name: 'I consent and start call' })).not.toBeInTheDocument()
        expect(within(dialog).queryByRole('button', { name: 'Not now' })).not.toBeInTheDocument()
    })

    it('moves focus into the step, and back to the control that opened it', () => {
        render(<Harness />)
        const change = screen.getByRole('button', { name: 'Change voice' })
        change.focus()
        fireEvent.click(change)
        expect(screen.getByTestId('voice-consent-step')).toHaveFocus()

        fireEvent.click(screen.getByRole('button', { name: 'Back to call setup' }))
        expect(screen.getByRole('dialog', { name: 'Start a voice call' })).toBeInTheDocument()
        expect(screen.getByRole('button', { name: 'Change voice' })).toHaveFocus()
    })

    it('Escape and the close button go back to the setup instead of declining', () => {
        const onDecline = vi.fn()
        const onBack = vi.fn()
        render(<Harness onDecline={onDecline} onBack={onBack} />)

        fireEvent.click(screen.getByRole('button', { name: 'Change voice' }))
        fireEvent.keyDown(document, { key: 'Escape' })
        expect(onBack).toHaveBeenCalledTimes(1)
        expect(screen.getByRole('dialog', { name: 'Start a voice call' })).toBeInTheDocument()
        expect(screen.getByRole('button', { name: 'Change voice' })).toHaveFocus()

        fireEvent.click(screen.getByRole('button', { name: 'Change voice' }))
        fireEvent.click(screen.getByRole('button', { name: 'Close' }))
        expect(onBack).toHaveBeenCalledTimes(2)
        expect(onDecline).not.toHaveBeenCalled()

        // Without a step, Escape declines as before.
        fireEvent.keyDown(document, { key: 'Escape' })
        expect(onDecline).toHaveBeenCalledTimes(1)
    })

    it('keeps what was set in the setup while the step shows', () => {
        render(<Harness />)
        fireEvent.change(screen.getByRole('textbox', { name: 'A note for the call' }), { target: { value: 'Ask about the lighthouse' } })
        fireEvent.click(screen.getByRole('button', { name: 'Change voice' }))
        fireEvent.click(screen.getByRole('button', { name: 'Use Maren' }))
        expect(screen.getByRole('textbox', { name: 'A note for the call' })).toHaveValue('Ask about the lighthouse')
        expect(screen.getByRole('button', { name: 'Change voice' })).toHaveFocus()
    })
})
