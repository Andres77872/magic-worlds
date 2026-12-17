import type { Meta, StoryObj } from '@storybook/react-vite'
import { AccountOverviewTiles } from './AccountOverviewTiles'
import { overview } from '../accounts.fixtures'

const meta = {
    title: 'Admin/Accounts/AccountOverviewTiles',
    component: AccountOverviewTiles,
    tags: ['autodocs'],
    parameters: {
        layout: 'padded',
        docs: {
            description: {
                component: 'Account activity, credit consumption and promotional balances.',
            },
        },
    },
    decorators: [(Story) => <div className="w-[960px] max-w-full"><Story /></div>],
    argTypes: { overview: { control: false } },
    args: { overview, loading: false },
} satisfies Meta<typeof AccountOverviewTiles>

export default meta
type Story = StoryObj<typeof meta>

/** A populated snapshot. */
export const Populated: Story = {}

/** Placeholder tiles before the first snapshot arrives. */
export const Loading: Story = { args: { overview: null, loading: true } }
