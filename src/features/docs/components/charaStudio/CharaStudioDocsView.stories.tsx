import { useMemo } from 'react'
import type { Meta, StoryObj } from '@storybook/react-vite'
import { expect, within } from 'storybook/test'
import { useTranslation } from 'react-i18next'
import { inspectFaceSheet } from '@/features/charaStudio/faceLayout'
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
                    onOpenMcp={() => {}}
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
                    'Explore nine downloadable images of Mara, check the crop guides and copy prompts or MCP requests for all eight templates. The locale toolbar switches the guide between English and Spanish.',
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

export const Mara: Story = { args: { query: 'Mara' } }
/** Check the original WebP with Studio's face detection in a real browser. */
export const ExpressionsLayout: Story = {
    args: { query: '4x2' },
    play: async ({ canvasElement }) => {
        const panel = within(canvasElement).getByRole('tabpanel')
        const original = within(panel).getByRole<HTMLImageElement>('img')
        await original.decode()
        const layout = inspectFaceSheet(original)
        await expect(layout?.cells).toHaveLength(8)
        await expect(layout?.tightPairs).toEqual([])
    },
}
export const McpSkill: Story = { args: { query: 'stage_image' } }

/** The shared page search narrows every group to its matching entries and highlights them in place. */
export const Searching: Story = { args: { query: 'expression' } }

export const NoMatches: Story = { args: { query: 'a term the studio guide never uses' } }

/** The guide stays readable when the studio cannot be opened; only the open buttons go away. */
export const WithoutStudioAccess: Story = { args: { canOpen: false } }
