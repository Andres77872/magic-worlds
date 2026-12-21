import { useState, type Dispatch, type SetStateAction } from 'react'
import { act, fireEvent, render, screen, waitFor } from '@testing-library/react'
import { afterEach, expect, it, vi } from 'vitest'
import { createWorkspaceTestState, OTHER_WORKSPACE_ID, WorkspaceTestProvider } from '@/shared/hooks/testing/workspaceTestUtils'
import type { Character } from '@/shared'
import { FirstChatSetup } from './FirstChatSetup'

const createCharacter = vi.fn()
const ensurePlayCatalog = vi.fn()
const startCharacterChat = vi.fn()
const setPage = vi.fn()
const onClose = vi.fn()
let cards: Character[] = []
let updateCards: Dispatch<SetStateAction<Character[]>>

vi.mock('@/app/hooks', () => ({
    useData: () => ({
        characters: cards, setCharacters: updateCards, ensurePlayCatalog, startCharacterChat,
        loadingState: { isLoading: false },
    }),
    useNavigation: () => ({ setPage }),
}))

const player: Character = { id: 'p1', name: 'Cam', role: 'persona', race: 'Human', stats: {}, is_default_persona: true }
const other: Character = { ...player, id: 'p2', name: 'Sasha', is_default_persona: false }
const friend: Character = { id: 'c1', name: 'Emil', role: 'character', race: 'Human', stats: {} }

function setup(initial: Character[] = []) {
    const state = createWorkspaceTestState({ api: { createCharacter } })
    ensurePlayCatalog.mockResolvedValue(undefined)
    startCharacterChat.mockResolvedValue({ isDraft: true })
    createCharacter.mockImplementation(async input => ({ ...input, id: input.role + '-saved' }))
    function Host() {
        const [items, setItems] = useState(initial)
        cards = items
        updateCards = setItems
        return <WorkspaceTestProvider state={state}><FirstChatSetup onClose={onClose} /></WorkspaceTestProvider>
    }
    render(<Host />)
    return state
}

afterEach(() => vi.resetAllMocks())

it('saves each chosen role explicitly and only prepares the confirmed draft', async () => {
    setup()
    expect(await screen.findByRole('button', { name: 'Save my role' })).toBeDisabled()
    expect(ensurePlayCatalog).toHaveBeenCalledWith('characters', { fresh: true })
    fireEvent.click(screen.getByRole('button', { name: 'Use an editable example' }))
    expect(screen.getByLabelText('Name')).toHaveFocus()
    fireEvent.change(screen.getByLabelText('Name'), { target: { value: 'Rain' } })
    expect(createCharacter).not.toHaveBeenCalled()
    fireEvent.click(screen.getByRole('button', { name: 'Save my role' }))
    expect(await screen.findByText('You saved Rain to your library.')).toHaveFocus()
    expect(createCharacter).toHaveBeenCalledExactlyOnceWith(expect.objectContaining({
        role: 'persona', name: 'Rain', is_default_persona: false,
    }))
    expect(screen.getByLabelText('Name')).toHaveValue('')
    fireEvent.click(screen.getByRole('button', { name: 'Use an editable example' }))
    fireEvent.click(screen.getByRole('button', { name: 'Save character' }))
    expect(await screen.findByText('You play Rain. The AI plays Iria.')).toBeVisible()
    expect(createCharacter).toHaveBeenLastCalledWith(expect.objectContaining({
        role: 'character', name: 'Iria', is_default_persona: false,
    }))
    expect(startCharacterChat).not.toHaveBeenCalled()
    expect(setPage).not.toHaveBeenCalled()
    fireEvent.click(screen.getByRole('button', { name: 'Open chat' }))
    await waitFor(() => expect(setPage).toHaveBeenCalledExactlyOnceWith('character-chat'))
    expect(startCharacterChat).toHaveBeenCalledExactlyOnceWith(
        expect.objectContaining({ role: 'character', id: 'character-saved' }),
        expect.objectContaining({ role: 'persona', id: 'persona-saved' }),
    )
})

it('keeps an existing AI character and asks for just the missing player', async () => {
    setup([friend])
    expect(await screen.findByRole('combobox', { name: 'AI character' })).toHaveTextContent('Emil')
    expect(screen.getByRole('button', { name: 'Save my role' })).toBeVisible()
    expect(screen.queryByRole('button', { name: 'Save character' })).toBeNull()
    fireEvent.click(screen.getByRole('button', { name: 'Leave setup' }))
    expect(onClose).toHaveBeenCalledOnce()
    expect(createCharacter).not.toHaveBeenCalled()
    expect(startCharacterChat).not.toHaveBeenCalled()
})

it('uses the card default, allows an override and invalidates an explicitly selected deleted player', async () => {
    const ai = { ...friend, default_persona_id: other.id }
    setup([player, other, ai])
    expect(await screen.findByText('You play Sasha. The AI plays Emil.')).toBeVisible()
    fireEvent.click(screen.getByRole('combobox', { name: 'Your role' }))
    fireEvent.click(screen.getByRole('option', { name: /Cam/ }))
    expect(screen.getByText('You play Cam. The AI plays Emil.')).toBeVisible()
    act(() => updateCards([other, ai]))
    expect(screen.queryByRole('button', { name: 'Open chat' })).toBeNull()
    expect(startCharacterChat).not.toHaveBeenCalled()
    expect(createCharacter).not.toHaveBeenCalled()
})

it('falls back to a valid library default for a removed card preference, ignoring invalid ids', async () => {
    setup([player, other, { ...friend, default_persona_id: 'deleted' }, { ...friend, id: '' }, { ...player, id: ' ' }])
    expect(await screen.findByText('You play Cam. The AI plays Emil.')).toBeVisible()
    expect(createCharacter).not.toHaveBeenCalled()
})

it('requires a choice when there are several candidates without defaults', async () => {
    setup([{ ...player, is_default_persona: false }, other, friend, { ...friend, id: 'c2', name: 'Lea' }])
    const combos = await screen.findAllByRole('combobox')
    expect(combos).toHaveLength(2)
    expect(screen.queryByRole('button', { name: 'Open chat' })).toBeNull()
    fireEvent.click(combos[1])
    fireEvent.click(screen.getByRole('option', { name: /Lea/ }))
    fireEvent.click(combos[0])
    fireEvent.click(screen.getByRole('option', { name: /Sasha/ }))
    expect(screen.getByText('You play Sasha. The AI plays Lea.')).toBeVisible()
    expect(startCharacterChat).not.toHaveBeenCalled()
})

it('asks a new role for its description before it can be saved', async () => {
    setup()
    const save = await screen.findByRole('button', { name: 'Save my role' })
    fireEvent.change(screen.getByLabelText('Name'), { target: { value: 'Rain' } })
    fireEvent.change(screen.getByLabelText('Species or ancestry'), { target: { value: 'Human' } })
    // Name and species were enough before; the server refuses a new card without a description.
    expect(save).toBeDisabled()
    fireEvent.change(screen.getByLabelText('Description'), { target: { value: '   ' } })
    expect(save).toBeDisabled()
    fireEvent.change(screen.getByLabelText('Description'), { target: { value: 'A courier who knows every back road.' } })
    fireEvent.click(save)
    await waitFor(() => expect(createCharacter).toHaveBeenCalledExactlyOnceWith(expect.objectContaining({
        role: 'persona', name: 'Rain', race: 'Human', description: 'A courier who knows every back road.',
    })))
})

it('does not confuse a malformed save with a valid role or discard the edited fields', async () => {
    setup([friend])
    createCharacter.mockResolvedValueOnce({ ...friend, id: 'wrong-type' })
    fireEvent.click(await screen.findByRole('button', { name: 'Use an editable example' }))
    fireEvent.click(screen.getByRole('button', { name: 'Save my role' }))
    expect(await screen.findByRole('alert')).toHaveTextContent(/couldn’t verify/)
    expect(screen.getByLabelText('Name')).toHaveValue('Alex Vale')
    expect(cards).toEqual([friend])
    expect(startCharacterChat).not.toHaveBeenCalled()
})

it('prevents repeated saves and ignores the response after switching workspace', async () => {
    const state = setup([player])
    let resolve!: (card: Character) => void
    createCharacter.mockReturnValueOnce(new Promise<Character>(done => { resolve = done }))
    fireEvent.click(await screen.findByRole('button', { name: 'Use an editable example' }))
    const submit = screen.getByRole('button', { name: 'Save character' })
    fireEvent.click(submit)
    fireEvent.click(submit)
    expect(createCharacter).toHaveBeenCalledOnce()
    state.switchTo(OTHER_WORKSPACE_ID)
    await act(async () => { resolve(friend) })
    expect(cards).toEqual([player])
    expect(startCharacterChat).not.toHaveBeenCalled()
    expect(setPage).not.toHaveBeenCalled()
})

it('leaves a failed draft editable and retries with the same saved ids', async () => {
    setup([player, friend])
    startCharacterChat.mockRejectedValueOnce(new Error('invalid'))
    fireEvent.click(await screen.findByRole('button', { name: 'Open chat' }))
    expect(await screen.findByRole('alert')).toBeVisible()
    expect(setPage).not.toHaveBeenCalled()
    fireEvent.click(screen.getByRole('button', { name: 'Open chat' }))
    await waitFor(() => expect(setPage).toHaveBeenCalledExactlyOnceWith('character-chat'))
    expect(startCharacterChat).toHaveBeenLastCalledWith(friend, player)
    expect(createCharacter).not.toHaveBeenCalled()
})
