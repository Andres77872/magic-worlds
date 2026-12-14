import type { Meta, StoryObj } from '@storybook/react-vite'
import { ShowcaseWorlds } from './ShowcaseWorlds'

const meta = {
  title: 'Landing/ShowcaseWorlds',
  component: ShowcaseWorlds,
  tags: ['autodocs'],
  parameters: {
    layout: 'fullscreen',
    docs: { description: { component: 'Choose a scripted scene to read without signing in. The most recently opened scene keeps a visible label until you leave the page.' } },
  },
  argTypes: { onRead: { control: false } },
  args: { onRead: () => {} },
} satisfies Meta<typeof ShowcaseWorlds>

export default meta
type Story = StoryObj<typeof meta>

export const Default: Story = {}

export const ReturningFromScene: Story = { args: { lastOpened: 'soren' } }
