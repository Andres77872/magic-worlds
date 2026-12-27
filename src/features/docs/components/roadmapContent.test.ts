import { setTestFeatureFlags } from '@/shared/hooks/testing/featureFlagTestUtils'
import { afterEach, describe, expect, it, vi } from 'vitest'
import { i18n } from '@/app/i18n'
import { MCP_ACTIONS, MCP_REQUIRES } from '@/features/appAssistant/toolCatalog'
import { DEFAULT_ASSISTANT_TOOLS, type McpGroup } from '@/shared/types/appAssistantTools.types'
import { getMcpContent } from './mcpContent'
import { getRoadmapContent, ROADMAP_STAGES, roadmapStage } from './roadmapContent'

afterEach(() => {
    vi.unstubAllEnvs()
})

describe('roadmapStage', () => {
    it.each([
        ['implemented', null, 'available'],
        ['implemented', true, 'available'],
        ['implemented', false, 'off'],
        ['partial', true, 'progress'],
        ['partial', false, 'off'],
        ['planned', true, 'planned'],
        ['planned', null, 'planned'],
    ] as const)('maps %s / enabled=%s to %s', (state, enabled, stage) => {
        expect(roadmapStage(state, enabled)).toBe(stage)
    })
})

describe('getRoadmapContent', () => {
    it('keeps the same Docs keys and interpolation variables in both locales', () => {
        function translationShape(value: unknown): unknown {
            if (typeof value === 'string') return [...value.matchAll(/{{([^}]+)}}/g)].map((match) => match[1]).sort()
            return Object.fromEntries(Object.entries(value as Record<string, unknown>)
                .map(([key, entry]) => [key, translationShape(entry)]))
        }
        expect(translationShape(i18n.getResource('es', 'translation', 'docs')))
            .toEqual(translationShape(i18n.getResource('en', 'translation', 'docs')))
    })

    it.each(['en', 'es'])('resolves every roadmap string in %s', (language) => {
        const roadmap = getRoadmapContent(i18n.getFixedT(language))
        const strings = [
            roadmap.title,
            roadmap.intro,
            roadmap.reviewed,
            roadmap.note,
            ...Object.values(roadmap.labels),
            ...ROADMAP_STAGES.flatMap((stage) => [roadmap.stages[stage].label, roadmap.stages[stage].description]),
            ...roadmap.initiatives.flatMap((initiative) => [
                initiative.title,
                initiative.tagline,
                initiative.scope,
                initiative.progress,
                ...initiative.today,
                ...initiative.phases.flatMap((phase) => [phase.title, phase.body, phase.statusLabel, phase.dependsLabel]),
            ]),
            ...roadmap.items.flatMap((item) => [item.title, item.status, item.availability, item.current, item.next, item.decision]),
            ...roadmap.done.flatMap((entry) => [entry.title, entry.body, entry.areaTitle]),
        ]
        for (const value of strings) {
            expect(value).not.toMatch(/^docs\./)
            expect(value).not.toContain('{{')
        }
    })

    it('files every completed entry under an existing area', () => {
        const roadmap = getRoadmapContent(i18n.getFixedT('en'))
        const areas = new Set(roadmap.items.map((item) => item.id))
        expect(roadmap.done.length).toBeGreaterThan(0)
        for (const entry of roadmap.done) {
            expect(areas.has(entry.area)).toBe(true)
            expect(entry.areaTitle).not.toBe('')
        }
    })

    it('shows the new cross-cutting areas as work in progress without a product flag', () => {
        const roadmap = getRoadmapContent(i18n.getFixedT('en'))
        for (const id of ['models', 'contentSafety']) {
            const item = roadmap.items.find((entry) => entry.id === id)
            expect(item?.state).toBe('partial')
            expect(item?.enabled).toBeNull()
            expect(item?.stage).toBe('progress')
        }
    })

    it('shows group voice calls as planned next to the 1:1 calls area', () => {
        const roadmap = getRoadmapContent(i18n.getFixedT('en'))
        const ids = roadmap.items.map((item) => item.id)
        const groupCalls = roadmap.items.find((item) => item.id === 'groupCalls')
        expect(groupCalls?.state).toBe('planned')
        expect(groupCalls?.stage).toBe('planned')
        expect(ids.indexOf('groupCalls')).toBe(ids.indexOf('calls') + 1)
    })

    it('keeps live calibration separate from implemented content checks', () => {
        const roadmap = getRoadmapContent(i18n.getFixedT('en'))
        const assistant = roadmap.initiatives.find((entry) => entry.id === 'appAssistant')
        const safety = roadmap.initiatives.find((entry) => entry.id === 'contentSafety')
        expect(roadmap.items.find((item) => item.id === 'appAssistant')?.initiative).toBe('appAssistant')
        expect(assistant?.phases.map((phase) => phase.status)).toEqual(['done', 'done', 'done', 'planned', 'considering'])
        expect(safety?.phases.map(phase => phase.status)).toEqual(['done', 'done', 'done', 'done', 'current'])
        expect(safety?.stage).toBe('progress')
    })

    it.each(['signIn', 'checking', 'unavailable'] as const)('keeps access unknown during %s', (access) => {
        const t = i18n.getFixedT('en')
        const roadmap = getRoadmapContent(t, access)
        const novels = roadmap.items.find((item) => item.id === 'novels')
        expect(novels).toMatchObject({ enabled: null, stage: 'progress', availability: t(`docs.roadmap.availability.${access}`) })
    })

    it('only lets phases build on earlier phases', () => {
        const roadmap = getRoadmapContent(i18n.getFixedT('en'))
        for (const initiative of roadmap.initiatives) {
            initiative.phases.forEach((phase, index) => {
                expect(phase.number).toBe(index + 1)
                for (const dependency of phase.dependsOn) expect(dependency).toBeLessThan(phase.number)
            })
            expect(initiative.phases.filter((phase) => phase.status === 'current').length).toBeLessThanOrEqual(1)
        }
    })

    it('ties each initiative to its area status for this version', () => {
        setTestFeatureFlags({ novels: false })
        const off = getRoadmapContent(i18n.getFixedT('en'))
        expect(off.initiatives.find((initiative) => initiative.id === 'novels')?.stage).toBe('off')
        expect(off.items.find((item) => item.id === 'novels')?.initiative).toBe('novels')

        setTestFeatureFlags({ novels: true })
        const on = getRoadmapContent(i18n.getFixedT('en'))
        expect(on.initiatives.find((initiative) => initiative.id === 'novels')?.stage).toBe('progress')
        expect(on.initiatives.find((initiative) => initiative.id === 'charaStudio')?.stage).toBe('progress')
    })

    it.each(['en', 'es'])('resolves every MCP guide string in %s without missing keys', (language) => {
        const mcp = getMcpContent(i18n.getFixedT(language))
        const strings = [
            mcp.eyebrow,
            mcp.title,
            mcp.intro,
            mcp.addressTitle,
            mcp.address,
            mcp.addressNote,
            mcp.copy,
            mcp.copied,
            mcp.copyFailed,
            mcp.jump,
            mcp.openGuide,
            mcp.showMatches,
            mcp.openAssistant,
            mcp.emptyTitle,
            mcp.emptyBody,
            mcp.firstStep.title,
            mcp.firstStep.body,
            ...Object.values(mcp.labels),
            ...Object.values(mcp.teaser),
            ...Object.values(mcp.sections).flatMap((section) => [section.jump, section.eyebrow, section.title, section.intro]),
            ...mcp.clients.flatMap((client) => [client.title, client.badge, client.body, client.command]),
            ...mcp.capabilities.flatMap((cap) => [cap.title, cap.tool, cap.body]),
            ...mcp.limits.flatMap((limit) => [limit.title, limit.body]),
            ...mcp.workflows.flatMap((workflow) => [workflow.title, workflow.summary, workflow.prompt, ...workflow.requires, ...workflow.steps]),
            ...mcp.safety.flatMap((item) => [item.title, item.body]),
        ]
        for (const value of strings) {
            expect(value).not.toMatch(/^docs\./)
            expect(value).not.toMatch(/^appAssistantTools\./)
            expect(value).not.toContain('{{')
        }
        const groups = Object.keys(MCP_ACTIONS) as McpGroup[]
        expect(mcp.capabilities.map(c => c.tool).sort()).toEqual(groups.map(group => `mw_${group}`).sort())
        expect(mcp.clients.map((client) => client.id)).toEqual(['claude', 'codex', 'gemini'])
        for (const client of mcp.clients) expect(client.command).toContain(mcp.address)
        expect(mcp.workflows.length).toBeGreaterThanOrEqual(6)
    })

    it.each(['en', 'es'])('shows the permission names, defaults and prerequisites used in MCP settings in %s', (language) => {
        const t = i18n.getFixedT(language)
        const mcp = getMcpContent(t)
        const defaults = Object.entries(DEFAULT_ASSISTANT_TOOLS.toolsets)
            .filter(([, enabled]) => enabled).map(([key]) => `mw_${key}`)
        expect(mcp.capabilities.filter(c => c.defaultOn).map(c => c.tool).sort()).toEqual(defaults.sort())
        for (const group of Object.keys(MCP_ACTIONS) as McpGroup[]) {
            const control = t(`appAssistantTools.${group}`)
            expect(mcp.capabilities.find(c => c.tool === `mw_${group}`)?.title).toBe(control)
            const prerequisite = MCP_REQUIRES[group]
            if (!prerequisite) continue
            for (const workflow of mcp.workflows.filter(w => w.requires.includes(control))) {
                expect(workflow.requires).toContain(t(`appAssistantTools.${prerequisite}`))
            }
        }
    })
})
