import { render, screen } from '@testing-library/react'
import { describe, expect, it } from 'vitest'
import { EFFECTIVE_BY_REASON, V2_VOICE, effectiveVoice } from '../fixtures'
import { EffectiveVoiceLabel, substitutedName } from './EffectiveVoiceLabel'

describe('EffectiveVoiceLabel (R1-FE-03, D35)', () => {
    it('is the plain name without a projection', () => {
        const { rerender } = render(<EffectiveVoiceLabel stored={{ ...V2_VOICE, voice_name: '', preset_name: 'Child girl' }} />)
        expect(screen.getByText('Child girl')).toBeInTheDocument()
        expect(screen.queryByTestId('voice-badges')).not.toBeInTheDocument()

        rerender(<EffectiveVoiceLabel stored={V2_VOICE} effective={null} />)
        expect(screen.getByText('Eldrin')).toBeInTheDocument()
        expect(screen.queryByTestId('voice-badges')).not.toBeInTheDocument()
        expect(screen.queryByText(/Plays as/)).not.toBeInTheDocument()
    })

    it('says which saved voice a copy was applied from, and not twice when that is its only name', () => {
        const { rerender } = render(<EffectiveVoiceLabel stored={{ ...V2_VOICE, preset_id: 'saved-1', preset_name: 'Harbour master' }} />)
        expect(screen.getByText('Eldrin')).toBeInTheDocument()
        expect(screen.getByTestId('voice-applied-from')).toHaveTextContent('Applied from “Harbour master”')

        // The copy carries no voice name: the saved voice's name is the name shown, and it is not repeated.
        rerender(<EffectiveVoiceLabel stored={{ ...V2_VOICE, voice_name: '', preset_id: 'saved-1', preset_name: 'Harbour master' }} />)
        expect(screen.getByText('Harbour master')).toBeInTheDocument()
        expect(screen.queryByTestId('voice-applied-from')).not.toBeInTheDocument()

        // A voice picked from the catalog was applied from nothing.
        rerender(<EffectiveVoiceLabel stored={{ ...V2_VOICE, preset_id: null, preset_name: null }} />)
        expect(screen.queryByTestId('voice-applied-from')).not.toBeInTheDocument()

        // On the saved voice's own card there is no copy: the origin is not said.
        rerender(<EffectiveVoiceLabel stored={{ ...V2_VOICE, preset_id: 'saved-1', preset_name: 'Harbour master' }} showOrigin={false} />)
        expect(screen.getByText('Eldrin')).toBeInTheDocument()
        expect(screen.queryByTestId('voice-applied-from')).not.toBeInTheDocument()
    })

    it('shows badges for a projection', () => {
        render(<EffectiveVoiceLabel stored={V2_VOICE} effective={effectiveVoice({ badges: ['leaving'] })} badgeContext={{ date: '2026-12-01T00:00:00Z' }} />)
        expect(screen.getByText('Eldrin')).toBeInTheDocument()
        expect(screen.getByText(/^Leaving on /)).toBeInTheDocument()
    })

    it('keeps the stored name and names the voice heard when substituted', () => {
        render(<EffectiveVoiceLabel stored={V2_VOICE} effective={EFFECTIVE_BY_REASON.voice_removed} />)
        expect(screen.getByText('Eldrin')).toBeInTheDocument()
        expect(screen.getByText('Plays as Maren')).toBeInTheDocument()
        expect(document.querySelector('[data-badge="replaced"]')).toHaveAttribute('title', 'Eldrin isn’t available; using Maren')
    })

    it('uses the projection name when the stored voice has none, then the fallback', () => {
        const { rerender } = render(<EffectiveVoiceLabel stored={{ ...V2_VOICE, voice_name: '' }} effective={effectiveVoice({ display_name: 'Eldrin' })} />)
        expect(screen.getByText('Eldrin')).toBeInTheDocument()
        rerender(<EffectiveVoiceLabel stored={null} fallback="Default narrator" />)
        expect(screen.getByText('Default narrator')).toBeInTheDocument()
    })

    it('hides badges on request', () => {
        render(<EffectiveVoiceLabel stored={V2_VOICE} effective={effectiveVoice({ badges: ['leaving'] })} showBadges={false} />)
        expect(screen.queryByTestId('voice-badges')).not.toBeInTheDocument()
    })

    it('names a substitution only when another voice plays', () => {
        expect(substitutedName(V2_VOICE, effectiveVoice({ substitution_reason: 'tier_fallback', display_name: 'Eldrin' }))).toBeNull()
        expect(substitutedName(V2_VOICE, EFFECTIVE_BY_REASON.voice_removed)).toBe('Maren')
        expect(substitutedName(V2_VOICE, null)).toBeNull()
        expect(substitutedName(V2_VOICE, effectiveVoice({ display_name: 'Maren' }))).toBeNull()
    })
})
