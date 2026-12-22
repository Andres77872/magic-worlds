import type { Meta, StoryObj } from '@storybook/react-vite'
import { ChangeComparison, ChangedValue } from './ChangeComparison'

const meta = {
    title: 'Components/Common/ChangeComparison',
    component: ChangeComparison,
    tags: ['autodocs'],
    parameters: {
        layout: 'padded',
        docs: { description: { component: 'What a change turns into what, one field per row. The copilot’s turns, the lorebook proposals, two copies of a draft and the changes of connected apps are all read with it.' } },
    },
    argTypes: { changes: { control: false } },
    args: {
        changes: [
            {
                id: 'fear',
                label: 'Fear',
                before: <ChangedValue value="" />,
                after: <ChangedValue value="That the forge goes out while she sleeps." />,
            },
            {
                id: 'speech',
                label: 'Speech style',
                before: <ChangedValue value="Dry." />,
                after: <ChangedValue value="Short sentences, blunt verbs. She counts in hammer blows, not in minutes." />,
            },
            {
                id: 'triggers',
                label: 'Triggers',
                before: <ChangedValue value={['Isolde']} />,
                after: <ChangedValue value={['Isolde', 'the forge', 'salt iron']} />,
            },
        ],
    },
} satisfies Meta<typeof ChangeComparison>

export default meta
type Story = StoryObj<typeof meta>

export const Turn: Story = {}

export const TwoCopies: Story = {
    args: { titles: { before: 'Your draft', after: 'Published version' } },
}

/** A phone: the name goes over the two texts. */
export const Narrow: Story = {
    decorators: [Story => <div className="w-80 max-w-full"><Story /></div>],
}
