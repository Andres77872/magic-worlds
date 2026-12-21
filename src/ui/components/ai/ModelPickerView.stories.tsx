import type { Meta, StoryObj } from '@storybook/react-vite'
import { useState } from 'react'
import { useTranslation } from 'react-i18next'
import { builtinText } from '@/test/fixtures/builtinText'
import { CreditsContext } from '@/features/credits/context'
import { fixtureContext } from '@/features/credits/credit.fixtures'
import { expect, userEvent, within } from 'storybook/test'
import { withPendingPicks } from '@/shared/ai/modelContext'
import type { AiPick } from '@/shared/types/aiContext.types'
import type { LlmFeature } from '@/shared/types/llm.types'
import { Field, Toast } from '@/ui/primitives'
import { StoryModelPicker as Live } from './StoryModelPicker'
import { largeContext, mix, narrator, scribe, storyContext } from './modelPickerFixtures'

const meta = {
    title: 'Components/AI/ModelPicker',
    component: Live,
    tags: ['autodocs'],
    parameters: {
        docs: {
            description: {
                component:
                    'Choose the model for an activity. Use `chip` in composer toolbars, `row` in settings lists and `field` under a form label. All three open the same panel. A built-in model field wraps its name and provider on narrow screens. Pending picks show the applied model until the server confirms the change.',
            },
        },
    },
    argTypes: {
        feature: { control: 'inline-radio', options: ['chat_character', 'novel', 'card_generation', 'callbot', 'image_prompt', 'theme_song_writer'],
            description: 'The activity. Each one in the story context is in a different state.' },
        variant: { control: 'inline-radio', options: ['chip', 'row', 'field'] },
        disabled: { control: 'boolean', description: 'A reply is being written: the panel opens read-only.' },
        isRoot: { control: 'boolean' },
        defaultOpen: { control: 'boolean' },
        onManage: { action: 'manage models' },
        onAssign: { control: false, description: 'Root only: while nothing is set, a pick assigns the model for everyone.' },
        ownKey: { control: false, description: 'The model in use runs on the viewer\'s own key: whether it is held in this tab.' },
        context: { control: false },
        state: { control: false },
        chat: { control: false, description: 'The control belongs to one chat: a pick is that chat\'s own model, and the foot of the panel offers the choice for every chat of its kind.' },
    },
    args: { feature: 'chat_character', variant: 'chip', disabled: false, isRoot: false, defaultOpen: false },
} satisfies Meta<typeof Live>

export default meta
type Story = StoryObj<typeof meta>

/** The story context for a writer whose default is their own model: every activity with no pick follows it. */
const withDefault = withPendingPicks(storyContext, new Map(), mix.profile_id)

/** Follows the app's choice. Open it and pick: the trigger changes at once. */
export const Recommended: Story = {}

export const YourPick: Story = { args: { feature: 'novel' } }

/** The panel as it opens: the way back first, then app models, the writer's own, and what cannot run here. */
export const PanelOpen: Story = {
    args: { feature: 'novel', defaultOpen: true },
    parameters: { layout: 'padded' },
    decorators: [Story => <div className="min-h-[34rem]"><Story /></div>],
}

/** More than seven choices: a filter over name, vendor and model ID. */
export const ManyModels: Story = {
    args: { context: largeContext, defaultOpen: true },
    parameters: { layout: 'padded' },
    decorators: [Story => <div className="min-h-[34rem]"><Story /></div>],
}

/** A settings row: the model, and where it comes from in two words. */
export const Row: Story = {
    args: { feature: 'novel', variant: 'row' },
    decorators: [Story => <div className="w-[26rem]"><Story /></div>],
}

/** Under a form label. */
export const InAField: Story = {
    args: { variant: 'field' },
    decorators: [Story => <div className="w-80"><Field label="Conversation model" helper="Used for every reply in this chat."><Story /></Field></div>],
}

/** Nothing is known yet. The box is the one the model will fill: no text, nothing moves when it arrives. */
export const Loading: Story = { args: { context: null } }

/** The three presentations before and after the model is known, to compare their boxes. */
export const NoLayoutShift: Story = {
    parameters: { controls: { disable: true }, layout: 'padded' },
    render: () => <div className="grid w-[30rem] grid-cols-2 items-start gap-4">
        {(['chip', 'row', 'field'] as const).flatMap(variant => [
            <div key={`${variant}-loading`}><Live feature="novel" variant={variant} context={null} /></div>,
            <div key={`${variant}-ready`}><Live feature="novel" variant={variant} /></div>,
        ])}
    </div>,
}

/** A pick on its way to the server. */
export const Saving: Story = { args: { feature: 'novel', state: { saving: new Set(['novel' as const]) } } }

/** The server was not reached: the last known model stays, and the list is read-only. */
export const Offline: Story = { args: { feature: 'novel', state: { offline: true } } }

/** The first read failed and nothing is held. */
export const CouldNotLoad: Story = { args: { context: null, state: { status: 'unavailable', offline: true } } }

/** The model stored here can no longer run the activity. Nothing is switched: the panel says why and offers one way out. */
export const PickStopped: Story = { args: { feature: 'card_generation' } }

/** The app has no model for this yet. */
export const NothingSet: Story = { args: { feature: 'theme_song_writer' } }

/** The same, seen by root: the model picked here becomes the app's, for everyone. */
export const NothingSetRoot: Story = {
    args: { feature: 'theme_song_writer', isRoot: true, onAssign: async () => {}, defaultOpen: true },
    parameters: { layout: 'padded' },
    decorators: [Story => <div className="min-h-[30rem]"><Story /></div>],
}

/** The app assigns this model; it is shown, not chosen. */
export const AppAssigned: Story = { args: { feature: 'image_prompt' } }

/** Calls take app models only; the writer's own are listed with the reason. */
export const CallRow: Story = {
    args: { feature: 'callbot', variant: 'row' },
    decorators: [Story => <div className="w-[26rem]"><Story /></div>],
}

/** With a default set, the panel opens on two rows: the app's choice for this activity, and the way back to the default. */
export const WithADefault: Story = {
    args: { feature: 'chat_character', context: withDefault, defaultOpen: true },
    parameters: { layout: 'padded' },
    decorators: [Story => <div className="min-h-[34rem]"><Story /></div>],
}

/** The app's choice, stored: this activity follows the app whatever the default is, and the default's row leads back. */
export const FollowsTheApp: Story = {
    args: { feature: 'chat_character', defaultOpen: true,
        context: withPendingPicks(withDefault, new Map<LlmFeature, AiPick>([['chat_character', { kind: 'recommended' }]])) },
    parameters: { layout: 'padded' },
    decorators: [Story => <div className="min-h-[34rem]"><Story /></div>],
}

/** A reply is being written: the panel opens, nothing can be chosen. */
export const WhileReplying: Story = { args: { feature: 'novel', disabled: true } }

/** A model on the writer's own key, before the key is entered: it is asked for at send time. */
export const OwnKeyAsked: Story = {
    args: { ...WithADefault.args, ownKey: { held: false, onForget: () => {} }, defaultOpen: true },
    parameters: { layout: 'padded' },
    decorators: [Story => <div className="min-h-[34rem]"><Story /></div>],
}

/** The same once the key is held in this tab: it can be forgotten from here. */
export const OwnKeyHeld: Story = {
    args: { ...WithADefault.args, ownKey: { held: true, onForget: () => {} }, defaultOpen: true },
    parameters: { layout: 'padded' },
    decorators: [Story => <div className="min-h-[34rem]"><Story /></div>],
}

/**
 * In a chat's composer. A pick is this chat's own model; the foot of the panel switches the list to the choice
 * for every chat of its kind. This chat keeps none yet, so the first row is the one in force.
 */
export const InAChat: Story = {
    args: { chat: { kind: 'character' }, defaultOpen: true },
    parameters: { layout: 'padded' },
    decorators: [Story => <div className="min-h-[36rem]"><Story /></div>],
}

/** The chat keeps a model of its own: the chip names it, and the first row gives it up for what all character chats use. */
export const ChatKeepsItsOwnModel: Story = {
    args: { chat: { kind: 'character', keeps: narrator.profile_id }, defaultOpen: true },
    parameters: { layout: 'padded' },
    decorators: [Story => <div className="min-h-[36rem]"><Story /></div>],
}

/**
 * The same chat with the list switched to all character chats. The chip still names what this chat runs on, and
 * one line says a pick here does not change it.
 */
export const AllChatsOfThisKind: Story = {
    ...ChatKeepsItsOwnModel,
    play: async () => {
        await userEvent.click(within(document.body).getByRole('button', { name: 'All character chats' }))
    },
}

/** The model this chat kept can no longer run it. Nothing is switched: the way out is what all character chats use. */
export const ChatModelStopped: Story = {
    args: { chat: { kind: 'character', keeps: scribe.profile_id }, defaultOpen: true },
    parameters: { layout: 'padded' },
    decorators: [Story => <div className="min-h-[36rem]"><Story /></div>],
}

const builtin = builtinText()

/** Same label, different identities and routes. The app recommendation can move independently. */
export const MatchingLabels: Story = {
    args: { context: builtin, feature: 'novel', defaultOpen: true },
    parameters: { layout: 'padded' },
    decorators: [Story => <CreditsContext.Provider value={fixtureContext}>
        <div className="min-h-[36rem]"><Story /></div>
    </CreditsContext.Provider>],
}

/** The provider is also the reported vendor. Keep both when they represent different names. */
export const SharedProviderName: Story = {
    ...MatchingLabels,
    args: {
        ...MatchingLabels.args,
        context: { ...builtin, models: builtin.models.map((model, index) => index === 0 ? { ...model, vendor: 'openrouter' } : model) },
    },
    play: async () => {
        const dialog = within(await within(document.body).findByRole('dialog'))
        for (const option of dialog.getAllByRole('option', { name: /Atlas.*OpenRouter/ })) {
            await expect(option).toHaveAccessibleName(/OpenRouter/)
            await expect(option).not.toHaveAccessibleName(/OpenRouter.*openrouter/i)
        }
        await expect(dialog.getByRole('option', { name: /Atlas.*Northern Star.*Aurora/ })).toBeVisible()
    },
}

/** Check a compact screen with larger browser text while a background image finishes. */
export const ConcurrentTask: Story = {
    ...MatchingLabels,
    args: { ...MatchingLabels.args, defaultOpen: false, variant: 'field' },
    render: function TaskDemo(args) {
        const { t } = useTranslation()
        const [open, setOpen] = useState(true)
        const dismiss = () => setOpen(false)
        return <div className="grid min-h-[60dvh] grid-cols-1 items-center">
            <Live {...args} />
            <Toast background open={open} tone="success" title={t('tasksDrawer.toast.completedTitle')}
                message={t('tasksDrawer.fallback.image')} autoCloseMs={false}
                onClose={dismiss} action={{ label: t('tasksDrawer.toast.open'), onClick: dismiss }} />
        </div>
    },
}

export const PendingPublication: Story = {
    ...MatchingLabels,
    args: { ...MatchingLabels.args, variant: 'row', state: { confirmed: builtin, saving: new Set(['novel' as const]) },
        context: withPendingPicks(builtin, new Map([['novel', { kind: 'profile', profile_id: builtin.models[1].profile_id }]])) },
}

const interrupted = (feature: LlmFeature) => withPendingPicks(builtin, new Map([[feature, {
    kind: 'profile', profile_id: builtin.models[3].profile_id,
}]]))

/** The metadata helper has no tariff. Recovery keeps the activity’s inheritance. */
export const MissingHelperPrice: Story = {
    ...MatchingLabels,
    args: { context: interrupted('chat_adventure'), feature: 'chat_adventure', defaultOpen: true },
}

/** The primary model alone cannot tell us that the helper lacks structured output. */
export const PreflightBlocked: Story = {
    ...MatchingLabels,
    args: { context: interrupted('chat_character'), feature: 'chat_character', defaultOpen: true },
}
