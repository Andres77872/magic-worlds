import type { Meta, StoryObj } from '@storybook/react-vite'
import { CreditsContext } from '@/features/credits/context'
import { fixtureContext } from '@/features/credits/credit.fixtures'
import { activeCapacityUsage, emptyCapacityUsage } from '../llmCapacityUsage.fixtures'
import { UsageSection } from './UsageSection'

const meta = {
    title: 'Features/Profile/UsageSection',
    component: UsageSection,
    tags: ['autodocs'],
    parameters: {
        layout: 'padded',
        docs: { description: { component: 'Usage by activity and source for the calendar month, with daily capacity and provider key counts.' } },
    },
    decorators: [Story => <CreditsContext.Provider value={fixtureContext}><Story /></CreditsContext.Provider>],
    args: {},
} satisfies Meta<typeof UsageSection>

export default meta
type Story = StoryObj<typeof meta>
export const Default: Story = {}
export const WithByokUsage: Story = {
  args: { llmUsage: { status: 'ready', usage: activeCapacityUsage } },
}

/** Profiles are enabled but the account has not used its own key this month. */
export const ByokEmpty: Story = {
  args: { llmUsage: { status: 'ready', usage: emptyCapacityUsage } },
}

/** The own-key counts are still loading; the credit monitor is already authoritative. */
export const ByokLoading: Story = {
  args: { llmUsage: { status: 'loading', usage: null } },
}

/** Profiles are disabled or the request failed; no counts are invented. */
export const ByokUnavailable: Story = {
  args: { llmUsage: { status: 'unavailable', usage: null } },
}
