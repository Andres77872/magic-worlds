import type { Meta, StoryObj } from '@storybook/react-vite'
import { HeroPreviewCard } from './HeroPreviewCard'

const meta = {
  title: 'Landing/HeroPreviewCard',
  component: HeroPreviewCard,
  tags: ['autodocs'],
  parameters: {
    docs: { description: { component: 'The opening two turns of the public scene. Portrait, names and alignment distinguish the speakers.' } },
  },
} satisfies Meta<typeof HeroPreviewCard>

export default meta
type Story = StoryObj<typeof meta>

export const Default: Story = {}

export const SmallPhone: Story = {
  decorators: [(Story) => <div className="w-[280px] max-w-full"><Story /></div>],
}
