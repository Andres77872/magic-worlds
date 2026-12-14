import type { Meta, StoryObj } from '@storybook/react-vite'
import { ClosingCTA } from './ClosingCTA'

const meta = {
  title: 'Landing/ClosingCTA',
  component: ClosingCTA,
  tags: ['autodocs'],
  parameters: {
    layout: 'fullscreen',
    docs: { description: { component: 'An invitation to save stories after exploring the guest examples.' } },
  },
  argTypes: { onAction: { control: false } },
  args: { onAction: () => {} },
} satisfies Meta<typeof ClosingCTA>

export default meta
type Story = StoryObj<typeof meta>

export const Default: Story = {}
