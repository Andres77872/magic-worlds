import type { Meta, StoryObj } from '@storybook/react-vite'
import { featureFlagRuntime } from '@/shared/featureFlagRuntime'
import { FeatureAccessGate } from './FeatureAccessGate'

const meta = {
    title: 'Features/Feature access',
    component: FeatureAccessGate,
    tags: ['autodocs'],
    parameters: { layout: 'padded', docs: { description: { component: 'Recoverable status for an active preview permission; global pages render directly.' } } },
    argTypes: { onSignIn: { action: 'sign in' } },
} satisfies Meta<typeof FeatureAccessGate>
export default meta
type Story = StoryObj<typeof meta>

/** Grants come from the signed-in plan: a guest is asked to sign in. */
export const SignedOut: Story = { args: { onSignIn: () => {} } }

/** A signed-in account whose grants are still loading. */
export const CheckingAccess: Story = {
    beforeEach: () => {
        featureFlagRuntime.setOwner('story-account', 'story-user')
        return () => featureFlagRuntime.setOwner(null, null)
    },
}
