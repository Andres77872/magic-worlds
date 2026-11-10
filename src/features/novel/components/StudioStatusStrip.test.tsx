import { fireEvent, render, screen } from '@testing-library/react'
import { describe, expect, it, vi } from 'vitest'
import type { NovelSaveState } from '../utils/novelUtils'
import { StudioStatusStrip } from './StudioStatusStrip'

function renderStrip(overrides: { saveState?: NovelSaveState; goal?: number | null } = {}) {
    const spies = { onSetGoal: vi.fn(), onRetrySave: vi.fn() }
    render(
        <StudioStatusStrip
            words={1204}
            goal={overrides.goal ?? null}
            saveState={overrides.saveState ?? 'saved'}
            lastSavedAt={null}
            {...spies}
        />,
    )
    return spies
}

describe('StudioStatusStrip', () => {
    it('distinguishes an offline device draft from a server revision check', () => {
        const view = render(<StudioStatusStrip words={12} goal={null} saveState="offline" lastSavedAt={null} onSetGoal={vi.fn()} onRetrySave={vi.fn()} />)
        expect(screen.getByTestId('novel-save-state')).toHaveTextContent('Offline · pending sync')
        view.rerender(<StudioStatusStrip words={12} goal={null} saveState="checking" lastSavedAt={null} onSetGoal={vi.fn()} onRetrySave={vi.fn()} />)
        expect(screen.getByTestId('novel-save-state')).toHaveTextContent('Checking the account version')
    })
    it('is the one place the save state is reported', () => {
        renderStrip({ saveState: 'saved' })

        expect(screen.getByTestId('novel-save-state')).toHaveTextContent('Saved')
        expect(screen.queryByRole('button', { name: 'Retry save' })).toBeNull()
    })

    it('grows a retry only when the save failed, and it re-triggers the save', () => {
        const spies = renderStrip({ saveState: 'error' })

        fireEvent.click(screen.getByRole('button', { name: 'Retry save' }))

        expect(spies.onRetrySave).toHaveBeenCalledTimes(1)
    })

    it('seats the model control beside the bindings that summon it, and keeps the hints to the manuscript', () => {
        const strip = (props: { hints?: boolean; readOnly?: boolean } = {}) =>
            <StudioStatusStrip words={12} goal={null} saveState="saved" lastSavedAt={null} onSetGoal={vi.fn()} onRetrySave={vi.fn()}
                aiControl={<button type="button">Model</button>} {...props} />
        const view = render(strip())
        expect(screen.getByTestId('novel-status-ai')).toContainElement(screen.getByRole('button', { name: 'Model' }))
        expect(screen.getByTestId('novel-status-hints')).toBeInTheDocument()
        // Plan and Review keep the save state and the model, not the editor's key hints.
        view.rerender(strip({ hints: false }))
        expect(screen.queryByTestId('novel-status-hints')).toBeNull()
        expect(screen.getByTestId('novel-status-ai')).toBeInTheDocument()
        expect(screen.getByTestId('novel-save-state')).toBeInTheDocument()
        view.rerender(strip({ readOnly: true }))
        expect(screen.queryByTestId('novel-status-hints')).toBeNull()
    })

    it('renders no model slot when the host passes none', () => {
        renderStrip()
        expect(screen.queryByTestId('novel-status-ai')).toBeNull()
    })

    it('carries no AI review controls — those belong on the generated passage', () => {
        renderStrip()

        expect(screen.queryByRole('button', { name: /Accept/ })).toBeNull()
        expect(screen.queryByRole('button', { name: /Regenerate/ })).toBeNull()
        expect(screen.queryByRole('button', { name: /Decline/ })).toBeNull()
    })
})
