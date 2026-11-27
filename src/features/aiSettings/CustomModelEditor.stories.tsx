import type { Meta, StoryObj } from '@storybook/react-vite'
import { mixedCompatibility } from '@/features/llmProfiles/llmCompatibilityFixtures'
import { catalogModels, fixtureSearch, idleTest, personalStorytellerDetail } from '@/features/llmProfiles/llmProfileFixtures'
import { customProfileConfig } from '@/features/llmProfiles/llmProfileModel'
import { textKeyEndpoint } from '@/infrastructure/api/providerKeyVault'
import { CustomModelEditor } from './CustomModelEditor'
import { grantStoryFeatures, memberStoryContext } from './aiSettingsStoryKit'
import { CUSTOM_PROVIDER, type CustomModelEditorState } from './useCustomModelEditor'

const noop = () => {}
const actions: CustomModelEditorState['actions'] = {
    add: noop, edit: noop, close: noop, setProvider: noop, chooseModel: noop, setName: noop, setDescription: noop, setConfig: noop,
    setPropsValidity: noop, save: noop, requestArchive: noop, cancelArchive: noop, confirmArchive: noop,
}
/** The editor as it opens to add a model: the first provider is chosen, no model yet. */
function editor(overrides: Partial<CustomModelEditorState> = {}): CustomModelEditorState {
    return {
        open: true, loading: false, editing: null, name: '', description: '', config: null, provider: 'fixture-router', providers: ['fixture-router'],
        search: fixtureSearch(), modelOf: key => catalogModels.find(model => model.catalog_model_key === key),
        keyEndpoint: textKeyEndpoint({ provider_target_key: 'fixture-router', routing: 'fixture-catalog' }),
        busy: false, error: '', notice: '', dirty: true, canSave: false, compatibility: null, propsKey: 0, propsInvalid: false,
        confirmingArchive: false, actions, ...overrides,
    }
}
const saved = personalStorytellerDetail

const meta = {
    title: 'Profile/AI settings/Custom model editor',
    component: CustomModelEditor,
    tags: ['autodocs'],
    parameters: {
        layout: 'fullscreen',
        docs: { description: { component: 'A player’s own text model in three steps: the provider, their key for it, and the model (searched on the server). Everything else waits under Advanced, and one line says which activities it works for. The key goes to the key vault of this tab, never into the model.' } },
    },
    beforeEach: grantStoryFeatures,
    argTypes: { state: { control: false }, test: { control: false }, activities: { control: false } },
    args: { state: editor(), test: idleTest, activities: memberStoryContext().activities },
} satisfies Meta<typeof CustomModelEditor>

export default meta
type Story = StoryObj<typeof meta>

/** Adding a model: provider chosen, key and model still to come. */
export const Adding: Story = {}
/** A saved model: what it works for in one line, and a test once the key is entered. */
export const Saved: Story = { args: { state: editor({ editing: saved, name: saved.name, description: saved.description, config: saved.current!.config,
    dirty: false, compatibility: { status: 'ready', report: mixedCompatibility }, notice: 'Saved. The model is now in every model list.' }) } }
/** An OpenAI-compatible endpoint the player names: its key is asked for once the endpoint is saved. */
export const CustomEndpoint: Story = { args: { state: editor({ provider: CUSTOM_PROVIDER, config: customProfileConfig(), keyEndpoint: null }) } }
/** The saved model is being read. */
export const Loading: Story = { args: { state: editor({ loading: true, provider: null }) } }
/** The server refused the save. */
export const SaveRefused: Story = { args: { state: editor({ editing: saved, name: saved.name, config: saved.current!.config,
    error: 'This model name is already in use.', compatibility: { status: 'ready', report: mixedCompatibility } }) } }
