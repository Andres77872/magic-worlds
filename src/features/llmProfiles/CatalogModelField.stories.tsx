import { useState } from 'react'
import type { Meta, StoryObj } from '@storybook/react-vite'
import type { LlmCatalogModel } from '@/shared/types/llmProfile.types'
import { CatalogModelField } from './CatalogModelField'
import type { CatalogSearch } from './catalogSearch'
import { catalogModels, fixtureSearch } from './llmProfileFixtures'

/** The field with the choice kept in the story, and a search that filters the fixture rows as the server would. */
function FieldDemo({ search: initial, none }: { search: CatalogSearch; none?: string }) {
    const [chosen, setChosen] = useState<LlmCatalogModel | null>(initial.items[0] ?? null)
    const [query, setQuery] = useState('')
    const items = initial.items.filter(model => model.display_name.toLowerCase().includes(query.trim().toLowerCase()))
    return <div className="w-[380px]">
        <CatalogModelField label="Model" none={none} search={{ ...initial, items, search: setQuery }}
            selectedKey={chosen?.catalog_model_key} selectedName={chosen?.display_name} onChange={setChosen} />
    </div>
}

const meta = {
    title: 'Profile/Models/Catalog model field',
    component: FieldDemo,
    tags: ['autodocs'],
    parameters: { docs: { description: { component: 'Picks a model from the provider catalog. The server searches as you type, so a provider with hundreds of models never loads them all; when more match than are shown, the field says so.' } } },
    argTypes: { search: { control: false } },
    args: { search: fixtureSearch() },
} satisfies Meta<typeof FieldDemo>

export default meta
type Story = StoryObj<typeof meta>

export const Default: Story = {}
/** A helper model: the first row clears the choice. */
export const WithNone: Story = { args: { none: 'Same as the main model' } }
/** More models match than the list shows. */
export const MoreThanShown: Story = { args: { search: fixtureSearch(catalogModels, 312) } }
export const Searching: Story = { args: { search: { ...fixtureSearch(), status: 'loading' } } }
export const SearchFailed: Story = { args: { search: { ...fixtureSearch([]), status: 'failed' } } }
