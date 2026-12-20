import type { Meta, StoryObj } from '@storybook/react-vite'
import { ProfileEditor } from './ProfileEditor'
import { appStorytellerDetail, appWriterDraftDetail, catalogModels, editorState, idleTest } from './llmProfileFixtures'

const activities = [
    { feature: 'chat_adventure' as const, name: 'Adventure chat' }, { feature: 'chat_character' as const, name: 'Character chat' },
    { feature: 'novel' as const, name: 'Novel writing' }, { feature: 'card_generation' as const, name: 'Card generation' },
]

const meta = {
    title: 'Profile/Models/App model editor',
    component: ProfileEditor,
    tags: ['autodocs'],
    parameters: {
        layout: 'fullscreen',
        docs: { description: { component: 'Root’s editor of an app model, in three steps with one primary action each: Configure ends in a saved draft, Check shows what the saved draft can run and tests it, Publish makes it what everyone gets. Checking and publishing work on what is saved, and the editor says so while there are unsaved changes.' } },
    },
    argTypes: { defaultStep: { control: 'inline-radio', options: ['configure', 'check', 'publish'] }, state: { control: false }, test: { control: false }, activities: { control: false } },
    args: { state: editorState(appStorytellerDetail), test: idleTest, activities, defaultStep: 'configure' },
} satisfies Meta<typeof ProfileEditor>

export default meta
type Story = StoryObj<typeof meta>

/** Step 1 on a published model with a newer draft. */
export const Configure: Story = {}
/** Step 2: what the saved draft works for, and the test. */
export const Check: Story = { args: { defaultStep: 'check' } }
/** A test that answered. */
export const CheckTested: Story = { args: { defaultStep: 'check', test: { ...idleTest, result: {
    execution_id: 'e1', profile_id: appStorytellerDetail.profile_id, revision_id: appStorytellerDetail.current!.revision_id, payer_mode: 'platform',
    feature: 'chat_adventure', roles: ['primary', 'metadata', 'preflight'], target: 'draft', replayed: false,
    output: 'The lantern flickers as you step inside.' } } } }
/** Step 3: publish, the published versions, and archive. */
export const Publish: Story = { args: { defaultStep: 'publish' } }
/** Unsaved changes: checking and publishing wait for a save. */
export const UnsavedChanges: Story = { args: { state: editorState(appStorytellerDetail, { unsaved: true }), defaultStep: 'publish' } }
/** A new app model, started from the first model of the catalog. */
export const NewModel: Story = { args: { state: editorState(null) } }
/** A model that was never published. */
export const NeverPublished: Story = { args: { state: editorState(appWriterDraftDetail), defaultStep: 'publish' } }
/** The server refused the save. */
export const SaveRefused: Story = { args: { state: editorState(appStorytellerDetail, { unsaved: true, error: 'The model was changed elsewhere. Reload it and try again.' }) } }

/** A previous publication contains a field that this version cannot edit. */
const newer = structuredClone(appStorytellerDetail)
Object.assign(newer.draft_config!.roles.primary.settings, { future_control: 'preserved' })
export const NewerProfile: Story = { args: { state: editorState(newer) } }

/** The active catalog has narrower sampling limits than the published draft. */
const changed = structuredClone(catalogModels)
changed[0].metadata.parameters.temperature = { minimum: 0, maximum: 0.8, allowed_values: [], exclusive_with: ['top_p'] }
export const ChangedParameterRange: Story = {
    args: { state: editorState(appStorytellerDetail, { modelOf: key => changed.find(item => item.catalog_model_key === key) }) },
}
