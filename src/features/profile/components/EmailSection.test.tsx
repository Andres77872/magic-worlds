import { fireEvent, render, screen, waitFor } from '@testing-library/react'
import { afterEach, expect, it, vi } from 'vitest'
import { apiService, ApiError } from '@/infrastructure/api'
import { EmailSection } from './EmailSection'

afterEach(() => vi.restoreAllMocks())

it('holds the draft and waits for recent authentication and a new submission', async () => {
    vi.spyOn(apiService, 'listEmails').mockResolvedValue({ success: true, emails: [] })
    const add = vi.spyOn(apiService, 'addEmail')
        .mockRejectedValueOnce(new ApiError(401, 'private', {code: 'AUTH_1008'}))
        .mockResolvedValueOnce({success: true, message: 'accepted'})
    const login = vi.fn()
    const view = render(<EmailSection authEpoch={1} onReauthenticate={login} />)
    fireEvent.change(screen.getByLabelText('you@example.com'), {target: {value: 'new@example.test'}})
    const button = screen.getByRole('button', {name: 'Add email'})
    fireEvent.click(button)
    const signIn = await screen.findByRole('button', {name: 'Sign in again'})
    expect(button).toBeDisabled()
    fireEvent.click(signIn)
    expect(login).toHaveBeenCalledOnce()
    view.rerender(<EmailSection authEpoch={2} onReauthenticate={login} />)
    expect(add).toHaveBeenCalledOnce()
    expect(button).toBeEnabled()
    fireEvent.click(button)
    await waitFor(() => expect(add).toHaveBeenCalledTimes(2))
    expect(add).toHaveBeenLastCalledWith('new@example.test')
})
