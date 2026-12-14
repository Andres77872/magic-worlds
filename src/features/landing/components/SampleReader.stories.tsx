import type { Meta, StoryObj } from '@storybook/react-vite'
import { SampleReader } from './SampleReader'
import { SHOWCASE_WORLDS } from './landingContent'

const meta = {
    title: 'Landing/SampleReader',
    component: SampleReader,
    tags: ['autodocs'],
    parameters: {
        layout: 'fullscreen',
        docs: { description: { component: 'A complete scripted scene with an optional invitation to create a separate character.' } },
    },
    argTypes: {
        world: { control: false },
        onClose: { action: 'closed' },
        onBrowse: { action: 'browse' },
        onCreate: { action: 'create' },
    },
    args: { world: SHOWCASE_WORLDS[0], onBrowse: () => {}, onClose: () => {}, onCreate: () => {} },
} satisfies Meta<typeof SampleReader>

export default meta
type Story = StoryObj<typeof meta>

export const Mystery: Story = {}
export const ScienceFiction: Story = { args: { world: SHOWCASE_WORLDS[2] } }
