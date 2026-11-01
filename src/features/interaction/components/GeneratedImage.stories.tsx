import type { Meta, StoryObj } from '@storybook/react-vite'
import { SceneImage, SceneImageNotice, SceneImagePlaceholder } from './GeneratedImage'
import scene from '@/assets/marketing/features/adventures.webp'

const meta = {
    title: 'Interaction/SceneImage',
    component: SceneImagePlaceholder,
    tags: ['autodocs'],
    parameters: {
        layout: 'padded',
        docs: { description: { component: 'Scene-image feedback keeps space for the artwork and announces generation stages while the conversation stays available. Its pieces (the aspect-reserved placeholder, the painted image with overlay actions, and the quiet notice line) also build ChatTurnImages, which shows every image of a turn.' } },
    },
    decorators: [(Story) => <div className="mx-auto max-w-xl"><Story /></div>],
    args: { stage: 'in_progress' },
} satisfies Meta<typeof SceneImagePlaceholder>

export default meta
type Story = StoryObj<typeof meta>

export const Generating: Story = {}
export const Queued: Story = { args: { stage: 'pending' } }
export const Saving: Story = { args: { stage: 'mirroring' } }
export const Failed: Story = { render: () => <SceneImageNotice>The scene image could not be generated. Try again.</SceneImageNotice> }
/** The wait between the end of the reply and the image's first frame. */
export const StartingPlaceholder: Story = { render: () => <SceneImagePlaceholder stage="starting" /> }
/** A state with no artwork that is not a failure. */
export const QuietNotice: Story = { render: () => <SceneImageNotice tone="quiet">This image is no longer available.</SceneImageNotice> }
export const Completed: Story = {
    render: () => <SceneImage url={new URL(scene, window.location.href).href} aspectRatio={3 / 2} />,
}
