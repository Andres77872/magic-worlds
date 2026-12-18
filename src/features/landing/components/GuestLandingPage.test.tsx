import { fireEvent, render, screen, waitFor, within } from '@testing-library/react'
import { I18nextProvider } from 'react-i18next'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { i18n } from '@/app/i18n'
import { rememberGuestIntent, takeGuestIntent } from '../guestIntent'
import { GuestLandingPage } from './GuestLandingPage'
import { SHOWCASE_WORLDS } from './landingContent'

const openLoginModal = vi.fn()
const setPage = vi.fn()
const openPreferences = vi.fn()
let isLoginModalOpen = false

vi.mock('@/app/hooks', () => ({
    useAuth: () => ({ isLoginModalOpen, openLoginModal }),
    useNavigation: () => ({ setPage }),
}))
vi.mock('@/app/hooks/useCookieConsent', () => ({
    useCookieConsent: () => ({ openPreferences }),
}))

const originalScroll = Element.prototype.scrollIntoView
beforeEach(() => {
    Element.prototype.scrollIntoView = vi.fn()
    sessionStorage.clear()
    isLoginModalOpen = false
})
afterEach(() => {
    Element.prototype.scrollIntoView = originalScroll
    vi.clearAllMocks()
})

describe('Guest reading', () => {
    it.each(['en', 'es'])('opens all six complete scripts in %s without a login, navigation or creator intent', lang => {
        const instance = i18n.cloneInstance({ lng: lang })
        const t = instance.t.bind(instance)
        render(<I18nextProvider i18n={instance}><GuestLandingPage /></I18nextProvider>)
        expect(screen.getByRole('heading', { level: 1 })).toBeVisible()
        expect(screen.queryByRole('dialog')).toBeNull()
        const preview = within(screen.getByRole('figure'))
        const [opening, reply] = preview.getAllByRole('listitem')
        expect(opening).toHaveTextContent('Lyra')
        expect(opening).toHaveTextContent(t('landing.showcase.worlds.lyra.opening'))
        expect(reply).toHaveTextContent(t('landing.showcase.you'))
        expect(reply).toHaveTextContent(t('landing.showcase.worlds.lyra.reply'))
        expect(preview.queryByText(t('landing.showcase.worlds.lyra.answer'))).toBeNull()
        expect(preview.queryByRole('textbox')).toBeNull()
        expect(preview.queryByRole('button')).toBeNull()
        const collection = screen.getByRole('region', { name: t('landing.showcase.title') })
        const list = within(collection).getByRole('list')
        expect(within(list).getAllByRole('listitem')).toHaveLength(6)
        const endings = new Set<string>()
        for (const scene of SHOWCASE_WORLDS) {
            const button = within(list).getByRole('button', { name: new RegExp(scene.name) })
            expect(button).toHaveAccessibleDescription([
                t(`landing.showcase.worlds.${scene.id}.genre`), scene.world, t(`landing.showcase.worlds.${scene.id}.hook`),
            ].join(' '))
            button.focus()
            fireEvent.click(button)
            const dialog = screen.getByRole('dialog', { name: scene.name })
            expect(dialog).toHaveFocus()
            for (const line of ['setting', 'opening', 'reply', 'action', 'answer', 'ending']) {
                const key = `landing.showcase.worlds.${scene.id}.${line}`
                expect(instance.exists(key, { lng: lang, fallbackLng: false })).toBe(true)
                expect(dialog).toHaveTextContent(t(key))
            }
            endings.add(t(`landing.showcase.worlds.${scene.id}.ending`))
            expect(within(dialog).queryByRole('textbox')).toBeNull()
            fireEvent.keyDown(dialog, { key: 'Escape' })
            expect(button).toHaveFocus()
            expect(takeGuestIntent()).toBeNull()
        }
        expect(endings.size).toBe(6)
        expect(openLoginModal).not.toHaveBeenCalled()
        expect(setPage).not.toHaveBeenCalled()
    })

    it('keeps an incomplete translation out of the collection without falling back to an unrelated example', () => {
        const instance = i18n.cloneInstance({ lng: 'es', forkResourceStore: true })
        const key = 'landing.showcase.worlds.lyra.ending'
        const original = instance.t(key)
        try {
            instance.addResource('es', 'translation', key, '')
            render(<I18nextProvider i18n={instance}><GuestLandingPage /></I18nextProvider>)
            expect(screen.queryByRole('button', { name: /Lyra.*Leer escena/ })).toBeNull()
            expect(screen.getAllByRole('button', { name: /Leer escena/ })).toHaveLength(5)
            expect(screen.queryByRole('button', { name: 'Leer la escena de ejemplo' })).toBeNull()
            expect(openLoginModal).not.toHaveBeenCalled()
        } finally {
            instance.addResource('es', 'translation', key, original)
        }
    })

    it('switches languages inside a scene and moves focus to the collection to read another', async () => {
        const instance = i18n.cloneInstance({ lng: 'en' })
        render(<I18nextProvider i18n={instance}><GuestLandingPage /></I18nextProvider>)
        fireEvent.click(screen.getByRole('button', { name: 'Read the sample scene' }))
        const dialog = within(screen.getByRole('dialog', { name: 'Lyra' }))
        fireEvent.click(dialog.getByRole('button', { name: /Switch to Español/ }))
        fireEvent.click(await dialog.findByRole('button', { name: 'Leer otra escena' }))
        await waitFor(() => expect(document.getElementById('landing-scenes')).toHaveFocus())
        expect(screen.getByRole('button', { name: /Lyra.*Última escena abierta/ })).toBeVisible()
        expect(screen.queryByRole('dialog')).toBeNull()
        expect(openLoginModal).not.toHaveBeenCalled()
        expect(takeGuestIntent()).toBeNull()
        fireEvent.click(screen.getByRole('button', { name: /English/ }))
        await screen.findByRole('button', { name: 'Read the sample scene' })
    })

    it('remembers only an explicit request to create, resuming the selected scene after cancellation', () => {
        const view = render(<GuestLandingPage />)
        fireEvent.click(screen.getByRole('button', { name: /Mira.*Read scene/ }))
        const create = screen.getByRole('button', { name: 'Create my own character' })
        fireEvent.click(create)
        expect(openLoginModal).toHaveBeenCalledWith('register')
        expect(takeGuestIntent()).toBe('character')
        fireEvent.click(create)
        isLoginModalOpen = true
        view.rerender(<GuestLandingPage />)
        expect(screen.queryByRole('dialog')).toBeNull()
        isLoginModalOpen = false
        view.rerender(<GuestLandingPage />)
        expect(screen.getByRole('dialog', { name: 'Mira' })).toBeVisible()
        expect(screen.getByRole('button', { name: 'Create my own character' })).toHaveFocus()
        expect(takeGuestIntent()).toBeNull()
        expect(setPage).not.toHaveBeenCalled()
    })

    it('opens docs and MCP sections from the footer without asking guests to sign in', () => {
        render(<GuestLandingPage />)
        const links = within(screen.getByRole('navigation', { name: 'Information links' }))
        fireEvent.click(links.getByRole('button', { name: 'Docs' }))
        expect(setPage).toHaveBeenCalledWith('docs')
        fireEvent.click(links.getByRole('button', { name: 'Roadmap' }))
        expect(setPage).toHaveBeenCalledWith('docs', { hash: '#/docs?view=roadmap' })

        const mcpLinks = within(screen.getByRole('navigation', { name: 'MCP connector links' }))
        fireEvent.click(mcpLinks.getByRole('button', { name: 'MCP overview & capabilities' }))
        expect(setPage).toHaveBeenCalledWith('docs', { hash: '#/docs?view=mcp' })
        fireEvent.click(mcpLinks.getByRole('button', { name: 'Example workflows' }))
        expect(setPage).toHaveBeenCalledWith('docs', { hash: '#/docs?view=mcp&section=mcp-workflows' })
        expect(openLoginModal).not.toHaveBeenCalled()
    })

    it('keeps sign-in, a generic signup, storage and policy links independent of creation', () => {
        rememberGuestIntent('world')
        render(<GuestLandingPage />)
        fireEvent.click(screen.getByRole('button', { name: 'Sign in' }))
        expect(openLoginModal).toHaveBeenCalledWith('login')
        expect(takeGuestIntent()).toBeNull()
        fireEvent.click(screen.getByRole('button', { name: 'Create account' }))
        expect(openLoginModal).toHaveBeenLastCalledWith('register')
        expect(takeGuestIntent()).toBeNull()
        fireEvent.click(screen.getByRole('button', { name: 'Cookies and storage' }))
        expect(openPreferences).toHaveBeenCalledOnce()
        fireEvent.click(screen.getByRole('button', { name: 'Privacy Policy' }))
        expect(setPage).toHaveBeenCalledWith('privacy')
    })
})
