import { fireEvent, render, screen, within } from '@testing-library/react'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { i18n } from '@/app/i18n'
import { AppWarningModal } from './AppWarningModal'

const flags = vi.hoisted(() => ({ voices: false }))

vi.mock('@/shared/featureFlags', async (importOriginal) => ({
    ...await importOriginal<typeof import('@/shared/featureFlags')>(),
    isVoicesFeatureEnabled: () => flags.voices,
}))

/** Warning bullets, in order (the voice bullet last, behind its feature flag). */
const BASE_KEYS = ['ageRequirement', 'contentSaved', 'localOnly', 'authRequired', 'wipe', 'nsfw', 'aiContent', 'noPersonalData', 'credits']

function bullets(): string[] {
    const details = screen.getByText(i18n.t('warning.details')).parentElement as HTMLDetailsElement
    if (!details.open) fireEvent.click(screen.getByText(i18n.t('warning.details')))
    return within(screen.getByRole('dialog')).getAllByRole('listitem').map((item) => item.textContent ?? '')
}

describe('AppWarningModal', () => {
    it('offers explicit age confirmation, language access and a way to review the conditions', () => {
        const accept = vi.fn()
        render(<AppWarningModal onAccept={accept} onLeave={vi.fn()} />)
        expect(screen.getByRole('dialog')).toHaveFocus()
        expect(screen.getByRole('button', { name: /Switch to Español/ })).toBeVisible()
        fireEvent.click(screen.getByText('Preview rules and privacy'))
        expect(screen.getByRole('link', { name: 'Disclaimer' })).toHaveAttribute('href', '#/disclaimer')
        expect(screen.getByRole('link', { name: 'Privacy Policy' })).toHaveAttribute('href', '#/privacy')
        expect(screen.getByRole('link', { name: 'Terms of Service' })).toHaveAttribute('href', '#/terms')
        expect(accept).not.toHaveBeenCalled()
        fireEvent.click(screen.getByRole('button', { name: /I’m 18 or older/ }))
        expect(accept).toHaveBeenCalledOnce()
    })

    it('leaves the protected page without confirming on escape or explicit exit', () => {
        const accept = vi.fn()
        const leave = vi.fn()
        render(<AppWarningModal onAccept={accept} onLeave={leave} />)
        fireEvent.keyDown(document, { key: 'Escape' })
        fireEvent.click(screen.getByRole('button', { name: 'Leave without confirming' }))
        expect(leave).toHaveBeenCalledTimes(2)
        expect(accept).not.toHaveBeenCalled()
    })
})

describe('AppWarningModal voice bullet', () => {
    const copy = (key: string, lng = 'en') => i18n.t(`warning.${key}`, { lng })

    beforeEach(() => {
        localStorage.clear()
    })

    afterEach(async () => {
        flags.voices = false
        await i18n.changeLanguage('en')
    })

    it('hides the voice bullet when voices are disabled', () => {
        render(<AppWarningModal onAccept={vi.fn()} onLeave={vi.fn()} />)
        expect(bullets()).toEqual(BASE_KEYS.map((key) => copy(key)))
    })

    it('shows the voice bullet in the active UI language when voices are enabled', async () => {
        flags.voices = true
        const { unmount } = render(<AppWarningModal onAccept={vi.fn()} onLeave={vi.fn()} />)
        expect(bullets()).toEqual([...BASE_KEYS, 'voice'].map((key) => copy(key)))
        unmount()

        await i18n.changeLanguage('es')
        expect(copy('ageRequirement', 'es')).not.toBe(copy('ageRequirement'))
        render(<AppWarningModal onAccept={vi.fn()} onLeave={vi.fn()} />)
        expect(bullets()).toEqual([...BASE_KEYS, 'voice'].map((key) => copy(key, 'es')))
    })
})
