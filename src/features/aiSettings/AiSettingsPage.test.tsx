import { fireEvent, render, screen } from '@testing-library/react'
import { beforeEach, describe, expect, it, vi } from 'vitest'
import { i18n } from '@/app/i18n'
import { pageFromHash, pageHash } from '@/features/gallery/galleryLinks'
import { AiSettingsPage } from './AiSettingsPage'
import { aiSettingsHash, aiSettingsTabFromHash } from './aiSettingsLinks'

const mocks = vi.hoisted(() => ({ authenticated: true, root: false, hash: '#/ai-settings', login: vi.fn(), setPage: vi.fn(), replaceHash: vi.fn() }))
vi.mock('@/app/hooks', () => ({
    useAuth: () => ({ isAuthenticated: mocks.authenticated, user: { user_type: mocks.root ? 'root' : 'consumer' }, openLoginModal: mocks.login }),
    useNavigation: () => ({ currentHash: mocks.hash, setPage: mocks.setPage, replaceHash: mocks.replaceHash }),
}))
vi.mock('./TextTab', () => ({ TextTab: () => <p>text tab</p> }))
vi.mock('./ImagesTab', () => ({ ImagesTab: () => <p>images tab</p> }))
vi.mock('./KeysTab', () => ({ KeysTab: () => <p>keys tab</p> }))
vi.mock('./VoiceTab', () => ({ VoiceTab: () => <p>voice tab</p> }))

beforeEach(async () => {
    vi.clearAllMocks(); mocks.authenticated = true; mocks.root = false; mocks.hash = '#/ai-settings'
    await i18n.changeLanguage('en')
})

describe('AI settings', () => {
    it('asks a visitor to log in', () => {
        mocks.authenticated = false
        render(<AiSettingsPage />)
        expect(screen.getByText('Log in to choose your models.')).toBeInTheDocument()
        expect(screen.queryByRole('tablist')).toBeNull()
        fireEvent.click(screen.getByRole('button', { name: /log in/i }))
        expect(mocks.login).toHaveBeenCalled()
    })

    it('opens on the Text tab, and keeps the other tabs unread until they are shown', () => {
        render(<AiSettingsPage />)
        expect(screen.getByRole('heading', { name: 'AI settings' })).toBeInTheDocument()
        expect(screen.getAllByRole('tab').map(tab => tab.textContent)).toEqual(['Text', 'Images', 'Voice', 'Keys and usage'])
        expect(screen.getByRole('tab', { name: 'Text' })).toHaveAttribute('aria-selected', 'true')
        expect(screen.getByText('text tab')).toBeVisible()
        expect(screen.queryByText('images tab')).toBeNull()
        expect(screen.queryByText('voice tab')).toBeNull()
        expect(screen.queryByText('keys tab')).toBeNull()
    })

    it('takes the tab from the address, and writes it there when it changes', () => {
        mocks.hash = '#/ai-settings?tab=images'
        render(<AiSettingsPage />)
        expect(screen.getByRole('tab', { name: 'Images' })).toHaveAttribute('aria-selected', 'true')
        expect(screen.getByText('images tab')).toBeVisible()

        fireEvent.click(screen.getByRole('tab', { name: 'Keys and usage' }))
        expect(mocks.replaceHash).toHaveBeenCalledWith('#/ai-settings?tab=keys')
    })

    it('sends root to the app model console, and offers that to nobody else', () => {
        render(<AiSettingsPage />)
        expect(screen.queryByRole('button', { name: 'Manage app models' })).toBeNull()
    })

    it('opens the console that matches the tab root is on', () => {
        mocks.root = true
        mocks.hash = '#/ai-settings?tab=images'
        render(<AiSettingsPage />)
        fireEvent.click(screen.getByRole('button', { name: 'Manage app models' }))
        expect(mocks.setPage).toHaveBeenCalledWith('admin-image-profiles')
    })
})

describe('the addresses of AI settings', () => {
    it('names each tab, and reads it back', () => {
        expect(aiSettingsHash()).toBe('#/ai-settings')
        expect(aiSettingsHash('images')).toBe('#/ai-settings?tab=images')
        expect(aiSettingsHash('voice')).toBe('#/ai-settings?tab=voice')
        expect(aiSettingsTabFromHash('#/ai-settings?tab=voice')).toBe('voice')
        expect(aiSettingsTabFromHash('#/ai-settings?tab=keys')).toBe('keys')
        expect(aiSettingsTabFromHash('#/ai-settings?tab=nonsense')).toBe('text')
        expect(aiSettingsTabFromHash('#/ai-settings?workspace=abc&tab=images')).toBe('images')
    })

    it('sends the pages it replaced to the matching tab', () => {
        expect(pageHash('ai-settings')).toBe('#/ai-settings')
        expect(pageFromHash('#/ai-settings?tab=keys')).toBe('ai-settings')
        expect(pageFromHash('#/models')).toBe('ai-settings')
        expect(pageFromHash('#/image-models')).toBe('ai-settings')
        expect(aiSettingsTabFromHash('#/models')).toBe('text')
        expect(aiSettingsTabFromHash('#/image-models')).toBe('images')
    })
})
