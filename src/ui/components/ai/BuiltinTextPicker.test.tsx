import { act, fireEvent, render, screen, within } from '@testing-library/react'
import { afterEach, beforeEach, expect, it, vi } from 'vitest'
import { i18n } from '@/app/i18n'
import { ApiError } from '@/infrastructure/api'
import { CreditsContext } from '@/features/credits/context'
import { fixtureContext } from '@/features/credits/credit.fixtures'
import { builtinText } from '@/test/fixtures/builtinText'
import type { ModelContextSnapshot } from '@/shared/ai/modelContext'
import { readDefaultChoice, readGroupChoice, readModelChoice, type ModelChoice } from '@/shared/ai/useModelChoice'
import { ModelPickerView } from './ModelPickerView'

const view = (sessionEpoch = 1): ModelContextSnapshot => ({
    accountKey: 'account', sessionEpoch, context: builtinText(), saving: new Set(), status: 'ready', offline: false,
})
const connected = (reading: ReturnType<typeof readModelChoice>): ModelChoice => ({
    ...reading, select: vi.fn(async () => {}), reset: vi.fn(async () => {}), retry: vi.fn(), followApp: vi.fn(async () => {}),
})
const picker = (choice: ModelChoice) => <CreditsContext.Provider value={fixtureContext}>
    <ModelPickerView choice={choice} />
</CreditsContext.Provider>
const open = () => {
    fireEvent.click(screen.getByRole('button', { name: /^(Model for|Modelo)/ }))
    return within(screen.getByRole('dialog'))
}
beforeEach(async () => { await i18n.changeLanguage('en') })
afterEach(async () => { await i18n.changeLanguage('en') })

it.each(['en', 'es'])('shows and announces the builtin provider once when its vendor only differs in case (%s)', async language => {
    await i18n.changeLanguage(language)
    const snapshot = view()
    const context = builtinText()
    const [atlas] = context.models
    const models = context.models.map(model => model === atlas ? { ...model, vendor: 'openrouter' } : model)
    render(picker(connected(readModelChoice({ ...snapshot, context: { ...context, models } }, 'novel'))))
    const panel = open()
    const choices = panel.getAllByRole('option', { name: /Atlas.*OpenRouter/ })
    expect(choices.length).toBeGreaterThan(0)
    for (const option of choices) {
        expect(option.getAttribute('aria-label')?.match(/openrouter/gi)).toEqual(['OpenRouter'])
        expect(option.textContent?.match(/openrouter/gi)).toEqual(['OpenRouter'])
    }
    expect(panel.getByRole('option', { name: /Atlas.*Northern Star.*Aurora/ })).toBeVisible()
})

it('distinguishes an explicit publication from a recommendation and two matching names by vendor and route', async () => {
    const snapshot = view()
    const choice = connected(readModelChoice(snapshot, 'novel'))
    const { rerender } = render(picker(choice))
    const panel = open()
    const app = within(panel.getByRole('group', { name: 'App models' }))
    const atlas = app.getAllByRole('option', { name: /Atlas/ })
    expect(atlas).toHaveLength(2)
    expect(atlas[0]).toHaveTextContent('Always use this model · OpenRouter · Anthropic')
    expect(atlas[1]).toHaveTextContent('Northern Star · Aurora')
    expect(atlas[1]).not.toHaveAttribute('aria-disabled', 'true')
    fireEvent.click(atlas[1])
    const second = snapshot.context!.models[1]
    expect(choice.select).toHaveBeenCalledExactlyOnceWith(second.profile_id)
    expect(choice.followApp).not.toHaveBeenCalled()
    await screen.findByText('Model changed to Atlas · Northern Star')
    const current = connected(readModelChoice(snapshot, 'chat_adventure'))
    rerender(picker(current))
    expect(screen.getByRole('button', { name: /Atlas.*Northern Star/ })).toBeInTheDocument()
    second.offer!.provider_name = 'Polar'
    rerender(picker(connected(readModelChoice(snapshot, 'chat_adventure'))))
    expect(screen.getByRole('button', { name: /Atlas.*Polar/ })).toBeInTheDocument()
    expect(choice.select).toHaveBeenCalledOnce()
})

it('shows only gaps in inherited activities for a partial default, without showing group prices', () => {
    const snapshot = view()
    const { rerender } = render(picker(connected(readDefaultChoice(snapshot))))
    const defaults = open()
    expect(defaults.getByRole('option', { name: /Northern Star.*Unavailable for.*This option is currently unavailable/ })).toHaveTextContent(/Atlas/)
    expect(defaults.getByRole('option', { name: /Polaris/ })).not.toHaveTextContent('Unavailable for')
    rerender(picker(connected(readGroupChoice(snapshot, ['chat_character', 'chat_adventure', 'chat_group']))))
    const group = open()
    expect(group.getByRole('option', { name: /Atlas.*Northern Star/ })).not.toHaveTextContent(/\d+ cr\b|credits/i)
    fireEvent.click(group.getByRole('button', { name: /Not available here/ }))
    expect(group.getByRole('listitem')).toHaveTextContent(/Character chat.*before the reply.*structured output/)
})

it.each(['en', 'es'])('explains a missing helper tariff in %s', async language => {
    await i18n.changeLanguage(language)
    render(picker(connected(readModelChoice(view(), 'chat_adventure'))))
    const panel = open()
    fireEvent.click(panel.getByRole('button', { name: /Not available here|No disponibles/ }))
    expect(panel.getByRole('listitem')).toHaveTextContent(language === 'en' ? /after the reply.*This option is currently unavailable/ : /después de la respuesta.*Esta opción no está disponible/)
    expect(panel.queryByRole('option', { name: /Polaris/ })).toBeNull()
})

it('drops an open panel and any late success when the same account signs in again', async () => {
    const choice = connected(readModelChoice(view(), 'novel'))
    let finish!: () => void
    choice.select = () => new Promise<void>(resolve => { finish = resolve })
    const { rerender } = render(picker(choice))
    fireEvent.click(open().getByRole('option', { name: /Atlas.*Northern Star/ }))
    open()
    rerender(picker(connected(readModelChoice(view(2), 'novel'))))
    expect(screen.queryByRole('dialog')).toBeNull()
    await act(async () => finish())
    expect(screen.queryByText(/Model changed to/)).toBeNull()
})

it.each(['image_prompt', 'theme_song_writer', 'moderation'] as const)('keeps %s read-only in the personal surface', feature => {
    const choice = connected(readModelChoice(view(), feature))
    render(picker(choice))
    expect(open().queryByRole('listbox')).toBeNull()
    expect(choice.select).not.toHaveBeenCalled()
})

it('names each rejected use and helper after a concurrent change without exposing server details or announcing success', async () => {
    const choice = connected(readGroupChoice(view(), ['chat_character', 'chat_group']))
    vi.mocked(choice.select).mockRejectedValue(new ApiError(422, 'PRIVATE', { code: 'PROFILE_INCOMPATIBLE', details: {
        issues: [
            { feature: 'chat_character', role: 'preflight', code: 'PROVIDER_MODEL_UNAVAILABLE' },
            { feature: 'chat_group', role: 'metadata', code: 'CREDIT_TARIFF_UNAVAILABLE' },
            { feature: 'PRIVATE', role: 'PRIVATE', code: 'PRIVATE' },
        ],
    } }))
    const refused = vi.fn(), changed = vi.fn()
    render(<ModelPickerView choice={choice} onRefused={refused} onChanged={changed} />)
    fireEvent.click(open().getByRole('option', { name: /Atlas.*Northern Star/ }))
    await act(async () => {})
    expect(refused).toHaveBeenCalledWith(expect.stringMatching(/Character chat.*before the reply.*Group chat.*after the reply.*This option is currently unavailable/))
    expect(refused.mock.calls[0][0]).not.toContain('PRIVATE')
    expect(changed).not.toHaveBeenCalled()
    expect(screen.queryByText(/Model changed to/)).toBeNull()
})
