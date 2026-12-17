import type { Meta, StoryObj } from '@storybook/react-vite'
import { UsageBreakdown } from './UsageBreakdown'
import { overview } from '../accounts.fixtures'

const meta = {
    title: 'Admin/Accounts/UsageBreakdown',
    component: UsageBreakdown,
    tags: ['autodocs'],
    parameters: {
        layout: 'padded',
        docs: {
            description: {
                component: 'Monthly activity by operation and technical requests by payer.',
            },
        },
    },
    decorators: [(Story) => <div className="w-[1100px] max-w-full"><Story /></div>],
    argTypes: { overview: { control: false } },
    args: { overview },
} satisfies Meta<typeof UsageBreakdown>

export default meta
type Story = StoryObj<typeof meta>

/** A populated month. */
export const Populated: Story = {}

/** Nothing loaded yet. */
export const Empty: Story = { args: { overview: null } }
