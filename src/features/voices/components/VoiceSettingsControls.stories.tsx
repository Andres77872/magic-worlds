import { useState } from 'react'
import type { Meta, StoryObj } from '@storybook/react-vite'
import { fn } from 'storybook/test'
import type { VoiceSettingsV2 } from '@/shared'
import { surfaceCapabilitiesFor } from '@/shared/voice'
import { CAPABILITIES_EL_PLUS } from '../fixtures'
import { VoiceSettingsControls } from './VoiceSettingsControls'

const STANDARD = surfaceCapabilitiesFor(CAPABILITIES_EL_PLUS, 'preview', 'standard')
const TUNED: VoiceSettingsV2 = { stability: 0.4, similarity_boost: 0.8 }

const meta = {
    title: 'Voices/VoiceSettingsControls',
    component: VoiceSettingsControls,
    tags: ['autodocs'],
    parameters: {
        layout: 'padded',
        docs: {
            description: {
                component:
                    'The tunable part of a saved voice (R1): stability and similarity sliders whose ranges, steps and defaults come from the server’s capabilities, never from the page. Each slider names its ends ("More expressive" ↔ "More consistent", "Looser" ↔ "Closer to the voice"). Without capabilities the settings are shown read-only with a retry. A stored value outside the range is shown clamped with a warning flag that says what saving will store.',
            },
        },
    },
    decorators: [(Story) => <div className="max-w-md rounded-xl border border-line-faint bg-ink-800 p-5"><Story /></div>],
    argTypes: {
        surface: { control: false },
        settings: { control: 'object' },
        disabled: { control: 'boolean' },
        onChange: { control: false },
        onRetry: { control: false },
        writeControls: { control: false },
        className: { control: false },
    },
    args: {
        surface: STANDARD,
        settings: TUNED,
        onChange: fn(),
    },
} satisfies Meta<typeof VoiceSettingsControls>

export default meta
type Story = StoryObj<typeof meta>

/** Holds the settings so the sliders move; "Use voice defaults" clears them. */
function Interactive({ surface, initial }: { surface: typeof STANDARD; initial: VoiceSettingsV2 | null }) {
    const [settings, setSettings] = useState<VoiceSettingsV2 | null>(initial)
    return (
        <div className="flex flex-col gap-3">
            <VoiceSettingsControls surface={surface} settings={settings} onChange={setSettings} />
            <code className="font-mono text-caption text-fg-subtle">{JSON.stringify(settings)}</code>
        </div>
    )
}

export const Standard: Story = {
    render: (args) => <Interactive surface={args.surface} initial={args.settings} />,
}

/** Capabilities could not be read: the settings as chips, and a retry. */
export const Unavailable: Story = {
    args: { surface: null, onRetry: fn() },
}

export const Disabled: Story = {
    args: { disabled: true },
}

/** A stored similarity outside 0–1: the slider shows 1.00 and the flag says what saving stores. */
export const OutOfRange: Story = {
    args: { settings: { stability: 0.4, similarity_boost: 1.3 } },
    render: (args) => <Interactive surface={args.surface} initial={args.settings} />,
}
