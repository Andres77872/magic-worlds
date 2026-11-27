import { renderHook, waitFor } from '@testing-library/react'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { authSession } from '@/infrastructure/api/authSession'
import { CATALOG_ELDRIN, CATALOG_MAREN_HOUSE, VOICE_KEY_ELDRIN, VOICE_KEY_MAREN, voiceContext } from '../fixtures'
import { useCatalogLookup } from './useCatalogLookup'

const getVoiceContext = vi.fn()

vi.mock('@/infrastructure/api', () => ({
    apiService: { getVoiceContext: (...args: unknown[]) => getVoiceContext(...args) },
}))

const token = `header.${btoa(JSON.stringify({ project_hash: 'project-one' }))}.signature`

describe('useCatalogLookup (R1-FE-03): catalog entries from the shared voice data', () => {
    beforeEach(() => {
        getVoiceContext.mockReset()
        // A fresh account each time: the shared voice data belongs to the account.
        authSession.continueSignedOut()
        authSession.authenticate('alice', token)
    })

    afterEach(() => authSession.continueSignedOut())

    it('asks for the distinct keys in one read, whatever their order', async () => {
        getVoiceContext.mockResolvedValue(voiceContext({ voices: [CATALOG_ELDRIN, CATALOG_MAREN_HOUSE] }))
        const { result, rerender } = renderHook(({ keys }) => useCatalogLookup(keys), {
            initialProps: { keys: [VOICE_KEY_MAREN, VOICE_KEY_ELDRIN, ` ${VOICE_KEY_MAREN} `, null, ''] as (string | null)[] },
        })
        await waitFor(() => expect(result.current.size).toBe(2))
        expect(getVoiceContext).toHaveBeenCalledTimes(1)
        expect([...(getVoiceContext.mock.calls[0][1]?.keys ?? [])].sort()).toEqual([VOICE_KEY_ELDRIN, VOICE_KEY_MAREN].sort())
        expect(result.current.get(VOICE_KEY_MAREN)?.house_voice).toBe(true)

        // Same keys in another order: nothing new is asked.
        rerender({ keys: [VOICE_KEY_ELDRIN, VOICE_KEY_MAREN] })
        expect(getVoiceContext).toHaveBeenCalledTimes(1)
    })

    it('reads nothing for a voice the data already describes', async () => {
        getVoiceContext.mockResolvedValue(voiceContext({ voices: [CATALOG_ELDRIN] }))
        const first = renderHook(() => useCatalogLookup([VOICE_KEY_ELDRIN]))
        await waitFor(() => expect(first.result.current.size).toBe(1))
        const second = renderHook(() => useCatalogLookup([VOICE_KEY_ELDRIN]))
        expect(second.result.current.get(VOICE_KEY_ELDRIN)?.display_name).toBe(CATALOG_ELDRIN.display_name)
        expect(getVoiceContext).toHaveBeenCalledTimes(1)
    })

    it('answers an empty map on a failure, without keys, while disabled or signed out', async () => {
        getVoiceContext.mockRejectedValue(Object.assign(new Error('Not Found'), { status: 404 }))
        const failed = renderHook(() => useCatalogLookup([VOICE_KEY_ELDRIN]))
        await waitFor(() => expect(getVoiceContext).toHaveBeenCalled())
        expect(failed.result.current.size).toBe(0)

        getVoiceContext.mockClear()
        expect(renderHook(() => useCatalogLookup([])).result.current.size).toBe(0)
        expect(renderHook(() => useCatalogLookup([VOICE_KEY_MAREN], false)).result.current.size).toBe(0)
        authSession.continueSignedOut()
        expect(renderHook(() => useCatalogLookup([VOICE_KEY_MAREN])).result.current.size).toBe(0)
        expect(getVoiceContext).not.toHaveBeenCalled()
    })

    it('leaves out a key the catalog does not have', async () => {
        getVoiceContext.mockResolvedValue(voiceContext({ voices: [CATALOG_ELDRIN] }))
        const { result } = renderHook(() => useCatalogLookup([VOICE_KEY_ELDRIN, VOICE_KEY_MAREN]))
        await waitFor(() => expect(result.current.size).toBe(1))
        expect(result.current.has(VOICE_KEY_MAREN)).toBe(false)
    })
})
