import type { Meta, StoryObj } from '@storybook/react-vite'
import { AssistantComposer } from './AssistantComposer'

const meta = {
  title: 'Creation/Assistant/Composer',
  component: AssistantComposer,
  tags: ['autodocs'],
  parameters: {
    layout: 'centered',
    docs: {
      description: {
        component:
          'The assistant input grows with the draft. Enter sends and Shift+Enter adds a line. While a reply streams, the ember send arrow becomes a stop button and the next draft stays editable.',
      },
    },
  },
  decorators: [
    (Story) => (
      <div className="w-[400px] overflow-hidden rounded-xl border border-parchment-50/10 bg-ink-800">
        <Story />
      </div>
    ),
  ],
  argTypes: {
    onSend: { control: false },
    onStop: { control: false },
  },
  args: {
    streaming: false,
    disabled: false,
    onSend: () => {},
    onStop: () => {},
  },
} satisfies Meta<typeof AssistantComposer>

export default meta
type Story = StoryObj<typeof meta>

/** Ready to send — type and press Enter, or click the ember square. */
export const Default: Story = {}

export const Multiline: Story = {
  args: { value: 'Find the first mention of the drowned bells.\nWho heard them?\nWhat changed at the harbor that night?' },
}

/** A reply is streaming: Send becomes Stop, typing stays available for the next ask. */
export const Streaming: Story = {
  args: { streaming: true },
}

/** Disabled while a conversation switch is loading. */
export const Disabled: Story = {
  args: { disabled: true },
}
