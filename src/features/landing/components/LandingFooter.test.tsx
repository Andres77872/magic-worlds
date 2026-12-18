import { cleanup, fireEvent, render, screen, within } from '@testing-library/react'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { i18n } from '@/app/i18n'
import { LandingFooter } from './LandingFooter'

const openPreferences = vi.fn()

vi.mock('@/app/hooks/useCookieConsent', () => ({
    useCookieConsent: () => ({ openPreferences }),
}))

beforeEach(async () => {
    await i18n.changeLanguage('en')
})

afterEach(() => {
    cleanup()
    vi.clearAllMocks()
})

describe('LandingFooter', () => {
    it.each(['en', 'es'])('renders the dedicated MCP footer section and routes to MCP anchors in %s', async (language) => {
        await i18n.changeLanguage(language)
        const t = i18n.getFixedT(language)
        const onNavigate = vi.fn()
        render(<LandingFooter onNavigate={onNavigate} />)

        const mcpNav = within(screen.getByRole('navigation', { name: t('landing.footer.mcpNav') }))
        expect(mcpNav.getByText(t('landing.footer.mcpSummary'))).toBeVisible()

        fireEvent.click(mcpNav.getByRole('button', { name: t('landing.footer.mcpLinks.overview') }))
        expect(onNavigate).toHaveBeenLastCalledWith('docs', { hash: '#/docs?view=mcp' })

        fireEvent.click(mcpNav.getByRole('button', { name: t('landing.footer.mcpLinks.clients') }))
        expect(onNavigate).toHaveBeenLastCalledWith('docs', { hash: '#/docs?view=mcp&section=mcp-clients' })

        fireEvent.click(mcpNav.getByRole('button', { name: t('landing.footer.mcpLinks.workflows') }))
        expect(onNavigate).toHaveBeenLastCalledWith('docs', { hash: '#/docs?view=mcp&section=mcp-workflows' })

        fireEvent.click(mcpNav.getByRole('button', { name: t('landing.footer.mcpLinks.safety') }))
        expect(onNavigate).toHaveBeenLastCalledWith('docs', { hash: '#/docs?view=mcp&section=mcp-safety' })

        const infoNav = within(screen.getByRole('navigation', { name: t('landing.footer.pagesNav') }))
        fireEvent.click(infoNav.getByRole('button', { name: t('sidebar.docs') }))
        expect(onNavigate).toHaveBeenLastCalledWith('docs')
        fireEvent.click(infoNav.getByRole('button', { name: t('docs.views.roadmap') }))
        expect(onNavigate).toHaveBeenLastCalledWith('docs', { hash: '#/docs?view=roadmap' })
    })
})
