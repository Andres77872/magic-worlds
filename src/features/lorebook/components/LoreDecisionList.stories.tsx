import type { Meta, StoryObj } from '@storybook/react-vite'
import { LoreDecisionList } from './LoreDecisionList'

const source = { lorebookId: 'harbor', name: 'Puerto del Espejo', budget: 1200, revision: 'd1ad17fb', attachments: ['session'] }
const row = { lorebookId: 'harbor', estimatedTokens: 38, priority: 5, insertionOrder: 1, pass: 1,
    matchedKeys: ['sello'], source: 'direct' as const }
const meta = {
    title: 'Lorebook/Decisions',
    component: LoreDecisionList,
    tags: ['autodocs'],
    parameters: { layout: 'padded' },
    decorators: [(Story) => <div className="max-w-md"><Story /></div>],
    args: { data: { policyVersion: 2, totalEstimatedTokens: 38, tokenBudget: 900, sources: [source],
        results: [
            { ...row, entryId: 'oath', title: 'El juramento', status: 'activated', position: 0 },
            { ...row, entryId: 'guild', title: 'El gremio del puerto', status: 'skipped', reasonCode: 'missing_secondary' },
        ] } },
} satisfies Meta<typeof LoreDecisionList>

export default meta
type Story = StoryObj<typeof meta>
export const WithOmission: Story = {}
export const Empty: Story = { args: { data: { totalEstimatedTokens: 0, tokenBudget: 900, results: [] } } }
