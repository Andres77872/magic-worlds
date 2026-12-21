import type { Meta, StoryObj } from '@storybook/react-vite'
import { AccountCreditsSection } from './AccountCreditsSection'

const meta = {
    title: 'Features/Profile/AccountCreditsSection',
    component: AccountCreditsSection,
    tags: ['autodocs'],
    parameters: {
        layout: 'padded',
        docs: { description: { component: 'Claim promotions sent by email and redeem codes from your profile.' } },
    },
    args: {},
} satisfies Meta<typeof AccountCreditsSection>

export default meta
type Story = StoryObj<typeof meta>
export const Default: Story = {}

