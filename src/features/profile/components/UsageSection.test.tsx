import { beforeEach as beforeEachGrantedFeatures } from 'vitest'
import { setAllTestFeatureFlags as grantFixtureFeatures } from '@/shared/hooks/testing/featureFlagTestUtils'
beforeEachGrantedFeatures(() => grantFixtureFeatures(true))
import { render as mount, screen, within } from '@testing-library/react'
import { afterEach, describe, expect, it, vi } from 'vitest'
import { activeCapacityUsage, emptyCapacityUsage } from '../llmCapacityUsage.fixtures'
import { CreditsContext } from '@/features/credits/context'
import { creditFixture, fixtureContext } from '@/features/credits/credit.fixtures'
import type { ReactElement } from 'react'

function render(view: ReactElement) {
    return mount(view, { wrapper: ({ children }) =>
        <CreditsContext.Provider value={fixtureContext}>{children}</CreditsContext.Provider> })
}
import { UsageSection } from './UsageSection'

afterEach(() => vi.unstubAllEnvs())

function byokPanel() {
    return screen.getByRole('group', { name: 'Your provider key (BYOK)' })
}

it('shows measured call audio independently of the rounded credit charge', () => {
    const balance = creditFixture()
    Object.assign(balance.limits.voice_call, { used: 2, quantity_used: 14339 })
    Object.assign(balance.usage.operations.voice_call, { credits_used: 2, included_credits_used: 2, billable_ms: 14339 })
    mount(<CreditsContext.Provider value={{ ...fixtureContext, balance }}><UsageSection /></CreditsContext.Provider>)
    const call = screen.getByRole('heading', { name: 'Calls' }).closest('li')!
    expect(within(call).getByText('14.339 of 300 seconds')).toBeInTheDocument()
    expect(within(call).getByText('14.339 s of audio this month')).toBeInTheDocument()
    expect(call).not.toHaveTextContent(/2\/30|credits|\d+ cr\b/i)
})

describe('UsageSection BYOK panel', () => {
    it('shows own-key requests per operation alongside activity limits', () => {
        render(<UsageSection llmUsage={{ status: 'ready', usage: activeCapacityUsage }} />)
        const panel = byokPanel()
        const chatLimit = fixtureContext.balance.limits.chat_interaction.daily_limit
        expect(within(panel).getByText(`7 of ${chatLimit} today · 64 this month`)).toBeInTheDocument()
        expect(within(panel).getByRole('progressbar', { name: 'Chat BYOK requests today' })).toHaveAttribute('aria-valuenow', '7')
        expect(within(panel).getByText(/1 of \d+ today · 12 this month/)).toBeInTheDocument()
        // Writers and voice never accept a personal key, so they never appear here.
        expect(within(panel).queryByText(/Image/)).not.toBeInTheDocument()
        expect(within(panel).getByText(/5 earlier requests have no recorded payer/)).toBeInTheDocument()
        expect(document.body).not.toHaveTextContent(/credits|\d+ cr\b/i)
    })

    it('states an empty month without zero meters', () => {
        render(<UsageSection llmUsage={{ status: 'ready', usage: emptyCapacityUsage }} />)
        const panel = byokPanel()
        expect(within(panel).getByText('No BYOK requests this month.')).toBeInTheDocument()
        expect(within(panel).queryByRole('progressbar')).not.toBeInTheDocument()
        expect(within(panel).queryByText(/no recorded payer/)).not.toBeInTheDocument()
    })

    it('reports loading and unavailable states without inventing counts', () => {
        const { rerender } = render(<UsageSection llmUsage={{ status: 'loading', usage: null }} />)
        expect(within(byokPanel()).getByRole('status')).toHaveTextContent('Loading BYOK usage…')
        rerender(<UsageSection llmUsage={{ status: 'unavailable', usage: null }} />)
        expect(within(byokPanel()).getByText('BYOK usage is unavailable right now.')).toBeInTheDocument()
        expect(within(byokPanel()).queryByRole('progressbar')).not.toBeInTheDocument()
    })

    it('omits the panel when the caller has no profile execution context', () => {
        render(<UsageSection />)
        expect(screen.queryByRole('group', { name: 'Your provider key (BYOK)' })).not.toBeInTheDocument()
    })
})
