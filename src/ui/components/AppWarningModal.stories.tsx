import type { Meta, StoryObj } from '@storybook/react-vite'
import { AppWarningModal } from './AppWarningModal'

const meta = {
  title: 'Components/AppWarningModal',
  component: AppWarningModal,
  tags: ['autodocs'],
  parameters: {
    layout: 'fullscreen',
    docs: { description: { component: 'Age confirmation for direct entry into the app. The public sample reader stays open to visitors.' } },
  },
  argTypes: { onAccept: { action: 'accepted' }, onLeave: { action: 'left' } },
  args: { onAccept: () => {}, onLeave: () => {} },
} satisfies Meta<typeof AppWarningModal>

export default meta
type Story = StoryObj<typeof meta>
export const Default: Story = {}
