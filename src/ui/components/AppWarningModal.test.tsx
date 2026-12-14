import { fireEvent, render, screen, within } from '@testing-library/react'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { i18n } from '@/app/i18n'
import { IN_APP_COPY_DRAFTS, IN_APP_COPY_SWITCHES, releasedInAppCopy } from '@/features/legal/documents/consentCopy'
import { isShippable } from '@/features/legal/documents/legalPending'
import { AppWarningModal } from './AppWarningModal'

const flags = vi.hoisted(() => ({ voices: false, released: false }))

// The parent voice flag hides the bullet, independently of released legal copy.
vi.mock('@/shared/featureFlags', async (importOriginal) => ({
    ...await importOriginal<typeof import('@/shared/featureFlags')>(),
    isVoicesFeatureEnabled: () => flags.voices,
}))

// The modal reads the shipped switches, on since I-71 (13 §5.8: the Privacy page publishes the
// ElevenLabs variant); `flags.released` stands in for the rest of the release act: the draft marked final.
vi.mock('@/features/legal/documents/consentCopy', async (importOriginal) => {
    const actual = await importOriginal<typeof import('@/features/legal/documents/consentCopy')>()
    const finalDrafts = Object.fromEntries(
        Object.entries(actual.IN_APP_COPY_DRAFTS).map(([id, draft]) => [id, { ...draft, status: 'final' }]),
    ) as unknown as typeof actual.IN_APP_COPY_DRAFTS
    return {
        ...actual,
        releasedInAppCopy: (id: Parameters<typeof actual.releasedInAppCopy>[0], language: Parameters<typeof actual.releasedInAppCopy>[1]) =>
            flags.released ? actual.releasedInAppCopy(id, language, actual.IN_APP_COPY_SWITCHES, finalDrafts) : actual.releasedInAppCopy(id, language),
    }
})

/** Today's bullets, in order (the voice one last, behind its gate). */
const TODAY_KEYS = ['ageRequirement', 'contentSaved', 'localOnly', 'authRequired', 'wipe', 'nsfw', 'aiContent', 'noPersonalData', 'credits']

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

describe('AppWarningModal voice bullet (R2-FE-01; 13 §5.8, 09 §4.7)', () => {
    const today = (key: string, lng = 'en') => i18n.t(`warning.${key}`, { lng })
    const draft = IN_APP_COPY_DRAFTS.warningVoice

    beforeEach(() => {
        localStorage.clear()
    })

    afterEach(async () => {
        flags.voices = false
        flags.released = false
        await i18n.changeLanguage('en')
    })

    it('ships with the switch on but the draft unreleased (I-71)', () => {
        expect(isShippable(IN_APP_COPY_SWITCHES.privacy)).toBe(true)
        expect(releasedInAppCopy('warningVoice', 'en')).toBeNull()
        expect(draft.status).toBe('draft')
    })

    it('hides released voice copy when voices are disabled', () => {
        flags.released = true
        render(<AppWarningModal onAccept={vi.fn()} onLeave={vi.fn()} />)
        expect(bullets()).toEqual(TODAY_KEYS.map((key) => today(key)))
    })

    it('draft unreleased, voices off: today’s modal, no voice bullet', () => {
        render(<AppWarningModal onAccept={vi.fn()} onLeave={vi.fn()} />)
        expect(bullets()).toEqual(TODAY_KEYS.map((key) => today(key)))
        expect(screen.queryByText(draft.en.text)).toBeNull()
    })

    it('draft unreleased, voices on: today’s voice bullet, unchanged', () => {
        flags.voices = true
        render(<AppWarningModal onAccept={vi.fn()} onLeave={vi.fn()} />)
        expect(bullets()).toEqual([...TODAY_KEYS, 'voice'].map((key) => today(key)))
        expect(screen.queryByText(draft.en.text)).toBeNull()
    })

    it('once released, the rewritten bullet shows when voices are enabled', () => {
        flags.voices = true
        flags.released = true
        render(<AppWarningModal onAccept={vi.fn()} onLeave={vi.fn()} />)
        expect(bullets()).toEqual([...TODAY_KEYS.map((key) => today(key)), draft.en.text])
        expect(screen.queryByText(today('voice'))).toBeNull()
    })

    it('once released, the rewritten bullet replaces today’s with voices on, once, in the UI language', async () => {
        flags.released = true
        flags.voices = true
        const { unmount } = render(<AppWarningModal onAccept={vi.fn()} onLeave={vi.fn()} />)
        expect(bullets()).toEqual([...TODAY_KEYS.map((key) => today(key)), draft.en.text])
        unmount()

        await i18n.changeLanguage('es')
        expect(today('ageRequirement', 'es')).not.toBe(today('ageRequirement'))
        render(<AppWarningModal onAccept={vi.fn()} onLeave={vi.fn()} />)
        expect(bullets()).toEqual([...TODAY_KEYS.map((key) => today(key, 'es')), draft.es.text])
    })
})
