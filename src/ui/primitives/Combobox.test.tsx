import { cleanup, fireEvent, render, screen, within } from '@testing-library/react'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { Combobox, type ComboboxGroup } from './Combobox'

const GROUPS: ComboboxGroup[] = [
    { id: 'first', label: 'Recommended', options: [{ value: 'sonnet', label: 'Sonnet Storyteller', description: 'Anthropic · app credits', keywords: ['anthropic'] }] },
    { id: 'app', label: 'App models', options: [
        { value: 'haiku', label: 'Haiku Quick', keywords: ['anthropic'] },
        { value: 'narrator', label: 'GPT Narrator', keywords: ['openai'] },
        { value: 'tiny', label: 'Tiny', description: 'Context too small', disabled: true },
    ] },
    { id: 'empty', label: 'Your models', options: [] },
]

function renderList(props: Partial<Parameters<typeof Combobox>[0]> = {}) {
    const onChange = vi.fn()
    render(<Combobox label="Model for character chat" groups={GROUPS} value="sonnet" onChange={onChange} emptyText="No model matches." {...props} />)
    const active = () => document.getElementById(
        (props.searchable ? screen.getByRole('combobox') : screen.getByRole('listbox')).getAttribute('aria-activedescendant') ?? '')
    return { onChange, active }
}

describe('Combobox', () => {
    it('lists the options in labelled groups and leaves out a group with nothing in it', () => {
        renderList()
        const groups = screen.getAllByRole('group')
        expect(groups.map(group => group.getAttribute('aria-labelledby')).map(id => document.getElementById(id!)?.textContent))
            .toEqual(['Recommended', 'App models'])
        expect(within(groups[1]).getAllByRole('option').map(option => option.textContent)).toEqual(['Haiku Quick', 'GPT Narrator', 'TinyContext too small'])
        expect(screen.getByRole('option', { name: /Sonnet Storyteller/ })).toHaveAttribute('aria-selected', 'true')
        expect(screen.getByRole('option', { name: /Tiny/ })).toHaveAttribute('aria-disabled', 'true')
        expect(screen.queryByRole('combobox')).toBeNull()
    })

    it('moves through every row with the keys, including one that cannot be chosen, and chooses with Enter', () => {
        const { onChange, active } = renderList()
        const list = screen.getByRole('listbox', { name: 'Model for character chat' })
        expect(list).toHaveAttribute('tabindex', '0')
        expect(active()).toHaveTextContent('Sonnet Storyteller')
        fireEvent.keyDown(list, { key: 'ArrowDown' })
        expect(active()).toHaveTextContent('Haiku Quick')
        fireEvent.keyDown(list, { key: 'End' })
        // The reason of a row that cannot be chosen is reachable.
        expect(active()).toHaveTextContent('Context too small')
        fireEvent.keyDown(list, { key: 'Enter' })
        expect(onChange).not.toHaveBeenCalled()
        fireEvent.keyDown(list, { key: 'ArrowDown' })
        expect(active()).toHaveTextContent('Tiny')
        fireEvent.keyDown(list, { key: 'ArrowUp' })
        fireEvent.keyDown(list, { key: 'Enter' })
        expect(onChange).toHaveBeenCalledWith('narrator')
        fireEvent.keyDown(list, { key: 'Home' })
        fireEvent.keyDown(list, { key: ' ' })
        expect(onChange).toHaveBeenLastCalledWith('sonnet')
    })

    it('chooses on click, but not a disabled row', () => {
        const { onChange } = renderList()
        fireEvent.click(screen.getByRole('option', { name: /Tiny/ }))
        expect(onChange).not.toHaveBeenCalled()
        fireEvent.click(screen.getByRole('option', { name: 'Haiku Quick' }))
        expect(onChange).toHaveBeenCalledWith('haiku')
    })

    it('filters by name and by keyword while focus stays in the input', () => {
        const { onChange, active } = renderList({ searchable: true, searchPlaceholder: 'Search models' })
        const input = screen.getByRole('combobox', { name: 'Search models' })
        expect(input).toHaveAttribute('aria-controls', screen.getByRole('listbox').id)
        expect(screen.getByRole('listbox')).not.toHaveAttribute('tabindex')

        fireEvent.change(input, { target: { value: 'OPENAI' } })
        expect(screen.getAllByRole('option').map(option => option.textContent)).toEqual(['GPT Narrator'])
        expect(screen.getAllByRole('group')).toHaveLength(1)
        expect(active()).toHaveTextContent('GPT Narrator')
        fireEvent.keyDown(input, { key: 'Enter' })
        expect(onChange).toHaveBeenCalledWith('narrator')

        fireEvent.change(input, { target: { value: 'haiku' } })
        expect(screen.getAllByRole('option')).toHaveLength(1)
        fireEvent.change(input, { target: { value: 'nothing like this' } })
        expect(screen.queryAllByRole('option')).toHaveLength(0)
        expect(screen.getByRole('status')).toHaveTextContent('No model matches.')
        // Home and End belong to the text caret here.
        fireEvent.change(input, { target: { value: '' } })
        fireEvent.keyDown(input, { key: 'End' })
        expect(active()).toHaveTextContent('Sonnet Storyteller')
    })

    it('read-only: rows can be moved through, none can be chosen', () => {
        const { onChange, active } = renderList({ disabled: true })
        const list = screen.getByRole('listbox')
        expect(list).toHaveAttribute('aria-disabled', 'true')
        fireEvent.keyDown(list, { key: 'ArrowDown' })
        expect(active()).toHaveTextContent('Haiku Quick')
        fireEvent.keyDown(list, { key: 'Enter' })
        fireEvent.click(screen.getByRole('option', { name: 'GPT Narrator' }))
        expect(onChange).not.toHaveBeenCalled()
    })

    it('renders what surrounds the list outside the listbox, in reading order', () => {
        renderList({ before: <p role="status">This model stopped.</p>, after: <button type="button">Not available here (2)</button> })
        const list = screen.getByRole('listbox')
        const before = screen.getByRole('status')
        const after = screen.getByRole('button', { name: 'Not available here (2)' })
        expect(list.contains(before)).toBe(false)
        expect(list.contains(after)).toBe(false)
        expect(before.compareDocumentPosition(list) & Node.DOCUMENT_POSITION_FOLLOWING).toBeTruthy()
        expect(list.compareDocumentPosition(after) & Node.DOCUMENT_POSITION_FOLLOWING).toBeTruthy()
    })

    describe('what it scrolls into view', () => {
        const revealed: string[] = []
        beforeEach(() => {
            revealed.length = 0
            // jsdom has no layout and no scrollIntoView.
            HTMLElement.prototype.scrollIntoView = function (this: HTMLElement) { revealed.push(this.textContent ?? '') }
        })
        afterEach(() => { delete (HTMLElement.prototype as Partial<HTMLElement>).scrollIntoView })

        it('opens on the selected row, with the heading of its group', () => {
            renderList({ value: 'narrator' })
            expect(revealed).toEqual(['GPT Narrator'])
            cleanup()
            revealed.length = 0
            renderList({ value: 'sonnet' })
            expect(revealed).toEqual(['Sonnet StorytellerAnthropic · app credits', 'Recommended'])
        })

        it('stays at the top when nothing listed is selected, so a notice above it is read first', () => {
            renderList({ value: null, before: <p role="status">This model stopped.</p> })
            expect(revealed).toEqual([])
            cleanup()
            renderList({ value: 'retired-model' })
            expect(revealed).toEqual([])
        })

        it('follows the keys and the filter, not the pointer', () => {
            renderList({ value: null })
            fireEvent.pointerMove(screen.getByRole('option', { name: 'GPT Narrator' }))
            expect(revealed).toEqual([])
            fireEvent.keyDown(screen.getByRole('listbox'), { key: 'ArrowDown' })
            expect(revealed).toEqual(['TinyContext too small'])
            cleanup()
            revealed.length = 0
            renderList({ value: null, searchable: true })
            fireEvent.change(screen.getByRole('combobox'), { target: { value: 'openai' } })
            expect(revealed).toEqual(['GPT Narrator', 'App models'])
        })
    })
})
