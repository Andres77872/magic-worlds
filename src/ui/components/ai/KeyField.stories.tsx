import type { Meta, StoryObj } from '@storybook/react-vite'
import { Button } from '@/ui/primitives'
import { KeyField } from './KeyField'

const meta = {
    title: 'Components/AI/KeyField',
    component: KeyField,
    tags: ['autodocs'],
    parameters: {
        docs: {
            description: {
                component:
                    'Inline entry of the caller\'s own provider key: in the model picker when an own-key model is picked, in the bar above a composer when a key is missing at send time, and on the settings page. The field is a password input that never keeps the key in React state; it is handed over once and the field is emptied. When the key cannot be kept, the reason is said under the field in blood, the only place the control uses a status color.',
            },
        },
    },
    argTypes: {
        label: { description: 'Accessible name: whose key it is.' },
        submitLabel: { description: 'Defaults to "Use key". A composer bar says "Use key and send".' },
        onSubmit: { control: false, description: 'Keeps the key. Throws an Error whose message is the reason code.' },
        actions: { control: false, description: 'Shown before the button: a way out.' },
        disabled: { control: 'boolean' },
        autoFocus: { control: 'boolean' },
    },
    args: { label: 'Your api.example.test key', onSubmit: () => {}, disabled: false, autoFocus: false },
    decorators: [Story => <div className="w-[26rem]"><Story /></div>],
} satisfies Meta<typeof KeyField>

export default meta
type Story = StoryObj<typeof meta>

/** Type anything and use it: the field empties. */
export const Entry: Story = {}

/** In a composer bar: the button sends the waiting message, and there is a way not to. */
export const InComposerBar: Story = {
    args: { submitLabel: 'Use key and send', actions: <Button variant="ghost" size="sm">Don&apos;t send</Button> },
}

/** The key could not be kept: use the button to see each reason. */
export const Refused: Story = {
    args: { onSubmit: () => { throw new Error('KEY_INVALID') } },
}

export const NoSecureConnection: Story = {
    args: { onSubmit: () => { throw new Error('LLM_CREDENTIAL_HTTPS_REQUIRED') } },
}

export const Disabled: Story = { args: { disabled: true } }
