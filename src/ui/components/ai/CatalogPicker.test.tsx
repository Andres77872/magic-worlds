import { fireEvent, render, screen } from '@testing-library/react'
import { ImageIcon } from 'lucide-react'
import { expect, it, vi } from 'vitest'
import { CatalogPicker } from './CatalogPicker'

const entries = ['Harbour', 'Beacon'].map(source => ({
    item: { provider: source, model: 'sky/iris' }, key: JSON.stringify([source, 'sky/iris']),
    name: 'Iris', source, model: 'sky/iris',
}))

it('selects an identity even when display names and remote model IDs coincide', () => {
    const choose = vi.fn()
    render(<CatalogPicker icon={ImageIcon} label="Image model" selectedKey={entries[0].key} options={entries} onChange={choose} />)
    fireEvent.click(screen.getByRole('button', { name: /Image model/ }))
    expect(screen.getByRole('option', { name: /Harbour/ })).toHaveAttribute('aria-selected', 'true')
    fireEvent.click(screen.getByRole('option', { name: /Beacon/ }))
    expect(choose).toHaveBeenCalledExactlyOnceWith(entries[1].item)
})

it('keeps a selection outside a server page until an explicit choice and ignores disabled models', () => {
    const choose = vi.fn(), search = vi.fn()
    render(<CatalogPicker icon={ImageIcon} label="Helper" selectedKey="saved" selectedName="Saved model"
        none="Use primary" search={search} options={[{ ...entries[0], disabled: true }]} onChange={choose} />)
    fireEvent.click(screen.getByRole('button', { name: /Saved model/ }))
    const disabled = screen.getByRole('option', { name: /Harbour/ })
    expect(disabled).toHaveAttribute('aria-disabled', 'true')
    fireEvent.click(disabled)
    expect(choose).not.toHaveBeenCalled()
    fireEvent.click(screen.getByRole('option', { name: 'Use primary' }))
    expect(choose).toHaveBeenCalledExactlyOnceWith(null)
})
