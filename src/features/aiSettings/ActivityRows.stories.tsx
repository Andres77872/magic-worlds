import { useState } from 'react'
import type { Meta, StoryObj } from '@storybook/react-vite'
import { builtinText } from '@/test/fixtures/builtinText'
import { CreditsContext } from '@/features/credits/context'
import { fixtureContext } from '@/features/credits/credit.fixtures'
import { ActivityRows } from './ActivityRows'
import { grantStoryFeatures, memberStoryContext, rootStoryContext, storyModelStore } from './aiSettingsStoryKit'

/** The rows over a model context kept in the story: a change is saved there and can be undone. */
function RowsDemo({ scope, builtin = false }: { scope: 'personal' | 'app'; builtin?: boolean }) {
    const [store] = useState(() => storyModelStore(builtin ? builtinText() : scope === 'app' ? rootStoryContext() : memberStoryContext()))
    return <div className="mx-auto w-full max-w-3xl"><ActivityRows scope={scope} isRoot={scope === 'app'} store={store} /></div>
}

const meta = {
    title: 'Profile/AI settings/What each activity uses',
    component: RowsDemo,
    tags: ['autodocs'],
    parameters: {
        layout: 'padded',
        docs: { description: { component: 'One model picker per activity. A change saves as it is made and a toast offers Undo; there is no Save button. `personal` is the player’s own list (Everything, then groups that open into their activities); `app` is the same component writing what everyone runs on until they pick a model, for root. A refusal and a model that cannot run its activity are said in the row.' } },
    },
    beforeEach: grantStoryFeatures,
    argTypes: { scope: { control: 'inline-radio', options: ['personal', 'app'] } },
    args: { scope: 'personal' },
} satisfies Meta<typeof RowsDemo>

export default meta
type Story = StoryObj<typeof meta>

/** A player’s list. Roleplay chats is open because its activities use different models. */
export const Personal: Story = {}
/** Root’s list of what the app assigns: every activity on its own row, by group. */
export const AppPolicy: Story = { args: { scope: 'app' } }

/** Different intentions within roleplay. Pick once for the group, then undo all three intentions. */
export const BuiltinMixed: Story = {
    args: { builtin: true },
    decorators: [Story => <CreditsContext.Provider value={fixtureContext}><Story /></CreditsContext.Provider>],
}
