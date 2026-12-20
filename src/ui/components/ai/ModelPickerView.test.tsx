import { act, fireEvent, render, screen, within } from '@testing-library/react'
import { describe, expect, it, vi } from 'vitest'
import { ApiError } from '@/infrastructure/api'
import { parseAiContext } from '@/infrastructure/api/aiContext'
import { PickNotSavedError, withPendingPicks, type ModelContextSnapshot } from '@/shared/ai/modelContext'
import { readChatModelChoice, readModelChoice, type ModelChoice } from '@/shared/ai/useModelChoice'
import type { AiContext, AiPick } from '@/shared/types/aiContext.types'
import type { LlmFeature } from '@/shared/types/llm.types'
import memberWire from '@/test/fixtures/aiContext.member.json'
import { Field } from '@/ui/primitives'
import { ModelPickerView, type ModelPickerViewProps } from './ModelPickerView'

const member = parseAiContext(JSON.parse(JSON.stringify(memberWire)))
const named = (name: string) => member.models.find(model => model.name === name)!

function choiceFor(feature: LlmFeature, context: AiContext | null = member, extra: Partial<ModelContextSnapshot> = {}): ModelChoice {
    const snapshot: ModelContextSnapshot = { accountKey: 'a', context, status: context ? 'ready' : 'loading', offline: false, saving: new Set(), ...extra }
    return { ...readModelChoice(snapshot, feature), select: vi.fn(async () => {}), reset: vi.fn(async () => {}),
        followApp: vi.fn(async () => {}), retry: vi.fn() }
}

function renderPicker(choice: ModelChoice, props: Partial<ModelPickerViewProps> = {}) {
    const view = render(<ModelPickerView choice={choice} {...props} />)
    const trigger = () => screen.getByRole('button', { name: /^Model for / })
    const open = () => { fireEvent.click(trigger()); return screen.getByRole('dialog') }
    return { ...view, trigger, open, choice }
}

describe('the trigger', () => {
    it('names the model in use, and only the model', () => {
        const { trigger } = renderPicker(choiceFor('chat_adventure'))
        expect(trigger()).toHaveAccessibleName('Model for Adventure chat: My writer')
        expect(trigger()).toHaveTextContent(/^My writer$/)
        expect(trigger()).toHaveAttribute('aria-haspopup', 'dialog')
        expect(trigger()).toHaveAttribute('aria-expanded', 'false')
    })

    it('keeps the same box before and after the model is known', () => {
        const { rerender } = render(<ModelPickerView choice={choiceFor('novel', null)} />)
        const skeleton = screen.getByRole('status', { name: 'Loading model' })
        const box = (element: Element) => ['h-8', 'min-w-[9rem]', 'max-w-[14rem]', 'rounded-full'].map(name => element.classList.contains(name))
        expect(box(skeleton)).toEqual([true, true, true, true])
        expect(skeleton).toHaveTextContent('')
        rerender(<ModelPickerView choice={choiceFor('novel')} />)
        expect(box(screen.getByRole('button', { name: /^Model for / }))).toEqual([true, true, true, true])
    })

    it('renders nothing for an activity this account does not have', () => {
        const without = { ...member, activities: member.activities.filter(item => item.feature !== 'novel') }
        const { container } = render(<ModelPickerView choice={choiceFor('novel', without)} />)
        expect(container).toBeEmptyDOMElement()
    })

    it('says in its name when a pick is being saved or the server was not reached', () => {
        const predicted = withPendingPicks(member, new Map([['novel', { kind: 'profile', profile_id: named('App writer').profile_id }]]))
        const saving = renderPicker(choiceFor('novel', predicted, { confirmed: member, saving: new Set(['novel' as const]) }))
        expect(saving.trigger()).toHaveAccessibleName('Model for Novel writing: App plain, Saving App writer')
        expect(within(saving.open()).getByText('App plain is still applied. Saving App writer.')).toBeInTheDocument()
        saving.unmount()
        const offline = renderPicker(choiceFor('novel', member, { offline: true }))
        expect(offline.trigger()).toHaveAccessibleName('Model for Novel writing: App plain, showing the last known model')
    })

    it('shows the row and field forms with where the model comes from', () => {
        const row = renderPicker(choiceFor('chat_adventure'), { variant: 'row' })
        expect(row.trigger()).toHaveTextContent('My writerYour pick')
        row.unmount()
        render(<Field label="Writing model"><ModelPickerView choice={choiceFor('novel')} variant="field" /></Field>)
        // The Field's label points at the control.
        expect(screen.getByLabelText('Writing model')).toHaveTextContent('App plain· Your default')
    })
})

describe('the panel', () => {
    it('opens on the choices: the app\'s choice and the way back first, then app models, then the user\'s own', () => {
        const { open } = renderPicker(choiceFor('novel'))
        const panel = open()
        expect(panel).toHaveAccessibleName('Model for Novel writing')
        const groups = within(panel).getAllByRole('group')
        expect(groups.map(group => document.getElementById(group.getAttribute('aria-labelledby')!)?.textContent))
            .toEqual(['Recommended', 'Your default', 'App models', 'Your models'])
        // This account has a default, so the app's choice for the activity is a row of its own.
        const recommended = within(groups[0]).getByRole('option')
        expect(recommended).toHaveAttribute('aria-selected', 'false')
        expect(recommended).toHaveTextContent(/^App novelistThe app's choice for this · Fixture Labs · \d+K context · app credits$/)
        // Following the default is what is in force, so that row is the selected one.
        const follow = within(groups[1]).getByRole('option')
        expect(follow).toHaveAttribute('aria-selected', 'true')
        expect(follow).toHaveTextContent('App plainSame as your default · Fixture Labs · 66K context · app credits')
        // Neither of those two models is listed a second time.
        expect(within(groups[2]).getAllByRole('option').map(option => option.textContent?.replace(/Fixture.*/, '')))
            .toEqual(['App writer'])
        expect(within(groups[3]).getByRole('option', { name: /My endpoint/ })).toHaveTextContent('models.example.com · your key, no app credits')
        // Five choices: no filter.
        expect(within(panel).queryByRole('combobox')).toBeNull()
    })

    it('lists what cannot run here under a closed heading, each with the server\'s reason', () => {
        const { open } = renderPicker(choiceFor('card_generation'))
        const panel = open()
        const toggle = within(panel).getByRole('button', { name: 'Not available here (3)' })
        expect(toggle).toHaveAttribute('aria-expanded', 'false')
        expect(within(panel).queryByText('Context too small for this activity')).toBeNull()
        fireEvent.click(toggle)
        const list = document.getElementById(toggle.getAttribute('aria-controls')!)!
        expect(within(list).getAllByRole('listitem').map(item => item.textContent)).toEqual([
            'App novelistNot set up for this activity', 'App plainNeeds JSON output', 'App tinyContext too small for this activity'])
        expect(panel.querySelector('[role="listbox"]')!.contains(list)).toBe(false)
    })

    it('closes at once and announces the pick only after it is confirmed', async () => {
        const { open, choice } = renderPicker(choiceFor('novel'))
        fireEvent.click(within(open()).getByRole('option', { name: /App writer/ }))
        expect(choice.select).toHaveBeenCalledWith(named('App writer').profile_id)
        expect(screen.queryByRole('dialog')).toBeNull()
        expect(screen.queryByText('Model changed to App writer')).toBeNull()
        expect(await screen.findByText('Model changed to App writer')).toHaveAttribute('aria-live', 'polite')
        expect(screen.queryByRole('alert')).toBeNull()
    })

    it('gives up the own pick through the first row, and does nothing when the row in force is chosen again', () => {
        // For calls this account stored the very model the app recommends. It is listed as its own pick,
        // and the first row still leads back to following the app.
        const picked = renderPicker(choiceFor('callbot'))
        const [follow, app] = within(picked.open()).getAllByRole('group')
        expect(within(follow).getByRole('option')).toHaveAttribute('aria-selected', 'false')
        const stored = within(app).getByRole('option', { name: /App writer/ })
        expect(stored).toHaveAttribute('aria-selected', 'true')
        fireEvent.click(stored)
        expect(picked.choice.select).not.toHaveBeenCalled()
        expect(picked.choice.reset).not.toHaveBeenCalled()
        fireEvent.click(within(within(picked.open()).getAllByRole('group')[0]).getByRole('option'))
        expect(picked.choice.reset).toHaveBeenCalledTimes(1)
        picked.unmount()

        // Card generation with a pick of its own, on an account whose default has no JSON output.
        const ownPick = withPendingPicks(member, new Map([['card_generation', { kind: 'profile', profile_id: named('App writer').profile_id }]]))
        const cards = renderPicker(choiceFor('card_generation', ownPick))
        const groups = within(cards.open()).getAllByRole('group')
        // The default cannot generate cards: the way back says why and cannot be taken.
        expect(within(groups[1]).getByRole('option')).toHaveAttribute('aria-disabled', 'true')
        expect(within(groups[1]).getByRole('option')).toHaveTextContent('App plainNeeds JSON output')
        fireEvent.click(within(groups[1]).getByRole('option'))
        expect(cards.choice.reset).not.toHaveBeenCalled()
    })

    it('stores the app\'s choice through its own row, and marks that row once it is what is stored', async () => {
        const onChanged = vi.fn()
        const first = renderPicker(choiceFor('novel'), { onChanged })
        fireEvent.click(within(within(first.open()).getAllByRole('group')[0]).getByRole('option', { name: /App novelist/ }))
        expect(first.choice.followApp).toHaveBeenCalledTimes(1)
        expect(first.choice.select).not.toHaveBeenCalled()
        expect(first.choice.reset).not.toHaveBeenCalled()
        expect(screen.queryByText('Model changed to App novelist')).toBeNull()
        expect(await screen.findByText('Model changed to App novelist')).toHaveAttribute('aria-live', 'polite')
        expect(onChanged).toHaveBeenCalledWith({ kind: 'recommended' })
        first.unmount()

        // Stored: the trigger names the app's model, its row is the one in force, and the default's row leads back.
        const set = withPendingPicks(member, new Map<LlmFeature, AiPick>([['novel', { kind: 'recommended' }]]))
        const stored = renderPicker(choiceFor('novel', set), { variant: 'row' })
        expect(stored.trigger()).toHaveTextContent('App novelistRecommended')
        const [app, follow] = within(stored.open()).getAllByRole('group')
        expect(within(app).getByRole('option')).toHaveAttribute('aria-selected', 'true')
        expect(within(follow).getByRole('option')).toHaveAttribute('aria-selected', 'false')
        fireEvent.click(within(app).getByRole('option'))
        expect(stored.choice.followApp).not.toHaveBeenCalled()
        fireEvent.click(within(within(stored.open()).getAllByRole('group')[1]).getByRole('option'))
        expect(stored.choice.reset).toHaveBeenCalledTimes(1)
        await act(async () => {})
    })

    it('has one first row when there is no default to differ from', () => {
        const { open, choice } = renderPicker(choiceFor('novel', withPendingPicks(member, new Map(), null)))
        const groups = within(open()).getAllByRole('group')
        expect(groups.map(group => document.getElementById(group.getAttribute('aria-labelledby')!)?.textContent))
            .toEqual(['Recommended', 'App models', 'Your models'])
        // Following the app is what no pick already means: the row is in force and stores nothing.
        expect(within(groups[0]).getByRole('option')).toHaveAttribute('aria-selected', 'true')
        fireEvent.click(within(groups[0]).getByRole('option'))
        expect(choice.followApp).not.toHaveBeenCalled()
        expect(choice.reset).not.toHaveBeenCalled()
    })

    it('says why a refused pick was not saved and offers to choose another', async () => {
        const choice = choiceFor('novel')
        vi.mocked(choice.select).mockRejectedValueOnce(new ApiError(422, 'no', { code: 'MODEL_CONTEXT_INSUFFICIENT' }))
        const { open } = renderPicker(choice)
        fireEvent.click(within(open()).getByRole('option', { name: /App writer/ }))
        await act(async () => {})
        const toast = screen.getByRole('alert')
        expect(toast).toHaveTextContent('That model wasn\'t saved')
        expect(toast).toHaveTextContent('Context too small for this activity')
        expect(screen.queryByText('Model changed to App writer')).toBeNull()
        fireEvent.click(within(toast).getByRole('button', { name: 'Choose another' }))
        expect(screen.getByRole('dialog')).toBeInTheDocument()
        expect(screen.queryByRole('alert')).toBeNull()
    })

    it('says the previous choice is still in use when the server was not reached', async () => {
        const choice = choiceFor('novel')
        vi.mocked(choice.select).mockRejectedValueOnce(new PickNotSavedError())
        const { open } = renderPicker(choice)
        fireEvent.click(within(open()).getByRole('option', { name: /App writer/ }))
        await act(async () => {})
        expect(screen.getByRole('alert')).toHaveTextContent('Your previous choice is still in use.')
    })

    it('shows the filter above seven choices and searches name, vendor and model id', () => {
        const extra = Array.from({ length: 6 }, (_, index) => ({ ...named('App writer'), profile_id: `00000000-0000-4000-8000-00000000000${index}`,
            name: `Extra ${index}`, vendor: index === 3 ? 'Other Labs' : 'Fixture Labs', main_model: `extra-${index}` }))
        const { open } = renderPicker(choiceFor('novel', { ...member, models: [...member.models, ...extra] }))
        const panel = open()
        const input = within(panel).getByRole('combobox', { name: 'Search models' })
        expect(input).toHaveFocus()
        fireEvent.change(input, { target: { value: 'other labs' } })
        expect(within(panel).getAllByRole('option').map(option => option.textContent?.replace(/Other.*/, ''))).toEqual(['Extra 3'])
        fireEvent.change(input, { target: { value: 'provider-novelist' } })
        expect(within(panel).getAllByRole('option')).toHaveLength(1)
    })
})

describe('states that need the user', () => {
    it('a default that cannot run the activity: named, nothing switched, one way out', () => {
        const { trigger, open, choice } = renderPicker(choiceFor('card_generation'))
        expect(trigger()).toHaveAccessibleName('Model for Card generation: App plain, needs a choice')
        expect(within(trigger()).getByText('App plain')).toHaveClass('line-through')
        const panel = open()
        expect(within(panel).getByRole('status')).toHaveTextContent('"App plain" can\'t be used here: Needs JSON output. Nothing was switched for you.')
        fireEvent.click(within(panel).getByRole('button', { name: 'Use App writer' }))
        // Stored as the app's choice, not as that model by name: it moves when the app's choice does.
        expect(choice.followApp).toHaveBeenCalledTimes(1)
        expect(choice.select).not.toHaveBeenCalled()
    })

    it('nothing set by the app: says who can fix it', () => {
        const unset: AiContext = { ...member, activities: member.activities.map(item => item.feature !== 'image_prompt' ? item
            : { ...item, recommended_profile_id: null, effective: null, problem: { code: 'SYSTEM_PROFILE_NOT_CONFIGURED' } }) }
        const user = renderPicker(choiceFor('image_prompt', unset))
        expect(user.trigger()).toHaveAccessibleName('Model for Image prompt writing: No model yet, no model is set')
        expect(within(user.open()).getByRole('status')).toHaveTextContent('An administrator hasn\'t set a model for this yet.')
        user.unmount()
        const root = renderPicker(choiceFor('image_prompt', unset), { isRoot: true, onManage: vi.fn() })
        const panel = root.open()
        expect(within(panel).getByRole('status')).toHaveTextContent('Set one for everyone in the model settings.')
        expect(within(panel).getByRole('button', { name: 'Manage models' })).toBeInTheDocument()
    })

    it('an activity the app assigns shows its model and offers no list', () => {
        const { open } = renderPicker(choiceFor('image_prompt'))
        const panel = open()
        expect(within(panel).queryByRole('listbox')).toBeNull()
        expect(panel).toHaveTextContent('App writer')
        expect(panel).toHaveTextContent('The app sets this model. It isn\'t chosen here.')
    })

    it('could not load: a quiet trigger and a retry', () => {
        const choice = choiceFor('novel', null, { status: 'unavailable', offline: true })
        const { trigger, open } = renderPicker(choice)
        expect(trigger()).toHaveAccessibleName('Model for Novel writing: Model, could not be loaded')
        const panel = open()
        expect(within(panel).getByRole('alert')).toHaveTextContent('Couldn\'t load models.')
        fireEvent.click(within(panel).getByRole('button', { name: 'Retry' }))
        expect(choice.retry).toHaveBeenCalledTimes(1)
    })

    it('offline or while a reply is written: the list can be read, nothing can be chosen', () => {
        const offline = renderPicker(choiceFor('novel', member, { offline: true }))
        let panel = offline.open()
        expect(panel).toHaveTextContent('a choice can\'t be saved right now')
        fireEvent.click(within(panel).getByRole('option', { name: /App writer/ }))
        expect(offline.choice.select).not.toHaveBeenCalled()
        offline.unmount()

        const busy = renderPicker(choiceFor('novel'), { disabled: true })
        panel = busy.open()
        expect(panel).toHaveTextContent('The model can\'t be changed while a reply is being written.')
        expect(within(panel).getByRole('listbox')).toHaveAttribute('aria-disabled', 'true')
        fireEvent.click(within(panel).getByRole('option', { name: /App writer/ }))
        expect(busy.choice.select).not.toHaveBeenCalled()
    })

    it('Escape closes the panel and returns to the trigger; Manage models leaves through the host', () => {
        const onManage = vi.fn()
        const { trigger, open } = renderPicker(choiceFor('novel'), { onManage })
        trigger().focus()
        open()
        fireEvent.keyDown(document, { key: 'Escape' })
        expect(screen.queryByRole('dialog')).toBeNull()
        expect(trigger()).toHaveFocus()
        fireEvent.click(within(open()).getByRole('button', { name: 'Manage models' }))
        expect(onManage).toHaveBeenCalledTimes(1)
        expect(screen.queryByRole('dialog')).toBeNull()
    })
})

describe('root, while nothing is set for an activity', () => {
    const unset = (feature: LlmFeature): AiContext => ({ ...member, activities: member.activities.map(item => item.feature !== feature ? item
        : { ...item, pick: { kind: 'inherit' as const }, recommended_profile_id: null, effective: null, problem: { code: 'SYSTEM_PROFILE_NOT_CONFIGURED' } }) })

    it('a pick assigns the model for everyone instead of saving a choice of its own', async () => {
        const onAssign = vi.fn(async () => {})
        const { open, choice } = renderPicker(choiceFor('novel', unset('novel')), { isRoot: true, onAssign })
        const panel = open()
        expect(within(panel).getByText('No model is set for this yet. The one you pick here is used by everyone.')).toBeInTheDocument()
        // Only app models can be the app's own, and there is no row to "go back" to.
        const names = within(panel).getAllByRole('option').map(option => option.textContent)
        expect(names.some(name => name?.startsWith('My '))).toBe(false)
        expect(within(panel).queryByRole('group', { name: 'Recommended' })).toBeNull()
        await act(async () => { fireEvent.click(within(panel).getByRole('option', { name: /^App writer/ })) })
        expect(onAssign).toHaveBeenCalledWith(named('App writer').profile_id)
        expect(choice.select).not.toHaveBeenCalled()
        expect(screen.queryByRole('dialog')).toBeNull()
    })

    it('an activity nobody chooses can still be assigned by root', () => {
        const feature = member.activities.find(item => item.user_choice === 'none')!.feature
        const { open } = renderPicker(choiceFor(feature, unset(feature)), { isRoot: true, onAssign: vi.fn(async () => {}) })
        expect(within(open()).getAllByRole('option').length).toBeGreaterThan(0)
    })

    it('says so when the assignment is refused', async () => {
        const onAssign = vi.fn(async () => { throw new ApiError(422, 'refused', { code: 'PROFILE_INCOMPATIBLE' }) })
        const { open } = renderPicker(choiceFor('novel', unset('novel')), { isRoot: true, onAssign })
        const panel = open()
        await act(async () => { fireEvent.click(within(panel).getByRole('option', { name: /^App writer/ })) })
        expect(await screen.findByText('Not set up for this activity')).toBeInTheDocument()
    })

    it('someone who is not root only reads who can fix it', () => {
        const { open, choice } = renderPicker(choiceFor('novel', unset('novel')))
        const panel = open()
        expect(within(panel).getByText('An administrator hasn\'t set a model for this yet.')).toBeInTheDocument()
        // The list is the member's own choice, as always.
        fireEvent.click(within(panel).getByRole('option', { name: /^App writer/ }))
        expect(choice.select).toHaveBeenCalledWith(named('App writer').profile_id)
    })
})

describe('a model on the viewer\'s own key', () => {
    const ownKeyFeature = () => member.activities.find(item => item.effective
        && member.models.find(model => model.profile_id === item.effective!.profile_id)?.credential_mode === 'user_byok')!.feature

    it('says the key is asked for at send time until one is held', () => {
        const { open } = renderPicker(choiceFor(ownKeyFeature()), { ownKey: { held: false, onForget: vi.fn() } })
        const panel = open()
        expect(within(panel).getByText('This model uses your own key. You\'ll be asked for it when you send.')).toBeInTheDocument()
        expect(within(panel).queryByRole('button', { name: 'Forget key' })).toBeNull()
    })

    it('says a key is held and lets it be forgotten', () => {
        const onForget = vi.fn()
        const { open } = renderPicker(choiceFor(ownKeyFeature()), { ownKey: { held: true, onForget, onEnter: vi.fn() } })
        const panel = open()
        expect(within(panel).getByText('Your key for this model is kept in this tab until you close or reload it.')).toBeInTheDocument()
        expect(panel.querySelector('input[type="password"]')).toBeNull()
        fireEvent.click(within(panel).getByRole('button', { name: 'Forget key' }))
        expect(onForget).toHaveBeenCalledTimes(1)
    })

    it('takes the key in the panel, when the model is picked', () => {
        const onEnter = vi.fn()
        const { open } = renderPicker(choiceFor(ownKeyFeature()), { ownKey: { held: false, onForget: vi.fn(), onEnter, provider: 'api.example.test' } })
        const panel = open()
        expect(within(panel).getByText('This model uses your own key. Enter it here, or when you send.')).toBeInTheDocument()
        expect(within(panel).getByText(/Kept in this tab's memory and sent over HTTPS/)).toBeInTheDocument()
        const field = within(panel).getByLabelText('Your api.example.test key')
        expect(field).toHaveAttribute('type', 'password')
        fireEvent.change(field, { target: { value: 'FAKE_PANEL_KEY' } })
        fireEvent.click(within(panel).getByRole('button', { name: 'Use key' }))
        expect(onEnter).toHaveBeenCalledWith('FAKE_PANEL_KEY')
        expect(field).toHaveValue('')
    })

    it('says why when the key cannot be kept, and keeps the field', () => {
        const onEnter = vi.fn(() => { throw new Error('KEY_INVALID') })
        const { open } = renderPicker(choiceFor(ownKeyFeature()), { ownKey: { held: false, onForget: vi.fn(), onEnter } })
        const panel = open()
        fireEvent.change(panel.querySelector('input[type="password"]')!, { target: { value: 'two words' } })
        fireEvent.click(within(panel).getByRole('button', { name: 'Use key' }))
        expect(within(panel).getByRole('alert')).toHaveTextContent('That doesn\'t look like a key.')
    })

    it('says so when this connection cannot carry a key, and offers no field', () => {
        const { open } = renderPicker(choiceFor(ownKeyFeature()), { ownKey: { held: false, onForget: vi.fn(), onEnter: vi.fn(), canHold: false } })
        const panel = open()
        expect(within(panel).getByText(/a key can only be sent over HTTPS/)).toBeInTheDocument()
        expect(panel.querySelector('input[type="password"]')).toBeNull()
    })

    it('says a local API is where the key goes when there is no HTTPS', () => {
        const { open } = renderPicker(choiceFor(ownKeyFeature()), { ownKey: { held: false, onForget: vi.fn(), onEnter: vi.fn(), local: true } })
        expect(within(open()).getByText(/sent to the local API/)).toBeInTheDocument()
    })

    it('says nothing about keys for an app model', () => {
        const appFeature = member.activities.find(item => item.effective
            && member.models.find(model => model.profile_id === item.effective!.profile_id)?.credential_mode === 'platform')!.feature
        const { open } = renderPicker(choiceFor(appFeature), { ownKey: { held: true, onForget: vi.fn() } })
        expect(within(open()).queryByRole('button', { name: 'Forget key' })).toBeNull()
    })
})

describe('in a chat', () => {
    const ready: ModelContextSnapshot = { accountKey: 'a', context: member, status: 'ready', offline: false, saving: new Set() }
    /** What one chat runs on: `keeps` is the model it holds for itself. */
    function chatChoice(feature: LlmFeature, keeps: string | null, status: 'known' | 'loading' = 'known'): ModelChoice {
        const kept = { status, llmProfileId: keeps, imageProfileId: null, savingLlm: false, savingImage: false }
        return { ...readChatModelChoice(ready, feature, kept), select: vi.fn(async () => {}), reset: vi.fn(async () => {}), retry: vi.fn() }
    }
    function renderChat(keeps: string | null, feature: LlmFeature = 'chat_adventure', props: Partial<ModelPickerViewProps> = {}) {
        const all = choiceFor(feature)
        const view = renderPicker(chatChoice(feature, keeps), { scope: { kind: 'adventure', all }, ...props })
        const use = (panel: HTMLElement) => within(panel).getByRole('group', { name: 'Use for' })
        return { ...view, all, use }
    }
    const firstRow = (panel: HTMLElement) => {
        const group = within(panel).getAllByRole('group').find(item => item.getAttribute('aria-labelledby'))!
        return { heading: document.getElementById(group.getAttribute('aria-labelledby')!)?.textContent, row: within(group).getByRole('option') }
    }

    it('asks at the foot of the panel what a pick is for, and starts on this chat', () => {
        const { open, use } = renderChat(null)
        const panel = open()
        const [here, everywhere] = within(use(panel)).getAllByRole('button')
        expect(here).toHaveAccessibleName('This chat')
        expect(here).toHaveAttribute('aria-pressed', 'true')
        expect(everywhere).toHaveAccessibleName('All adventure chats')
        expect(everywhere).toHaveAttribute('aria-pressed', 'false')
        // The list keeps the keyboard: the switch comes after it in the tab order.
        const list = panel.querySelector('[role="listbox"]')!
        expect(list.compareDocumentPosition(here) & Node.DOCUMENT_POSITION_FOLLOWING).toBeTruthy()
    })

    it('offers no such question outside a chat', () => {
        const { open } = renderPicker(choiceFor('chat_adventure'))
        expect(within(open()).queryByRole('group', { name: 'Use for' })).toBeNull()
    })

    it('follows all chats of its kind until it keeps a model: the first row says so and is the one in force', () => {
        const { trigger, open } = renderChat(null)
        // Adventure chats run on the caller's pick for them, and so does this one.
        expect(trigger()).toHaveAccessibleName('Model for Adventure chat: My writer')
        const { heading, row } = firstRow(open())
        expect(heading).toBe('All adventure chats')
        expect(row).toHaveAttribute('aria-selected', 'true')
        expect(row).toHaveTextContent('My writerSame as all adventure chats')
    })

    it('stores a pick for this chat only', async () => {
        const { open, choice, all } = renderChat(null)
        fireEvent.click(within(open()).getByRole('option', { name: /App writer/ }))
        expect(choice.select).toHaveBeenCalledWith(named('App writer').profile_id)
        expect(all.select).not.toHaveBeenCalled()
        expect(screen.queryByText('Model changed to App writer')).toBeNull()
        expect(await screen.findByText('Model changed to App writer')).toHaveAttribute('aria-live', 'polite')
    })

    it('names the chat\'s own model, and gives it up through the first row', async () => {
        const { trigger, open, choice, all } = renderChat(named('App writer').profile_id)
        expect(trigger()).toHaveAccessibleName('Model for Adventure chat: App writer')
        const panel = open()
        expect(within(panel).getByRole('option', { name: /App writer/ })).toHaveAttribute('aria-selected', 'true')
        const { row } = firstRow(panel)
        expect(row).toHaveAttribute('aria-selected', 'false')
        fireEvent.click(row)
        expect(choice.reset).toHaveBeenCalledTimes(1)
        expect(all.reset).not.toHaveBeenCalled()
        await act(async () => {})
    })

    it('switches the list to all chats of its kind: a pick there is the saved choice for the activity', async () => {
        const { trigger, open, choice, all, use } = renderChat(named('App writer').profile_id)
        const panel = open()
        fireEvent.click(within(use(panel)).getByRole('button', { name: 'All adventure chats' }))
        expect(within(use(panel)).getByRole('button', { name: 'All adventure chats' })).toHaveAttribute('aria-pressed', 'true')
        // The activity's own list: its pick is marked, and the first rows are the app's choice and the caller's default.
        expect(firstRow(panel).heading).toBe('Recommended')
        expect(within(panel).getByText('Your default')).toBeInTheDocument()
        expect(within(panel).getByRole('option', { name: /My writer/ })).toHaveAttribute('aria-selected', 'true')
        // This chat keeps its own model: one line says a pick here does not change it, and the chip still names it.
        expect(within(panel).getByText('This chat keeps its own model, "App writer". A pick here is for your other chats.')).toBeInTheDocument()
        expect(trigger()).toHaveAccessibleName('Model for Adventure chat: App writer')

        fireEvent.click(within(panel).getByRole('option', { name: /My endpoint/ }))
        expect(all.select).toHaveBeenCalledWith(named('My endpoint').profile_id)
        expect(choice.select).not.toHaveBeenCalled()
        expect(screen.queryByText('Model for all adventure chats changed to My endpoint')).toBeNull()
        expect(await screen.findByText('Model for all adventure chats changed to My endpoint')).toHaveAttribute('aria-live', 'polite')
    })

    it('says nothing about a model of its own when the chat follows the others', () => {
        const { open, use } = renderChat(null)
        const panel = open()
        fireEvent.click(within(use(panel)).getByRole('button', { name: 'All adventure chats' }))
        expect(within(panel).queryByText(/This chat keeps its own model/)).toBeNull()
    })

    it('opens on this chat every time', () => {
        const { trigger, open, use } = renderChat(null)
        fireEvent.click(within(use(open())).getByRole('button', { name: 'All adventure chats' }))
        fireEvent.click(trigger())
        expect(screen.queryByRole('dialog')).toBeNull()
        expect(within(use(open())).getByRole('button', { name: 'This chat' })).toHaveAttribute('aria-pressed', 'true')
    })

    it('a model the chat kept that is gone: named as stopped, nothing switched, the way out is what all chats use', async () => {
        const gone = '99999999-9999-4999-8999-999999999999'
        const { trigger, open, choice } = renderChat(gone)
        expect(trigger()).toHaveAccessibleName('Model for Adventure chat: Model, needs a choice')
        const panel = open()
        expect(within(panel).getByRole('status')).toHaveTextContent('The model chosen here is no longer available. Nothing was switched for you.')
        fireEvent.click(within(panel).getByRole('button', { name: 'Use My writer' }))
        expect(choice.reset).toHaveBeenCalledTimes(1)
        await act(async () => {})
    })

    it('a model the chat kept that no longer fits: the reason is the server\'s', () => {
        const { trigger, open } = renderChat(named('App tiny').profile_id)
        expect(trigger()).toHaveAccessibleName('Model for Adventure chat: App tiny, needs a choice')
        expect(within(open()).getByRole('status')).toHaveTextContent(/^"App tiny" can't be used here: .+\. Nothing was switched for you\./)
    })

    it('names no model while the chat\'s own choice is still being read', () => {
        render(<ModelPickerView choice={chatChoice('chat_adventure', null, 'loading')} scope={{ kind: 'adventure', all: choiceFor('chat_adventure') }} />)
        expect(screen.getByRole('status', { name: 'Loading model' })).toBeInTheDocument()
        expect(screen.queryByRole('button', { name: /^Model for / })).toBeNull()
    })

    it('keeps the question out of an activity the app assigns', () => {
        const all = choiceFor('image_prompt')
        const { open } = renderPicker(chatChoice('image_prompt', null), { scope: { kind: 'adventure', all } })
        expect(within(open()).queryByRole('group', { name: 'Use for' })).toBeNull()
    })

    it('shows the key of the model that runs here, not beside a list that names another one', () => {
        const ownKey = { held: false, onForget: vi.fn() }
        // The chat keeps one of the caller's own-key models; all adventure chats run on another.
        const { open, use } = renderChat(named('My endpoint').profile_id, 'chat_adventure', { ownKey })
        const panel = open()
        expect(within(panel).getByText(/This model uses your own key/)).toBeInTheDocument()
        fireEvent.click(within(use(panel)).getByRole('button', { name: 'All adventure chats' }))
        expect(within(panel).queryByText(/This model uses your own key/)).toBeNull()
    })
})
