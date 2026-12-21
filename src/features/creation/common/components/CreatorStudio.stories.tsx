import type { Meta, StoryObj } from '@storybook/react-vite'
import { Badge, Disclosure, Field, Input, Textarea } from '@/ui/primitives'
import { Card } from '@/ui/components/lists/Card'
import { Tag } from '@/ui/primitives'
import { CategoryRowGrid } from './CategoryRowGrid'
import { CreatorEssentials, CreatorStudio } from './CreatorStudio'
import { FormActions } from './FormActions'
import { StudioPreviewDock } from './StudioPreviewDock'

const meta = {
  title: 'Creation/CreatorStudio',
  component: CreatorStudio,
  tags: ['autodocs'],
  parameters: {
    layout: 'fullscreen',
    docs: {
      description: {
        component:
          'The shared shell of every card creator: the workspace bar Chara Studio and the lorebook studio draw (back, the card, its state, the actions) over the caller\'s form. `CreatorEssentials` puts the live preview beside the essentials; the category rows under them take the whole width. While the copilot is open, its column takes the right side and the preview moves into it, one tab away. Entity-agnostic: it does not own the form.',
      },
    },
  },
  argTypes: {
    title: { control: 'text' },
    isLoading: { control: 'boolean' },
    onBack: { control: false },
    status: { control: false },
    headerActions: { control: false },
    notices: { control: false },
    preview: { control: false },
    side: { control: false },
    children: { control: false },
  },
  args: {
    title: 'New character',
    isLoading: false,
    onBack: () => {},
    status: <Badge tone="neutral">Not saved</Badge>,
    preview: (
      <StudioPreviewDock>
        <Card title="Isolde Brasa" subtitle={<Tag>Smith</Tag>}>
          <div className="font-narrative text-caption italic text-parchment-400">A smith with ash-coloured braids.</div>
        </Card>
      </StudioPreviewDock>
    ),
    children: (
      <form id="demo-form" className="flex flex-col gap-4" onSubmit={(e) => e.preventDefault()}>
        <CreatorEssentials>
          <Field label="Name" htmlFor="demo-name"><Input id="demo-name" placeholder="Isolde Brasa" /></Field>
          <Field label="Description" htmlFor="demo-description">
            <Textarea id="demo-description" rows={3} placeholder="How they look, how they behave, what they want." />
          </Field>
          <FormActions hint="A name and a description are enough to save and chat." submitLabel="Create character" isSubmitting={false} disabled={false} error={null} />
        </CreatorEssentials>
        <section className="mt-2 flex flex-col gap-2 border-t border-line-faint pt-3.5">
          <CategoryRowGrid>
            <Disclosure title="Motivation" summary={<span className="font-mono">0 of 7</span>}>
              <Field label="What they want" htmlFor="demo-want"><Input id="demo-want" /></Field>
            </Disclosure>
            <Disclosure title="Portrait and theme" summary={<span className="font-mono">no image</span>}>
              <p className="text-caption text-parchment-300">The portrait and the theme song.</p>
            </Disclosure>
          </CategoryRowGrid>
        </section>
      </form>
    ),
  },
} satisfies Meta<typeof CreatorStudio>

export default meta
type Story = StoryObj<typeof meta>

export const Default: Story = {}
export const Loading: Story = { args: { isLoading: true } }
