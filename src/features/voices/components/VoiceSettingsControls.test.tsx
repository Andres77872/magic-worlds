import { beforeEach as beforeEachGrantedFeatures } from 'vitest'
import { setAllTestFeatureFlags as grantFixtureFeatures } from '@/shared/hooks/testing/featureFlagTestUtils'
beforeEachGrantedFeatures(() => grantFixtureFeatures(true))
import { fireEvent, render, screen } from '@testing-library/react'
import { describe, expect, it, vi } from 'vitest'
import type { VoiceSurfaceCapabilities } from '@/shared'
import { surfaceCapabilitiesFor } from '@/shared/voice'
import { CAPABILITIES_EL_PLUS } from '../fixtures'
import { normalizeSettingsForWrite } from '../voiceSettings'
import { ControlSlider } from './ControlSlider'
import { VoiceSettingsControls, visibleControls } from './VoiceSettingsControls'

const standard = surfaceCapabilitiesFor(CAPABILITIES_EL_PLUS, 'preview', 'standard') as VoiceSurfaceCapabilities

describe('VoiceSettingsControls (R1-FE-02, D13)', () => {
    it('renders stability and similarity with the server’s ranges and defaults, and no speed slider', () => {
        render(<VoiceSettingsControls surface={standard} settings={null} onChange={vi.fn()} />)
        const stability = screen.getByLabelText('Stability')
        expect(stability).toHaveAttribute('min', '0')
        expect(stability).toHaveAttribute('max', '1')
        expect(stability).toHaveAttribute('step', '0.05')
        expect(stability).toHaveValue('0.5')
        expect(screen.getByLabelText('Similarity')).toHaveValue('0.75')
        // The server ranges speed, but the recipe offers only stability and similarity (v4 and v4 Turbo).
        expect(standard.controls.some((spec) => spec.key === 'speed')).toBe(true)
        expect(screen.queryByLabelText('Speed')).not.toBeInTheDocument()
        expect(screen.queryByText(/Style/i)).not.toBeInTheDocument()
        expect(screen.queryByText(/speaker boost/i)).not.toBeInTheDocument()
    })

    it('never shows a control the server does not mark editable or ranges', () => {
        const surface: VoiceSurfaceCapabilities = {
            ...standard,
            controls: [
                { ...standard.controls[0], user_editable: false },
                { key: 'style', min: 0, max: 1, step: 0.05, default: 0, user_editable: true },
                { key: 'use_speaker_boost', default: true, user_editable: true },
                { ...standard.controls[1], min: undefined },
                standard.controls[2],
            ],
        }
        expect(visibleControls(surface)).toEqual([])
        expect(visibleControls(standard).map((spec) => spec.key)).toEqual(['stability', 'similarity_boost'])
        expect(visibleControls(null)).toEqual([])
    })

    it('quantizes a change and keeps the other values, a stored speed included', () => {
        const onChange = vi.fn()
        render(<VoiceSettingsControls surface={standard} settings={{ stability: 0.4, speed: 1.1 }} onChange={onChange} />)
        fireEvent.change(screen.getByLabelText('Similarity'), { target: { value: '0.83' } })
        expect(onChange).toHaveBeenCalledWith({ stability: 0.4, speed: 1.1, similarity_boost: 0.85 })
    })

    it('tags a slider at the voice default with "Voice default" (05 §5.1)', () => {
        render(<VoiceSettingsControls surface={standard} settings={{ stability: 0.4 }} onChange={vi.fn()} />)
        const tagOf = (label: string) => screen.getByLabelText(label).closest('div.flex-col')?.querySelector('[data-testid="control-default-tag"]') ?? null
        expect(tagOf('Stability')).toBeNull()
        expect(tagOf('Similarity')).toHaveTextContent('Voice default')
        expect(screen.getByLabelText('Similarity')).toHaveAttribute('aria-valuetext', 'Similarity 0.75, closer to the voice, Voice default')
        expect(screen.getByLabelText('Stability')).toHaveAttribute('aria-valuetext', 'Stability 0.40, more expressive')
    })

    it('leaves the console slider without the tag, end labels or notice unless the host asks for them', () => {
        // A V2 control at its default, with none of the opt-in props the recipe passes.
        render(<ControlSlider label="Stability" value={0.5} min={0} max={1} step={0.05} defaultValue={0.5} onChange={vi.fn()} />)
        expect(screen.queryByTestId('control-default-tag')).not.toBeInTheDocument()
        expect(screen.queryByTestId('control-ends')).not.toBeInTheDocument()
        const stability = screen.getByLabelText('Stability')
        expect(stability).toHaveAttribute('aria-valuetext', '0.5')
        expect(stability).not.toHaveAttribute('aria-describedby')
        // The row holds exactly the header and the track, as before the opt-in slots.
        expect(stability.parentElement?.children).toHaveLength(2)
    })

    it('labels the stability and similarity ends (05 §5.1, §9.3, §10)', () => {
        render(<VoiceSettingsControls surface={standard} settings={{ stability: 0.7, speed: 1.05 }} onChange={vi.fn()} />)
        const endsOf = (label: string) => screen.getByLabelText(label).parentElement?.querySelector('[data-testid="control-ends"]') ?? null
        expect(endsOf('Stability')).toHaveTextContent(/^More expressiveMore consistent$/)
        expect(endsOf('Similarity')).toHaveTextContent(/^LooserCloser to the voice$/)
        expect(screen.getByLabelText('Stability')).toHaveAttribute('aria-valuetext', 'Stability 0.70, more consistent')
        expect(screen.getByText('0.75')).toBeInTheDocument()
        expect(screen.queryByText('1.05×')).not.toBeInTheDocument()
    })

    it('names no end at the middle of the range', () => {
        render(<VoiceSettingsControls surface={standard} settings={{ stability: 0.5 }} onChange={vi.fn()} />)
        expect(screen.getByLabelText('Stability')).toHaveAttribute('aria-valuetext', 'Stability 0.50, Voice default')
    })

    describe('a stored value outside the range (AC-E2)', () => {
        const flagOf = (key: string) => screen.queryAllByTestId('recipe-out-of-range').find((node) => node.getAttribute('data-key') === key) ?? null

        it('shows it clamped and flagged under its slider, and writes nothing until the user acts', () => {
            const onChange = vi.fn()
            render(<VoiceSettingsControls surface={standard} settings={{ stability: 0.4, similarity_boost: 1.3 }} onChange={onChange} />)
            const similarity = screen.getByLabelText('Similarity')
            expect(similarity).toHaveValue('1')
            expect(screen.getByText('1.00')).toBeInTheDocument()
            expect(screen.queryByText('1.30')).not.toBeInTheDocument()
            const flag = flagOf('similarity_boost') as HTMLElement
            expect(flag).toHaveTextContent('Similarity was saved as 1.30, outside the supported range, so it shows as 1.00. Saving this voice stores 1.00.')
            expect(flag).toHaveAttribute('role', 'note')
            // The flag describes its slider.
            expect(similarity.getAttribute('aria-describedby')).toBe(flag.parentElement?.id)
            expect(flagOf('stability')).toBeNull()
            expect(onChange).not.toHaveBeenCalled()
        })

        it('flags a value below the range too, and clears the flag once the slider moves', () => {
            const onChange = vi.fn()
            const { rerender } = render(<VoiceSettingsControls surface={standard} settings={{ stability: -0.1, similarity_boost: -0.2 }} onChange={onChange} />)
            expect(flagOf('stability')).toHaveTextContent('saved as -0.10')
            expect(flagOf('stability')).toHaveTextContent('stores 0.00')
            expect(flagOf('similarity_boost')).toHaveTextContent('Similarity was saved as -0.20, outside the supported range, so it shows as 0.00.')
            fireEvent.change(screen.getByLabelText('Stability'), { target: { value: '0.6' } })
            expect(onChange).toHaveBeenCalledWith({ stability: 0.6, similarity_boost: -0.2 })
            rerender(<VoiceSettingsControls surface={standard} settings={{ stability: 0.6, similarity_boost: -0.2 }} onChange={onChange} />)
            expect(flagOf('stability')).toBeNull()
            expect(flagOf('similarity_boost')).not.toBeNull()
        })

        it('never flags a stored speed: the form keeps it and a save drops it (writes are stability and similarity)', () => {
            const onChange = vi.fn()
            render(<VoiceSettingsControls surface={standard} settings={{ speed: 1.35 }} onChange={onChange} />)
            expect(screen.queryByLabelText('Speed')).not.toBeInTheDocument()
            expect(flagOf('speed')).toBeNull()
            fireEvent.change(screen.getByLabelText('Stability'), { target: { value: '0.6' } })
            expect(onChange).toHaveBeenCalledWith({ speed: 1.35, stability: 0.6 })
            expect(normalizeSettingsForWrite({ speed: 1.35, stability: 0.6 }, standard.controls)).toEqual({ stability: 0.6 })
        })

        it('flags it on the read-only recipe as well', () => {
            render(<VoiceSettingsControls surface={null} settings={{ stability: 1.5 }} onChange={vi.fn()} writeControls={standard.controls} />)
            expect(screen.getByText('Stability 1.5')).toBeInTheDocument()
            expect(flagOf('stability')).toHaveTextContent('Stability was saved as 1.50, outside the supported range. Saving this voice stores 1.00.')
        })

        it('shows an in-range value off the 0.05 grid as the save writes it, with no flag (05 §5.1, AC-E2)', () => {
            const onChange = vi.fn()
            render(<VoiceSettingsControls surface={standard} settings={{ stability: 0.43, speed: 1.12 }} onChange={onChange} />)
            const stability = screen.getByLabelText('Stability')
            expect(stability).toHaveValue('0.45')
            expect(screen.getByText('0.45')).toBeInTheDocument()
            expect(screen.queryByText('0.43')).not.toBeInTheDocument()
            expect(stability).toHaveAttribute('aria-valuetext', 'Stability 0.45, more expressive')
            expect(normalizeSettingsForWrite({ stability: 0.43, speed: 1.12 }, standard.controls)).toEqual({ stability: 0.45 })
            expect(screen.queryByTestId('recipe-out-of-range')).not.toBeInTheDocument()
            expect(onChange).not.toHaveBeenCalled()
        })

        it('never flags values inside the range, at its ends, or with float noise', () => {
            render(<VoiceSettingsControls surface={standard} settings={{ stability: 1, similarity_boost: 0, speed: 1.2000000000001 }} onChange={vi.fn()} />)
            expect(screen.queryByTestId('recipe-out-of-range')).not.toBeInTheDocument()
        })
    })

    it('"Use voice defaults" stores no settings', () => {
        const onChange = vi.fn()
        const { rerender } = render(<VoiceSettingsControls surface={standard} settings={{ stability: 0.4 }} onChange={onChange} />)
        fireEvent.click(screen.getByRole('button', { name: 'Use voice defaults' }))
        expect(onChange).toHaveBeenCalledWith(null)
        rerender(<VoiceSettingsControls surface={standard} settings={null} onChange={onChange} />)
        expect(screen.getByRole('button', { name: 'Use voice defaults' })).toBeDisabled()
    })

    it('shows read-only chips and a retry without capabilities', () => {
        const onRetry = vi.fn()
        render(<VoiceSettingsControls surface={null} settings={{ stability: 0.4, speed: 1.1 }} onChange={vi.fn()} onRetry={onRetry} />)
        expect(screen.getByTestId('recipe-controls-readonly')).toBeInTheDocument()
        expect(screen.getByText('Stability 0.4')).toBeInTheDocument()
        expect(screen.queryByRole('slider')).not.toBeInTheDocument()
        fireEvent.click(screen.getByRole('button', { name: 'Try again' }))
        expect(onRetry).toHaveBeenCalledTimes(1)
    })
})
