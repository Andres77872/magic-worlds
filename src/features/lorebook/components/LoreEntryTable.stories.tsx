import { useState } from 'react'
import type { Meta, StoryObj } from '@storybook/react-vite'
import type { LorebookEntry } from '@/shared'
import { blankEntryDraft } from '../lorebookTransforms'
import { EntriesFromTextDialog } from './EntriesFromTextDialog'
import { LoreEntryTable } from './LoreEntryTable'

const row = (id: string, fields: Partial<LorebookEntry>): LorebookEntry => ({ ...blankEntryDraft(0), id, lorebookId: 'silverwood', ...fields })
const entries: LorebookEntry[] = [
    row('moonwell', { title: 'The moonwell', entryType: 'place', content: 'A still pool that reflects vanished constellations.', keys: ['moonwell', 'Silverwood'] }),
    row('keeper', { title: 'The keeper', entryType: 'character', content: 'She trades in memories.', keys: ['keeper'] }),
    row('oath', { title: 'The silver oath', entryType: 'rule', content: 'No blade crosses the moonwell.', keys: [], enabled: false }),
]

function TableDemo({ initial, readOnly = false }: { initial: LorebookEntry[]; readOnly?: boolean }) {
    const [list, setList] = useState(initial)
    const [selectedId, setSelectedId] = useState(initial[0]?.id)
    const [fromText, setFromText] = useState(false)
    return (
        <>
            <LoreEntryTable
                entries={list}
                selectedId={selectedId}
                readOnly={readOnly}
                onSelect={(entry) => setSelectedId(entry.id)}
                onAdd={() => setList([...list, row(`new-${list.length}`, {})])}
                onAddFromText={() => setFromText(true)}
                onSetEnabled={(ids, enabled) => setList(list.map((entry) => (ids.includes(entry.id) ? { ...entry, enabled } : entry)))}
                onDeleteMany={(ids) => setList(list.filter((entry) => !ids.includes(entry.id)))}
            />
            {fromText && (
                <EntriesFromTextDialog
                    onClose={() => setFromText(false)}
                    onAdd={(items) => {
                        setList([...list, ...items.map((item, index) => row(`text-${list.length + index}`, item))])
                        setFromText(false)
                    }}
                />
            )}
        </>
    )
}

const meta = {
    title: 'Lorebook/EntryList',
    component: LoreEntryTable,
    tags: ['autodocs'],
    parameters: {
        layout: 'padded',
        docs: { description: { component: 'The entries of a lorebook grouped by type, one line each. New adds a blank entry or several from a pasted text, one per heading and without AI. The checklist button turns the rows into a checklist to turn several entries on or off, or delete them, at once.' } },
    },
    decorators: [(Story) => <div className="w-80"><Story /></div>],
    args: { entries, onSelect: () => {}, onAdd: () => {} },
    argTypes: { entries: { control: false }, onSelect: { control: false }, onAdd: { control: false } },
    render: (args) => <TableDemo initial={args.entries} readOnly={args.readOnly} />,
} satisfies Meta<typeof LoreEntryTable>

export default meta
type Story = StoryObj<typeof meta>

export const Default: Story = {}

/** A book with no entries yet offers a blank entry and the text import. */
export const Empty: Story = { args: { entries: [] } }

/** An archived workspace: the entries can be read; New is disabled and Select is not offered. */
export const ReadOnly: Story = { args: { readOnly: true } }

/** The text import on its own, as New › Several from a text opens it. */
export const FromText: Story = {
    render: () => <EntriesFromTextDialog onClose={() => {}} onAdd={() => {}} />,
}
