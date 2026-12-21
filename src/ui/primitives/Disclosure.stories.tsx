import type { Meta, StoryObj } from '@storybook/react-vite'
import { useState } from 'react'
import { Flame, HeartHandshake, Quote, X } from 'lucide-react'
import { Disclosure } from './Disclosure'
import { Field, Input } from './Field'
import { Icon } from './Icon'
import { IconButton } from './IconButton'

const meta = {
  title: 'Primitives/Disclosure',
  component: Disclosure,
  tags: ['autodocs'],
  parameters: {
    docs: {
      description: {
        component:
          'A row that opens and closes the panel under it. Closed, it shows a one-line `summary` of what the panel holds, so a long form reads as a short list. The panel stays mounted while closed. Use `Tabs` when only one panel can show at a time.',
      },
    },
  },
  argTypes: {
    title: { control: 'text' },
    summary: { control: 'text' },
    icon: { control: false },
    actions: { control: false },
    children: { control: false },
    open: { control: false },
    onOpenChange: { action: 'open changed' },
  },
  args: {
    title: 'Heart and drives',
    summary: 'What they want, fear and hide',
    children: (
      <Field label="Motivation">
        <Input placeholder="To buy back the family forge before winter." />
      </Field>
    ),
  },
  decorators: [(Story) => <div className="max-w-xl"><Story /></div>],
} satisfies Meta<typeof Disclosure>

export default meta
type Story = StoryObj<typeof meta>

export const Default: Story = {}

export const Open: Story = { args: { defaultOpen: true } }

export const WithIcon: Story = {
  args: { icon: <Icon icon={Flame} size={18} /> },
}

/** `actions` sit beside the toggle, never inside it. */
export const WithActions: Story = {
  args: {
    icon: <Icon icon={Flame} size={18} />,
    actions: (
      <IconButton label="Hide heart and drives" size="sm">
        <Icon icon={X} size={14} />
      </IconButton>
    ),
  },
}

const ROWS = [
  { id: 'drives', title: 'Heart and drives', icon: Flame, field: 'Motivation' },
  { id: 'voice', title: 'Voice and direction', icon: Quote, field: 'Speech style' },
  { id: 'ties', title: 'Ties', icon: HeartHandshake, field: 'Allies' },
]

function DepthList() {
  const [open, setOpen] = useState<string | null>('drives')
  const [values, setValues] = useState<Record<string, string>>({})
  return (
    <div className="flex flex-col gap-2">
      {ROWS.map((row) => (
        <Disclosure
          key={row.id}
          title={row.title}
          icon={<Icon icon={row.icon} size={18} />}
          summary={values[row.id]?.trim() ? values[row.id] : 'Not added yet'}
          open={open === row.id}
          onOpenChange={(next) => setOpen(next ? row.id : null)}
        >
          <Field label={row.field}>
            <Input value={values[row.id] ?? ''} onChange={(e) => setValues({ ...values, [row.id]: e.target.value })} />
          </Field>
        </Disclosure>
      ))}
    </div>
  )
}

/** A long form as a short list: each row says what it holds, and one opens at a time. */
export const List: Story = {
  parameters: { controls: { disable: true } },
  render: () => <DepthList />,
}
