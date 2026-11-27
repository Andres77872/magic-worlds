import { useState } from 'react'
import type { Meta, StoryObj } from '@storybook/react-vite'
import { Badge } from './Badge'
import { Combobox, type ComboboxGroup } from './Combobox'

const VOICES: ComboboxGroup[] = [
    { id: 'narrators', label: 'Narrators', options: [
        { value: 'ash', label: 'Ash', description: 'Low and unhurried', keywords: ['male', 'calm'] },
        { value: 'wren', label: 'Wren', description: 'Bright, quick to laugh', keywords: ['female', 'warm'], trailing: <Badge tone="arcane">New</Badge> },
        { value: 'corvin', label: 'Corvin', description: 'Dry, a little tired of everyone', keywords: ['male', 'wry'] },
    ] },
    { id: 'creatures', label: 'Creatures', options: [
        { value: 'moss', label: 'Moss', description: 'A whisper under the floorboards', keywords: ['whisper'] },
        { value: 'bell', label: 'Bell', description: 'Not offered for calls', disabled: true },
    ] },
]

function Controlled(props: Partial<Parameters<typeof Combobox>[0]>) {
    const [value, setValue] = useState('ash')
    return <div className="flex max-h-80 w-80 flex-col rounded-md border border-line bg-ink-800 pt-2">
        <Combobox label="Narrator voice" groups={VOICES} emptyText="No voice matches." {...props} value={value} onChange={setValue} />
    </div>
}

const meta = {
    title: 'Primitives/Combobox',
    component: Combobox,
    tags: ['autodocs'],
    parameters: {
        docs: {
            description: {
                component:
                    'A grouped list that only accepts listed values, with an optional filter. It is the open list itself: place it in a `Popover`, a dialog or a page. With the filter, focus stays in the input and the arrow keys move the highlighted row; without it the list takes focus. A disabled row can be reached with the keys, so its reason can be read, but it cannot be chosen. Ember marks the chosen row.',
            },
        },
    },
    argTypes: {
        searchable: { control: 'boolean' },
        disabled: { control: 'boolean', description: 'Read-only: rows can be moved through, none can be chosen.' },
        groups: { control: false }, value: { control: false }, onChange: { control: false }, after: { control: false },
    },
    args: { label: 'Narrator voice', groups: VOICES, value: 'ash', onChange: () => {}, emptyText: 'No voice matches.', searchable: false, disabled: false },
    render: args => <Controlled searchable={args.searchable} disabled={args.disabled} />,
} satisfies Meta<typeof Combobox>

export default meta
type Story = StoryObj<typeof meta>

export const Playground: Story = {}

/** The filter matches the label and each option's keywords. */
export const WithFilter: Story = { args: { searchable: true }, render: () => <Controlled searchable searchPlaceholder="Search voices" /> }

export const ReadOnly: Story = { args: { disabled: true } }

/** Content after the list scrolls with it and stays outside the listbox. */
export const WithContentAfter: Story = {
    parameters: { controls: { disable: true } },
    render: () => <Controlled after={<p className="px-3.5 pb-3 font-ui text-caption text-fg-subtle">Two voices are not offered here.</p>} />,
}
