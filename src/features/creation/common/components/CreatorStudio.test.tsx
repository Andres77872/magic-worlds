import { fireEvent, render, screen, within } from '@testing-library/react'
import { describe, expect, it, vi } from 'vitest'
import { CreatorEssentials, CreatorStudio } from './CreatorStudio'
import type { CreatorSideColumn } from './useAssistantColumn'

function renderStudio(side?: CreatorSideColumn) {
    const onBack = vi.fn()
    render(
        <CreatorStudio
            title="Isolde Brasa"
            onBack={onBack}
            status={<span>Saved</span>}
            headerActions={<button type="submit" form="demo-form">Save</button>}
            preview={<p>Live preview</p>}
            side={side}
        >
            <form id="demo-form">
                <CreatorEssentials>
                    <label htmlFor="demo-name">Name</label>
                    <input id="demo-name" />
                </CreatorEssentials>
                <p>Categories</p>
            </form>
        </CreatorStudio>,
    )
    return { onBack }
}

describe('CreatorStudio', () => {
    it('opens with the bar every workspace draws: back, the card, its state and its actions', () => {
        const { onBack } = renderStudio()
        const bar = screen.getByRole('banner')
        expect(within(bar).getByRole('heading', { level: 1, name: 'Isolde Brasa' })).toBeInTheDocument()
        expect(within(bar).getByText('Saved')).toBeInTheDocument()
        expect(within(bar).getByRole('button', { name: 'Save' })).toBeInTheDocument()

        fireEvent.click(within(bar).getByRole('button', { name: 'Back' }))
        expect(onBack).toHaveBeenCalledTimes(1)
    })

    it('shows the live preview beside the essentials while the copilot is closed', () => {
        renderStudio({ open: false, onHost: () => {}, onActionsHost: () => {} })
        expect(screen.getByText('Live preview').closest('aside')).toBeInTheDocument()
        expect(screen.queryByRole('tab', { name: 'Copilot' })).not.toBeInTheDocument()
    })

    it('moves the preview into the copilot column, one tab away, while the copilot is open', () => {
        const onHost = vi.fn()
        const onActionsHost = vi.fn()
        renderStudio({ open: true, onHost, onActionsHost })

        expect(screen.queryByText('Live preview')).not.toBeInTheDocument()
        expect(screen.getByRole('complementary', { name: 'Copilot' })).toBeInTheDocument()
        expect(screen.getByRole('tab', { name: 'Copilot' })).toHaveAttribute('aria-selected', 'true')
        expect(onHost).toHaveBeenCalledWith(expect.any(HTMLDivElement))
        // The copilot's own buttons go at the end of the row of tabs.
        expect(onActionsHost).toHaveBeenCalledWith(expect.any(HTMLDivElement))

        fireEvent.click(screen.getByRole('tab', { name: 'Preview' }))
        expect(screen.getByRole('tabpanel', { name: 'Preview' })).toHaveTextContent('Live preview')
        // The essentials keep their fields without the preview beside them.
        expect(screen.getByRole('textbox', { name: 'Name' })).toBeInTheDocument()
    })
})
