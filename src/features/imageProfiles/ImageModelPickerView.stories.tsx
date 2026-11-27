import { useState } from 'react'
import type { Meta, StoryObj } from '@storybook/react-vite'
import type { ImageProvider } from '@/shared/types/imageProfile.types'
import { ImageModelPickerView, type ImageModelPickerViewProps } from './ImageModelPickerView'
import { gptProfile, kreaProfile, passedOverList, personalProfile, userList } from './imageProfileFixtures'

/** The picker with the pick and the keys kept in the story. */
function PickerDemo(props: Omit<ImageModelPickerViewProps, 'keys' | 'onChange'> & { heldKeys?: ImageProvider[] }) {
    const [value, setValue] = useState(props.value)
    const [held, setHeld] = useState<ImageProvider[]>(props.heldKeys ?? [])
    return <div className="w-[380px]">
        <ImageModelPickerView {...props} value={value} onChange={setValue}
            keys={{ held, canHold: true, onEnter: provider => setHeld([...held, provider]), onForget: provider => setHeld(held.filter(item => item !== provider)) }} />
    </div>
}

const models = [kreaProfile, gptProfile, personalProfile]

const meta = {
    title: 'Profile/Images/Image model picker',
    component: PickerDemo,
    tags: ['autodocs'],
    parameters: { docs: { description: { component: 'Which image model a generation runs on. The same trigger and panel as the text model picker: the first row follows a default, then the app’s models (credits an image) and the player’s own (their provider key, entered right in the panel). It says when a stored default was passed over and what is used instead.' } } },
    argTypes: {
        variant: { control: 'inline-radio', options: ['chip', 'field'] }, follows: { control: 'inline-radio', options: ['default', 'recommended'] },
        status: { control: 'inline-radio', options: ['loading', 'ready', 'failed'] }, models: { control: false }, known: { control: false }, problem: { control: false },
        onRetry: { action: 'retry' }, onManage: { action: 'manage image models' },
    },
    args: { variant: 'field', status: 'ready', models, value: null, defaultId: kreaProfile.profile_id, follows: 'recommended', saving: false, disabled: false },
} satisfies Meta<typeof PickerDemo>

export default meta
type Story = StoryObj<typeof meta>

/** Follows the app’s choice. */
export const Recommended: Story = {}
export const Chip: Story = { args: { variant: 'chip' } }
/** A model of the player’s own, with its key still to enter. */
export const OwnModelNeedsKey: Story = { args: { value: personalProfile.profile_id, defaultOpen: true } }
/** The same model with the key held in this tab. */
export const OwnModelKeyHeld: Story = { args: { value: personalProfile.profile_id, heldKeys: ['fal'], defaultOpen: true } }
/** The stored default can no longer run: the panel names it and what is used instead. */
export const DefaultPassedOver: Story = { args: { known: passedOverList.items, problem: passedOverList.default_problem, defaultOpen: true } }
/** Nothing is set on this server yet. */
export const NothingSet: Story = { args: { models: [], defaultId: null, problem: { code: 'IMAGE_PROFILE_NOT_CONFIGURED', profile_id: null, source: 'system_default' } } }
export const Loading: Story = { args: { status: 'loading', models: [] } }
export const LoadFailed: Story = { args: { status: 'failed', models: [] } }
/** With the settings link the app gives it. */
export const WithManageLink: Story = { args: { known: userList.items, onManage: () => {} } }
