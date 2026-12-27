import { fireEvent, render, screen } from '@testing-library/react'
import { expect, it, vi } from 'vitest'
import { GroupEditorDialog } from './GroupEditorDialog'
import { defaultGroup } from '../accounts.fixtures'
import { ACTIVE_FEATURE_FLAGS, ACTIVE_FEATURE_KEYS } from '@/shared/featureFlagCatalog'

const flags = ACTIVE_FEATURE_KEYS.map(key => ({ key, requires: [...ACTIVE_FEATURE_FLAGS[key].requires] }))

it('requires an explicit parent permission and removes its dependents on revocation', () => {
    const save = vi.fn()
    render(<GroupEditorDialog open mode="edit" group={defaultGroup} flags={flags} catalogRevision="1"
        saving={false} onUpdate={save} onCreate={vi.fn()} onClose={vi.fn()} />)
    const parent = screen.getByRole('switch', { name: 'Voices' })
    const child = screen.getByRole('switch', { name: 'Voice calls' })
    expect(child).toBeDisabled()
    fireEvent.click(parent)
    fireEvent.click(child)
    expect(child).toHaveAttribute('aria-checked', 'true')
    fireEvent.click(parent)
    expect(child).toHaveAttribute('aria-checked', 'false')
    fireEvent.click(screen.getByRole('switch', { name: 'Story Studio' }))
    fireEvent.click(screen.getByRole('button', { name: 'Save changes' }))
    expect(save).toHaveBeenCalledWith('default', {
        display_name: 'Default', is_active: true, expected_version: '1', mutation_id: expect.any(String),
        catalog_revision: '1', feature_flags: expect.objectContaining({ novels: true, voices: false, calls: false }),
    })
})

it('creates a group with stable mutation identity on retry', () => {
    const save = vi.fn()
    render(<GroupEditorDialog open mode="create" group={null} flags={flags} catalogRevision="1"
        saving={false} onUpdate={vi.fn()} onCreate={save} onClose={vi.fn()} />)
    const submit = screen.getByRole('button', { name: 'Create group' })
    expect(screen.getByText(/Moderation filters start on/)).toBeVisible()
    expect(submit).toBeDisabled()
    fireEvent.change(screen.getByLabelText('Group code'), { target: { value: 'writers' } })
    fireEvent.change(screen.getByLabelText('Display name'), { target: { value: 'Writers' } })
    fireEvent.click(submit)
    fireEvent.click(submit)
    expect(save).toHaveBeenCalledTimes(2)
    expect(save.mock.calls[0]).toEqual(save.mock.calls[1])
    expect(save.mock.calls[0][0].group_code).toBe('writers')
})
