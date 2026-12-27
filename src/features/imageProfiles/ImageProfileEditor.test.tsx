import { fireEvent, render, screen } from '@testing-library/react'
import { expect, it, vi } from 'vitest'
import type { ImageProfileMutation } from '@/shared/types/imageProfile.types'
import { ImageProfileEditor } from './ImageProfileEditor'
import { gptDraft, imageCatalog } from './imageProfileFixtures'

function renderEditor(draft: ImageProfileMutation) {
    return render(<ImageProfileEditor open mode="edit" systemAdmin catalog={imageCatalog} draft={draft} propsKey={0} propsValid busy={false}
        error={null} onChange={vi.fn()} onChooseModel={vi.fn()} onPropsValidity={vi.fn()} onSave={vi.fn()} onClose={vi.fn()} />)
}

it('saves a valid draft', () => {
    renderEditor(gptDraft)
    expect(screen.getByRole('button', { name: 'Save' })).toBeEnabled()
})

it.each([true, false])('keeps a saved opt-out in the editor (system %s)', systemAdmin => {
    const change = vi.fn()
    render(<ImageProfileEditor open mode="edit" systemAdmin={systemAdmin} catalog={imageCatalog}
        draft={{ ...gptDraft, moderation_enabled: false }} propsKey={0} propsValid busy={false} error={null}
        onChange={change} onChooseModel={vi.fn()} onPropsValidity={vi.fn()} onSave={vi.fn()} onClose={vi.fn()} />)
    const review = screen.getByRole('switch', { name: 'Review content for this profile' })
    expect(review).not.toBeChecked()
    fireEvent.click(review)
    expect(change).toHaveBeenCalledWith({ moderation_enabled: true })
})

it('flags a stored choice the model does not take instead of hiding it', () => {
    renderEditor({ ...gptDraft, settings: { quality: 'ultra' } })
    expect(screen.getByText('This model does not take this value. Pick another one or use the default.')).toBeInTheDocument()
    expect(screen.getByRole('button', { name: 'Save' })).toBeDisabled()
})

it('flags a name that is not one plain line', () => {
    renderEditor({ ...gptDraft, name: 'GPT\u00A0Flare' })
    expect(screen.getByText('Use plain text on one line, without tabs or special spaces.')).toBeInTheDocument()
    expect(screen.getByRole('button', { name: 'Save' })).toBeDisabled()
})


it.each([true, false])('offers a platform-only connection just to system editors (system %s)', async systemAdmin => {
    const extra = { provider: 'demo_media', provider_name: 'Demo Media', platform_available: true, personal_allowed: false }
    // A second provider may expose the very same display name and external id.
    const added = { ...imageCatalog.models[0], provider: extra.provider }
    const catalog = { selection_version: 2 as const, providers: [...imageCatalog.providers, extra],
        models: [...imageCatalog.models, added] }
    const onChooseModel = vi.fn()
    render(<ImageProfileEditor open mode="edit" systemAdmin={systemAdmin} catalog={catalog} draft={gptDraft}
        propsKey={0} propsValid busy={false} error={null} onChange={vi.fn()} onChooseModel={onChooseModel}
        onPropsValidity={vi.fn()} onSave={vi.fn()} onClose={vi.fn()} />)
    fireEvent.click(systemAdmin ? screen.getByRole('button', { name: /^Model:/ })
        : screen.getByRole('combobox', { name: /Provider/ }))
    await screen.findByRole('option', { name: /OpenRouter/ })
    const option = screen.queryByRole('option', { name: /Demo Media/ })
    if (systemAdmin) {
        expect(option).toBeInTheDocument()
        expect(screen.getAllByRole('option').filter(item => item.textContent?.includes(added.display_name))).toHaveLength(2)
        fireEvent.click(option!)
        expect(onChooseModel).toHaveBeenCalledExactlyOnceWith(added)
    } else {
        expect(option).toBeNull()
    }
})

it('preserves an unknown builtin setting for inspection and blocks destructive model changes', () => {
    renderEditor({ ...gptDraft, settings: { ...gptDraft.settings, future_control: 'preserve-me' } })
    expect(screen.getByRole('alert')).toHaveTextContent('preserve-me')
    fireEvent.click(screen.getByRole('button', { name: /^Model:/ }))
    expect(screen.getByRole('listbox')).toHaveAttribute('aria-disabled', 'true')
    expect(screen.getByRole('button', { name: 'Save' })).toBeDisabled()
})
