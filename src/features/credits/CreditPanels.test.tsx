import { act, fireEvent, render, screen, waitFor } from '@testing-library/react'
import { afterEach, expect, it, vi } from 'vitest'
import { apiService } from '@/infrastructure/api'
import { authorizeAdditional, chooseFunding, chooseNarration } from '@/infrastructure/api/creditTransport'
import { CREDIT_POLICY, type CreditBalance } from '@/shared/types/credits.types'
import { CreditsProvider } from './CreditsProvider'
import { CreditPanel } from './CreditPanels'
import { CreditActivity } from './CreditActivity'
import { AdminCreditDialog } from './AdminCreditDialog'
import { members } from '@/features/admin/accounts/accounts.fixtures'

const session = vi.hoisted(() => ({ user: { user_hash: 'alice' }, isAuthenticated: true }))
vi.mock('@/app/hooks', () => ({ useAuth: () => session, useLanguage: () => ({ intlLocale: 'en-US' }) }))

const period = { id: 'day', start: '2026-12-16T00:00:00Z', end: '2026-12-17T00:00:00Z',
    allocation: 100, remaining: 60, used: 36, reserved: 4 }
const empty = { balance: 0, available: 0, reserved: 0 }
const balance: CreditBalance = {
    activation_revision: 1, policy_hash: 'f'.repeat(64),
    contract_version: 2, policy_revision: CREDIT_POLICY, account_sequence: 3, mode: 'active',
    as_of: '2026-12-16T14:03:00Z',
    day: period, cycle: { ...period, id: 'cycle', allocation: 1000, remaining: 960, end: '2027-01-15T00:00:00Z' },
    included_available: 60, free_previews_left: 3,
    wallet: { promotional: empty, dev_pack: { balance: 70, available: 70, reserved: 0 } },
    limits: {}, usage: { month: '2026-12', credits_used: 36, operations: {} },
    prices: { micros_per_credit: 7500, narration: {}, text: {}, text_models: [], songs: {}, images: {}, audio_ms_per_credit: 10000, free_previews: 3, packs: [500] },
}

afterEach(() => {
    session.user.user_hash = 'alice'
    vi.restoreAllMocks()
})

it('labels the scene receipt without exposing the profile, prompt or private reference', async () => {
    vi.spyOn(apiService, 'getCreditHistory').mockResolvedValue({ next_before: null, items: [{
        request_id: 'scene', operation: 'image_generation', variant: 'openai/gpt-image-2.6/flare/edit/16:9',
        with_character_reference: true, policy_revision: CREDIT_POLICY, status: 'settled', as_of: balance.as_of,
        action_id: '25', job_id: 'job-2', sources: ['included'], max_credits: 4, net_credits: 4, held_credits: 0,
        released_credits: 0, refunded_credits: 0, settled_credits: 4, quantity: 0, unit: null,
        account_sequence: 3, erased: false,
    }] })
    render(<CreditActivity sequence={3} />)
    expect(await screen.findByText('Scene with a reference')).toBeVisible()
    expect(screen.getByText(/4 cr used · Included credits/)).toBeVisible()
    expect(screen.queryByText(/openai\//)).toBeNull()
})

it('shows the two independent periods and asks before spending a whole test package charge', async () => {
    vi.spyOn(apiService, 'getCredits').mockResolvedValue(balance)
    render(<CreditsProvider><CreditPanel /></CreditsProvider>)
    expect(await screen.findByText('60 cr')).toBeInTheDocument()
    expect(screen.getByText('70 cr')).toBeInTheDocument()
    expect(screen.getAllByRole('meter').map(row => row.getAttribute('aria-valuenow'))).toEqual(['60', '960'])
    expect(screen.queryByText('130 cr')).not.toBeInTheDocument()
    const offer = () => Response.json({ detail: {
        policy_revision: CREDIT_POLICY, code: 'CREDIT_DAY_EXHAUSTED', operation: 'theme_song_generation',
        funding_options: [{ source: 'dev_pack', max_credits: 67, remaining_after: 3, quote_id: 'signed', expires_at: Math.floor(Date.now()/1000)+300 }],
    } }, { status: 402 })
    const cancelled = authorizeAdditional(offer())
    expect(await screen.findByText('3 cr would remain')).toBeInTheDocument()
    fireEvent.click(await screen.findByRole('button', { name: 'Cancel' }))
    expect(await cancelled).toBeNull()
    const chosen = authorizeAdditional(offer())
    fireEvent.click(await screen.findByRole('button', { name: 'Use 67 · Test credits' }))
    expect(await chosen).toBe('signed')
})

it('clears amounts on account change and ignores an earlier response', async () => {
    let resolve!: (value: CreditBalance) => void
    const read = vi.spyOn(apiService, 'getCredits').mockImplementationOnce(() => new Promise(done => { resolve = done }))
        .mockResolvedValue({ ...balance, day: { ...period, remaining: 10, used: 86 }, included_available: 10 })
    const view = render(<CreditsProvider><CreditPanel /></CreditsProvider>)
    await waitFor(() => expect(read).toHaveBeenCalledTimes(1))
    session.user.user_hash = 'bob'
    view.rerender(<CreditsProvider><CreditPanel /></CreditsProvider>)
    expect(await screen.findByText('10 cr')).toBeInTheDocument()
    await act(async () => resolve(balance))
    expect(screen.queryByText('60 cr')).not.toBeInTheDocument()
    read.mockRejectedValueOnce(new Error('offline'))
    window.dispatchEvent(new Event('focus'))
    await waitFor(() => expect(screen.getByRole('alert')).toHaveTextContent('unavailable'))
    expect(screen.queryByText('10 cr')).not.toBeInTheDocument()
})

it('shows a paused balance and hides stale amounts when the service becomes unavailable', async () => {
    const read = vi.spyOn(apiService, 'getCredits').mockResolvedValueOnce(balance)
        .mockResolvedValueOnce({ ...balance, mode: 'paused' })
        .mockRejectedValue(new Error('offline'))
    render(<CreditsProvider><CreditPanel /></CreditsProvider>)
    expect(await screen.findByText('60 cr')).toBeInTheDocument()
    fireEvent.focus(window)
    expect(await screen.findByText(/New spending is paused/)).toBeInTheDocument()
    fireEvent.focus(window)
    expect(await screen.findByRole('alert')).toHaveTextContent('unavailable')
    expect(read).toHaveBeenCalledTimes(3)
})

it('recovers after a failed initial balance read', async () => {
    vi.spyOn(apiService, 'getCredits').mockRejectedValueOnce({ status: 404 }).mockResolvedValueOnce(balance)
    render(<CreditsProvider><CreditPanel /></CreditsProvider>)
    const error = await screen.findByRole('alert')
    fireEvent.click(error.querySelector('button')!)
    expect(await screen.findByText('60 cr')).toBeInTheDocument()
})

it('previews actor, recipient and financial effect before applying an idempotent grant', async () => {
    const member = members[0]
    const saved = vi.fn()
    vi.spyOn(apiService, 'getCredits').mockResolvedValue(balance)
    vi.spyOn(apiService, 'getAdminCredits').mockResolvedValue({
        ...balance, user_id: member.user_id,
        recent: [], packs: [],
    })
    const action = vi.spyOn(apiService, 'adjustDevCredits').mockRejectedValueOnce(new Error('lost reply'))
        .mockResolvedValueOnce({ event_id: '83', replayed: true })
    render(<CreditsProvider><AdminCreditDialog member={member} actor="operator" onSaved={saved} onClose={vi.fn()} /></CreditsProvider>)
    fireEvent.click(await screen.findByRole('combobox'))
    fireEvent.click(await screen.findByRole('option', { name: /Grant test credits/ }))
    fireEvent.change(screen.getByRole('textbox'), { target: { value: 'Check a song' } })
    fireEvent.click(screen.getByRole('button', { name: 'Manage credits' }))
    expect(screen.getByRole('region', { name: 'Confirm change' })).toHaveFocus()
    expect(screen.getByText(/Operator · operator/)).toHaveTextContent(member.username)
    expect(screen.getByText(/70 cr → 570 cr/)).toBeInTheDocument()
    expect(action).not.toHaveBeenCalled()
    fireEvent.click(screen.getByRole('button', { name: 'Confirm change' }))
    await screen.findByRole('alert')
    fireEvent.click(screen.getByRole('button', { name: 'Confirm change' }))
    expect(await screen.findByText(/Receipt #83/)).toBeInTheDocument()
    expect(action.mock.calls[1]).toEqual(action.mock.calls[0])
    expect(saved).toHaveBeenCalledOnce()
})

it('rejects an incompatible policy on revalidation', async () => {
    vi.spyOn(apiService, 'getCredits').mockResolvedValueOnce(balance)
        .mockResolvedValueOnce({ ...balance, policy_revision: 'invalid' })
    render(<CreditsProvider><CreditPanel /></CreditsProvider>)
    expect(await screen.findByText('60 cr')).toBeInTheDocument()
    fireEvent.focus(window)
    expect(await screen.findByRole('alert')).toHaveTextContent('unavailable')
})

it('chooses complete narration parts without authorizing any credit charge', async () => {
    vi.spyOn(apiService, 'getCredits').mockResolvedValue(balance)
    const view = render(<CreditsProvider><CreditPanel /></CreditsProvider>)
    await screen.findByText('60 cr')
    const controller = new AbortController()
    const offer = {
        operation: 'tts_generation', code: 'CREDIT_QUANTITY_LIMIT', policy_revision: CREDIT_POLICY,
        available: 150, max_segments: 12, segments: [{ index: 0, characters: 80 }, { index: 2, characters: 100 }],
    }
    const decision = chooseNarration(offer, controller.signal)
    const next = await screen.findByRole('button', { name: 'Check price' })
    expect(next).toBeDisabled()
    fireEvent.click(screen.getByRole('button', { name: 'Part 3 · 100 characters' }))
    expect(screen.getByRole('button', { name: 'Part 1 · 80 characters' })).toBeDisabled()
    expect(screen.getByText('100 of 150 characters')).toBeInTheDocument()
    fireEvent.click(next)
    expect(await decision).toEqual([2])
    const cancelled = chooseNarration(offer, controller.signal)
    await screen.findByRole('dialog')
    view.unmount()
    expect(await cancelled).toBeNull()
})

it('retains a newer pause when a stale active snapshot arrives with a later timestamp', async () => {
    const read = vi.spyOn(apiService, 'getCredits').mockResolvedValueOnce({ ...balance, mode: 'paused', activation_revision: 4 })
        .mockResolvedValueOnce({ ...balance, activation_revision: 3, as_of: '2026-12-16T14:05:00Z' })
    render(<CreditsProvider><CreditPanel /></CreditsProvider>)
    await screen.findByText(/New spending is paused/)
    fireEvent(window, new Event('online'))
    await waitFor(() => expect(read).toHaveBeenCalledTimes(2))
    expect(screen.getByText(/New spending is paused/)).toBeInTheDocument()
})

it('prices mixed models in one turn and never treats a byte count as a character quota', async () => {
    vi.spyOn(apiService, 'getCredits').mockResolvedValue(balance)
    render(<CreditsProvider><CreditPanel /></CreditsProvider>)
    await screen.findByText('60 cr')
    const controller = new AbortController()
    const narration = { payer: 'platform', micros_per_credit: 7500, parts: [
        { index: 1, provider_name: 'Fish Audio', model_id: 'drama-3', model_name: 'Drama 3', unit: 'utf8_bytes', units: 208, micros_per_unit: 10 },
        { index: 4, provider_name: 'ElevenLabs', model_id: 'eleven_v4', model_name: 'v4', unit: 'characters', units: 60, micros_per_unit: 80 },
    ] }
    const offer = {
        operation: 'tts_generation', code: 'CREDIT_QUANTITY_LIMIT', policy_revision: CREDIT_POLICY,
        available: 140, max_segments: 12, segments: [{ index: 1, characters: 52 }, { index: 4, characters: 60 }], narration,
    }
    expect(chooseNarration({ ...offer, narration: { ...narration, parts: narration.parts.slice(1) } }, controller.signal)).toBeNull()
    const choice = chooseNarration(offer, controller.signal)
    fireEvent.click(await screen.findByRole('button', { name: 'Part 2 · 52 characters' }))
    expect(screen.getByText('Fish Audio · Drama 3 · 208 UTF-8 bytes')).toBeInTheDocument()
    fireEvent.click(screen.getByRole('button', { name: 'Part 5 · 60 characters' }))
    expect(screen.getByText('ElevenLabs · v4 · 60 new characters')).toBeInTheDocument()
    expect(screen.getByText('112 of 140 characters')).toBeInTheDocument()
    expect(screen.getByText('Estimated for new audio · 1 cr')).toBeInTheDocument()
    fireEvent.click(screen.getByRole('button', { name: 'Check price' }))
    expect(await choice).toEqual([1, 4])
    const price = { ...offer, code: 'CREDIT_AUTH_REQUIRED', funding_options: [{
        source: 'included' as const, max_credits: 1, quote_id: 'one', expires_at: Math.ceil(Date.now() / 1000) + 60,
    }] }
    expect(chooseFunding({ ...price, narration: { ...narration, payer: 'user_byok' } })).toBeNull()
    expect(chooseFunding({ ...price, narration: { ...narration, micros_per_credit: 500 } })).toBeNull()
    const authorization = chooseFunding(price, controller.signal)
    expect(await screen.findByText('Estimated for new audio · 1 cr')).toBeInTheDocument()
    fireEvent.click(screen.getByRole('button', { name: 'Use 1 · Included credits' }))
    expect(await authorization).toBe('one')
})
