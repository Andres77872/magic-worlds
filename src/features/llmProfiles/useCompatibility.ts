/**
 * What the server says a configuration can run, while it is being edited.
 * Asked after a pause in the edits; a slower answer for an earlier
 * configuration is never shown.
 */
import { useEffect, useState } from 'react'
import { apiService } from '@/infrastructure/api'
import type { LlmProfileConfig } from '@/shared/types/llmProfile.types'
import type { LlmCompatibilityState } from './LlmProfileCompatibilityPanel'
import { customProfileReady } from './llmProfileModel'

/** A pause in the edits before the server is asked. */
const CHECK_DELAY_MS = 400

/** `null`: nothing to check (no configuration, or one that is not complete yet). */
export function useCompatibility(config: LlmProfileConfig | null | undefined, systemAdmin: boolean): LlmCompatibilityState | null {
    const key = config && customProfileReady(config) ? JSON.stringify(config) : null
    const [answer, setAnswer] = useState<{ key: string; state: LlmCompatibilityState } | null>(null)
    useEffect(() => {
        if (!key) return
        let live = true
        const timer = window.setTimeout(() => {
            apiService.checkLlmProfileCompatibility(JSON.parse(key) as LlmProfileConfig, systemAdmin).then(
                report => { if (live) setAnswer({ key, state: { status: 'ready', report } }) },
                () => { if (live) setAnswer({ key, state: { status: 'unavailable', report: null } }) })
        }, CHECK_DELAY_MS)
        return () => { live = false; window.clearTimeout(timer) }
    }, [key, systemAdmin])
    if (!key) return null
    return answer?.key === key ? answer.state : { status: 'checking', report: null }
}
