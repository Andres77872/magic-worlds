import type { Meta, StoryObj } from '@storybook/react-vite'
import { useState } from 'react'
import { ChatActions } from './ChatActions'

const meta = {
  title: 'Interaction/ChatActions',
  component: ChatActions,
  tags: ['autodocs'],
  parameters: {
    docs: { description: { component: 'Actions follow the message. Deletion asks for confirmation next to its trigger on desktop and in a sheet on mobile. The first focus target is Cancel.' } },
  },
  argTypes: {
    turnId: { control: false },
    isUser: { control: 'boolean' },
    isEditing: { control: 'boolean' },
    isStreaming: { control: 'boolean' },
    actionsDisabled: { control: 'boolean' },
    messageContent: { control: 'text' },
    onEditClick: { action: 'edit' },
    onRegenerateClick: { action: 'regenerate' },
    onDeleteClick: { action: 'delete' },
  },
  args: {
    turnId: 't1',
    isUser: false,
    isEditing: false,
    isStreaming: false,
    actionsDisabled: false,
    messageContent: `The hooded figure slides a damp envelope across the table. "Read it here," she says.`,
  },
} satisfies Meta<typeof ChatActions>

export default meta
type Story = StoryObj<typeof meta>

/** Game Master turn — edit, regenerate, delete. */
export const GameMaster: Story = {}

/** Player turn — edit + delete (no regenerate). */
export const Player: Story = { args: { isUser: true } }

/** While the reply streams, actions are hidden. */
export const Streaming: Story = { args: { isStreaming: true } }

/** During unrelated busy states, copy stays available while mutating actions are hidden. */
export const BusyButCopyable: Story = { args: { actionsDisabled: true } }

export const ConfirmDelete: Story = {
  render: function ConfirmDelete(args) {
    const [open, setOpen] = useState(false)
    return <ChatActions {...args} confirmingDelete={open} onDeleteClick={() => setOpen(true)}
      onCancelDelete={() => setOpen(false)} onConfirmDelete={() => setOpen(false)} />
  },
}
