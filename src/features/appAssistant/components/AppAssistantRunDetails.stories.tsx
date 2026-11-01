import type { Meta, StoryObj } from '@storybook/react-vite'
import { AppAssistantRunDetails } from './AppAssistantRunDetails'
import { savedRun } from '../appAssistantTools.fixtures'

const meta = {
    title: 'Assistant/Sources and saved changes', component: AppAssistantRunDetails, tags: ['autodocs'],
    parameters: { layout: 'padded', docs: { description: { component: 'Checked source excerpts, explicit relationship maps and committed action receipts attached to a saved reply.' } } },
    args: { run: savedRun },
} satisfies Meta<typeof AppAssistantRunDetails>
export default meta
type Story = StoryObj<typeof meta>
export const Saved: Story = {}
export const Partial: Story = { args: { run: { ...savedRun, actions: [], coverage: { complete: false } } } }
