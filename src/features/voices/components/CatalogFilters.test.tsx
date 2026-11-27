import { fireEvent, render, screen, within } from '@testing-library/react'
import { describe, expect, it, vi } from 'vitest'
import { VOICE_CATALOG_MAX_TAGS } from '../hooks/useVoiceCatalog'
import { CatalogFilters } from './CatalogFilters'

const TAGS = Array.from({ length: VOICE_CATALOG_MAX_TAGS + 2 }, (_, index) => `tag-${String(index).padStart(2, '0')}`)

function renderFilters(selected: string[]) {
    const onChange = vi.fn()
    render(<CatalogFilters filters={{ tags: selected }} onChange={onChange} languages={['en', 'es']} tags={TAGS} />)
    return { onChange, tags: within(screen.getByRole('group', { name: 'Tags' })) }
}

describe('CatalogFilters tags', () => {
    it('adds and removes a tag below the bound, with nothing said about a limit', () => {
        const { onChange, tags } = renderFilters(['tag-00'])
        expect(screen.queryByTestId('voice-filter-tags-limit')).not.toBeInTheDocument()
        fireEvent.click(tags.getByRole('button', { name: 'tag-01' }))
        expect(onChange).toHaveBeenLastCalledWith({ tags: ['tag-00', 'tag-01'] })
        fireEvent.click(tags.getByRole('button', { name: 'tag-00' }))
        expect(onChange).toHaveBeenLastCalledWith({ tags: [] })
    })

    it('at the server\'s bound, says so and takes no more; it never drops one that was picked', () => {
        const full = TAGS.slice(0, VOICE_CATALOG_MAX_TAGS)
        const { onChange, tags } = renderFilters(full)
        expect(screen.getByTestId('voice-filter-tags-limit')).toHaveTextContent(`A search takes up to ${VOICE_CATALOG_MAX_TAGS} tags. Remove one to add another.`)
        const extra = tags.getByRole('button', { name: TAGS[VOICE_CATALOG_MAX_TAGS] })
        expect(extra).toBeDisabled()
        fireEvent.click(extra)
        expect(onChange).not.toHaveBeenCalled()
        // One comes off: the rest stay as they were.
        fireEvent.click(tags.getByRole('button', { name: 'tag-03' }))
        expect(onChange).toHaveBeenLastCalledWith({ tags: full.filter(tag => tag !== 'tag-03') })
    })
})
