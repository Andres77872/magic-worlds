import type { Meta, StoryObj } from '@storybook/react-vite'
import { Avatar } from '@/ui/primitives'
import { characters } from '../lists/fixtures'
import { DialogueBubble } from './DialogueBubble'

const meta = {
    title: 'Components/Common/DialogueBubble',
    component: DialogueBubble,
    tags: ['autodocs'],
    parameters: {
        layout: 'padded',
        docs: { description: { component: 'A reading surface for a single turn. The speaker name, portrait and alignment distinguish the arcane character from the ember player.' } },
    },
    decorators: [Story => <div className="@container max-w-xl font-narrative text-roleplay"><Story /></div>],
    argTypes: { avatar: { control: false }, metadata: { control: false }, editing: { control: false } },
    args: {
        speaker: characters[0].name,
        avatar: <Avatar name={characters[0].name} ring="arcane" size={36} />,
        children: <p>{characters[0].description}</p>,
    },
} satisfies Meta<typeof DialogueBubble>

export default meta
type Story = StoryObj<typeof meta>

export const Character: Story = {}
export const Player: Story = {
    args: {
        isUser: true,
        speaker: 'You',
        avatar: <Avatar name={characters[2].name} ring="ember" size={36} />,
        children: 'Can I see the guest book?',
    },
}

export const Compact: Story = {
    decorators: [Story => <div className="w-72 max-w-full"><Story /></div>],
    args: { metadata: <time className="text-caption text-parchment-300">21:40</time> },
}
