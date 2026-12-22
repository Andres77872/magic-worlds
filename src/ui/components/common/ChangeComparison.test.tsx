import { render, screen } from '@testing-library/react'
import { describe, expect, it } from 'vitest'
import { ChangeComparison, ChangedValue } from './ChangeComparison'

describe('ChangeComparison', () => {
    it('shows what each place said and what it says, with names of its own when the two columns are copies', () => {
        const changes = [
            { id: 'fear', label: 'Fear', before: <ChangedValue value="" />, after: <ChangedValue value="That the forge goes out." /> },
        ]
        const { rerender } = render(<ChangeComparison changes={changes} />)
        const row = screen.getByRole('listitem')
        expect(row).toHaveTextContent('Fear')
        expect(row).toHaveTextContent('BeforeEmpty')
        expect(row).toHaveTextContent('AfterThat the forge goes out.')

        rerender(<ChangeComparison changes={changes} titles={{ before: 'Yours', after: 'Published' }} />)
        expect(screen.getByRole('listitem')).toHaveTextContent('YoursEmpty')
        expect(screen.getByRole('listitem')).toHaveTextContent('PublishedThat the forge goes out.')
    })

    it('reads lists, options and objects as words, never as JSON', () => {
        const words = { field: (key: string) => ({ keys: 'Keywords' })[key] ?? key, option: (_: string, value: string) => ({ character: 'Character' })[value] }
        const { container } = render(<>
            <ChangedValue value={['forge', 'ashes']} />
            <ChangedValue value={{ keys: ['forge'], entryType: 'character', secondaryKeys: [] }} words={words} />
            <ChangedValue value />
        </>)
        expect(container).toHaveTextContent('forge · ashes')
        expect(screen.getByText('Keywords').nextElementSibling).toHaveTextContent('forge')
        expect(container).toHaveTextContent('Character')
        expect(container).not.toHaveTextContent('secondaryKeys')
        expect(container).toHaveTextContent('Yes')
        expect(container.textContent).not.toMatch(/[{}[\]"]/)
    })
})
