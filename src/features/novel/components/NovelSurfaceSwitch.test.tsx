import { fireEvent, render, screen } from '@testing-library/react'
import { expect, it, vi } from 'vitest'
import { NovelSurfaceSwitch, type NovelSurface } from './NovelSurfaceSwitch'

it('keeps the same view selected when the available width changes', () => {
    const change = vi.fn()
    const control = (width: number, mode: NovelSurface) => (
        <div style={{ width }}>
            <NovelSurfaceSwitch value={mode} review onChange={change} />
        </div>
    )
    const view = render(control(1440, 'write'))
    const write = screen.getByRole('radio', { name: 'Write' })
    view.rerender(control(390, 'write'))
    expect(screen.getByRole('radio', { checked: true })).toBe(write)
    expect(change).not.toHaveBeenCalled()
    fireEvent.keyDown(write, { key: 'End' })
    expect(change).toHaveBeenCalledWith('review')
    view.rerender(control(390, 'review'))
    const review = screen.getByRole('radio', { name: 'Review' })
    expect(review).toHaveFocus()
    fireEvent.keyDown(review, { key: 'ArrowRight' })
    expect(change).toHaveBeenLastCalledWith('write')
    expect(write).toHaveFocus()
})
it('skips unavailable revision tools when navigating by keyboard', () => {
    const change = vi.fn()
    render(<NovelSurfaceSwitch value="plan" review={false} onChange={change} />)
    fireEvent.keyDown(screen.getByRole('radio', { name: 'Plan' }), { key: 'ArrowRight' })
    expect(change).toHaveBeenCalledWith('write')
    expect(screen.queryByRole('radio', { name: 'Review' })).toBeNull()
})
