import { useRef, useState } from 'react'
import type { Meta, StoryObj } from '@storybook/react-vite'
import { Button } from './Button'
import { Modal } from './Modal'
import { Popover } from './Popover'

function PopoverDemo({ label = 'Scene notes', lines = 3, width }: { label?: string; lines?: number; width?: number }) {
    const anchor = useRef<HTMLButtonElement>(null)
    const [open, setOpen] = useState(false)
    const [extra, setExtra] = useState(0)
    return <>
        <Button ref={anchor} variant="secondary" aria-haspopup="dialog" aria-expanded={open} onClick={() => setOpen(value => !value)}>Open scene notes</Button>
        <Popover open={open} onClose={() => setOpen(false)} anchorRef={anchor} label={label} width={width} contentKey={extra}>
            <div className="flex flex-col gap-3 overflow-y-auto p-4 font-ui text-body text-fg-muted">
                {Array.from({ length: lines + extra }, (_, index) => <p key={index}>The lamp gutters, and the room leans closer to listen.</p>)}
                <div className="flex gap-2">
                    <Button size="sm" variant="secondary" onClick={() => setExtra(value => value + 3)}>Add lines</Button>
                    <Button size="sm" variant="ghost" onClick={() => setOpen(false)}>Close</Button>
                </div>
            </div>
        </Popover>
    </>
}

const meta = {
    title: 'Primitives/Popover',
    component: PopoverDemo,
    tags: ['autodocs'],
    parameters: {
        docs: {
            description: {
                component:
                    'A panel that hangs from the control that opened it. It closes on Escape and on a press outside, returns focus to its trigger, and takes part in the layer stack, so Escape closes the popover and not the dialog that hosts it. The side, above or below, is chosen once when it opens and kept while its content changes. Under 640px the same content is a bottom sheet.',
            },
        },
    },
    argTypes: {
        label: { description: 'Accessible name of the panel.' },
        lines: { control: { type: 'range', min: 1, max: 12 } },
        width: { control: { type: 'number' }, description: 'Panel width on desktop, in px (default 360).' },
    },
    args: { label: 'Scene notes', lines: 3 },
} satisfies Meta<typeof PopoverDemo>

export default meta
type Story = StoryObj<typeof meta>

export const Playground: Story = {}

/** Near the bottom of the viewport it opens above, and stays there when "Add lines" makes it taller. */
export const KeepsItsSide: Story = {
    parameters: { layout: 'fullscreen', controls: { disable: true } },
    render: () => <div className="flex h-[32rem] items-end p-6"><PopoverDemo lines={2} /></div>,
}

/** Escape closes the popover first; the dialog stays open. */
export const InsideADialog: Story = {
    parameters: { controls: { disable: true } },
    render: () => <Modal open onClose={() => {}} title="Call setup" size="sm"><PopoverDemo /></Modal>,
}
