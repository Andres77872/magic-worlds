import type { Meta, StoryObj } from '@storybook/react-vite'
import type { CharacterVoiceV2, CharacterVoiceV3 } from '@/shared/types'
import { V2_VOICE, VOICE_KEY_SELA } from '@/features/voices/fixtures'
import { StoryModelPicker, type StoryModelPickerProps } from '@/ui/components/ai/StoryModelPicker'
import { quick, storyContext, withNothingSet } from '@/ui/components/ai/modelPickerFixtures'
import { CallSetup } from './CallSetup'

const noop = () => {}

const SELA: CharacterVoiceV2 = { ...V2_VOICE, voice_key: VOICE_KEY_SELA, voice_name: 'Sela' }
const MARISOL: CharacterVoiceV3 = {
    schema_version: 3,
    provider: 'fish_audio',
    voice_key: 'vk_0a1b2c3d4e5f60718293a4b5c6d7e8f9',
    voice_name: 'Marisol',
    settings: null,
    language_code: 'es',
}

const NO_CALL_MODEL = withNothingSet(storyContext, 'callbot')

/** The live setup hosts `ModelPicker` (callbot, as a row); the story version keeps these stories free of the server. */
function modelRow(props: Partial<StoryModelPickerProps> = {}) {
    return <StoryModelPicker variant="row" feature="callbot" {...props} />
}
const MODEL = modelRow()

const meta = {
    title: 'Features/Call/CallSetup',
    component: CallSetup,
    tags: ['autodocs'],
    parameters: {
        docs: {
            description: {
                component:
                    'The call’s voice and conversation model, chosen in the start dialog before calling and again from “Call settings” on the end panel. Each is a setting row: the value beside one action, with what it means underneath (the action wraps under the value when the dialog is narrow). A voice picked here is used for calls with this character only (the card and the chat keep their voice). “Change voice” asks the start dialog for its voice step (the voice list, in place of this setup; never a second overlay), which lists only voices that work in calls. When the server says the voice cannot start a call, the row says so and “Change voice” becomes the main action; when the call would start with another voice in its place, the row names it. The model row names the response model and where it comes from; “Change model” opens the compatible app profiles for new calls in this tab. Arcane marks the AI side: the voice and the model.',
            },
        },
    },
    decorators: [
        (Story) => (
            <div className="w-[min(560px,calc(100vw-3rem))]">
                <Story />
            </div>
        ),
    ],
    argTypes: {
        onPick: { action: 'picked' },
        onChooseVoice: { action: 'choose voice' },
        model: { control: false },
        voiceUnavailable: { control: 'boolean' },
        playsAs: { control: 'text', description: 'The voice the call starts with in place of the one shown (the server’s `plays_as`).' },
        disabled: { control: 'boolean' },
    },
    args: {
        name: 'Lyra Emberwick',
        characterVoice: V2_VOICE,
        pick: null,
        onPick: noop,
        onChooseVoice: noop,
        model: MODEL,
    },
} satisfies Meta<typeof CallSetup>

export default meta
type Story = StoryObj<typeof meta>

export const CharacterVoice: Story = {
    name: 'The character’s voice',
}

export const PickedForCalls: Story = {
    name: 'A voice picked for calls',
    args: { pick: SELA },
}

export const VoiceCannotCall: Story = {
    name: 'Voice cannot take calls',
    args: { characterVoice: MARISOL, voiceUnavailable: true },
}

export const PlaysAsAnother: Story = {
    name: 'The call speaks with another voice',
    args: { characterVoice: { ...V2_VOICE, voice_name: 'Orrin' }, playsAs: 'Maren' },
}

export const PickedVoiceCannotCall: Story = {
    name: 'A voice picked for calls that cannot take one',
    args: { pick: SELA, voiceUnavailable: true },
}

export const ModelChosenForCalls: Story = {
    name: 'A model chosen for calls',
    args: {
        model: modelRow({ context: { ...storyContext, activities: storyContext.activities.map(item => item.feature !== 'callbot' ? item
            : { ...item, pick: { kind: 'profile' as const, profile_id: quick.profile_id }, effective: { ...item.effective!, profile_id: quick.profile_id, source: 'user_feature' as const } }) } }),
    },
}

export const NoModel: Story = {
    name: 'No conversation model yet',
    args: { model: modelRow({ context: NO_CALL_MODEL }) },
}

export const NoModelRoot: Story = {
    name: 'No conversation model yet (root assigns)',
    args: { model: modelRow({ context: NO_CALL_MODEL, isRoot: true, onAssign: async () => {}, defaultOpen: true }) },
}

export const ModelUnavailable: Story = {
    name: 'Models could not be loaded',
    args: { model: modelRow({ context: null, state: { status: 'unavailable' } }) },
}

export const NoCharacterVoice: Story = {
    name: 'No voice on the card',
    args: { characterVoice: null },
}

export const Starting: Story = {
    name: 'Starting (actions disabled)',
    args: { pick: SELA, disabled: true, model: modelRow({ disabled: true }) },
}
