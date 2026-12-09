import { useState } from 'react'
import { fireEvent, render, screen, waitFor } from '@testing-library/react'
import { describe, expect, it, vi } from 'vitest'
import { AppAssistantToolsPanel } from './AppAssistantToolsPanel'
import { allSourceTools, toolCapabilities } from '../appAssistantTools.fixtures'
import type { AppAssistantTools } from '@/shared/types/appAssistantTools.types'

describe('assistant tool controls', () => {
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
    it('turning card reads off clears that selected editing target', () => {
        const changed = vi.fn()
        const policy: AppAssistantTools = { ...allSourceTools, toolsets: { ...allSourceTools.toolsets, cards_edit: true, lorebooks_edit: true }, mode: 'edit', target: { kind: 'world', id: 'world-1' } }
        render(<AppAssistantToolsPanel policy={policy} capabilities={toolCapabilities} onChange={changed} />)
        fireEvent.click(screen.getByRole('switch', { name: 'Read and search cards' }))
        expect(changed).toHaveBeenCalledWith(expect.objectContaining({ mode: 'ask', target: null, toolsets: expect.objectContaining({ cards_read: false, cards_edit: false }) }))
    })
    it('uses the enabled lorebook family when card editing is unavailable and chooses an existing target', async () => {
        const changed = vi.fn(), search = vi.fn().mockResolvedValue([{ ref: { kind: 'lorebook', id: 'l1' }, title: 'Saltmarsh lore' }])
        const policy: AppAssistantTools = { ...allSourceTools, toolsets: { ...allSourceTools.toolsets, lorebooks_edit: true }, mode: 'edit', target: null }
        render(<AppAssistantToolsPanel policy={policy} capabilities={{ ...toolCapabilities, cards_edit: false }} onChange={changed} onSearch={search} />)
        fireEvent.change(screen.getByRole('textbox', { name: 'Find an editing target' }), { target: { value: 'Saltmarsh' } })
        fireEvent.click(screen.getByRole('button', { name: 'Search saved content' }))
        await waitFor(() => expect(search).toHaveBeenCalledWith('lorebook', 'Saltmarsh', expect.any(AbortSignal)))
        fireEvent.click(await screen.findByRole('button', { name: 'Saltmarsh lore' }))
        expect(changed).toHaveBeenCalledWith(expect.objectContaining({ target: { kind: 'lorebook', id: 'l1' } }))
    })
    it('requires an explicit creation destination and only offers writable families', () => {
        function Controls() {
            const [policy, setPolicy] = useState<AppAssistantTools>({ ...allSourceTools, toolsets: { ...allSourceTools.toolsets, lorebooks_edit: true }, mode: 'edit', target: null })
            return <AppAssistantToolsPanel policy={policy} capabilities={toolCapabilities} onChange={setPolicy} />
        }
        render(<Controls />)
        fireEvent.click(screen.getByRole('combobox', { name: 'Editing target' }))
        expect(screen.getAllByRole('option').map(option => option.textContent)).toEqual(['Create lorebook'])
        fireEvent.click(screen.getByRole('option', { name: 'Create lorebook' }))
        expect(screen.getByRole('combobox', { name: 'Editing target' })).toHaveTextContent('Create lorebook')
    })
    it('aborts a pending search when the panel leaves the workspace', () => {
        const search = vi.fn().mockReturnValue(new Promise(() => {}))
        const { unmount } = render(<AppAssistantToolsPanel policy={{ ...allSourceTools, toolsets: { ...allSourceTools.toolsets, cards_edit: true }, mode: 'edit' }} capabilities={toolCapabilities} onChange={vi.fn()} onSearch={search} />)
        fireEvent.click(screen.getByRole('button', { name: 'Search saved content' }))
        const signal = search.mock.calls[0][2] as AbortSignal
        unmount()
        expect(signal.aborted).toBe(true)
    })
})
