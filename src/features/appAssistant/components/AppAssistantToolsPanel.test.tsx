import { useState } from 'react'
import { act, fireEvent, render, screen, waitFor } from '@testing-library/react'
import { describe, expect, it, vi } from 'vitest'
import { AppAssistantToolsPanel } from './AppAssistantToolsPanel'
import { allSourceTools, toolCapabilities } from '../appAssistantTools.fixtures'
import type { AppAssistantTools, AppContentPage } from '@/shared/types/appAssistantTools.types'

const editing: AppAssistantTools = { ...allSourceTools, toolsets: { ...allSourceTools.toolsets, lorebooks_edit: true }, mode: 'edit' }
function results(title: string, cursor: string | null = null): AppContentPage {
    return {
        items: [{ ref: { kind: 'lorebook', id: title }, title, description: null, revision: '1', href: '#/lorebook', match: 'record' }],
        coverage: { returned: 1, considered: 2, complete: !cursor }, next_cursor: cursor,
    }
}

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
        const changed = vi.fn(), search = vi.fn().mockResolvedValue(results('Saltmarsh lore'))
        const policy: AppAssistantTools = { ...allSourceTools, toolsets: { ...allSourceTools.toolsets, lorebooks_edit: true }, mode: 'edit', target: null }
        render(<AppAssistantToolsPanel policy={policy} capabilities={{ ...toolCapabilities, cards_edit: false }} onChange={changed} onSearch={search} />)
        fireEvent.change(screen.getByRole('textbox', { name: 'Find an editing target' }), { target: { value: 'Saltmarsh' } })
        fireEvent.click(screen.getByRole('button', { name: 'Search saved content' }))
        await waitFor(() => expect(search).toHaveBeenCalledWith('lorebook', 'Saltmarsh', expect.any(AbortSignal), undefined))
        fireEvent.click(await screen.findByRole('button', { name: 'Saltmarsh lore' }))
        expect(changed).toHaveBeenCalledWith(expect.objectContaining({ target: { kind: 'lorebook', id: 'Saltmarsh lore' } }))
    })
    it('moves between pages with the same query, retries a failed page and selects a later target', async () => {
        const changed = vi.fn(), search = vi.fn().mockResolvedValue(results('Dawn', 'next'))
            .mockResolvedValueOnce(results('Dawn', 'next')).mockRejectedValueOnce(new Error('offline'))
            .mockResolvedValueOnce(results('Dusk')).mockResolvedValueOnce(results('Dawn', 'next')).mockResolvedValueOnce(results('Dusk'))
        render(<AppAssistantToolsPanel policy={editing} capabilities={toolCapabilities} onChange={changed} onSearch={search} />)
        fireEvent.change(screen.getByRole('textbox', { name: 'Find an editing target' }), { target: { value: 'Light' } })
        fireEvent.click(screen.getByRole('button', { name: 'Search saved content' }))
        fireEvent.click(await screen.findByRole('button', { name: 'Next' }))
        expect(await screen.findByRole('alert')).toBeVisible()
        expect(screen.getByText('Page 1')).toBeVisible()
        fireEvent.click(screen.getByRole('button', { name: 'Next' }))
        await screen.findByText('Page 2')
        expect(search).toHaveBeenLastCalledWith('lorebook', 'Light', expect.any(AbortSignal), 'next')
        expect(screen.getByRole('button', { name: 'Next' })).toBeDisabled()
        fireEvent.click(screen.getByRole('button', { name: 'Previous' }))
        await screen.findByText('Page 1')
        expect(search).toHaveBeenLastCalledWith('lorebook', 'Light', expect.any(AbortSignal), undefined)
        fireEvent.click(screen.getByRole('button', { name: 'Next' }))
        fireEvent.click(await screen.findByRole('button', { name: 'Dusk' }))
        expect(changed).toHaveBeenLastCalledWith(expect.objectContaining({ target: { kind: 'lorebook', id: 'Dusk' } }))
    })
    it('keeps the title of the selected destination when paging to different hits', async () => {
        const search = vi.fn().mockResolvedValueOnce(results('Dawn', 'next')).mockResolvedValueOnce(results('Dusk'))
        function Controls() {
            const [policy, setPolicy] = useState(editing)
            return <AppAssistantToolsPanel policy={policy} capabilities={toolCapabilities} onChange={setPolicy} onSearch={search} />
        }
        render(<Controls />)
        fireEvent.click(screen.getByRole('button', { name: 'Search saved content' }))
        fireEvent.click(await screen.findByRole('button', { name: 'Dawn' }))
        fireEvent.click(screen.getByRole('button', { name: 'Next' }))
        expect(await screen.findByRole('button', { name: 'Dusk' })).toBeVisible()
        expect(screen.getByText('Saved: Dawn')).toBeVisible()
    })
    it('drops stale results and cursors on query change even if an old response arrives later', async () => {
        let resolveOld!: (page: AppContentPage) => void
        const search = vi.fn().mockResolvedValueOnce(results('Old', 'next'))
            .mockReturnValueOnce(new Promise<AppContentPage>(resolve => { resolveOld = resolve }))
            .mockResolvedValueOnce(results('New'))
        render(<AppAssistantToolsPanel policy={editing} capabilities={toolCapabilities} onChange={vi.fn()} onSearch={search} />)
        fireEvent.click(screen.getByRole('button', { name: 'Search saved content' }))
        fireEvent.click(await screen.findByRole('button', { name: 'Next' }))
        fireEvent.change(screen.getByRole('textbox', { name: 'Find an editing target' }), { target: { value: 'New' } })
        expect(search.mock.calls[1][2].aborted).toBe(true)
        expect(screen.queryByText('Old')).toBeNull()
        fireEvent.click(screen.getByRole('button', { name: 'Search saved content' }))
        await screen.findByRole('button', { name: 'New' })
        await act(async () => resolveOld(results('Stale', 'stale')))
        expect(screen.queryByText('Stale')).toBeNull()
        expect(screen.queryByRole('button', { name: 'Next' })).toBeNull()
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
