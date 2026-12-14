import { fireEvent, render, screen } from '@testing-library/react'
import { afterEach, describe, expect, it, vi } from 'vitest'
import { useCookieConsent } from '@/app/hooks/useCookieConsent'
import { CookieConsentProvider } from '@/app/providers/CookieConsentProvider'
import { makeConsent, readConsent, writeConsent } from '@/app/providers/cookieConsent'
import { CookieConsentBanner } from './CookieConsentBanner'

function Footer() {
    const { openPreferences } = useCookieConsent()
    return <button onClick={openPreferences}>Cookies and storage</button>
}

function mount() {
    render(<CookieConsentProvider><Footer /><CookieConsentBanner /></CookieConsentProvider>)
}

afterEach(() => localStorage.clear())

describe('Storage preferences', () => {
    it('leaves a new visitor free to read and only shows details on request', () => {
        mount()
        expect(screen.queryByRole('dialog')).toBeNull()
        expect(screen.queryByRole('region')).toBeNull()
        fireEvent.click(screen.getByText('Cookies and storage'))
        expect(screen.getByRole('dialog')).toHaveTextContent('There are no analytics or ads')
        expect(screen.getByRole('link', { name: 'View privacy policy' })).toHaveAttribute('href', '#/privacy')
        fireEvent.keyDown(document, { key: 'Escape' })
        expect(screen.queryByRole('dialog')).toBeNull()
        expect(readConsent()).toBeNull()
    })

    it('keeps the dialog open and explains an unsuccessful change when storage is blocked', () => {
        writeConsent(makeConsent('all', { essential: true, analytics: true }))
        mount()
        fireEvent.click(screen.getByText('Cookies and storage'))
        const blocked = vi.spyOn(Storage.prototype, 'setItem').mockImplementationOnce(() => { throw new Error('blocked') })
        try {
            fireEvent.click(screen.getByRole('button', { name: 'Keep essential only' }))
            expect(screen.getByRole('alert')).toHaveTextContent(/couldn’t save/)
            expect(readConsent()?.decision).toBe('all')
        } finally {
            blocked.mockRestore()
        }
    })

    it('preserves a previous decision on close and allows withdrawing it explicitly', () => {
        writeConsent(makeConsent('all', { essential: true, analytics: true }))
        mount()
        const footer = screen.getByRole('button', { name: 'Cookies and storage' })
        fireEvent.click(footer)
        fireEvent.click(screen.getByRole('button', { name: 'Close' }))
        expect(readConsent()?.decision).toBe('all')
        fireEvent.click(footer)
        fireEvent.click(screen.getByRole('button', { name: 'Keep essential only' }))
        expect(readConsent()?.categories).toEqual({ essential: true, analytics: false })
        fireEvent.click(footer)
        expect(screen.getByRole('dialog')).toHaveTextContent('A session cookie')
        expect(screen.queryByRole('button', { name: 'Keep essential only' })).toBeNull()
    })
})
