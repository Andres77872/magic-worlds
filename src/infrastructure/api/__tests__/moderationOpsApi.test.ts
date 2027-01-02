import { describe, expect, it } from 'vitest'
import { exampleOverview, exampleOps } from '@/features/admin/moderation/moderationFixtures'
import { parseOps } from '../moderationOpsContract'

describe('operational snapshots', () => {
    it('requires every service for every requested group and reconciles outcomes', () => {
        const view = exampleOverview()
        expect(parseOps('overview', view, {}).cells).toEqual(view.cells)
        const [first, ...rest] = view.cells
        expect(() => parseOps('overview', { ...view, cells: rest }, {})).toThrow()
        expect(() => parseOps('overview', { ...view, cells: [rest[0], ...rest] }, {})).toThrow()
        expect(() => parseOps('overview', view, { group_code: first.group_code })).toThrow()
        expect(() => parseOps('overview', { ...view, totals: { ...view.totals, total: 0 } }, {})).toThrow()
        first.operations.skipped++
        expect(() => parseOps('overview', view, {})).toThrow()
    })

    it('rejects private fields in alerts and in nested statistics', () => {
        const inbox = exampleOps('alerts/search')
        expect(parseOps('alerts/search', inbox, {}).external_delivery).toBe(false)
        Object.assign(inbox.items[0].dimensions, { user_id: 1 })
        expect(() => parseOps('alerts/search', inbox, {})).toThrow()
        const view = exampleOverview()
        Object.assign(view.cells[0].delivery, { content: 'private' })
        expect(() => parseOps('overview', view, {})).toThrow()
    })
})
