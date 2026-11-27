import type { Meta, StoryObj } from '@storybook/react-vite'
import { ProfileCard } from './ProfileCard'
import { appArchived, appStoryteller, appWriterDraft } from './llmProfileFixtures'

const meta = {
    title: 'Profile/Models/App model card',
    component: ProfileCard,
    tags: ['autodocs'],
    parameters: { docs: { description: { component: 'One app model in root’s console. Everything it shows comes from the list response (main model, provider, published version, helper models, custom fields), so a page of cards costs one request.' } } },
    decorators: [Story => <div className="w-[360px]"><Story /></div>],
    argTypes: { onOpen: { action: 'open' }, onSetDefault: { action: 'make app default' }, profile: { control: false }, usage: { control: false } },
    args: { profile: appStoryteller, usage: { isDefault: true, features: ['chat_adventure', 'chat_character'] }, isAppDefault: true, disabled: false, onOpen: () => {} },
} satisfies Meta<typeof ProfileCard>

export default meta
type Story = StoryObj<typeof meta>

/** Published, with a newer draft waiting, and the app default. */
export const AppDefault: Story = {}
/** Published and not the default: it can be made the default from the card. */
export const Published: Story = { args: { profile: { ...appStoryteller, draft_ahead: false }, usage: { isDefault: false, features: [] }, isAppDefault: false, onSetDefault: () => {} } }
/** Never published. */
export const Draft: Story = { args: { profile: appWriterDraft, usage: { isDefault: false, features: [] }, isAppDefault: false } }
export const Archived: Story = { args: { profile: appArchived, usage: { isDefault: false, features: [] }, isAppDefault: false } }
