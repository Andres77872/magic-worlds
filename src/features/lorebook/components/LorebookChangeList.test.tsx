import { render, screen, within } from '@testing-library/react'
import { describe, expect, it } from 'vitest'
import type { Lorebook } from '@/shared/types/lorebook.types'
import { lorebookChanges } from '../lorebookChanges'
import { normalizeLorebook, normalizeLorebookEntry } from '../lorebookTransforms'
import { LorebookChangeList } from './LorebookChangeList'

const book = (entries: Lorebook['entries'], more: Partial<Lorebook> = {}): Lorebook => ({ ...normalizeLorebook({ id: 'book-1', name: 'Bahía Ceniza' }), entries, ...more })
const entry = (id: string, title: string, content: string, keys: string[]) => normalizeLorebookEntry({ id, title, content, keys }, 'book-1')

describe('two copies of a lorebook side by side', () => {
    const forge = entry('forge', 'La fragua', 'Nunca se apaga.', ['fragua'])
    const quay = entry('quay', 'El muelle', 'Huele a hierro.', ['muelle'])
    const guild = entry('guild', 'El gremio', 'Cobra por cada barco.', ['gremio'])

    it('names each difference with the words of the studio and leaves out what both share', () => {
        const mine = book([forge, quay])
        const theirs = book([{ ...forge, content: 'Se apagó una vez.' }, guild], { description: 'Un puerto', settings: { ...mine.settings, tokenBudget: 900 } })
        const changes = lorebookChanges(mine, theirs)
        expect(changes.map(({ op, title, field }) => [op, title, field])).toEqual([
            [undefined, undefined, 'description'],
            [undefined, undefined, 'settings.tokenBudget'],
            ['update', 'La fragua', 'content'],
            ['add', 'El gremio', undefined],
            ['delete', 'El muelle', undefined],
        ])

        const { container } = render(<LorebookChangeList changes={changes} titles={{ before: 'Yours', after: 'Saved' }} />)
        const row = (text: string) => screen.getByText(text).closest('li') as HTMLElement
        expect(row('La fragua')).toHaveTextContent('Nunca se apaga.')
        expect(row('La fragua')).toHaveTextContent('Se apagó una vez.')
        expect(within(row('El gremio')).getByText('New entry')).toBeInTheDocument()
        expect(row('El gremio')).toHaveTextContent('Did not exist')
        expect(row('El muelle')).toHaveTextContent('No longer there')
        expect(container.textContent).not.toMatch(/"|insertion_order|token_budget|tokenBudget/)
    })

    it('has nothing to show for two equal copies', () => {
        expect(lorebookChanges(book([forge]), book([{ ...forge }]))).toEqual([])
    })
})
