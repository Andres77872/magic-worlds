import type { Meta, StoryObj } from '@storybook/react-vite'
import { UnsavedReplyNotice } from './UnsavedReplyNotice'

const meta = {
  title: 'Interaction/UnsavedReplyNotice',
  component: UnsavedReplyNotice,
  tags: ['autodocs'],
  parameters: {
    layout: 'padded',
    docs: {
      description: {
        component:
          'Explains a reply that never became part of the conversation. Failed and stopped replies never reach the model. One that showed nothing gets this notice instead of a message; Try again replaces it with a fresh reply. One that kept the text the reader saw shows that text with the `kept` notice under it (see ChatTurn › Incomplete).',
      },
    },
  },
  argTypes: {
    reason: { control: 'inline-radio', options: ['failed', 'stopped'] },
    detail: { control: 'text', description: 'A specific explanation from the failed request.' },
    retrying: { control: 'boolean' },
    kept: { control: 'boolean', description: 'The server kept the text the reader saw; the notice sits under it.' },
    onRetry: { action: 'retry' },
  },
  args: { reason: 'failed', aiLabel: 'Kai', retrying: false },
} satisfies Meta<typeof UnsavedReplyNotice>

export default meta
type Story = StoryObj<typeof meta>

export const Failed: Story = {}
export const Stopped: Story = { args: { reason: 'stopped' } }
export const WithDetail: Story = {
  args: { detail: 'The model could not complete this request. Try again to start a new request.' },
}
export const Retrying: Story = { args: { retrying: true } }
export const KeptText: Story = { args: { kept: true, reason: 'stopped' } }
