import type { Meta, StoryObj } from '@storybook/react-vite'
import type { ComponentProps } from 'react'
import { useEffect, useRef, useState } from 'react'
import { Button } from '../primitives'
import { characters } from './lists/fixtures'
import { PersonaPickerDialog } from './PersonaPickerDialog'

const library = characters.map((character, index) => ({ ...character,
  role: index >= 2 ? 'persona' as const : 'character' as const,
  is_default_persona: index === 3,
}))

const meta = {
  title: 'Components/PersonaPickerDialog',
  component: PersonaPickerDialog,
  tags: ['autodocs'],
  parameters: {
    layout: 'centered',
    docs: {
      description: {
        component:
          'Choose a persona card before entering a conversation or adventure. Only persona cards are eligible; the default persona is preselected until the player picks another. The app reads the character list again each time the picker opens (another tab or a connected app may have saved a persona): with `loading` and no persona held yet it waits instead of reporting none, and a persona that arrives with that read is offered at once. An empty persona library offers persona creation.',
      },
    },
  },
  argTypes: {
    title: { control: 'text' },
    actionLabel: { control: 'text' },
    description: { control: 'text' },
    error: { control: 'text' },
    isConfirming: { control: 'boolean' },
    loading: {
      control: 'boolean',
      description: 'The character list is being read again. With no persona to show yet, the picker waits instead of reporting none.',
    },
    open: { control: false },
    characters: { control: false },
    onConfirm: { control: false },
    onClose: { control: false },
    onCreateCharacter: { control: false },
  },
  args: {
    title: 'Choose your persona',
    actionLabel: 'Enter the scene',
    description: 'Pick the character you’ll play as. You can switch later.',
    isConfirming: false,
    loading: false,
    open: false,
    characters: library,
    onConfirm: () => {},
    onClose: () => {},
  },
} satisfies Meta<typeof PersonaPickerDialog>

export default meta
type Story = StoryObj<typeof meta>

/** Stories render a trigger; the picker opens into its own scrim. */
function PickerDemo(props: Partial<ComponentProps<typeof PersonaPickerDialog>>) {
  const [open, setOpen] = useState(false)
  return (
    <>
      <Button onClick={() => setOpen(true)}>Choose persona</Button>
      <PersonaPickerDialog
        title="Choose your persona"
        actionLabel="Enter the scene"
        characters={library}
        {...props}
        open={open}
        onConfirm={() => setOpen(false)}
        onClose={() => setOpen(false)}
      />
    </>
  )
}

export const Default: Story = { render: (args) => <PickerDemo {...args} /> }

export const WithError: Story = {
  args: { error: 'That character can’t join this scene.' },
  render: (args) => <PickerDemo {...args} />,
}

export const Empty: Story = {
  args: { characters: [], onCreateCharacter: () => {} },
  render: (args) => <PickerDemo {...args} />,
}

export const NoPersonas: Story = {
  args: { characters: library.filter((card) => card.role === 'character'), onCreateCharacter: () => {} },
  render: (args) => <PickerDemo {...args} />,
}

/** The list is read again as the picker opens and this tab holds no persona yet: it waits, and offers no creation. */
export const ReadingList: Story = {
  args: { characters: library.filter((card) => card.role === 'character'), loading: true, onCreateCharacter: () => {} },
  render: (args) => <PickerDemo {...args} />,
}

/** Personas this tab already holds stay choosable while the list is read again. */
export const ReadingListWithPersonas: Story = {
  args: { loading: true },
  render: (args) => <PickerDemo {...args} />,
}

/**
 * The tab read its list before a connected app saved a persona. Opening the picker reads the list again;
 * the new persona arrives with that read and is preselected.
 */
function SavedElsewhereDemo() {
  const [open, setOpen] = useState(false)
  const [reading, setReading] = useState(false)
  const [cards, setCards] = useState(() => library.filter((card) => card.role === 'character'))
  const read = useRef<number | undefined>(undefined)
  useEffect(() => () => window.clearTimeout(read.current), [])
  const openPicker = () => {
    setOpen(true)
    setReading(true)
    window.clearTimeout(read.current)
    read.current = window.setTimeout(() => {
      setCards([...library.filter((card) => card.role === 'character'), { ...library[2], is_default_persona: false }])
      setReading(false)
    }, 1200)
  }
  return (
    <>
      <Button onClick={openPicker}>Choose persona</Button>
      <PersonaPickerDialog
        title="Choose your persona"
        actionLabel="Enter the scene"
        description="Pick the character you’ll play as. You can switch later."
        open={open}
        loading={reading}
        characters={cards}
        onConfirm={() => setOpen(false)}
        onClose={() => setOpen(false)}
        onCreateCharacter={() => setOpen(false)}
      />
    </>
  )
}

export const PersonaSavedElsewhere: Story = {
  parameters: { controls: { disable: true } },
  render: () => <SavedElsewhereDemo />,
}
