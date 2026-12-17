import { useState } from 'react'
import type { Meta, StoryObj } from '@storybook/react-vite'
import { Button } from '@/ui/primitives'
import { GroupEditorDialog } from './GroupEditorDialog'
import { editorsGroup, writersGroup } from '../accounts.fixtures'
import { ACTIVE_FEATURE_FLAGS, ACTIVE_FEATURE_KEYS } from '@/shared/featureFlagCatalog'

const meta = {
    title: 'Admin/Accounts/GroupEditorDialog',
    component: GroupEditorDialog,
    tags: ['autodocs'],
    parameters: {
        layout: 'centered',
        docs: {
            description: {
                component:
                    'Edit feature access for a group. Disabled switches show which permissions require a parent.',
            },
        },
    },
    argTypes: {
        group: { control: false },
        onCreate: { action: 'create' },
        onUpdate: { action: 'update' },
        onClose: { action: 'close' },
    },
    args: {
        flags: ACTIVE_FEATURE_KEYS.map(key => ({ key, requires: [...ACTIVE_FEATURE_FLAGS[key].requires] })),
        catalogRevision: '1',
        open: true,
        mode: 'create',
        group: null,
        saving: false,
        onCreate: () => undefined,
        onUpdate: () => undefined,
        onClose: () => undefined,
    },
} satisfies Meta<typeof GroupEditorDialog>

export default meta
type Story = StoryObj<typeof meta>

function DialogDemo(args: Story['args']) {
    const [open, setOpen] = useState(false)
    return (
        <>
            <Button variant="primary" onClick={() => setOpen(true)}>
                Open group editor
            </Button>
            <GroupEditorDialog {...(args as Parameters<typeof GroupEditorDialog>[0])} open={open} onClose={() => setOpen(false)} />
        </>
    )
}

/** Creating a brand-new custom group. */
export const Create: Story = { render: (args) => <DialogDemo {...args} /> }

/** Editing a custom group: every field is editable. */
export const EditCustom: Story = {
    args: { mode: 'edit', group: writersGroup },
    render: (args) => <DialogDemo {...args} />,
}

export const EditDefault: Story = {
    args: { mode: 'edit', group: editorsGroup },
    render: (args) => <DialogDemo {...args} />,
}
