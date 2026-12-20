import type { Meta, StoryObj } from '@storybook/react-vite'
import type { ComponentProps } from 'react'
import { useState } from 'react'
import { TypeToConfirmDialog } from './TypeToConfirmDialog'
import { confirmationPhrase } from './common/confirmationPhrase'
import { Button } from '../primitives'

const meta = {
    title: 'Components/TypeToConfirmDialog',
    component: TypeToConfirmDialog,
    tags: ['autodocs'],
    parameters: {
        layout: 'centered',
        docs: {
            description: {
                component:
                    'Confirmation for a deletion that cannot be undone. The blood-red button stays disabled until the person types a short text, usually the first 30 characters of the name (`confirmationPhrase`). The gate only guards against a misclick: the text can be selected, copied with the button and pasted into the field, and letter case is ignored.',
            },
        },
    },
    argTypes: {
        title: { control: 'text' },
        phrase: { control: 'text', description: 'The text to type. Empty turns the dialog into a plain confirmation.' },
        instruction: { control: 'text' },
        confirmLabel: { control: 'text' },
        isProcessing: { control: 'boolean' },
        error: { control: 'text' },
        open: { control: false },
        children: { control: false },
        onConfirm: { control: false },
        onCancel: { control: false },
    },
    args: {
        open: false,
        title: 'Delete Saturday campaign?',
        phrase: 'Saturday campaign',
        confirmLabel: 'Delete workspace',
        isProcessing: false,
        children: 'This deletes the workspace and everything in it. This cannot be undone.',
        onConfirm: () => {},
        onCancel: () => {},
    },
} satisfies Meta<typeof TypeToConfirmDialog>

export default meta
type Story = StoryObj<typeof meta>

function Demo(args: ComponentProps<typeof TypeToConfirmDialog>) {
    const [open, setOpen] = useState(false)
    return (
        <>
            <Button variant="danger" onClick={() => setOpen(true)}>{args.confirmLabel}</Button>
            <TypeToConfirmDialog {...args} open={open} onConfirm={() => setOpen(false)} onCancel={() => setOpen(false)} />
        </>
    )
}

export const ShortName: Story = { render: (args) => <Demo {...args} /> }

/** A long name asks for its first 30 characters only. */
export const LongName: Story = {
    args: {
        title: 'Delete The Long Road to the Northern Citadel and Back?',
        phrase: confirmationPhrase('The Long Road to the Northern Citadel and Back'),
    },
    render: (args) => <Demo {...args} />,
}

/** The last attempt failed: the reason shows in the dialog, which stays open. */
export const Failed: Story = {
    args: { error: 'End the active call in this workspace before deleting it.' },
    render: (args) => <Demo {...args} />,
}

export const Processing: Story = {
    args: { isProcessing: true, processingLabel: 'Deleting…' },
    render: (args) => <Demo {...args} />,
}
