import { useState } from 'react'
import type { Meta, StoryObj } from '@storybook/react-vite'
import { worlds } from '@/ui/components/lists/fixtures'
import { Button } from '@/ui/primitives'
import type { McpOperation } from '@/shared/types/appAssistantTools.types'
import { McpReviewCard } from './McpReviewCard'

const world = worlds[0]
const conflict = (text: string) => ({ name: 'Conflict', description: 'What strains the setting.', attributes: [{ 'Active Conflict': text }, { Scarcity: 'Dry paper.' }] })
const edit: McpOperation = {
    preparation_id: 'world-edit', group: 'cards_edit', action: 'patch', review_hash: 'a'.repeat(64),
    state: 'pending', target: { kind: 'world', id: world.id }, title: world.name,
    changes: [
        { field: 'category', before: [conflict('Two orders claim the reading room.')], after: [conflict('Two orders claim the reading room, and one of them has started to burn the index.')] },
        { field: 'description', before: world.description, after: 'At low tide, the oldest books in the library sing.' },
    ],
    expires_at: '2030-11-12T19:30:00Z',
}
const entry = (title: string, content: string, keys: string[]) => ({ title, entryType: 'place', content, keys, secondaryKeys: [] })
const book: McpOperation = {
    ...edit, preparation_id: 'tide-book', group: 'lorebooks_edit', action: 'propose', title: 'Records of the tide', target: { kind: 'lorebook', id: 'tide' },
    changes: [
        { op: 'add', id: 'stairs', title: 'The drowned stairs', before: null, after: entry('The drowned stairs', 'Forty steps that only show at low tide.', ['stairs', 'low tide']) },
        { op: 'update', id: 'archive', title: 'The archive', field: 'keys', before: ['archive'], after: ['archive', 'index', 'catalog'] },
        { op: 'delete', id: 'keeper', title: 'The first keeper', before: entry('The first keeper', 'Nobody remembers their name.', ['keeper']), after: null },
    ],
}
const persona: McpOperation = {
    ...edit, preparation_id: 'new-persona', action: 'create', title: 'Iria Sol', target: { kind: 'persona', id: null },
    changes: [
        { field: 'role', before: null, after: 'persona' },
        { field: 'name', before: null, after: 'Iria Sol' },
        { field: 'description', before: null, after: 'A cartographer who draws only the places she has been lost in.' },
        { field: 'triggers', before: null, after: ['Iria', 'the mapmaker'] },
    ],
}

const resourceText = '# Port Ashfall\n\nThe harbor freezes one night a year, and the Tide Guild sells passage across the ice.\n'
const resource: McpOperation = {
    preparation_id: 'resource-create', group: 'resources_create', action: 'create', review_hash: 'c'.repeat(64),
    state: 'pending', target: { kind: 'resource', id: null }, title: 'Port Ashfall history',
    changes: [
        { field: 'title', before: null, after: 'Port Ashfall history' },
        { field: 'file_name', before: null, after: 'port-ashfall.md' },
        { field: 'description', before: null, after: 'Harbor history for the Tide Guild arc.' },
        { field: 'triggers', before: null, after: ['Port Ashfall', 'Tide Guild'] },
        { field: 'source', before: null, after: { type: 'url', url: 'https://example.com/wiki/port-ashfall' } },
        { field: 'content', before: null, after: { file_type: 'md', characters: resourceText.length,
            bytes: new TextEncoder().encode(resourceText).length, sha256: 'd'.repeat(64) } },
    ],
    expires_at: '2030-11-12T19:30:00Z',
}

const api = {
    async decideMcpOperation(_item: McpOperation, approve: boolean): Promise<'saved' | null> {
        return approve ? 'saved' : null
    },
    async getMcpStudioPreview(): Promise<Blob> { throw new Error('No image in this preview') },
    async getMcpResourcePreview(): Promise<string> { return resourceText },
}

function Review({ item }: { item: McpOperation }) {
    const [current, setCurrent] = useState<McpOperation | null>(item)
    const [busy, setBusy] = useState(false)
    return <div className="mx-auto max-w-2xl">
        {current ? <McpReviewCard api={api} item={current} expanded disabled={busy} onBusy={setBusy}
            onDecision={next => setCurrent(next === 'saved' ? null : next)} />
            : <Button variant="secondary" onClick={() => setCurrent(item)}>Review again</Button>}
    </div>
}

const meta = {
    title: 'Assistant/MCP/Review change',
    component: Review,
    tags: ['autodocs'],
    parameters: {
        layout: 'padded',
        docs: { description: { component: 'Review an exact MCP proposal. Approving saves it. Gold marks a decision, green a change that was accepted and still has to be saved, and red a deletion that needs confirmation. These examples stay in memory.' } },
    },
    args: { item: edit },
    render: ({ item }) => <Review key={item.preparation_id} item={item} />,
} satisfies Meta<typeof Review>
export default meta
type Story = StoryObj<typeof meta>

export const Pending: Story = {}
export const AcceptedByApp: Story = {
    args: { item: { ...edit, state: 'approved', decided_by: 'app' } },
}
/** Nothing to compare with: the card does not exist yet. */
export const NewCard: Story = { args: { item: persona } }
/** Each operation of a lorebook change can be left out. A deletion asks for consent only while it stays in. */
export const PartOfALorebook: Story = { args: { item: book } }
export const DeleteEntry: Story = {
    args: { item: {
        ...edit, group: 'lorebooks_edit', action: 'propose', title: 'Records of the tide',
        target: { kind: 'lorebook', id: 'tide' }, preparation_id: 'remove-entry',
        changes: [{ op: 'delete', id: 'archive', title: world.name, before: { title: world.name, content: world.description }, after: null }],
    } },
}
export const CreateResource: Story = {
    args: { item: resource },
}
