/**
 * Root's list of app models, a page at a time. Each row carries what its card
 * shows (model, provider, version, draft state), so no card asks for more.
 */
import { useCallback, useEffect, useRef, useState } from 'react'
import { apiService } from '@/infrastructure/api'
import type { LlmProfileSummary } from '@/shared/types/llmProfile.types'
import { useProfileError } from './profileErrors'

export const PROFILE_PAGE_SIZE = 25

export interface ProfileList {
    profiles: LlmProfileSummary[]
    page: { offset: number; total: number; size: number }
    /** True until the first page lands, and while another is on its way. */
    loading: boolean
    error: string
    setOffset: (offset: number) => void
    /** Reads the page again (after a save, a publish, an archive). Never rejects. */
    reload: () => Promise<void>
}

export function useProfileList(enabled: boolean, ownerKey: string | null): ProfileList {
    const message = useProfileError()
    const [profiles, setProfiles] = useState<LlmProfileSummary[]>([])
    const [total, setTotal] = useState(0)
    const [offset, setOffset] = useState(0)
    const [loading, setLoading] = useState(enabled)
    const [error, setError] = useState('')
    const generation = useRef(0)

    const reload = useCallback(async () => {
        if (!enabled) return
        const epoch = ++generation.current
        setLoading(true); setError('')
        try {
            const page = await apiService.getLlmProfiles('available', offset, true)
            if (epoch !== generation.current) return
            setProfiles(page.items); setTotal(page.total)
        } catch (failure) {
            if (epoch === generation.current) setError(message(failure))
        } finally { if (epoch === generation.current) setLoading(false) }
    }, [enabled, offset, message])

    useEffect(() => {
        setProfiles([]); setTotal(0)
        void reload()
        return () => { generation.current++ }
    }, [reload, ownerKey])

    return { profiles, page: { offset, total, size: PROFILE_PAGE_SIZE }, loading, error, setOffset, reload }
}
