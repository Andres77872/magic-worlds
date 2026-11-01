import { useState } from 'react'
import type { Meta, StoryObj } from '@storybook/react-vite'
import { fn } from 'storybook/test'
import { AppAssistantToolsPanel, type AppAssistantToolsPanelProps } from './AppAssistantToolsPanel'
import { enabledTools, toolCapabilities } from '../appAssistantTools.fixtures'

function Controlled(props: AppAssistantToolsPanelProps) {
    const [policy, setPolicy] = useState(props.policy)
    return <AppAssistantToolsPanel {...props} policy={policy} onChange={next => { setPolicy(next); props.onChange(next) }} />
}
const meta = {
    title: 'Assistant/Tools', component: AppAssistantToolsPanel, tags: ['autodocs'],
    parameters: { layout: 'padded', docs: { description: { component: 'Source and tool controls with an explicit card or lorebook destination. Novel tools read saved sources only.' } } },
    args: { policy: enabledTools, capabilities: toolCapabilities, onChange: fn() },
    render: args => <Controlled {...args} />,
} satisfies Meta<typeof AppAssistantToolsPanel>
export default meta
type Story = StoryObj<typeof meta>
export const Reading: Story = {}
export const Editing: Story = { args: { policy: { ...enabledTools, toolsets: { ...enabledTools.toolsets, cards_edit: true, lorebooks_edit: true }, mode: 'edit', target: { kind: 'world', id: null } } } }
export const Disabled: Story = { args: { policy: { ...enabledTools, enabled: false } } }
export const Loading: Story = { args: { loading: true } }
export const Unavailable: Story = { args: { capabilities: { ...toolCapabilities, enabled: false }, policy: { ...enabledTools, enabled: false } } }
