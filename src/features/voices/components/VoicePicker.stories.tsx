import { useState, type ComponentProps } from 'react'
import type { Decorator, Meta, StoryObj } from '@storybook/react-vite'
import type { EffectiveVoice, StoredCharacterVoice } from '@/shared'
import { voiceDisplayName } from '@/shared/voice'
import { Button } from '@/ui/primitives'
import { VoiceStoryProviders } from '../storybook/VoiceStoryProviders'
import { installVoiceStoryApi, type VoiceStoryApiOptions } from '../storybook/voiceStoryApi'
import { voiceFromCatalog } from '../voiceFromCatalog'
import { voiceFromPreset } from '../voiceFromPreset'
import { LIST_CATALOG, LIST_KEYS, LIST_SAVED, SAVED_FIRESIDE, SAVED_HARBOUR, SELA_LEAVING } from '../voiceListFixtures'
import { VoicePicker, VoicePickerBody } from './VoicePicker'

const HARBOUR_API: VoiceStoryApiOptions = { presets: [SAVED_HARBOUR, SAVED_FIRESIDE], catalog: LIST_CATALOG }

const withProviders: Decorator = function WithVoiceProviders(Story) {
    return (
        <VoiceStoryProviders>
            <Story />
        </VoiceStoryProviders>
    )
}

type PickerDemoProps = Omit<ComponentProps<typeof VoicePicker>, 'open' | 'onSelect' | 'onClose'> & {
    /** Open on load (the docs page shows it closed behind its trigger). */
    defaultOpen?: boolean
}

/** A voice field: the voice it holds, and the trigger that opens the picker into its drawer. */
function PickerDemo({ defaultOpen = false, currentVoice = null, currentEffectiveVoice = null, ...props }: PickerDemoProps) {
    const [open, setOpen] = useState(defaultOpen)
    const [voice, setVoice] = useState<StoredCharacterVoice | null>(currentVoice)
    const [effective, setEffective] = useState<EffectiveVoice | null>(currentEffectiveVoice)
    return (
        <div className="flex flex-col items-start gap-3">
            <p className="font-ui text-sm text-parchment-300">
                Voice: <span className="text-parchment-50">{voice ? voiceDisplayName(voice, effective) ?? 'Unnamed voice' : 'No voice'}</span>
            </p>
            <Button onClick={() => setOpen(true)}>Choose a voice</Button>
            <VoicePicker
                {...props}
                open={open}
                currentVoice={voice}
                currentEffectiveVoice={effective}
                onSelect={(next) => {
                    setVoice(next)
                    // The projection described the voice before.
                    setEffective(null)
                }}
                onClose={() => setOpen(false)}
            />
        </div>
    )
}

const meta = {
    title: 'Voices/VoicePicker',
    component: PickerDemo,
    tags: ['autodocs'],
    parameters: {
        layout: 'padded',
        docs: {
            description: {
                component:
                    'The voice picker for a character’s voice, the narrator and a call: the voice list under the voice in use, in a drawer that is a bottom sheet on a phone (under 640px). The row of the voice in use says what is actually heard and offers the owner’s prompts (“Switch to …”, “Choose a voice”). Opening it costs one read, none while the voice data is fresh. Every pick is a stored voice: a saved voice keeps its settings and its link, a voice from the catalog has none. Samples only: each voice’s own recorded sample is free; hearing a saved voice with its settings is Voice Studio’s preview. Every story runs against local fakes.',
            },
        },
    },
    beforeEach: (context) => installVoiceStoryApi(context.parameters.voiceApi as VoiceStoryApiOptions | undefined),
    decorators: [withProviders],
    argTypes: {
        defaultOpen: { control: 'boolean' },
        surface: { control: 'inline-radio', options: ['narration', 'call'] },
        title: { control: 'text' },
        language: { control: 'text' },
        currentVoice: { control: false },
        currentEffectiveVoice: { control: false },
        recommendedFor: { control: false },
        scope: { control: false },
    },
    args: {
        defaultOpen: true,
        memoryKey: 'story-character',
        title: 'Voice for Lyra Emberwick',
    },
} satisfies Meta<typeof PickerDemo>

export default meta
type Story = StoryObj<typeof meta>

export const NoVoiceYet: Story = {
    name: 'No voice yet',
    parameters: { voiceApi: HARBOUR_API },
}

export const SavedVoiceInUse: Story = {
    name: 'A saved voice in use',
    args: { currentVoice: voiceFromPreset(SAVED_HARBOUR) },
    parameters: { voiceApi: HARBOUR_API },
}

export const LeavingVoice: Story = {
    name: 'The voice in use is leaving',
    args: {
        currentVoice: voiceFromCatalog(SELA_LEAVING),
        currentEffectiveVoice: { voice_key: LIST_KEYS.sela, display_name: 'Sela', provider_route: 'elevenlabs', substitution_reason: null, badges: ['leaving'] },
    },
    parameters: { voiceApi: HARBOUR_API },
}

export const ForTheNarrator: Story = {
    name: 'For the narrator',
    args: { title: 'Narrator voice', memoryKey: 'story-narrator', language: 'es' },
    parameters: { voiceApi: HARBOUR_API },
}

export const ForACall: Story = {
    name: 'For a call (refused voices say why)',
    args: { surface: 'call', memoryKey: 'story-call' },
    parameters: { voiceApi: { presets: LIST_SAVED, catalog: LIST_CATALOG } satisfies VoiceStoryApiOptions },
}

export const Closed: Story = {
    name: 'Closed (behind its trigger)',
    args: { defaultOpen: false },
    parameters: { voiceApi: HARBOUR_API },
}

/** The picker's content on a surface of its own, as a dialog shows it in its own body (the call setup's voice step). */
function BodyDemo({ surface, memoryKey }: Pick<PickerDemoProps, 'surface' | 'memoryKey'>) {
    const [voice, setVoice] = useState<StoredCharacterVoice | null>(null)
    return (
        <div className="w-[min(560px,calc(100vw-3rem))] rounded-xl border border-line-faint bg-ink-700 p-5">
            <VoicePickerBody active surface={surface} memoryKey={memoryKey} currentVoice={voice} slotClassName="bg-ink-700" onPick={setVoice} />
        </div>
    )
}

export const Body: Story = {
    name: 'The picker’s content, without the drawer',
    render: ({ surface, memoryKey }) => <BodyDemo surface={surface} memoryKey={memoryKey} />,
    args: { surface: 'call', memoryKey: 'story-body' },
    parameters: { voiceApi: { presets: LIST_SAVED, catalog: LIST_CATALOG } satisfies VoiceStoryApiOptions },
}
