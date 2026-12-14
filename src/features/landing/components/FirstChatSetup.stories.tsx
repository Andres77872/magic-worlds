import { useState, type ComponentProps } from 'react'
import type { Meta, StoryObj } from '@storybook/react-vite'
import { DataContext } from '@/app/providers/DataProvider'
import { NavigationContext } from '@/app/providers/NavigationProvider'
import { createWorkspaceTestState, WorkspaceTestProvider } from '@/shared/hooks/testing/workspaceTestUtils'
import type { Character } from '@/shared'
import { characters } from '@/ui/components/lists/fixtures'
import { Button } from '@/ui/primitives'
import { FirstChatSetup } from './FirstChatSetup'

type Data = NonNullable<ComponentProps<typeof DataContext.Provider>['value']>
type Navigation = NonNullable<ComponentProps<typeof NavigationContext.Provider>['value']>

const persona: Character = { ...characters[3], role: 'persona', is_default_persona: true }

function SetupDemo({ initial = [] }: { initial?: Character[] }) {
    const [open, setOpen] = useState(true)
    const [cards, setCharacters] = useState(initial)
    const [workspace] = useState(() => createWorkspaceTestState({
        api: { createCharacter: async (input: Character) => ({ ...input, id: `example-${input.role}` }) },
    }))
    const navigation: Navigation = {
        currentPage: 'landing', currentHash: '#/', cardEdit: null, resourceEdit: null,
        setPage: () => setOpen(false), goBack: () => setOpen(false),
        replaceHash: () => {}, registerNavigationInterceptor: () => () => {},
    }
    const data = {
        characters: cards,
        setCharacters,
        loadingState: { isLoading: false },
        ensurePlayCatalog: async () => {},
        startCharacterChat: async (character, player) => ({
            id: 'example', isDraft: true, character_id: character.id, character, persona: player, turns: [],
        }),
    } satisfies Pick<Data, 'characters' | 'setCharacters' | 'loadingState' | 'ensurePlayCatalog' | 'startCharacterChat'>
    return (
        <WorkspaceTestProvider state={workspace}>
            <NavigationContext.Provider value={navigation}>
                <DataContext.Provider value={data as unknown as Data}>
                    <Button onClick={() => setOpen(true)}>Set up a chat</Button>
                    {open && <FirstChatSetup onClose={() => setOpen(false)} />}
                </DataContext.Provider>
            </NavigationContext.Provider>
        </WorkspaceTestProvider>
    )
}

const meta = {
    title: 'Landing/FirstChatSetup',
    component: FirstChatSetup,
    tags: ['autodocs'],
    parameters: {
        layout: 'centered',
        docs: { description: { component: 'The player role uses ember and the AI character uses arcane. Saving a card here updates only this preview.' } },
    },
    args: { onClose: () => {} },
} satisfies Meta<typeof FirstChatSetup>

export default meta
type Story = StoryObj<typeof meta>

export const Empty: Story = { render: () => <SetupDemo /> }
export const NeedsCharacter: Story = { render: () => <SetupDemo initial={[persona]} /> }
export const Ready: Story = { render: () => <SetupDemo initial={[persona, characters[0]]} /> }
