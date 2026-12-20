import { useMemo } from 'react'
import type { Meta, StoryObj } from '@storybook/react-vite'
import { useTranslation } from 'react-i18next'
import { DocsQueryContext, docsNeedles, foldDocsText } from '../docsQuery'
import { charaStudioSearchBlocks, getCharaStudioContent } from '../charaStudioContent'
import { CharaStudioDocsView } from './CharaStudioDocsView'

/** Builds the live, localized guide so the Storybook locale toolbar applies. */
function CharaStudioDocsDemo({ query = '', canOpen = true }: { query?: string; canOpen?: boolean }) {
    const { t } = useTranslation()
    const guide = useMemo(() => getCharaStudioContent(t), [t])
    return (
        <DocsQueryContext.Provider value={docsNeedles(foldDocsText(query.trim()), charaStudioSearchBlocks(guide))}>
            <div className="mx-auto w-full max-w-[1200px]">
                <CharaStudioDocsView
                    guide={guide}
                    onJump={(anchor) => document.getElementById(anchor)?.scrollIntoView()}
                    onOpenStudio={canOpen ? () => {} : undefined}
                />
            </div>
        </DocsQueryContext.Provider>
    )
}

const meta = {
    title: 'Docs/Chara Studio view',
    component: CharaStudioDocsDemo,
    tags: ['autodocs'],
    parameters: {
        layout: 'padded',
        docs: {
            description: {
                component:
                    'The Docs Chara Studio view (#/docs?view=chara-studio): where the studio lives, the ways into it, the templates and actions of the visual sheet, what it does not do, step-by-step workflows with a copyable example direction, and the rules for models, chat scenes and credits. Ember carries the view; arcane marks the actions that order an image from a model and the assistant workflow. Copy follows the locale toolbar.',
            },
        },
    },
    argTypes: {
        query: { control: 'text', description: 'Simulates the shared Docs page search.' },
        canOpen: { control: 'boolean', description: 'Whether the account can open the studio. Without it the open buttons are left out.' },
    },
    args: { query: '', canOpen: true },
} satisfies Meta<typeof CharaStudioDocsDemo>

export default meta
type Story = StoryObj<typeof meta>

export const Overview: Story = {}

/** The shared page search narrows every group to its matching entries and highlights them in place. */
export const Searching: Story = { args: { query: 'expression' } }

export const NoMatches: Story = { args: { query: 'a term the studio guide never uses' } }

/** The guide stays readable when the studio cannot be opened; only the open buttons go away. */
export const WithoutStudioAccess: Story = { args: { canOpen: false } }
