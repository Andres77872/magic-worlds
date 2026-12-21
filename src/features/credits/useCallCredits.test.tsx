import { fireEvent, render, screen } from '@testing-library/react'
import { expect, it } from 'vitest'
import { CreditsContext } from './context'
import { creditFixture, fixtureContext } from './credit.fixtures'
import { useCallCredits } from './useCallCredits'

function Setup({ callKey }: { callKey: string }) {
    const { field, budget } = useCallCredits(false, callKey)
    return <>{field}<output>{budget ? JSON.stringify(budget) : 'stop'}</output></>
}

const view = (balance = creditFixture(), callKey = 'chat-a', failed = false) => (
    <CreditsContext.Provider value={{ ...fixtureContext, balance, failed }}>
        <Setup callKey={callKey} />
    </CreditsContext.Provider>
)

it('never carries an extra balance across calls or revives a stale authorization', () => {
    const { rerender } = render(view())
    const balance = creditFixture()
    const choose = () => {
        expect(screen.getByRole('status')).toHaveTextContent('stop')
        fireEvent.click(screen.getByRole('combobox'))
        fireEvent.click(screen.getAllByRole('option')[1])
        expect(JSON.parse(screen.getByRole('status').textContent!)).toEqual({
            source: 'promotional', max_credits: 5, policy_revision: balance.policy_revision, day_id: 'day', cycle_id: 'cycle',
        })
    }
    for (const changed of [
        view(balance, 'chat-b'), view(balance, 'chat-a', true), view({ ...balance, policy_revision: 'old' }),
        view({ ...balance, policy_hash: 'a'.repeat(64) }), view({ ...balance, activation_revision: 5 }),
        view({ ...balance, day: { ...balance.day, id: 'tomorrow' } }),
        view({ ...balance, cycle: { ...balance.cycle, id: 'another' } }),
        view({ ...balance, wallet: { ...balance.wallet, promotional: { balance: 4, available: 4, reserved: 0 } } }),
    ]) {
        choose()
        rerender(changed)
        expect(screen.getByRole('status')).toHaveTextContent('stop')
        rerender(view())
        expect(screen.getByRole('status')).toHaveTextContent('stop')
    }
})

it('limits the extra amount to the audio still allowed today after included credits', () => {
    const balance = creditFixture()
    balance.limits.voice_call.quantity_used = 249000
    render(view(balance))
    expect(screen.getByText('Up to 40 s of audio for this call · 51 s left today')).toBeVisible()
    fireEvent.click(screen.getByRole('combobox'))
    expect(document.body).not.toHaveTextContent(/credits?|\d+ cr\b/i)
    fireEvent.click(screen.getByRole('option', { name: 'Test extension · up to 11 s more' }))
    expect(JSON.parse(screen.getByRole('status').textContent!)).toMatchObject({ source: 'dev_pack', max_credits: 2 })
    fireEvent.click(screen.getByRole('combobox'))
    fireEvent.click(screen.getAllByRole('option')[0])
    expect(screen.getByRole('status')).toHaveTextContent('stop')
})
