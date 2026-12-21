import { useMemo } from 'react'
import type { Meta, StoryObj } from '@storybook/react-vite'
import { useTranslation } from 'react-i18next'
import { DocsQueryContext, docsNeedles, foldDocsText } from '../docsQuery'
import { getMcpContent, mcpSearchBlocks } from '../mcpContent'
import type { DocsAccess } from '../roadmapContent'
import { McpView } from './McpView'

/** Builds the live, localized MCP guide so the Storybook locale toolbar applies. */
function McpDemo({ query = '', accountAccess = 'known' }: { query?: string; accountAccess?: DocsAccess }) {
    const { t } = useTranslation()
    const mcp = useMemo(() => getMcpContent(t, accountAccess), [t, accountAccess])
    return (
        <DocsQueryContext.Provider value={docsNeedles(foldDocsText(query.trim()), mcpSearchBlocks(mcp))}>
            <div className="mx-auto w-full max-w-[1200px]">
                <McpView
                    mcp={mcp}
                    onJump={(anchor) => document.getElementById(anchor)?.scrollIntoView()}
                    onOpenAssistant={() => {}}
                />
            </div>
        </DocsQueryContext.Provider>
    )
}

const meta = {
    title: 'Docs/MCP view',
    component: McpDemo,
    tags: ['autodocs'],
    parameters: {
        layout: 'padded',
        docs: {
            description: {
                component:
                    'The MCP guide covers setup, shared tools, limits and example workflows. Authors can review changes themselves or allow connected apps to approve their own proposals per workspace. Arcane accents mark edits and approvals. The locale toolbar changes the guide language.',
            },
        },
    },
    argTypes: {
        query: { control: 'text', description: 'Simulates the shared Docs page search.' },
        accountAccess: {
            control: 'inline-radio',
            options: ['known', 'signIn', 'checking', 'unavailable'],
            description: 'Simulates the viewer account permission state.',
        },
    },
    args: { query: '', accountAccess: 'known' },
} satisfies Meta<typeof McpDemo>

export default meta
type Story = StoryObj<typeof meta>

export const Overview: Story = {}

/** The shared page search narrows clients, capabilities, workflows, and highlights matches in place. */
export const Searching: Story = { args: { query: 'lorebook' } }

export const NoMatches: Story = { args: { query: 'a term the mcp guide never uses' } }

/** Signed-out visitors still read the full guide, with an account-access notice and no Assistant CTA. */
export const SignedOut: Story = { args: { accountAccess: 'signIn' } }
