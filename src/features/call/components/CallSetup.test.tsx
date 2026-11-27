import { fireEvent, render, screen, within } from '@testing-library/react'
import { describe, expect, it, vi } from 'vitest'
import type { CharacterVoiceV2 } from '@/shared/types'
import { CallSetup, type CallSetupProps } from './CallSetup'

function voice(key: string, name: string): CharacterVoiceV2 {
    return { schema_version: 2, provider: 'elevenlabs', voice_key: key, voice_name: name, settings: null, emotion: null, language_code: null, preset_id: null, preset_name: null }
}

const CHARACTER = voice('vk_character', 'Eldrin')
const PICK = voice('vk_pick', 'Rowan')

function renderSetup(props: Partial<CallSetupProps> = {}) {
    const onPick = vi.fn()
    const onChooseVoice = vi.fn()
    render(<CallSetup name="Lyra" characterVoice={CHARACTER} pick={null} onPick={onPick} onChooseVoice={onChooseVoice} {...props} />)
    return { onPick, onChooseVoice, change: screen.getByRole('button', { name: 'Change voice' }) }
}

describe('CallSetup', () => {
    it('shows the chat’s voice when nothing was picked for calls', () => {
        renderSetup()
        expect(screen.getByTestId('call-setup-voice')).toHaveTextContent('Eldrin')
        expect(screen.queryByText('Calls only')).not.toBeInTheDocument()
        expect(screen.queryByRole('button', { name: 'Use the character’s voice' })).not.toBeInTheDocument()
        expect(screen.queryByRole('status')).not.toBeInTheDocument()
    })

    it('names the default call voice for a character without one', () => {
        renderSetup({ characterVoice: null })
        expect(screen.getByTestId('call-setup-voice')).toHaveTextContent('Default call voice')
    })

    it('marks a pick as calls only, and goes back to the character’s voice', () => {
        const { onPick } = renderSetup({ pick: PICK })
        expect(screen.getByTestId('call-setup-voice')).toHaveTextContent('Rowan')
        expect(screen.getByText('Calls only')).toBeInTheDocument()
        expect(screen.getByText(/Used for your calls with Lyra/)).toBeInTheDocument()
        fireEvent.click(screen.getByRole('button', { name: 'Use the character’s voice' }))
        expect(onPick).toHaveBeenCalledWith(null)
    })

    it('“Change voice” asks the host for the voice list and opens nothing of its own', () => {
        const { onChooseVoice, onPick, change } = renderSetup()
        fireEvent.click(change)
        expect(onChooseVoice).toHaveBeenCalledTimes(1)
        expect(onPick).not.toHaveBeenCalled()
        expect(screen.queryByRole('dialog')).not.toBeInTheDocument()
        // Where focus returns when the host's voice list closes.
        expect(change).toHaveAttribute('data-step-return')
    })

    it('says when the voice cannot take calls and leads with changing it', () => {
        const { change } = renderSetup({ voiceUnavailable: true, playsAs: 'Maren' })
        expect(screen.getByTestId('call-setup-voice-unavailable')).toHaveTextContent(/can’t take calls right now/)
        expect(screen.getByRole('status')).toBe(screen.getByTestId('call-setup-voice-unavailable'))
        // A voice that cannot start the call is not "played as" anything.
        expect(screen.queryByTestId('call-setup-plays-as')).not.toBeInTheDocument()
        expect(change).toBeEnabled()
        expect(change).toHaveClass('bg-ember-500')
    })

    it('names the voice a call starts with in place of the one chosen', () => {
        const { change } = renderSetup({ playsAs: 'Maren' })
        expect(screen.getByTestId('call-setup-plays-as')).toHaveTextContent('Plays as Maren')
        expect(screen.getByRole('status')).toHaveTextContent('Plays as Maren')
        expect(change).not.toHaveClass('bg-ember-500')
    })

    it('hosts the conversation-model control and disables its actions while starting', () => {
        renderSetup({ pick: PICK, disabled: true, model: <span data-testid="model-control">Haiku</span> })

        const setup = screen.getByTestId('call-setup')
        expect(within(setup).getByText('Conversation model')).toBeInTheDocument()
        expect(within(setup).getByTestId('model-control')).toBeInTheDocument()
        expect(screen.getByRole('button', { name: 'Change voice' })).toBeDisabled()
        expect(screen.getByRole('button', { name: 'Use the character’s voice' })).toBeDisabled()
    })
})
