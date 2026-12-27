import { beforeEach as beforeEachGrantedFeatures } from 'vitest'
import { setAllTestFeatureFlags as grantFixtureFeatures } from '@/shared/hooks/testing/featureFlagTestUtils'
beforeEachGrantedFeatures(() => grantFixtureFeatures(true))
import { setTestFeatureFlags } from '@/shared/hooks/testing/featureFlagTestUtils'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { act, cleanup, fireEvent, render, screen, waitFor, within } from '@testing-library/react'
import { i18n } from '@/app/i18n'
import { DocsPage } from './DocsPage'
import { DOC_SECTION_IDS, getDocsContent } from './docsContent'
import { ROADMAP_REVIEWED_DATE } from './roadmapContent'
import { splitMatches } from './docsQuery'

const setPage = vi.fn()
const openLoginModal = vi.fn()
const replaceHash = vi.fn()
let authed = true
let currentHash = '#/docs'
let restoreIntersectionObserver = false
const originalIntersectionObserver = globalThis.IntersectionObserver

function rectAt(top: number): DOMRect {
    return {
        bottom: top,
        height: 0,
        left: 0,
        right: 0,
        top,
        width: 0,
        x: 0,
        y: top,
        toJSON: () => ({}),
    } as DOMRect
}

vi.mock('@/app/hooks', () => ({
    useAuth: () => ({ isAuthenticated: authed, openLoginModal }),
    useNavigation: () => ({ setPage, currentHash, replaceHash }),
}))

/** Desktop (≥1024px) gets the sticky rail; narrower widths get the collapsible TOC. */
function stubViewport(desktop: boolean) {
    vi.stubGlobal('matchMedia', (query: string) => ({
        matches: desktop && query.includes('min-width: 1024px'),
        media: query,
        onchange: null,
        addEventListener: () => {},
        removeEventListener: () => {},
        addListener: () => {},
        removeListener: () => {},
        dispatchEvent: () => false,
    }))
}

function roadmapPanel() {
    return document.getElementById('docs-roadmap')!
}

function openRoadmapTab() {
    fireEvent.click(screen.getByRole('tab', { name: i18n.getFixedT('en')('docs.views.roadmap') }))
}

beforeEach(async () => {
    authed = true
    currentHash = '#/docs'
    stubViewport(true)
    await i18n.changeLanguage('en')
})

afterEach(() => {
    if (restoreIntersectionObserver) {
        vi.stubGlobal('IntersectionObserver', originalIntersectionObserver)
        restoreIntersectionObserver = false
    }
    cleanup()
    vi.clearAllMocks()
    vi.unstubAllEnvs()
    vi.unstubAllGlobals()
})

describe('DocsPage', () => {
    it('renders one nav button per section and every section heading', () => {
        const content = getDocsContent(i18n.getFixedT('en'))
        render(<DocsPage />)

        const nav = within(screen.getByRole('navigation', { name: content.navAriaLabel }))
        for (const section of content.sections) {
            expect(nav.getByRole('button', { name: section.label })).toBeTruthy()
        }
        expect(nav.getByRole('button', { name: content.sections[0].label })).toHaveAttribute('aria-current', 'location')

        for (const section of content.sections) {
            expect(screen.getByRole('heading', { name: section.title })).toBeTruthy()
        }
    })

    it('renders the docs page in Spanish when the app language is Spanish', async () => {
        await i18n.changeLanguage('es')
        const content = getDocsContent(i18n.getFixedT('es'))

        const { container } = render(<DocsPage />)
        const pageText = container.textContent ?? ''

        expect(screen.getByRole('heading', { name: content.page.title })).toBeTruthy()
        expect(screen.getByRole('navigation', { name: content.navAriaLabel })).toBeTruthy()
        expect(screen.getByRole('button', { name: content.sections[0].label })).toHaveAttribute('aria-current', 'location')
        expect(screen.getByRole('heading', { name: content.sections[5].title })).toBeTruthy()
        expect(pageText).toContain('Estudio de voz')
        expect(pageText).toContain('Ajusta la interpretación')
        expect(pageText).toContain('Acepto e iniciar llamada')
        expect(pageText).toContain(i18n.t('interaction.voiceConsent.disclosures.noRecordings'))
    })

    it.each([
        ['en', 'MCP connections', 'Copy address', 'Address copied', 'Which workspaces can I use?', 'List the cards in My library.'],
        ['es', 'Conexiones MCP', 'Copiar dirección', 'Dirección copiada', '¿Qué espacios de trabajo puedo usar?', 'Lista las cartas de Mi biblioteca'],
    ])('finds the MCP teaser and full MCP view, copies address/commands, and opens General assistant in %s', async (language, label, copy, copied, prompt, scopedPrompt) => {
        await i18n.changeLanguage(language)
        const t = i18n.getFixedT(language)
        const writeText = vi.fn().mockResolvedValue(undefined)
        vi.stubGlobal('navigator', { clipboard: { writeText } })
        render(<DocsPage />)

        fireEvent.click(screen.getByRole('button', { name: label }))
        expect(replaceHash).toHaveBeenCalledWith('#/docs?section=mcp')
        const teaserSection = document.getElementById('mcp')!
        expect(teaserSection).toHaveTextContent('Claude')
        expect(teaserSection).toHaveTextContent('Codex')
        expect(teaserSection).toHaveTextContent('Gemini')
        fireEvent.click(within(teaserSection).getByRole('button', { name: copy }))
        expect(await within(teaserSection).findByRole('button', { name: copied })).toBeVisible()
        expect(writeText).toHaveBeenCalledWith('https://api-magic-worlds.arz.ai/mcp')

        // Open the dedicated MCP view from the Guide teaser.
        fireEvent.click(within(teaserSection).getByRole('button', { name: t('docs.mcpGuide.openGuide') }))
        expect(replaceHash).toHaveBeenLastCalledWith('#/docs?view=mcp')
        expect(screen.getByRole('tab', { name: t('docs.views.mcp') })).toHaveAttribute('aria-selected', 'true')

        const mcpPanel = document.getElementById('docs-mcp')!
        expect(mcpPanel).toHaveTextContent('ChatGPT')
        expect(mcpPanel).toHaveTextContent('Streamable HTTP')
        expect(mcpPanel).toHaveTextContent('Claude')
        expect(mcpPanel).toHaveTextContent('Gemini')
        expect(mcpPanel).toHaveTextContent(prompt)
        expect(mcpPanel).toHaveTextContent(scopedPrompt)
        expect(mcpPanel).toHaveTextContent(t('appAssistantTools.mcp.save'))
        expect(mcpPanel).toHaveTextContent(t('appAssistantTools.mcp.revoke'))
        expect(mcpPanel).toHaveTextContent(t('appAssistantTools.mcp.refresh'))
        for (const tool of ['mw_guide_read', 'mw_cards_read', 'mw_cards_edit', 'mw_lorebooks_read', 'mw_lorebooks_edit', 'mw_resources_read', 'mw_novels_read', 'mw_conversations_read',
            'mw_collections_read', 'mw_collections_edit', 'mw_collection_members_edit', 'mw_resources_create', 'mw_changes_accept']) {
            expect(mcpPanel).toHaveTextContent(tool)
        }

        const search = screen.getByRole('searchbox')
        expect(search).toHaveAttribute('placeholder', t('docs.search.placeholderMcp'))
        fireEvent.change(search, { target: { value: prompt } })
        const setup = document.getElementById('mcp-clients')!
        expect(within(setup).getByText(prompt, { selector: 'mark' })).toBeVisible()
        expect(document.getElementById(search.getAttribute('aria-describedby')!)).toHaveTextContent(
            t('docs.search.mcpResults', { count: 1 }),
        )
        for (const value of ['Codex', 'ChatGPT', 'Claude', 'Gemini', 'MCP', 'api-magic-worlds.arz.ai']) {
            fireEvent.change(search, { target: { value } })
            expect(mcpPanel).toBeVisible()
            expect(Array.from(mcpPanel.querySelectorAll('mark'), mark => mark.textContent?.toLowerCase())).toContain(value.toLowerCase())
        }
        fireEvent.change(search, { target: { value: '' } })

        const copyCommandButtons = within(mcpPanel).getAllByRole('button', { name: t('docs.mcpGuide.labels.copyCommand') })
        expect(copyCommandButtons).toHaveLength(3)
        fireEvent.click(copyCommandButtons[2])
        expect(writeText).toHaveBeenLastCalledWith('gemini mcp add --transport http magic-worlds https://api-magic-worlds.arz.ai/mcp')

        const openButtons = within(mcpPanel).getAllByRole('button', { name: t('docs.mcpGuide.openAssistant') })
        fireEvent.click(openButtons[0])
        expect(setPage).toHaveBeenCalledWith('assistant')
    })

    it('keeps the MCP guide readable when the account lacks access to Assistant', () => {
        setTestFeatureFlags({ appAssistant: false })
        const t = i18n.getFixedT('en')
        render(<DocsPage />)
        const section = document.getElementById('mcp')!
        const note = t('docs.availability.disabled', { features: t('sidebar.nav.assistant') })
        expect(section).toHaveTextContent(note)
        expect(within(section).getByRole('button', { name: 'Copy address' })).toBeVisible()
        expect(within(section).queryByRole('button', { name: t('docs.mcpGuide.openAssistant') })).toBeNull()

        fireEvent.click(screen.getByRole('tab', { name: t('docs.views.mcp') }))
        const mcpPanel = document.getElementById('docs-mcp')!
        expect(mcpPanel).toHaveTextContent(note)
        expect(within(mcpPanel).getByRole('button', { name: 'Copy address' })).toBeVisible()
        expect(within(mcpPanel).queryByRole('button', { name: t('docs.mcpGuide.openAssistant') })).toBeNull()

        fireEvent.click(screen.getByRole('tab', { name: t('docs.views.charaStudio') }))
        expect(document.getElementById('studio-skill')).toHaveTextContent(note)
        expect(document.querySelector('[data-chara-workflow="assistant"]')).toHaveTextContent(note)
        expect(document.getElementById('studio-start')).not.toHaveTextContent(note)
        expect(within(document.getElementById('studio-start')!).getByRole('button', { name: t('charaStudio.new') })).toBeVisible()
    })

    it('opens a specific MCP section directly from a deep-linked hash', async () => {
        currentHash = '#/docs?view=mcp&section=mcp-workflows'
        const t = i18n.getFixedT('en')
        render(<DocsPage />)

        expect(screen.getByRole('tab', { name: t('docs.views.mcp') })).toHaveAttribute('aria-selected', 'true')
        const workflowsTitle = document.getElementById('mcp-workflows-title')!
        expect(workflowsTitle.textContent).toBe(t('docs.mcpGuide.sections.workflows.title'))
        await waitFor(() => expect(workflowsTitle).toHaveFocus())
    })

    it('documents the saved-voice controls and preview limits', () => {
        const t = i18n.getFixedT('en')
        render(<DocsPage />)
        const pageText = document.getElementById('voice-presets')!.textContent ?? ''

        for (const text of [
            'Voice Studio',
            t('voices.studio.newPreset'),
            t('voices.picker.allSide'),
            'stability and similarity',
            'Generated previews count toward your daily preview limit',
            'Narration voice',
            t('voices.picker.clearVoice'),
        ]) {
            expect(pageText).toContain(text)
        }
    })

    it('documents only user voice-call controls', () => {
        render(<DocsPage />)
        const pageText = document.getElementById('voice')!.textContent ?? ''

        for (const text of [
            'Call button',
            'Change voice',
            'I consent and start call',
            'Mute microphone',
            'Interrupt',
            'End call',
            i18n.t('interaction.voiceConsent.disclosures.noRecordings'),
        ]) {
            expect(pageText).toContain(text)
        }

        for (const blocked of [
            'ad' + 'min',
            'root',
            'endpoint',
            'configuration',
            'voice ' + 'clone',
            'voice ' + 'library',
            'system ' + 'voice',
        ]) {
            expect(pageText.toLowerCase()).not.toContain(blocked)
        }
    })

    it.each(['en', 'es'])('explains when an account cannot use Novels in %s', async (language) => {
        setTestFeatureFlags({ novels: false })
        await i18n.changeLanguage(language)
        const t = i18n.getFixedT(language)
        const note = t('docs.availability.disabled', { features: t('docs.availability.features.novels') })
        render(<DocsPage />)

        const writing = document.getElementById('writing')!
        expect(writing.textContent).toContain(note)
        expect(screen.queryByRole('button', { name: t('docs.map.items.novels.title') })).toBeNull()
        expect(within(writing).getByText(t('docs.guides.writing.novels.body'))).toBeVisible()
    })

    it('shows enabled novel instructions without an access warning', () => {
        setTestFeatureFlags({ novels: true })
        const t = i18n.getFixedT('en')
        render(<DocsPage />)

        expect(screen.getByRole('button', { name: t('docs.map.items.novels.title') })).toBeTruthy()
        expect(within(document.getElementById('writing')!).getByText(t('docs.guides.writing.delivery.body'))).toBeVisible()
        expect(document.querySelector('#writing [data-availability-note]')).toBeNull()
    })

    it.each([
        ['false', 'true'],
        ['true', 'false'],
    ])('shows the access note when either resource grant is off (%s/%s)', (lorebooks, resources) => {
        setTestFeatureFlags({ lorebooks: (lorebooks === 'true') })
        setTestFeatureFlags({ lorebookResources: (resources === 'true') })
        const t = i18n.getFixedT('en')
        const note = t('docs.availability.disabled', { features: t('docs.availability.features.lorebookResources') })
        render(<DocsPage />)

        expect(document.getElementById('resources')!.textContent).toContain(note)
        expect(within(document.getElementById('map')!).queryByRole('button', { name: t('docs.map.items.resources.title') })).toBeNull()
    })

    it('keeps one-on-one chat available while the voices parent disables calls', () => {
        setTestFeatureFlags({ adventures: false })
        setTestFeatureFlags({ voices: false })
        setTestFeatureFlags({ calls: true })
        const t = i18n.getFixedT('en')
        render(<DocsPage />)

        expect(document.querySelector('#voice-presets [data-availability-note]')).toHaveTextContent(t('docs.availability.features.voices'))
        expect(document.querySelector('#voice [data-availability-note]')).toHaveTextContent(t('docs.availability.features.calls'))
        expect(screen.getByText(t('docs.guides.play.oneOnOne.body')).closest('article')?.querySelector('[data-availability-note]')).toBeNull()
    })

    it.each(['en', 'es'])('shows access warnings only on the affected chat and sharing instructions in %s', async (language) => {
        await i18n.changeLanguage(language)
        const t = i18n.getFixedT(language)
        setTestFeatureFlags({ groupChats: false, communityCards: false })
        render(<DocsPage />)

        const findNote = (key: string) => screen.getByText(t(`docs.guides.${key}.title`))
            .closest('article')!.querySelector('[data-availability-note]')
        expect(findNote('play.oneOnOne')).toBeNull()
        expect(findNote('play.groupChat')).toHaveTextContent(t('docs.availability.features.groupChats'))
        expect(findNote('library.actionMenu')).toBeNull()
        expect(findNote('library.links')).toHaveTextContent(t('docs.availability.features.communityCards'))
        expect(roadmapPanel().querySelector('[data-roadmap-item="groupChats"] [data-stage]')).toHaveAttribute('data-stage', 'off')

        act(() => setTestFeatureFlags({ groupChats: true }))
        expect(findNote('play.groupChat')).toBeNull()
        expect(roadmapPanel().querySelector('[data-roadmap-item="groupChats"] [data-stage]')).toHaveAttribute('data-stage', 'available')
    })

    it.each(['en', 'es'])('finds workspace deletion and distinguishes it from account-wide erasure in %s', async (language) => {
        await i18n.changeLanguage(language)
        const t = i18n.getFixedT(language)
        render(<DocsPage />)
        fireEvent.change(screen.getByRole('searchbox'), { target: { value: t('workspaceUi.delete.confirm') } })

        const guide = document.getElementById('library')!
        expect(guide).toBeVisible()
        expect(guide).toHaveTextContent(t('workspaceUi.switcher.manage'))
        expect(guide).toHaveTextContent(t('profile.tabs.archived'))
        expect(document.getElementById('media')).not.toBeVisible()
    })

    it('updates Guide and Roadmap access together when a group permission changes', () => {
        setTestFeatureFlags({ novels: false })
        const t = i18n.getFixedT('en')
        render(<DocsPage />)

        const novelMapButton = () => screen.queryByRole('button', { name: t('docs.map.items.novels.title') })
        const novelArea = () => roadmapPanel().querySelector('[data-roadmap-item="novels"]')!
        expect(novelMapButton()).toBeNull()
        expect(novelArea().querySelector('[data-stage]')).toHaveAttribute('data-stage', 'off')

        act(() => setTestFeatureFlags({ novels: true }))

        expect(novelMapButton()).toBeVisible()
        expect(document.querySelector('#writing [data-availability-note]')).toBeNull()
        expect(novelArea().querySelector('[data-stage]')).toHaveAttribute('data-stage', 'progress')
        expect(novelArea()).toHaveTextContent(t('docs.roadmap.availability.enabled'))
    })

    it('asks guests to sign in to check access', () => {
        authed = false
        const t = i18n.getFixedT('en')
        render(<DocsPage />)

        expect(document.querySelector('#voice [data-availability-note]')).toHaveTextContent(
            t('docs.availability.signIn', { features: t('docs.availability.features.calls') }),
        )
        openRoadmapTab()
        expect(roadmapPanel().querySelector('[data-roadmap-item="novels"]')).toHaveTextContent(t('docs.roadmap.availability.signIn'))
        expect(roadmapPanel().querySelector('[data-stage="off"]')).toBeNull()
    })

    it.each(['en', 'es'])('renders the roadmap with disabled and planned features in %s', async (language) => {
        setTestFeatureFlags({ novels: false })

        await i18n.changeLanguage(language)
        const t = i18n.getFixedT(language)
        render(<DocsPage />)

        const teaser = document.getElementById('roadmap')!
        expect(within(teaser).getByRole('heading', { name: t('docs.sections.roadmap.title') })).toBeTruthy()
        expect(teaser.textContent).toContain(getDocsContent(t).roadmap.reviewed)

        fireEvent.click(screen.getByRole('tab', { name: t('docs.views.roadmap') }))
        const roadmap = roadmapPanel()
        expect(within(roadmap).getByRole('heading', { name: t('docs.roadmap.title') })).toBeTruthy()
        expect(roadmap.querySelector('time')?.getAttribute('datetime')).toBe(ROADMAP_REVIEWED_DATE)
        const novel = roadmap.querySelector('[data-roadmap-item="novels"]')!
        const chara = roadmap.querySelector('[data-roadmap-item="charaStudio"]')!
        const billing = roadmap.querySelector('[data-roadmap-item="billing"]')!
        expect(novel.textContent).toContain(t('docs.roadmap.availability.disabled'))
        expect(novel.textContent).toContain(t('docs.roadmap.statuses.partial'))
        expect(novel.textContent).toContain(t('docs.roadmap.items.novels.next'))
        expect(chara.textContent).toContain(t('docs.roadmap.statuses.partial'))
        expect(chara.textContent).toContain(t('docs.roadmap.items.charaStudio.decision'))
        expect(billing.textContent).toContain(t('docs.roadmap.availability.ungated'))
        expect(novel.querySelector('[data-stage]')?.getAttribute('data-stage')).toBe('off')
        expect(chara.querySelector('[data-stage]')?.getAttribute('data-stage')).toBe('progress')
    })

    it('keeps unfinished scope visible when the novel feature is enabled', () => {
        setTestFeatureFlags({ novels: true })
        const t = i18n.getFixedT('en')
        render(<DocsPage />)
        const novel = document.querySelector('[data-roadmap-item="novels"]')!
        expect(novel.textContent).toContain(t('docs.roadmap.availability.enabled'))
        expect(novel.textContent).toContain(t('docs.roadmap.statuses.partial'))
        expect(novel.querySelector('[data-stage]')?.getAttribute('data-stage')).toBe('progress')
    })

    it('finds Chara Studio through docs search', () => {
        const t = i18n.getFixedT('en')
        render(<DocsPage />)
        fireEvent.change(screen.getByRole('searchbox', { name: t('docs.search.label') }), { target: { value: 'Chara Studio' } })
        expect(screen.getByRole('heading', { name: t('docs.sections.roadmap.title') })).toBeTruthy()
        expect(screen.queryByRole('heading', { name: t('docs.sections.start.title') })).toBeNull()
    })

    it('documents reusable Markdown and text resources', () => {
        const content = getDocsContent(i18n.getFixedT('en'))
        const resources = content.sections.find((section) => section.id === 'resources')
        render(<DocsPage />)

        expect(resources).toBeTruthy()
        expect(screen.getByRole('heading', { name: resources!.title })).toBeTruthy()
        const pageText = document.body.textContent ?? ''

        for (const text of [
            'Use Markdown, plain text, or PDF',
            '.md / .txt',
            'New text',
            'New Markdown',
            'Upload',
            'From URL',
            'Import a web page or PDF by URL',
            'Jina Reader',
            'Attach shared sources to lorebooks',
            'Generate metadata',
            'Sync AI metadata on save',
        ]) {
            expect(pageText).toContain(text)
        }
    })

    it('updates the active nav item as sections enter the viewport', () => {
        let observerCallback: IntersectionObserverCallback | undefined
        const observe = vi.fn()
        const unobserve = vi.fn()
        const disconnect = vi.fn()
        restoreIntersectionObserver = true

        class MockIntersectionObserver {
            readonly root = null
            readonly rootMargin = ''
            readonly thresholds: number[] = []

            constructor(callback: IntersectionObserverCallback) {
                observerCallback = callback
            }

            observe = observe
            unobserve = unobserve
            disconnect = disconnect
            takeRecords = () => []
        }

        vi.stubGlobal(
            'IntersectionObserver',
            MockIntersectionObserver,
        )

        render(<DocsPage />)

        const content = getDocsContent(i18n.getFixedT('en'))
        const nav = within(screen.getByRole('navigation', { name: content.navAriaLabel }))
        const playSection = document.getElementById('play')
        expect(playSection).toBeTruthy()

        act(() => {
            observerCallback?.(
                [
                    {
                        isIntersecting: true,
                        target: playSection as Element,
                    } as IntersectionObserverEntry,
                ],
                {} as IntersectionObserver,
            )
        })

        expect(observe).toHaveBeenCalledTimes(DOC_SECTION_IDS.length)
        expect(nav.getByRole('button', { name: content.sections.find((section) => section.id === 'play')!.label })).toHaveAttribute('aria-current', 'location')
        expect(nav.getByRole('button', { name: content.sections[0].label })).not.toHaveAttribute('aria-current')
    })

    it('scrolls the app main container when a section nav item is clicked', async () => {
        const content = getDocsContent(i18n.getFixedT('en'))
        const scrollTo = vi.fn()
        const { container } = render(
            <div data-app-main>
                <DocsPage />
            </div>,
        )
        const appMain = container.querySelector<HTMLElement>('[data-app-main]')
        const playSection = document.getElementById('play')
        expect(appMain).toBeTruthy()
        expect(playSection).toBeTruthy()

        appMain!.scrollTop = 120
        playSection!.style.scrollMarginTop = '32px'
        Object.defineProperty(appMain, 'scrollTo', { configurable: true, value: scrollTo })
        vi.spyOn(appMain!, 'getBoundingClientRect').mockReturnValue(rectAt(10))
        vi.spyOn(playSection!, 'getBoundingClientRect').mockReturnValue(rectAt(610))

        const playLabel = content.sections.find((section) => section.id === 'play')!.label
        fireEvent.click(screen.getByRole('button', { name: playLabel }))

        await waitFor(() => expect(scrollTo).toHaveBeenCalledWith({ top: 688, left: 0, behavior: 'smooth' }))
        expect(screen.getByRole('button', { name: playLabel })).toHaveAttribute('aria-current', 'location')
    })

    it('gates create actions behind login when signed out', () => {
        const content = getDocsContent(i18n.getFixedT('en'))
        authed = false
        render(<DocsPage />)

        fireEvent.click(screen.getByRole('button', { name: content.primaryActions[0].label }))

        expect(openLoginModal).toHaveBeenCalledTimes(1)
        expect(setPage).not.toHaveBeenCalled()
    })

    it('opens Library and AI settings from the App map', () => {
        const t = i18n.getFixedT('en')
        render(<DocsPage />)

        const map = within(document.getElementById('map')!)
        fireEvent.click(map.getByRole('button', { name: t('docs.map.items.library.title') }))
        fireEvent.click(map.getByRole('button', { name: t('docs.map.utility.aiSettings.title') }))

        expect(setPage).toHaveBeenNthCalledWith(1, 'library')
        expect(setPage).toHaveBeenNthCalledWith(2, 'ai-settings')
        expect(openLoginModal).not.toHaveBeenCalled()
    })

    it('opens the Library on one card type from the App map, for guests too', () => {
        const t = i18n.getFixedT('en')
        authed = false
        render(<DocsPage />)

        fireEvent.click(screen.getByRole('button', { name: t('docs.map.items.characters.title') }))

        expect(setPage).toHaveBeenCalledWith('library', { hash: '#/library?card_type=character&character_role=character' })
        expect(openLoginModal).not.toHaveBeenCalled()
    })

    it('opens the dedicated Chara Studio workspace from the guide map', () => {
        authed = true
        render(<DocsPage />)
        fireEvent.click(within(document.getElementById('map')!).getByRole('button', { name: 'Chara Studio' }))
        expect(setPage).toHaveBeenCalledWith('chara-studio')
        expect(openLoginModal).not.toHaveBeenCalled()
    })

    it('lets guests open the ungated Home panel', () => {
        const content = getDocsContent(i18n.getFixedT('en'))
        authed = false
        render(<DocsPage />)

        fireEvent.click(screen.getByRole('button', { name: content.mapItems[0].title }))

        expect(setPage).toHaveBeenCalledWith('landing')
        expect(openLoginModal).not.toHaveBeenCalled()
    })

    it('renders the in-page search input', () => {
        const content = getDocsContent(i18n.getFixedT('en'))
        render(<DocsPage />)

        const search = screen.getByRole('searchbox', { name: content.search.label })
        expect(search).toHaveAttribute('placeholder', content.search.placeholder)
    })

    it('filters sections to those matching the query', () => {
        const content = getDocsContent(i18n.getFixedT('en'))
        const voice = content.sections.find((section) => section.id === 'voice')!
        const start = content.sections[0]
        render(<DocsPage />)

        fireEvent.change(screen.getByRole('searchbox', { name: content.search.label }), {
            target: { value: voice.title },
        })

        // Matching section heading stays in the a11y tree; non-matching ones are
        // hidden (role queries exclude [hidden] subtrees).
        expect(screen.getByRole('heading', { name: voice.title })).toBeTruthy()
        expect(screen.queryByRole('heading', { name: start.title })).toBeNull()
    })

    it('shows an empty state when nothing matches', () => {
        const content = getDocsContent(i18n.getFixedT('en'))
        render(<DocsPage />)

        fireEvent.change(screen.getByRole('searchbox', { name: content.search.label }), {
            target: { value: 'zzzzz-no-such-topic' },
        })

        const guide = screen.getByRole('tabpanel', { name: content.views.guide })
        expect(within(guide).getByText(content.search.empty.title)).toBeTruthy()
        expect(screen.queryByRole('heading', { name: content.sections[0].title })).toBeNull()
    })

    it('restores every section when the query is cleared', () => {
        const content = getDocsContent(i18n.getFixedT('en'))
        render(<DocsPage />)

        const search = screen.getByRole('searchbox', { name: content.search.label })
        fireEvent.change(search, { target: { value: 'zzzzz-no-such-topic' } })
        expect(screen.queryByRole('heading', { name: content.sections[0].title })).toBeNull()

        fireEvent.change(search, { target: { value: '' } })
        for (const section of content.sections) {
            expect(screen.getByRole('heading', { name: section.title })).toBeTruthy()
        }
    })

    it('focuses search with Ctrl/⌘+K but not with a bare "/" (WCAG 2.1.4)', () => {
        const content = getDocsContent(i18n.getFixedT('en'))
        render(<DocsPage />)

        const search = screen.getByRole('searchbox', { name: content.search.label })
        expect(search).toHaveAttribute('aria-keyshortcuts', 'Control+K Meta+K')

        fireEvent.keyDown(document.body, { key: '/' })
        expect(document.activeElement).not.toBe(search)

        fireEvent.keyDown(window, { key: 'k', ctrlKey: true })
        expect(document.activeElement).toBe(search)
    })

    it('clears the search with Escape', () => {
        const content = getDocsContent(i18n.getFixedT('en'))
        render(<DocsPage />)
        const search = screen.getByRole('searchbox', { name: content.search.label })

        fireEvent.change(search, { target: { value: 'voice' } })
        fireEvent.keyDown(search, { key: 'Escape' })

        expect(search).toHaveValue('')
    })

    it('shows the match count and marks matches in place', () => {
        render(<DocsPage />)
        fireEvent.change(screen.getByRole('searchbox', { name: i18n.t('docs.search.label') }), { target: { value: 'Interrupt' } })

        expect(screen.getByText(/sections? match/)).toBeTruthy()
        const marks = [...document.querySelectorAll('#voice mark')]
        expect(marks.length).toBeGreaterThan(0)
        expect(marks.every((mark) => mark.textContent!.toLowerCase() === 'interrupt')).toBe(true)
    })

    it('renders inside the app shell main without adding a second main landmark', () => {
        render(<DocsPage />)
        expect(document.querySelector('main')).toBeNull()
    })

    it('renders access notes apart from the instructions they qualify', () => {
        setTestFeatureFlags({ novels: false })
        const t = i18n.getFixedT('en')
        render(<DocsPage />)

        const novelBody = screen.getByText(t('docs.guides.writing.novels.body'))
        expect(novelBody.textContent).toBe(t('docs.guides.writing.novels.body'))
        const notes = [...document.querySelectorAll('#writing [data-availability-note]')]
        expect(notes.some((note) => note.textContent!.includes(t('docs.availability.features.novels')))).toBe(true)
    })

    it('finds Spanish text without accents and highlights the original letters', async () => {
        await i18n.changeLanguage('es')
        render(<DocsPage />)

        fireEvent.change(screen.getByRole('searchbox'), { target: { value: 'narracion' } })

        const savedVoices = document.getElementById('voice-presets')!
        expect(savedVoices).toBeVisible()
        expect(savedVoices.querySelector('mark')).toHaveTextContent(/narración/i)
        expect(splitMatches('narracio\u0301n y voz', ['narracion'])).toEqual([
            { text: 'narracio\u0301n', match: true }, { text: ' y voz', match: false },
        ])
    })

    it('finds a card by its words when no card holds them as a phrase', () => {
        const content = getDocsContent(i18n.getFixedT('en'))
        const writing = content.sections.find((section) => section.id === 'writing')!
        render(<DocsPage />)

        fireEvent.change(screen.getByRole('searchbox', { name: content.search.label }), { target: { value: 'pdf export' } })

        expect(screen.getByRole('heading', { name: writing.title })).toBeTruthy()
        expect(screen.queryByRole('heading', { name: content.sections[0].title })).toBeNull()
        const marked = new Set([...document.querySelectorAll('#writing mark')].map((mark) => mark.textContent!.toLowerCase()))
        expect(marked).toEqual(new Set(['pdf', 'export']))
        expect(splitMatches('Voice calls', ['call', 'calls', 'voice'])).toEqual([
            { text: 'Voice', match: true }, { text: ' ', match: false }, { text: 'calls', match: true },
        ])
    })

    it('keeps looking for the whole phrase while a card contains it', () => {
        render(<DocsPage />)

        fireEvent.change(screen.getByRole('searchbox'), { target: { value: 'Chara Studio' } })

        // "chara" + "studio" are both in the Saved voices heading ("character", "Voice Studio").
        expect(document.getElementById('roadmap')).toBeVisible()
        expect(document.getElementById('voice-presets')).not.toBeVisible()
        const marks = [...document.querySelectorAll('mark')]
        expect(marks.length).toBeGreaterThan(0)
        expect(marks.every((mark) => mark.textContent!.toLowerCase() === 'chara studio')).toBe(true)
    })

    it.each([
        ['api key', 'ai-settings'],
        ['delete account', 'media'],
        ['import card', 'map'],
    ])('answers the search "%s" in the %s section', (query, sectionId) => {
        render(<DocsPage />)

        fireEvent.change(screen.getByRole('searchbox'), { target: { value: query } })

        expect(document.getElementById(sectionId)).toBeVisible()
    })

    it('omits hidden App map destinations from Guide search', () => {
        setTestFeatureFlags({ lorebooks: false })
        render(<DocsPage />)

        fireEvent.change(screen.getByRole('searchbox'), { target: { value: 'entries, tags, budgets' } })

        expect(document.getElementById('map')).not.toBeVisible()
        expect(screen.getByRole('heading', { name: 'No matching sections' })).toBeVisible()
    })

    it('records the selected guide section in the hash', () => {
        const content = getDocsContent(i18n.getFixedT('en'))
        render(<DocsPage />)
        const voice = content.sections.find((section) => section.id === 'voice')!

        fireEvent.click(within(screen.getByRole('navigation', { name: content.navAriaLabel })).getByRole('button', { name: voice.label }))

        expect(replaceHash).toHaveBeenLastCalledWith('#/docs?section=voice')
    })

    it('uses a collapsible "On this page" list on narrow screens with back-to-top links', () => {
        stubViewport(false)
        const content = getDocsContent(i18n.getFixedT('en'))
        render(<DocsPage />)

        const nav = screen.getByRole('navigation', { name: content.navAriaLabel })
        expect(nav.querySelector('details summary')?.textContent).toContain(content.nav.onThisPage)
        expect(within(document.getElementById('voice')!).getByRole('button', { name: content.nav.backToTop })).toBeTruthy()
    })

    describe('chara studio view', () => {
        function studioPanel() {
            return document.getElementById('docs-chara-studio')!
        }

        it('opens Mara’s originals from the guide and keeps the crop guides off the downloaded art', async () => {
            const t = i18n.getFixedT('en')
            const guide = getDocsContent(t).charaStudioGuide
            const writeText = vi.fn().mockResolvedValue(undefined)
            vi.stubGlobal('navigator', { clipboard: { writeText } })
            render(<DocsPage />)
            fireEvent.click(within(document.getElementById('character-images')!).getByRole('button', { name: guide.sections.examples.jump }))
            expect(replaceHash).toHaveBeenLastCalledWith('#/docs?view=chara-studio&section=studio-mara')
            await waitFor(() => expect(document.getElementById('studio-mara-title')).toHaveFocus())
            const gallery = within(document.getElementById('studio-mara')!)
            fireEvent.click(gallery.getByRole('button', { name: guide.labels.copyDescription }))
            await waitFor(() => expect(writeText).toHaveBeenCalledWith(guide.examples.description))
            for (const { id, title, alt } of guide.examples.images) {
                const download = gallery.getByRole('link', { name: `${guide.labels.download} · ${title}` })
                expect(download).toHaveAttribute('download', `mara-${id}.webp`)
                expect(download).toHaveAttribute('href', gallery.getByAltText(alt).getAttribute('src'))
            }
            const pose = guide.examples.images.find(image => image.id === 'poses')!
            const art = gallery.getByAltText(pose.alt)
            const src = art.getAttribute('src')
            const poses = within(gallery.getByRole('group', { name: pose.title }))
            const preview = within(poses.getByRole('button', { name: new RegExp(pose.alt) }))
            expect(preview.getByText('3')).toBeInTheDocument()
            const guides = poses.getByRole('switch', { name: t('charaStudio.imports.guides') })
            fireEvent.click(guides)
            expect(guides).not.toBeChecked()
            expect(preview.queryByText('3')).toBeNull()
            expect(art).toHaveAttribute('src', src)
            fireEvent.click(art)
            const lightbox = await screen.findByRole('dialog', { name: pose.alt })
            expect(within(lightbox).getByAltText(pose.alt)).toHaveAttribute('src', new URL(src!, document.baseURI).href)
            fireEvent.keyDown(document, { key: 'Escape' })
            await waitFor(() => expect(lightbox).not.toBeInTheDocument())
        })

        it('selects all nine originals, keeping the thumbnails, downloads and MCP requests in sync', async () => {
            currentHash = '#/docs?view=chara-studio&section=studio-layouts'
            const guide = getDocsContent(i18n.getFixedT('en')).charaStudioGuide
            const writeText = vi.fn().mockResolvedValue(undefined)
            vi.stubGlobal('navigator', { clipboard: { writeText } })
            render(<DocsPage />)
            const layouts = within(document.getElementById('studio-layouts')!)
            expect(layouts.getByRole('link', { name: guide.labels.downloadAll })).toHaveAttribute('download', 'mara.zip')
            for (const template of [...guide.templates, guide.bluePortrait]) {
                const tab = layouts.getByRole('tab', { name: template.title })
                fireEvent.click(tab)
                if (template === guide.bluePortrait) fireEvent.click(layouts.getByRole('radio', { name: guide.labels.blue }))
                expect(tab).toHaveAttribute('aria-selected', 'true')
                expect(within(tab).getByAltText('')).toHaveAttribute('src', template.thumbnail)
                const panel = within(layouts.getByRole('tabpanel', { name: template.title }))
                const download = panel.getByRole('link', { name: `${guide.labels.download} · ${template.title}` })
                expect(download).toHaveAttribute('download', template.filename)
                expect(download).toHaveAttribute('href', template.src)
                expect(panel.getByAltText(template.alt)).toHaveAttribute('src', template.src)
                expect(panel.queryAllByRole('listitem')).toHaveLength(template.order.length)
                fireEvent.click(panel.getByRole('button', { name: guide.labels.copyRequest }))
                await waitFor(() => expect(writeText).toHaveBeenLastCalledWith(template.request))
                fireEvent.click(panel.getByRole('button', { name: guide.labels.copyPrompt }))
                await waitFor(() => expect(writeText).toHaveBeenLastCalledWith(template.prompt))
            }
            fireEvent.click(layouts.getByRole('radio', { name: guide.labels.green }))
            fireEvent.change(screen.getByRole('searchbox'), { target: { value: guide.bluePortrait.filename } })
            expect(layouts.getAllByRole('tab')).toHaveLength(1)
            expect(layouts.getByAltText(guide.bluePortrait.alt)).toHaveAttribute('src', guide.bluePortrait.src)
            expect(layouts.getByRole('tabpanel')).toHaveTextContent(guide.bluePortrait.request)
        })

        it.each(['es', 'en'])('filters layouts, switches templates by keyboard and copies the displayed prompt in %s', async language => {
            currentHash = '#/docs?view=chara-studio&section=studio-layouts'
            await i18n.changeLanguage(language)
            const t = i18n.getFixedT(language)
            const guide = getDocsContent(t).charaStudioGuide
            const writeText = vi.fn().mockResolvedValue(undefined)
            vi.stubGlobal('navigator', { clipboard: { writeText } })
            render(<DocsPage />)
            await waitFor(() => expect(document.getElementById('studio-layouts-title')).toHaveFocus())
            const layouts = within(document.getElementById('studio-layouts')!)
            const expressions = guide.templates.find(template => template.id === 'expressions')!
            const poses = guide.templates.find(template => template.id === 'poses')!
            const search = screen.getByRole('searchbox')
            fireEvent.change(search, { target: { value: '4x2' } })
            expect(layouts.getAllByRole('tab')).toHaveLength(1)
            expect(layouts.getByRole('tab', { name: expressions.title })).toHaveAttribute('aria-selected', 'true')
            expect(layouts.getAllByRole('listitem')).toHaveLength(8)
            fireEvent.click(layouts.getByRole('button', { name: guide.labels.copyPrompt }))
            await waitFor(() => expect(writeText).toHaveBeenLastCalledWith(expressions.prompt))
            fireEvent.change(search, { target: { value: '' } })
            expect(layouts.getAllByRole('tab')).toHaveLength(8)
            fireEvent.keyDown(layouts.getByRole('tab', { name: expressions.title }), { key: 'ArrowRight' })
            expect(layouts.getByRole('tab', { name: poses.title })).toHaveFocus()
            expect(layouts.getAllByRole('listitem')).toHaveLength(3)
            fireEvent.click(layouts.getByRole('switch', { name: guide.labels.includeMara }))
            fireEvent.click(layouts.getByRole('button', { name: guide.labels.copyPrompt }))
            await waitFor(() => expect(writeText).toHaveBeenLastCalledWith(poses.referencePrompt))
            expect(layouts.getByRole('tabpanel')).toHaveTextContent(poses.referencePrompt.replace(/\n/g, ' '))
        })

        it('finds the installable skill from the guide, copies it and opens the connector instructions', async () => {
            const t = i18n.getFixedT('en')
            const guide = getDocsContent(t).charaStudioGuide
            const writeText = vi.fn().mockResolvedValue(undefined)
            vi.stubGlobal('navigator', { clipboard: { writeText } })
            render(<DocsPage />)
            fireEvent.change(screen.getByRole('searchbox'), { target: { value: 'stage_image' } })
            const teaser = within(document.getElementById('character-images')!)
            fireEvent.click(teaser.getByRole('button', { name: guide.showMatches }))
            const skill = within(document.getElementById('studio-skill')!)
            expect(skill.getByRole('link', { name: guide.skill.download })).toHaveAttribute('download', 'magic-worlds-chara-studio.zip')
            expect(skill.getByRole('link', { name: 'SKILL.md' })).toHaveAttribute('download', 'SKILL.md')
            expect(document.getElementById('studio-layouts')).not.toBeVisible()
            fireEvent.click(skill.getByText(guide.skill.source))
            fireEvent.click(skill.getByRole('button', { name: guide.skill.copy }))
            await waitFor(() => expect(writeText).toHaveBeenCalledWith(expect.stringContaining(guide.skill.address)))
            expect(writeText.mock.calls[0][0]).toContain('mw_cards_edit')
            const existing = within(skill.getByRole('group', { name: guide.skill.existing }))
            fireEvent.click(existing.getByRole('button', { name: guide.labels.copyPrompt }))
            await waitFor(() => expect(writeText).toHaveBeenLastCalledWith(guide.skill.attach))
            fireEvent.click(skill.getByRole('button', { name: guide.skill.connect }))
            expect(replaceHash).toHaveBeenLastCalledWith('#/docs?view=mcp&section=mcp-clients')
            await waitFor(() => expect(document.getElementById('mcp-clients-title')).toHaveFocus())
            expect(screen.getByRole('searchbox')).toHaveValue('')
        })

        it.each([
            ['en', 'Chara Studio', 'Eight expressions', 'Change expression 5 on Mara’s sheet to a smile'],
            ['es', 'Chara Studio', 'Ocho expresiones', 'Cambia el gesto 5 de Mara por una sonrisa'],
        ])('goes from the Guide section to the full view and copies an example direction in %s', async (language, label, facePrompt, direction) => {
            await i18n.changeLanguage(language)
            const t = i18n.getFixedT(language)
            const writeText = vi.fn().mockResolvedValue(undefined)
            vi.stubGlobal('navigator', { clipboard: { writeText } })
            render(<DocsPage />)

            const nav = within(screen.getByRole('navigation', { name: t('docs.nav.ariaLabel') }))
            fireEvent.click(nav.getByRole('button', { name: label }))
            expect(replaceHash).toHaveBeenCalledWith('#/docs?section=character-images')

            const section = document.getElementById('character-images')!
            expect(section).toHaveTextContent(t('docs.charaStudioGuide.teaser.summary'))
            fireEvent.click(within(section).getByRole('button', { name: t('docs.charaStudioGuide.openGuide') }))
            expect(replaceHash).toHaveBeenLastCalledWith('#/docs?view=chara-studio')
            expect(screen.getByRole('tab', { name: t('docs.views.charaStudio') })).toHaveAttribute('aria-selected', 'true')
            expect(screen.getByRole('searchbox', { name: t('docs.search.label') })).toHaveAttribute('placeholder', t('docs.search.placeholderCharaStudio'))

            // Controls are named as the studio names them.
            const panel = studioPanel()
            for (const key of ['portrait', 'body', 'expressions', 'poses', 'makePrimary', 'makeCover', 'history', 'test', 'openChat']) {
                expect(panel).toHaveTextContent(t(`charaStudio.${key}`))
            }
            expect(panel).toHaveTextContent(t('interaction.image.generate'))
            expect(panel).toHaveTextContent(t('charaStudio.regenAll', { n: 8 }))
            expect(panel).toHaveTextContent(t('chatImages.visual.textOnly'))
            expect(t('charaStudio.faceIdea')).toBe(facePrompt)

            const workflow = panel.querySelector('[data-chara-workflow="assistant"]') as HTMLElement
            expect(workflow).toHaveTextContent(direction)
            fireEvent.click(within(workflow).getByRole('button', { name: t('docs.charaStudioGuide.labels.copyDirection') }))
            await waitFor(() => expect(writeText).toHaveBeenLastCalledWith(direction))
            expect(within(workflow).getByRole('button', { name: t('docs.charaStudioGuide.labels.copied') })).toBeVisible()
        })

        it('opens the studio, a new character and Create by chat from the view', () => {
            currentHash = '#/docs?view=chara-studio'
            const t = i18n.getFixedT('en')
            render(<DocsPage />)

            const panel = within(studioPanel())
            fireEvent.click(panel.getAllByRole('button', { name: t('charaStudio.open') })[0])
            expect(setPage).toHaveBeenLastCalledWith('chara-studio')
            fireEvent.click(panel.getByRole('button', { name: t('charaStudio.new') }))
            expect(setPage).toHaveBeenLastCalledWith('chara-studio', { hash: '#/chara-studio?new=1' })
            fireEvent.click(panel.getByRole('button', { name: t('charaStudio.guided') }))
            expect(setPage).toHaveBeenLastCalledWith('chara-studio', { hash: '#/chara-studio?new=1&view=chat' })
            expect(openLoginModal).not.toHaveBeenCalled()
        })

        it('asks guests to sign in before opening the studio', () => {
            authed = false
            currentHash = '#/docs?view=chara-studio'
            const t = i18n.getFixedT('en')
            render(<DocsPage />)

            fireEvent.click(within(studioPanel()).getByRole('button', { name: t('charaStudio.guided') }))

            expect(openLoginModal).toHaveBeenCalledTimes(1)
            expect(setPage).not.toHaveBeenCalled()
        })

        it('opens a specific section directly from a deep-linked hash', async () => {
            currentHash = '#/docs?view=chara-studio&section=studio-workflows'
            const t = i18n.getFixedT('en')
            render(<DocsPage />)

            expect(screen.getByRole('tab', { name: t('docs.views.charaStudio') })).toHaveAttribute('aria-selected', 'true')
            const title = document.getElementById('studio-workflows-title')!
            expect(title.textContent).toBe(t('docs.charaStudioGuide.sections.workflows.title'))
            await waitFor(() => expect(title).toHaveFocus())
        })

        it('keeps the Roadmap anchor of the same name on the Roadmap', () => {
            currentHash = '#/docs?view=roadmap&section=chara-studio'
            render(<DocsPage />)

            expect(document.querySelectorAll('#chara-studio')).toHaveLength(1)
            expect(roadmapPanel().contains(document.getElementById('chara-studio'))).toBe(true)
        })

        it('narrows the view with the shared search and reports the matches', () => {
            currentHash = '#/docs?view=chara-studio'
            const t = i18n.getFixedT('en')
            render(<DocsPage />)

            fireEvent.change(screen.getByRole('searchbox'), { target: { value: 'marker' } })

            const panel = studioPanel()
            expect(panel.querySelector('[data-chara-workflow="onePose"]')).toBeVisible()
            expect(panel.querySelector('[data-chara-limit="markers"]')).toBeVisible()
            expect(panel.querySelector('[data-chara-workflow="outfit"]')).not.toBeVisible()
            expect(document.getElementById('studio-start')).not.toBeVisible()
            expect(Array.from(panel.querySelectorAll('mark'), (mark) => mark.textContent?.toLowerCase())).toContain('marker')
            const visibleEntries = panel.querySelectorAll('[data-chara-workflow]:not([hidden]), [data-chara-limit]:not([hidden])').length
            expect(document.getElementById('docs-toolbar')).toHaveTextContent(t('docs.search.charaStudioResults', { count: visibleEntries }))

            fireEvent.change(screen.getByRole('searchbox'), { target: { value: 'a term the studio guide never uses' } })
            expect(screen.getByRole('heading', { name: t('docs.charaStudioGuide.emptyTitle') })).toBeVisible()
        })

        it('offers the matching Chara Studio entries from the Guide section', () => {
            const t = i18n.getFixedT('en')
            render(<DocsPage />)

            fireEvent.change(screen.getByRole('searchbox'), { target: { value: 'Regenerate all 8' } })

            const section = document.getElementById('character-images')!
            expect(section).toBeVisible()
            fireEvent.click(within(section).getByRole('button', { name: t('docs.charaStudioGuide.showMatches') }))
            expect(replaceHash).toHaveBeenLastCalledWith('#/docs?view=chara-studio')
            expect(studioPanel().querySelector('[data-chara-workflow="regenerate"]')).toBeVisible()
        })
    })

    describe('roadmap view', () => {
        it('switches views with tabs and records the view in the hash', () => {
            const t = i18n.getFixedT('en')
            render(<DocsPage />)

            expect(screen.getByRole('tab', { name: t('docs.views.guide') })).toHaveAttribute('aria-selected', 'true')
            openRoadmapTab()

            expect(screen.getByRole('tab', { name: t('docs.views.roadmap') })).toHaveAttribute('aria-selected', 'true')
            expect(replaceHash).toHaveBeenLastCalledWith('#/docs?view=roadmap')
            expect(screen.getByRole('heading', { name: t('docs.roadmap.title') })).toBeTruthy()
            expect(screen.queryByRole('heading', { name: t('docs.sections.start.title') })).toBeNull()
            expect(screen.getByRole('searchbox', { name: t('docs.search.label') })).toHaveAttribute('placeholder', t('docs.search.placeholderRoadmap'))
        })

        it('opens directly from a linked hash', () => {
            currentHash = '#/docs?view=roadmap&section=chara-studio'
            const t = i18n.getFixedT('en')
            render(<DocsPage />)

            expect(screen.getByRole('tab', { name: t('docs.views.roadmap') })).toHaveAttribute('aria-selected', 'true')
            const panelTitle = document.getElementById('chara-studio-title')!
            expect(panelTitle.textContent).toBe(t('docs.roadmap.initiatives.charaStudio.title'))
            expect(screen.getAllByRole('heading', { name: t('docs.roadmap.initiatives.charaStudio.title') })).toContain(panelTitle)
        })

        it('lands on a linked section after a same-page hash change, even while searching', async () => {
            const { rerender } = render(<DocsPage />)
            const search = screen.getByRole('searchbox')
            fireEvent.change(search, { target: { value: 'speakers take turns' } })
            expect(document.getElementById('novel-studio')).toHaveAttribute('hidden')

            currentHash = '#/docs?view=roadmap&section=novel-studio'
            rerender(<DocsPage />)

            expect(screen.getByRole('tab', { name: 'Roadmap' })).toHaveAttribute('aria-selected', 'true')
            await waitFor(() => expect(document.getElementById('novel-studio-title')).toHaveFocus())
            expect(search).toHaveValue('')
        })

        it('lays out Story Studio phases in dependency order with the active step marked', () => {
            const t = i18n.getFixedT('en')
            render(<DocsPage />)
            openRoadmapTab()

            const novel = document.getElementById('novel-studio')!
            const phases = within(novel).getAllByRole('listitem').filter((item) => item.hasAttribute('data-phase-status'))
            expect(phases).toHaveLength(6)
            expect(phases[0]).toHaveAttribute('aria-current', 'step')
            expect(phases.map((phase) => phase.getAttribute('data-phase-status'))).toEqual([
                'current', 'partial', 'partial', 'partial', 'partial', 'planned',
            ])
            expect(phases[0].textContent).toContain(t('docs.roadmap.initiatives.novels.phases.reliable.title'))
            expect(phases.slice(1).every((phase) => !phase.hasAttribute('aria-current'))).toBe(true)
            expect(phases[2].textContent).toContain(t('docs.roadmap.dependsOn', { count: 2, phases: `1 ${t('docs.roadmap.and')} 2` }))
            expect(novel.textContent).toContain(t('docs.roadmap.progress.current', { current: 1, total: 6 }))
            expect(novel.textContent).toContain(t('docs.roadmap.initiatives.novels.scope'))
            expect(novel.textContent).toContain(t('docs.roadmap.initiatives.novels.today.codex'))
        })

        it('separates implemented chat references from ongoing rollout checks', () => {
            const t = i18n.getFixedT('en')
            render(<DocsPage />)
            openRoadmapTab()

            const chara = document.getElementById('chara-studio')!
            expect(chara.querySelector('[aria-current="step"]')?.textContent).toContain(t('docs.roadmap.initiatives.charaStudio.phases.rollout.title'))
            const statuses = [...chara.querySelectorAll('[data-phase-status]')].map((phase) => phase.getAttribute('data-phase-status'))
            expect(statuses).toEqual(['done', 'done', 'done', 'current', 'considering'])
            expect(chara.textContent).toContain(t('docs.roadmap.initiatives.charaStudio.today.automatic'))
            expect(chara.textContent).toContain(t('docs.roadmap.initiatives.charaStudio.today.manual'))
            expect(chara.querySelector('[data-stage]')?.getAttribute('data-stage')).toBe('progress')
        })

        it('filters areas by status with the legend toggles', () => {
            const t = i18n.getFixedT('en')
            render(<DocsPage />)
            openRoadmapTab()

            const filter = screen.getByRole('group', { name: t('docs.roadmap.labels.filter') })
            const planned = within(filter).getByRole('button', { name: new RegExp(t('docs.roadmap.stages.planned.label')) })
            fireEvent.click(planned)

            expect(planned).toHaveAttribute('aria-pressed', 'true')
            const shown = [...roadmapPanel().querySelectorAll('[data-roadmap-item]')].map((item) => item.getAttribute('data-roadmap-item'))
            const total = getDocsContent(t).roadmap.items.length
            expect(shown).toEqual(['groupCalls'])
            expect(screen.getByText(t('docs.roadmap.showing', { shown: 1, total }))).toBeTruthy()

            fireEvent.click(planned)
            expect(planned).toHaveAttribute('aria-pressed', 'false')
            expect(roadmapPanel().querySelectorAll('[data-roadmap-item]')).toHaveLength(total)
        })

        it('narrows the roadmap with the shared search and opens matching decisions', () => {
            const t = i18n.getFixedT('en')
            render(<DocsPage />)
            openRoadmapTab()

            fireEvent.change(screen.getByRole('searchbox', { name: t('docs.search.label') }), { target: { value: 'speakers take turns' } })

            const shown = [...roadmapPanel().querySelectorAll('[data-roadmap-item]')].map((item) => item.getAttribute('data-roadmap-item'))
            expect(shown).toEqual(['groupCalls'])
            expect(document.getElementById('novel-studio')).toHaveAttribute('hidden')
            expect(roadmapPanel().querySelector('[data-roadmap-item="groupCalls"] details')).toHaveAttribute('open')
            const search = screen.getByRole('searchbox', { name: t('docs.search.label') })
            expect(document.getElementById(search.getAttribute('aria-describedby')!)!.textContent).toBe(t('docs.search.roadmapResults', { count: 1 }))
        })

        it('finds a roadmap area by its words in any order', () => {
            const t = i18n.getFixedT('en')
            render(<DocsPage />)
            openRoadmapTab()

            fireEvent.change(screen.getByRole('searchbox', { name: t('docs.search.label') }), { target: { value: 'speakers turns' } })

            const shown = [...roadmapPanel().querySelectorAll('[data-roadmap-item]')].map((item) => item.getAttribute('data-roadmap-item'))
            expect(shown).toEqual(['groupCalls'])
            expect(roadmapPanel().querySelector('[data-roadmap-item="groupCalls"] details')).toHaveAttribute('open')
            expect(document.getElementById('roadmap-done')).toHaveAttribute('hidden')
        })

        it('keeps legend counts in step with the search and offers a reset when a status hides every match', () => {
            const t = i18n.getFixedT('en')
            render(<DocsPage />)
            openRoadmapTab()

            const filter = screen.getByRole('group', { name: t('docs.roadmap.labels.filter') })
            const planned = within(filter).getByRole('button', { name: new RegExp(t('docs.roadmap.stages.planned.label')) })
            fireEvent.click(planned)
            fireEvent.change(screen.getByRole('searchbox', { name: t('docs.search.label') }), { target: { value: 'consent' } })

            expect(roadmapPanel().querySelectorAll('[data-roadmap-item]')).toHaveLength(0)
            expect(planned).not.toBeDisabled()
            expect(within(filter).getByRole('button', { name: new RegExp(t('docs.roadmap.labels.all')) }).textContent).toContain('1')
            expect(screen.getByText(t('docs.roadmap.labels.noAreas'))).toBeTruthy()

            fireEvent.click(screen.getByRole('button', { name: t('docs.roadmap.labels.showAll') }))
            expect([...roadmapPanel().querySelectorAll('[data-roadmap-item]')].map((item) => item.getAttribute('data-roadmap-item'))).toEqual(['calls'])
        })

        it('lists recently completed work apart from the open areas and narrows it with the search', () => {
            const t = i18n.getFixedT('en')
            const { done } = getDocsContent(t).roadmap
            render(<DocsPage />)
            openRoadmapTab()

            const section = document.getElementById('roadmap-done')!
            expect(section).not.toHaveAttribute('hidden')
            expect(within(section).getByRole('heading', { name: t('docs.roadmap.labels.done') })).toBeTruthy()
            const entries = [...section.querySelectorAll('[data-roadmap-done]')]
            expect(entries.map((entry) => entry.getAttribute('data-roadmap-done'))).toEqual(done.map((entry) => entry.id))
            expect(entries.some(entry => entry.textContent?.includes(t('docs.roadmap.items.core.title')))).toBe(true)
            expect(within(screen.getByRole('navigation', { name: t('docs.roadmap.labels.jump') })).getByRole('button', { name: t('docs.roadmap.labels.done') })).toBeTruthy()

            fireEvent.change(screen.getByRole('searchbox', { name: t('docs.search.label') }), { target: { value: 'call time' } })
            const visible = [...section.querySelectorAll('[data-roadmap-done]')].filter((entry) => !entry.hasAttribute('hidden'))
            expect(visible.map((entry) => entry.getAttribute('data-roadmap-done'))).toEqual(['voiceLimits'])
            expect(screen.queryByText(t('docs.roadmap.labels.emptyTitle'))).toBeNull()

            fireEvent.change(screen.getByRole('searchbox', { name: t('docs.search.label') }), { target: { value: 'speakers take turns' } })
            expect(section).toHaveAttribute('hidden')
            expect(within(screen.getByRole('navigation', { name: t('docs.roadmap.labels.jump') })).queryByRole('button', { name: t('docs.roadmap.labels.done') })).toBeNull()
        })

        it('calls an off initiative\'s existing work built, not available', () => {
            setTestFeatureFlags({ novels: false })
            const t = i18n.getFixedT('en')
            render(<DocsPage />)
            openRoadmapTab()

            expect(document.getElementById('novel-studio-today')!.textContent).toBe(t('docs.roadmap.labels.builtSoFar'))
            expect(document.getElementById('chara-studio-today')!.textContent).toBe(t('docs.roadmap.labels.today'))
        })

        it('jumps from the guide summary to an initiative\'s phases', () => {
            const t = i18n.getFixedT('en')
            render(<DocsPage />)

            const teaser = document.querySelector('[data-roadmap-teaser="charaStudio"]')!
            fireEvent.click(within(teaser as HTMLElement).getByRole('button', { name: new RegExp(t('docs.roadmap.labels.viewPhases')) }))

            expect(replaceHash).toHaveBeenLastCalledWith('#/docs?view=roadmap&section=chara-studio')
            expect(screen.getByRole('tab', { name: t('docs.views.roadmap') })).toHaveAttribute('aria-selected', 'true')
        })
    })
})
