import { useState } from 'react'
import type { Meta, StoryObj } from '@storybook/react-vite'
import { fn } from 'storybook/test'
import { characters, worlds } from '@/ui/components/lists/fixtures'
import { AppAssistantToolsPanel, type AppAssistantToolsPanelProps } from './AppAssistantToolsPanel'
import { allSourceTools, toolCapabilities } from '../appAssistantTools.fixtures'

function Controlled(props: AppAssistantToolsPanelProps) {
    const [policy, setPolicy] = useState(props.policy)
    return <AppAssistantToolsPanel {...props} policy={policy} onChange={next => { setPolicy(next); props.onChange(next) }} />
}
const meta = {
    title: 'Assistant/Tools', component: AppAssistantToolsPanel, tags: ['autodocs'],
    parameters: { layout: 'padded', docs: { description: { component: 'Source and tool controls with an explicit card or lorebook destination. Novel tools read saved sources only.' } } },
    args: { policy: allSourceTools, capabilities: toolCapabilities, onChange: fn() },
    render: args => <Controlled {...args} />,
} satisfies Meta<typeof AppAssistantToolsPanel>
export default meta
type Story = StoryObj<typeof meta>
export const Reading: Story = {}
export const Editing: Story = { args: { policy: { ...allSourceTools, toolsets: { ...allSourceTools.toolsets, cards_edit: true, lorebooks_edit: true }, mode: 'edit', target: { kind: 'world', id: null } } } }
export const PagedSearch: Story = {
    args: {
        policy: { ...allSourceTools, toolsets: { ...allSourceTools.toolsets, cards_edit: true }, mode: 'edit', target: null },
        onSearch: async (kind, query, _signal, cursor) => {
            const cards = kind === 'character' ? characters : kind === 'world' ? worlds : []
            const matches = cards.filter(card => card.name.toLowerCase().includes(query.toLowerCase()))
            const start = Number(cursor ?? 0)
            const items = matches.slice(start, start + 2).map(card => ({
                ref: { kind, id: card.id }, title: card.name, description: card.description ?? null,
                revision: '1', href: '#/gallery', match: 'record',
            }))
            const complete = start + items.length >= matches.length
            return { items, coverage: { complete, returned: items.length, considered: matches.length },
                next_cursor: complete ? null : String(start + items.length) }
        },
    },
}
export const Disabled: Story = { args: { disabled: true } }
export const Loading: Story = { args: { loading: true } }
export const Unavailable: Story = { args: { capabilities: { ...toolCapabilities, enabled: false, sources: [] } } }
