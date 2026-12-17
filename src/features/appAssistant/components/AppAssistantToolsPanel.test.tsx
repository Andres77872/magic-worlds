import { useState } from 'react'
import { fireEvent, render, screen, within } from '@testing-library/react'
import { describe, expect, it, vi } from 'vitest'
import { AppAssistantToolsPanel } from './AppAssistantToolsPanel'
import { allSourceTools, toolCapabilities } from '../appAssistantTools.fixtures'
import type { AppAssistantTools } from '@/shared/types/appAssistantTools.types'

describe('assistant tool controls', () => {
    it('discloses the tools for each source independently without changing preferences', () => {
        const onChange = vi.fn()
        const policy = { ...allSourceTools, toolsets: { ...allSourceTools.toolsets, resources_read: true, conversations_read: true } }
        render(<AppAssistantToolsPanel policy={policy} capabilities={toolCapabilities} onChange={onChange} />)
        const groups = [
            ['App guide', ['mw_search_guide']],
            ['Read and search cards', ['mw_search_content', 'mw_read_card', 'mw_map_content']],
            ['Read and search lorebooks', ['mw_search_content', 'mw_get_content', 'mw_map_content']],
            ['Read saved resources', ['mw_search_content', 'mw_get_content', 'mw_map_content']],
            ['Read and search novels', ['mw_search_content', 'mw_get_content', 'mw_map_content', 'mw_search_novels']],
            ['Read and search conversations', ['mw_search_conversations', 'mw_read_conversation']],
        ] as const
        expect(screen.queryByRole('list')).toBeNull()
        for (const [name, tools] of groups) {
            const button = screen.getByRole('button', { name: new RegExp(name), expanded: false })
            expect(button).toHaveTextContent(`${tools.length}/${tools.length}`)
            fireEvent.click(button)
            expect(button).toHaveAttribute('aria-expanded', 'true')
            const list = within(screen.getByRole('list'))
            for (const tool of tools) expect(list.getByText(tool)).toBeVisible()
            expect(list.getAllByText('Enabled')).toHaveLength(tools.length)
            fireEvent.click(button)
            expect(screen.queryByRole('list')).toBeNull()
        }
        expect(onChange).not.toHaveBeenCalled()
    })

    it('shows the catalog without assuming permissions until capabilities arrive', () => {
        const props = { policy: allSourceTools, onChange: vi.fn() }
        const view = render(<AppAssistantToolsPanel {...props} capabilities={null} loading />)
        const button = screen.getByRole('button', { name: /App guide · Tool availability unknown/ })
        expect(button).toHaveTextContent('–/1')
        fireEvent.click(button)
        expect(screen.getByText('mw_search_guide')).toBeVisible()
        expect(screen.queryByText('Inactive')).toBeNull()
        view.rerender(<AppAssistantToolsPanel {...props} capabilities={{ ...toolCapabilities, enabled: false }} />)
        expect(button).toHaveTextContent('0/1')
        expect(screen.getByText('Inactive')).toBeInTheDocument()
        view.rerender(<AppAssistantToolsPanel {...props} capabilities={toolCapabilities} />)
        expect(button).toHaveTextContent('1/1')
        expect(screen.getByText('Enabled')).toBeInTheDocument()
    })

    it('keeps the disclosure open when a source is excluded or the read group is turned off', () => {
        const onChange = vi.fn()
        const panel = (policy: AppAssistantTools) => <AppAssistantToolsPanel policy={policy} capabilities={toolCapabilities} onChange={onChange} />
        const view = render(panel(allSourceTools))
        const button = screen.getByRole('button', { name: /Read and search cards/ })
        fireEvent.click(button)
        view.rerender(panel({ ...allSourceTools, sources: ['guide'] }))
        expect(button).toHaveTextContent('0/3')
        expect(screen.getByRole('switch', { name: 'Read and search cards' })).toBeDisabled()
        expect(screen.getAllByText('Inactive')).toHaveLength(3)
        view.rerender(panel({ ...allSourceTools, toolsets: { ...allSourceTools.toolsets, cards_read: false } }))
        expect(screen.getAllByText('Inactive')).toHaveLength(3)
        view.rerender(panel(allSourceTools))
        expect(button).toHaveTextContent('3/3')
        expect(screen.getAllByText('Enabled')).toHaveLength(3)
        expect(onChange).not.toHaveBeenCalled()
    })

    it('can create cards and propose lorebooks in the same chat without a destination form', () => {
        const toolsets = { ...allSourceTools.toolsets, cards_edit: true, lorebooks_edit: true }
        const policy: AppAssistantTools = { ...allSourceTools, toolsets, mode: 'edit', target: null }
        render(<AppAssistantToolsPanel policy={policy} capabilities={toolCapabilities} onChange={vi.fn()} />)
        expect(screen.queryByRole('combobox')).toBeNull()
        expect(screen.queryByRole('textbox')).toBeNull()
        const cards = screen.getByRole('button', { name: /Create and edit cards/ })
        const lore = screen.getByRole('button', { name: /Create and edit lorebooks/ })
        expect(cards).toHaveTextContent('4/4')
        expect(lore).toHaveTextContent('3/3')
        fireEvent.click(cards)
        fireEvent.click(lore)
        expect(screen.getByText('mw_patch_card').closest('li')).toHaveTextContent('Enabled')
        expect(screen.getByText('mw_propose_lorebook').closest('li')).toHaveTextContent('Enabled')
        expect(screen.getAllByText('mw_prepare_edit')).toHaveLength(2)
    })

    it('separates card and lorebook writes and never offers novel editing', () => {
        const changed = vi.fn()
        render(<AppAssistantToolsPanel policy={allSourceTools} capabilities={toolCapabilities} onChange={changed} />)
        // The tool groups are there from the start: nothing turns the tools themselves on or off.
        expect(screen.getAllByRole('switch').map(control => control.getAttribute('aria-label') ?? control.textContent)).toHaveLength(8)
        expect(screen.getByRole('switch', { name: 'Read and search novels' })).toBeChecked()
        expect(screen.queryByRole('switch', { name: /edit novels/i })).not.toBeInTheDocument()
        expect(screen.getByText(/Novels are read-only/)).toBeInTheDocument()
        fireEvent.click(screen.getByRole('switch', { name: 'Create and edit cards' }))
        expect(changed).toHaveBeenCalledWith(expect.objectContaining({ toolsets: expect.objectContaining({ cards_edit: true, lorebooks_edit: false }) }))
    })
    it('changes conversation and novel reads through the same workspace tool settings', () => {
        const onChange = vi.fn()
        function Controls() {
            const [policy, setPolicy] = useState<AppAssistantTools>(allSourceTools)
            return <AppAssistantToolsPanel policy={policy} capabilities={toolCapabilities} onChange={next => {
                onChange(next)
                setPolicy(next)
            }} />
        }
        render(<Controls />)
        const conversations = screen.getByRole('switch', { name: 'Read and search conversations' })
        const novels = screen.getByRole('switch', { name: 'Read and search novels' })
        expect(conversations).toBeEnabled()
        expect(conversations).not.toBeChecked()
        fireEvent.click(conversations)
        expect(conversations).toBeChecked()
        expect(novels).toBeChecked()
        fireEvent.click(novels)
        expect(onChange).toHaveBeenLastCalledWith(expect.objectContaining({
            toolsets: expect.objectContaining({ conversations_read: true, novels_read: false, cards_edit: false, lorebooks_edit: false }),
        }))
    })
    it('turning off card reads leaves lorebook editing available', () => {
        const changed = vi.fn()
        const policy: AppAssistantTools = { ...allSourceTools, toolsets: { ...allSourceTools.toolsets, cards_edit: true, lorebooks_edit: true }, mode: 'edit' }
        render(<AppAssistantToolsPanel policy={policy} capabilities={toolCapabilities} onChange={changed} />)
        fireEvent.click(screen.getByRole('switch', { name: 'Read and search cards' }))
        expect(changed).toHaveBeenCalledWith(expect.objectContaining({
            toolsets: expect.objectContaining({ cards_read: false, cards_edit: false, lorebooks_edit: true }),
        }))
    })
})
