import type { Meta, StoryObj } from '@storybook/react-vite'
import { CreditsContext } from '@/features/credits/context'
import { fixtureContext } from '@/features/credits/credit.fixtures'
import { AccountCreditsSection } from './AccountCreditsSection'

const meta = {
    title: 'Features/Profile/AccountCreditsSection',
    component: AccountCreditsSection,
    tags: ['autodocs'],
    parameters: {
        layout: 'padded',
        docs: { description: { component: 'Daily and cycle allowances with promotional grants and code redemption.' } },
    },
    decorators: [Story => <CreditsContext.Provider value={fixtureContext}><Story /></CreditsContext.Provider>],
    args: {},
} satisfies Meta<typeof AccountCreditsSection>

export default meta
type Story = StoryObj<typeof meta>
export const Default: Story = {}

