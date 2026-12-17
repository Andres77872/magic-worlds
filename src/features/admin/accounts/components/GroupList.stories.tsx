import type { Meta, StoryObj } from '@storybook/react-vite'
import { GroupList } from './GroupList'
import { groups } from '../accounts.fixtures'
import { ACTIVE_FEATURE_FLAGS, ACTIVE_FEATURE_KEYS } from '@/shared/featureFlagCatalog'

const meta = {
    title: 'Admin/Accounts/GroupList',
    component: GroupList,
    tags: ['autodocs'],
    parameters: {
        layout: 'padded',
        docs: {
            description: {
                component: 'Access groups and member counts. Disabled groups have a neutral badge.',
            },
        },
    },
    decorators: [(Story) => <div className="w-[1100px] max-w-full"><Story /></div>],
    argTypes: { groups: { control: false } },
    args: {
        flags: ACTIVE_FEATURE_KEYS.map(key => ({ key, requires: [...ACTIVE_FEATURE_FLAGS[key].requires] })),
        groups,
        loading: false,
        onCreate: () => undefined,
        onEdit: () => undefined,
        onViewMembers: () => undefined,
    },
} satisfies Meta<typeof GroupList>

export default meta
type Story = StoryObj<typeof meta>

/** The three schema defaults, one active custom group, and one retired custom group. */
export const Catalog: Story = {}

/** Only the schema defaults, before any custom group exists. */
export const DefaultsOnly: Story = { args: { groups: groups.filter((group) => group.is_default) } }

/** Still loading the catalog. */
export const Loading: Story = { args: { groups: [], loading: true } }
