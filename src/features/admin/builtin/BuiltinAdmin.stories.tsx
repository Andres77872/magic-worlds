import { useState } from 'react'
import type { Meta, StoryObj } from '@storybook/react-vite'
import { Button } from '@/ui/primitives'
import { OperatorCatalogDrawer, PublicationDialog } from './BuiltinAdmin'
import { cardOffer, operatorCatalog, publication } from './builtinAdminFixtures'

function AdminExample({ mode }: { mode: 'inventory' | 'publish' | 'blocked' }) {
    const [open, setOpen] = useState(true)
    const cancel = () => setOpen(false)
    const controls = { cancel, failed: false, retry: () => setOpen(true) }
    const data = mode === 'blocked' ? { ...publication, action: 'archive' as const, blocked: true,
        before: [cardOffer], after: [], issues: ['IMAGE_PROFILE_IS_DEFAULT'], affected_features: [],
        impact: { ...cardOffer.impact, defaults: 1 }, changes: ['removed' as const] } : publication
    return <div className="p-6">
        <Button onClick={() => setOpen(true)}>Review the app catalog</Button>
        {open && (mode === 'inventory' ? <OperatorCatalogDrawer inventory={{ ...controls, result: operatorCatalog }} />
            : <PublicationDialog review={{ ...controls, name: mode === 'blocked' ? 'Iris' : 'Storyteller',
                result: data, action: data.action, approve: cancel }} />)}
    </div>
}

const meta = {
    title: 'Features/Admin/Provider catalog', component: AdminExample, tags: ['autodocs'],
    parameters: { layout: 'fullscreen', docs: { description: { component:
        'Review installed operations, their prices and direct references before changing the app’s profiles. All data stays local to these examples.' } } },
    args: { mode: 'inventory' },
} satisfies Meta<typeof AdminExample>
export default meta
type Story = StoryObj<typeof meta>

export const Catalog: Story = {}
export const Publish: Story = { args: { mode: 'publish' } }
export const InUse: Story = { args: { mode: 'blocked' } }
