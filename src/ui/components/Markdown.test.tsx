import { render, screen } from '@testing-library/react'
import { describe, expect, it } from 'vitest'
import { Markdown, type MarkdownLinkProps } from './Markdown'

function TaggedLink(props: MarkdownLinkProps) {
    return <a data-custom="" {...props} />
}

describe('Markdown', () => {

    it('renders the trailing slot inside the wrapper', () => {
        const { getByTestId, container } = render(
            <Markdown content="hi" trailing={<span data-testid="dots">…</span>} />,
        )
        expect(container.firstElementChild).toContainElement(getByTestId('dots'))
    })

    it('renders links with a custom component', () => {
        render(<Markdown content="See [Mira](#/library?card_type=character&character_role=character&reveal=character%3Ac1)." linkComponent={TaggedLink} />)
        const link = screen.getByRole('link', { name: 'Mira' })
        expect(link).toHaveAttribute('data-custom')
        expect(link).toHaveAttribute('href', '#/library?card_type=character&character_role=character&reveal=character%3Ac1')
    })

    it('keeps the same link element across re-renders (nothing anchored to it detaches)', () => {
        const { rerender } = render(<Markdown content="See [Mira](#/a) and more" />)
        const before = screen.getByRole('link', { name: 'Mira' })
        rerender(<Markdown content="See [Mira](#/a) and more text" />)
        expect(screen.getByRole('link', { name: 'Mira' })).toBe(before)
    })
})
