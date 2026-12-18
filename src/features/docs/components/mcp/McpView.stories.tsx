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
                    'The Docs MCP view (#/docs?view=mcp): remote Streamable HTTP endpoint with one-click copy, connection guides for Claude, Codex/ChatGPT, and Gemini, the 8 real MCP tool groups separated into read-only and human-approved writes, explicit limits, 6 copyable example workflows, and workspace permission/review controls. Arcane accents mark AI-side delegation and approval flows; copy follows the locale toolbar.',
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
