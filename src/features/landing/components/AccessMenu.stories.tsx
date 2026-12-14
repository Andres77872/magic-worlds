import type { Meta, StoryObj } from '@storybook/react-vite'
import { AccessMenu } from './AccessMenu'

const meta = {
  title: 'Landing/AccessMenu',
  component: AccessMenu,
  tags: ['autodocs'],
  parameters: {
    layout: 'fullscreen',
    docs: { description: { component: 'Standalone creation actions for an empty workspace. Each button opens its own tool.' } },
  },
  argTypes: {
    eyebrow: { control: 'text' },
    title: { control: 'text' },
    onAction: { control: false },
  },
  args: { onAction: () => {} },
} satisfies Meta<typeof AccessMenu>

export default meta
type Story = StoryObj<typeof meta>

export const Default: Story = {}
