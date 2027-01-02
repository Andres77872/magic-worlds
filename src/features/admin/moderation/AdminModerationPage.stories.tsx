import { useState, type ContextType } from 'react'
import type { Meta, StoryObj } from '@storybook/react-vite'
import { AuthContext } from '@/app/providers/AuthProvider'
import { NavigationContext } from '@/app/providers/NavigationProvider'
import { apiService, ApiError } from '@/infrastructure/api'
import { AdminModerationPage } from './AdminModerationPage'
import { exampleConfig as sample, examplePage, exampleOps } from './moderationFixtures'

function exampleConfig(group?: string, available?: boolean) {
    return { ...sample(group, available), capabilities: { can_publish: true, can_edit_drafts: true,
        can_manage_alerts: true, can_run_lab: true, can_review_cases: false } }
}

type Scene = 'overview' | 'alerts' | 'engines' | 'missing' | 'history' | 'empty' | 'conflict' | 'forbidden'

function ModerationExample({ scene }: { scene: Scene }) {
    const [hash, setHash] = useState('#/admin/moderation' + (scene === 'overview' || scene === 'alerts' ? '?tab=' + scene : ['history', 'empty'].includes(scene) ? '?tab=detections' : ''))
    const auth = { isAuthenticated: true, accountKey: 'local', authEpoch: 1, user: { user_hash: 'test', user_type: 'root' } }
    const navigation = { currentHash: hash, replaceHash: setHash, setPage: (_page: string, options: { hash: string }) => setHash(options.hash) }
    return (
        <AuthContext.Provider value={auth as ContextType<typeof AuthContext>}>
            <NavigationContext.Provider value={navigation as ContextType<typeof NavigationContext>}>
                <AdminModerationPage />
            </NavigationContext.Provider>
        </AuthContext.Provider>
    )
}

function installOffline(scene: Scene) {
    const original = {
        moderationOps: apiService.moderationOps,
        moderationConfig: apiService.moderationConfig, updateModeration: apiService.updateModeration,
        moderationEvents: apiService.moderationEvents, moderationDetail: apiService.moderationDetail,
    }
    const examples = ['default', 'pilot'].map(group => exampleConfig(group, scene !== 'missing'))
    apiService.moderationOps = async path => exampleOps(path)
    const history = examplePage(scene === 'empty')
    apiService.moderationConfig = async group => {
        if (scene === 'forbidden') throw new ApiError(403, 'Restricted')
        return structuredClone(examples.find(c => c.group_code === group)!)
    }
    apiService.updateModeration = async (service, version, body) => {
        if (scene === 'conflict') throw new ApiError(412, 'Changed')
        const row = examples.find(c => c.group_code === body.group_code)!.services.find(item => item.service === service)!
        Object.assign(row, body, { row_version: String(Number(version) + 1) })
        return structuredClone(row)
    }
    apiService.moderationEvents = async () => history
    apiService.moderationDetail = async id => history.items.find(row => row.event_id === id)!
    return () => { Object.assign(apiService, original) }
}

const meta = {
    title: 'Features/Admin/Moderation', component: ModerationExample, tags: ['autodocs'],
    parameters: { layout: 'fullscreen', docs: { description: { component:
        'Group settings and the private history of decisions. The examples use synthetic data. Edits last only while a story is open.' } } },
    args: { scene: 'engines' },
    beforeEach: ({ args }) => installOffline(args.scene),
} satisfies Meta<typeof ModerationExample>
export default meta
type Story = StoryObj<typeof meta>

export const Engines: Story = {}
export const Overview: Story = { args: { scene:'overview' } }
export const Alerts: Story = { args: { scene:'alerts' } }
export const MissingCredentials: Story = { args: { scene: 'missing' } }
export const Detections: Story = { args: { scene: 'history' } }
export const Empty: Story = { args: { scene: 'empty' } }
export const Conflict: Story = { args: { scene: 'conflict' } }
export const Forbidden: Story = { args: { scene: 'forbidden' } }
