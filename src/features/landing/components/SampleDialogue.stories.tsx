import type { Meta, StoryObj } from '@storybook/react-vite'
import { SHOWCASE_WORLDS } from './landingContent'
import { SampleDialogue } from './SampleDialogue'

const meta = {
    title: 'Landing/SampleDialogue',
    component: SampleDialogue,
    tags: ['autodocs'],
    parameters: {
        layout: 'padded',
        docs: { description: { component: 'A written exchange from an illustrated scene. The reader continues the two opening messages with the character’s reaction.' } },
    },
    decorators: [Story => <div className="max-w-md"><Story /></div>],
    argTypes: { world: { control: false } },
    args: { world: SHOWCASE_WORLDS[0] },
} satisfies Meta<typeof SampleDialogue>

export default meta
type Story = StoryObj<typeof meta>

export const Excerpt: Story = { args: { excerpt: true } }
export const Complete: Story = {}
export const Narrow: Story = {
    decorators: [Story => <div className="w-72 max-w-full"><Story /></div>],
    args: { world: SHOWCASE_WORLDS[2] },
}
