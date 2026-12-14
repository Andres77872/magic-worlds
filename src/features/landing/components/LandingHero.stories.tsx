import type { Meta, StoryObj } from '@storybook/react-vite'
import { LandingHero } from './LandingHero'

const meta = {
    title: 'Landing/LandingHero',
    component: LandingHero,
    tags: ['autodocs'],
    parameters: {
        layout: 'fullscreen',
        docs: { description: { component: 'The guest introduction with Lyra, a scripted exchange and an ember reading action.' } },
    },
    argTypes: { onRead: { action: 'read' } },
    args: { onRead: () => {}, onBrowse: () => {} },
} satisfies Meta<typeof LandingHero>

export default meta
type Story = StoryObj<typeof meta>

export const Default: Story = {}
export const Phone: Story = { decorators: [Story => <div className="max-w-sm"><Story /></div>] }
