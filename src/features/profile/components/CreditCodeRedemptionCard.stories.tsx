import type { Meta, StoryObj } from '@storybook/react-vite'
import { CreditCodeRedemptionCard } from './CreditCodeRedemptionCard'

const meta = {
    title: 'Features/Profile/CreditCodeRedemptionCard',
    component: CreditCodeRedemptionCard,
    tags: ['autodocs'],
    parameters: {
        layout: 'padded',
        docs: {
            description: {
                component:
                    'Redeem a promo code in a dialog and refresh the account after the server confirms it.',
            },
        },
    },
    decorators: [(Story) => <div className="w-[620px] max-w-full"><Story /></div>],
    argTypes: { onRedeemed: { action: 'redeemed' } },
} satisfies Meta<typeof CreditCodeRedemptionCard>

export default meta
type Story = StoryObj<typeof meta>

export const Default: Story = {}
