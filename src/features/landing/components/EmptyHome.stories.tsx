import type { Meta, StoryObj } from '@storybook/react-vite'
import { EmptyHome } from './EmptyHome'

const meta = {
    title: 'Landing/EmptyHome',
    component: EmptyHome,
    tags: ['autodocs'],
    parameters: {
        layout: 'fullscreen',
        docs: { description: { component: 'A confirmed empty workspace offers a guided chat and independent creators. Archived or unavailable workspaces have no create actions.' } },
    },
    args: { readOnly: false, unavailable: false, onSetup: () => {}, onAction: () => {} },
} satisfies Meta<typeof EmptyHome>

export default meta
type Story = StoryObj<typeof meta>

export const Writable: Story = {}
export const Archived: Story = { args: { readOnly: true } }
export const Unavailable: Story = { args: { unavailable: true } }
