import { render, screen } from '@testing-library/react'
import { describe, expect, it } from 'vitest'
import { X } from 'lucide-react'
import { IconButton } from './IconButton'

describe('IconButton', () => {
    it('exposes the label as aria-label and title', () => {
        render(
            <IconButton label="Dismiss" size="sm">
                <X size={14} />
            </IconButton>,
        )

        const button = screen.getByRole('button', { name: 'Dismiss' })
        expect(button).toHaveAttribute('title', 'Dismiss')
    })
})
