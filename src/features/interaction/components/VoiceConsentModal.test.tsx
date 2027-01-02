import { fireEvent, render, screen, within } from '@testing-library/react'
import { describe, expect, it, vi } from 'vitest'
import { CONSENT_COPY } from '@/features/legal/documents'
import { VoiceConsentModal } from './VoiceConsentModal'

describe('VoiceConsentModal', () => {
    it('shows the expanded Fish processing disclosure before accepting voice-v3, without a draft notice', () => {
        render(<VoiceConsentModal open consentVersion="voice-v3" onAccept={vi.fn()} onDecline={vi.fn()} />)
        expect(screen.getByText(CONSENT_COPY['voice-v3'].en.processing)).toBeInTheDocument()
        expect(screen.getByText(/Fish Audio/)).toBeInTheDocument()
        expect(screen.queryByTestId('voice-consent-draft')).toBeNull()
    })

    it('accepts or declines consent from the modal controls', () => {
        const onAccept = vi.fn()
        const onDecline = vi.fn()
        render(<VoiceConsentModal open onAccept={onAccept} onDecline={onDecline} />)

        fireEvent.click(screen.getByRole('button', { name: 'I consent and start call' }))
        expect(onAccept).toHaveBeenCalledTimes(1)

        fireEvent.click(screen.getByRole('button', { name: 'Not now' }))
        expect(onDecline).toHaveBeenCalledTimes(1)
    })

    it('surfaces stale consent as a required review state', () => {
        render(<VoiceConsentModal open staleConsent onAccept={vi.fn()} onDecline={vi.fn()} />)

        const dialog = screen.getByRole('dialog', { name: 'Review voice consent' })
        expect(within(dialog).getByText('Consent update required')).toBeInTheDocument()
        expect(within(dialog).getByText(/changed since your last call/i)).toBeInTheDocument()
    })

    it('disables both actions while the consent is being recorded', () => {
        const onAccept = vi.fn()
        render(<VoiceConsentModal open isAccepting onAccept={onAccept} onDecline={vi.fn()} />)

        const accept = screen.getByRole('button', { name: 'Starting…' })
        expect(accept).toBeDisabled()
        fireEvent.click(accept)
        expect(onAccept).not.toHaveBeenCalled()
        expect(screen.getByRole('button', { name: 'Not now' })).toBeDisabled()
    })
})
