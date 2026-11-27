import { setTestAccessToken } from '@/test-utils/authSession'
import { setTestFeatureFlags } from '@/shared/hooks/testing/featureFlagTestUtils'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { apiService } from './index'
import { storyChapter } from '@/test/fixtures/story'

const fetchMock = vi.fn()

describe('Story chapter API', () => {
    beforeEach(() => {
        localStorage.clear()

        vi.clearAllMocks()
        setTestFeatureFlags({ novels: true })
        setTestAccessToken('test-token')
        vi.stubGlobal('fetch', fetchMock)
    })

    afterEach(() => {
        vi.unstubAllGlobals()
        vi.unstubAllEnvs()
    })

    it.each([2400, null])('persists the stored nullable wordGoal value %s', async (wordGoal) => {
        fetchMock.mockResolvedValueOnce(new Response(JSON.stringify(storyChapter({ id: 'chapter-1', wordGoal,metadataRevision:2 })), {
            status: 200,
            headers: { 'Content-Type': 'application/json' },
        }))

        await apiService.updateStoryChapter('story-1', 'chapter-1', { wordGoal, expectedMetadataRevision: 1, requestId: 'goal-test' })

        const [url, init] = fetchMock.mock.calls[0] as [string, RequestInit]
        expect(url).toMatch(/\/stories\/story-1\/chapters\/chapter-1$/)
        expect(init.method).toBe('PUT')
        expect(init.headers).toMatchObject({ Authorization: 'Bearer test-token' })
        expect(JSON.parse(String(init.body))).toEqual({ wordGoal, expectedMetadataRevision: 1, requestId: 'goal-test' })
    })
})
