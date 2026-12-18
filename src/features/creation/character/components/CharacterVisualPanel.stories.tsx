import { useState, type ComponentProps } from 'react'
import type { Meta, StoryObj } from '@storybook/react-vite'
import { fixturePortraits } from '@/test/fixtures/characterVisual'
import type { OwnedImagePickerApi } from '@/features/gallery/media/components/OwnedImagePickerDrawer'
import { CharacterVisualPanel } from './CharacterVisualPanel'

const workspaceId = '11111111-1111-4111-8111-111111111111'
const api: OwnedImagePickerApi = {
    listWorkspaceMedia: async () => ({
        items: ['portrait-mara', 'portrait-other'].map(asset_id => ({
            media_kind: 'image', asset_id, job_id: null, organization: { workspace_id: workspaceId },
            asset: { asset_id, url: '/images/assets/' + asset_id },
        })),
        total: 2, limit: 24, offset: 0,
    }),
    uploadCardImage: async () => ({ asset_id: 'portrait-mara', url: '/images/assets/portrait-mara', content_type: 'image/webp' }),
}
const empty = { revision: 0, primary_asset_id: null }
const saved = { revision: 1, primary_asset_id: 'portrait-mara' }
const initial = {
    api, id: 'mara', saved: empty, loading: false,
    choose: () => {}, discard: () => {}, reload: () => {},
}

function Demo(props: ComponentProps<typeof CharacterVisualPanel>) {
    const [state, set] = useState(props.visual)
    const visual = {
        ...state,
        choose: (asset: string | null) => set({
            ...initial, saved: { primary_asset_id: asset, revision: (state.saved?.revision ?? 0) + 1 },
            undo: state.saved?.primary_asset_id,
        }),
        reload: () => set({ ...initial, saved, pending: state.pending }),
        discard: () => set({ ...initial, saved: state.problem === 'conflict' ? saved : state.saved }),
    }
    return <div className="mx-auto max-w-xl p-4"><CharacterVisualPanel {...props} visual={visual} /></div>
}

const meta = {
    title: 'Creation/Character/CharacterVisualPanel',
    component: CharacterVisualPanel,
    tags: ['autodocs'],
    parameters: { docs: { description: { component: 'A private reference for manual scenes. Gallery choices, uploads and changes are simulated locally with bundled artwork. Reloading a conflict keeps both previews until the author chooses.' } } },
    beforeEach: fixturePortraits,
    args: { visual: initial, workspaceId, readOnly: false },
    argTypes: { visual: { control: false } },
    render: args => <Demo {...args} />,
} satisfies Meta<typeof CharacterVisualPanel>
export default meta
type Story = StoryObj<typeof meta>

export const Empty: Story = {}
export const Selected: Story = { args: { visual: { ...initial, saved, undo: null } } }
export const Busy: Story = { args: { visual: { ...initial, saving: true, pending: 'portrait-mara' } } }
export const ReadOnly: Story = { args: { visual: { ...initial, saved }, readOnly: true } }
export const Failed: Story = { args: { visual: { ...initial, problem: 'createdPending', pending: 'portrait-mara' } } }
export const Candidate: Story = { args: { visual: { ...initial, id: null, pending: 'portrait-mara' } } }
export const Conflict: Story = { args: { visual: { ...initial, problem: 'conflict', pending: 'portrait-other' } } }
