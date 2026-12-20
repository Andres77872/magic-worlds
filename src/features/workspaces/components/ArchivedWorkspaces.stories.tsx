import type { Meta, StoryObj } from '@storybook/react-vite'
import type { Workspace } from '@/shared/types'
import type { DeleteWorkspace } from '../useWorkspaceDeletion'
import { ArchivedWorkspacesView } from './ArchivedWorkspaces'

function workspace(id: string, name: string, overrides: Partial<Workspace> = {}): Workspace {
    return {
        id,
        name,
        description: null,
        preferred_use: 'library',
        is_default: false,
        archived_at: '2026-09-01T00:00:00Z',
        row_version: 1,
        created_at: '2026-08-01T00:00:00Z',
        updated_at: '2026-09-01T00:00:00Z',
        ...overrides,
    }
}

const ONE_SHOTS_ID = '6f7a8b9c-0d1e-4f2a-9b3c-5d6e7f8a9b0c'

const deleted: DeleteWorkspace = async (target) => ({ ok: true, workspace: target })
const refusedByCall: DeleteWorkspace = async () => ({ ok: false, error: 'activeCall' })

const workspaces = [
    workspace(ONE_SHOTS_ID, 'Old one-shots', { description: 'Short adventures from the first summer.' }),
    workspace('7a8b9c0d-1e2f-4a3b-8c4d-6e7f8a9b0c1d', 'The Long Road to the Northern Citadel and Back', {
        preferred_use: 'writing',
        archived_at: '2026-11-12T00:00:00Z',
    }),
]

const meta = {
    title: 'Features/Workspaces/ArchivedWorkspaces',
    component: ArchivedWorkspacesView,
    tags: ['autodocs'],
    parameters: {
        layout: 'padded',
        docs: {
            description: {
                component:
                    'The archived workspaces listed in the profile, under Archived. Archiving takes a workspace out of the workspace menu; here it opens read-only, is restored, or is deleted with everything in it after typing the start of its name.',
            },
        },
    },
    decorators: [
        (Story) => (
            <div className="max-w-[760px]">
                <Story />
            </div>
        ),
    ],
    argTypes: {
        workspaces: { control: false },
        onOpen: { action: 'open' },
        onRestore: { control: false },
        onDelete: { control: false },
    },
    args: {
        workspaces,
        selectedWorkspaceId: null,
        onOpen: () => {},
        onRestore: async (target) => ({ ok: true, workspace: { ...target, archived_at: null } }),
        onDelete: deleted,
    },
} satisfies Meta<typeof ArchivedWorkspacesView>

export default meta
type Story = StoryObj<typeof meta>

export const Listed: Story = {}

export const Empty: Story = { args: { workspaces: [] } }

/** One of them is the workspace open in this tab. */
export const OneIsOpen: Story = { args: { selectedWorkspaceId: ONE_SHOTS_ID } }

/** A live call in the workspace refuses the deletion; the reason shows in the dialog. */
export const DeleteRefused: Story = {
    args: { onDelete: refusedByCall },
}
