import { setTestFeatureFlags } from '@/shared/hooks/testing/featureFlagTestUtils'
import { afterEach, describe, expect, it, vi } from 'vitest'
import { i18n } from '@/app/i18n'
import { getRoadmapContent, roadmapStage } from './roadmapContent'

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

    it.each(['signIn', 'checking', 'unavailable'] as const)('keeps access unknown during %s', (access) => {
        const t = i18n.getFixedT('en')
        const roadmap = getRoadmapContent(t, access)
        const novels = roadmap.items.find((item) => item.id === 'novels')
        expect(novels).toMatchObject({ enabled: null, stage: 'progress', availability: t(`docs.roadmap.availability.${access}`) })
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
})
