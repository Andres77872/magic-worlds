import { useState } from 'react'
import type { Meta, StoryObj } from '@storybook/react-vite'
import { grantStoryFeatures, rootStoryContext, storyModelStore } from '@/features/aiSettings/aiSettingsStoryKit'
import { LlmProfilesConsoleView } from './LlmProfilesConsoleView'
import { activityState, appStorytellerDetail, closedEditor, editorState, idleTest, listState } from './llmProfileFixtures'
import type { ProfileEditorState } from './useProfileEditor'
import type { ProfileList } from './useProfileList'

/** The console over a model context kept in the story: assignments are saved there. */
function ConsoleDemo({ list, editor }: { list: ProfileList; editor: ProfileEditorState }) {
    const [store] = useState(() => storyModelStore(rootStoryContext()))
    return <LlmProfilesConsoleView list={list} editor={editor} test={idleTest} activity={activityState()} store={store} />
}

const meta = {
    title: 'Profile/Models/App models console',
    component: ConsoleDemo,
    tags: ['autodocs'],
    parameters: {
        layout: 'fullscreen',
        docs: { description: { component: 'Root’s console: the app models as cards drawn from the list response, what each activity uses (the same rows a player sees, writing the app’s assignments), and the catalog and audit trail, which are read when their panel is opened.' } },
    },
    beforeEach: grantStoryFeatures,
    argTypes: { list: { control: false }, editor: { control: false } },
    args: { list: listState(), editor: closedEditor },
} satisfies Meta<typeof ConsoleDemo>

export default meta
type Story = StoryObj<typeof meta>

export const Console: Story = {}
/** The list is being read. */
export const Loading: Story = { args: { list: listState({ profiles: [], loading: true, page: { offset: 0, total: 0, size: 25 } }) } }
/** A fresh server: no app model yet. */
export const NoModels: Story = { args: { list: listState({ profiles: [], page: { offset: 0, total: 0, size: 25 } }) } }
/** The list could not be read. */
export const LoadFailed: Story = { args: { list: listState({ profiles: [], error: 'The models could not be loaded.', page: { offset: 0, total: 0, size: 25 } }) } }
/** More models than one page holds. */
export const SecondPage: Story = { args: { list: listState({ page: { offset: 25, total: 53, size: 25 } }) } }
/** With the editor open on a model. */
export const Editing: Story = { args: { editor: editorState(appStorytellerDetail) } }
